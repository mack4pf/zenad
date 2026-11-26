// Admin traffic: record views/visits/sales on a campaign, once (manual) or on a timer (automation).
// The numbers are written into the campaign's daily metrics, split across its ads, so they show in
// every analytics view exactly like store traffic does.
const { Campaign, Ad, Metric, TrafficRun, User, Activity } = require('./models');

const rand = (r) => {
  const lo = Math.max(0, Math.floor(Math.min(r.min, r.max))), hi = Math.max(0, Math.floor(Math.max(r.min, r.max)));
  return lo + Math.floor(Math.random() * (hi - lo + 1));
};
const startOfUtcDay = (d = new Date()) => { const x = new Date(d); x.setUTCHours(0, 0, 0, 0); return x; };

// Write numbers into the campaign's metrics for a day, split across its ads.
async function addToCampaign(campaign, { views = 0, visits = 0, sales = 0 }, day = startOfUtcDay()) {
  const approved = await Ad.find({ campaignId: campaign._id, status: 'approved' });
  const ads = approved.length ? approved : await Ad.find({ campaignId: campaign._id });
  if (!ads.length) throw new Error('This campaign has no ads yet.');
  const parts = require('./split').splitTraffic(ads, { views, visits, sales });
  await Promise.all(ads.map((ad, i) => Metric.findOneAndUpdate(
    { adId: ad._id, date: day },
    { $set: { userId: campaign.userId, campaignId: campaign._id, platform: ad.platform }, $inc: { impressions: parts[i].views, clicks: parts[i].visits, results: parts[i].sales } },
    { upsert: true },
  )));
  // Kept apart from store traffic: the connected store adds this to what it shows, and keeps
  // sending only its own traffic, so nothing is lost or counted twice on either side.
  await Campaign.updateOne({ _id: campaign._id }, { $inc: { 'zenadAdded.views': views, 'zenadAdded.visits': visits, 'zenadAdded.sales': sales }, ...(views || visits || sales ? { $set: { lastTrafficAt: new Date() } } : {}) });
}

// One automation step. Visits can never be more than views, and sales never more than visits.
async function tick(run) {
  const campaign = await Campaign.findById(run.campaignId);
  if (!campaign || campaign.status === 'completed') { run.status = campaign ? 'done' : 'stopped'; await run.save(); return null; }
  if (campaign.status !== 'live') {
    // Paused or waiting for credit: skip this step, carry on when it is live again.
    run.nextAt = new Date(run.nextAt.getTime() + run.everyMinutes * 60e3);
    if (run.nextAt > run.endsAt) run.status = 'done';
    await run.save();
    return null;
  }
  const views = rand(run.views);
  const visits = Math.min(rand(run.visits), views);
  const sales = Math.min(rand(run.sales), visits);
  await addToCampaign(campaign, { views, visits, sales });
  run.ticks += 1;
  run.totals = { views: run.totals.views + views, visits: run.totals.visits + visits, sales: run.totals.sales + sales };
  run.nextAt = new Date(run.nextAt.getTime() + run.everyMinutes * 60e3);
  if (run.nextAt > run.endsAt) run.status = 'done';
  await run.save();
  return { views, visits, sales };
}

async function runDue() {
  const due = await TrafficRun.find({ status: 'running', kind: 'auto', nextAt: { $lte: new Date() } });
  for (const run of due) {
    try {
      // Catch up if the server was off, but never past the end time.
      let guard = 0;
      while (run.status === 'running' && run.nextAt <= new Date() && run.nextAt <= run.endsAt && guard++ < 500) await tick(run);
      if (run.status === 'running' && run.nextAt > run.endsAt) { run.status = 'done'; await run.save(); }
    } catch (e) { console.error('traffic automation error:', e.message); }
  }
}

// Automations are switched off for now: stop any that were running when the server starts.
function start() {
  TrafficRun.updateMany({ status: 'running', kind: 'auto' }, { $set: { status: 'stopped' } }).catch(() => {});
  return null;
}

function startRunner() {
  const timer = setInterval(() => runDue().catch((e) => console.error('traffic automation error:', e.message)), 30 * 1000);
  timer.unref();
  return timer;
}

module.exports = { addToCampaign, tick, runDue, start, rand, startOfUtcDay };
