// Background optimizer. Reads metrics, decides, writes the decision to PRIVATE storage and
// a plain-language line to the user's activity feed. Runs hourly for live campaigns.
const { Campaign, Ad, Metric, AiInternal, Activity, User } = require('./models');
const credit = require('./credit');
const { config } = require('./config');

const MIN_IMPRESSIONS = 1000;
const { engineOf } = require('./plans');

// tier.minViews: higher engines act on results sooner, so less credit goes to weak ads.
async function optimizeCampaign(campaign, tier = {}) {
  const minViews = tier.minViews || MIN_IMPRESSIONS;
  const ads = await Ad.find({ campaignId: campaign._id, status: 'approved' });
  const rows = await Metric.aggregate([
    { $match: { campaignId: campaign._id } },
    { $group: { _id: '$adId', impressions: { $sum: '$impressions' }, clicks: { $sum: '$clicks' }, results: { $sum: '$results' }, spend: { $sum: '$spend' } } },
  ]);
  const stats = rows
    .map((r) => ({ adId: String(r._id), ctr: r.impressions ? r.clicks / r.impressions : 0, ...r }))
    .filter((r) => r.impressions >= minViews);
  if (stats.length < 2) return null;

  const avg = stats.reduce((s, r) => s + r.ctr, 0) / stats.length;
  const best = stats.reduce((a, b) => (b.ctr > a.ctr ? b : a));
  const weak = stats.filter((r) => r.ctr < avg * 0.5);
  const decisions = [{ at: new Date(), type: 'optimize', avgCtr: avg, best: best.adId, weak: weak.map((w) => w.adId) }];

  for (const w of weak) {
    const ad = ads.find((a) => String(a._id) === w.adId);
    if (ad) { ad.status = 'rejected'; await ad.save(); }
  }
  await AiInternal.updateOne({ campaignId: campaign._id }, { $push: { decisions: { $each: decisions } } });
  if (weak.length) {
    await Activity.create({ userId: campaign.userId, campaignId: campaign._id, message: `Paused ${weak.length} weaker ad(s) and moved attention to the best performer.` });
  }
  return decisions[0];
}

async function runOnce() {
  await credit.chargeAll(); // take delivered ad spend from each user's ad credit
  const activation = require('./activation');
  await activation.completeFinished().catch((e) => console.error('completion error:', e.message));
  await activation.activateAllPending().catch((e) => console.error('activation error:', e.message));
  // Each plan's engine works on a campaign a set number of times a day (Lite 1, Standard 2,
  // Advanced 4, Max 8). This loop runs hourly and skips campaigns that are not due yet.
  const live = await Campaign.find({ status: 'live' });
  const owners = new Map();
  for (const c of live) {
    try {
      const key = String(c.userId);
      if (!owners.has(key)) owners.set(key, engineOf(await User.findById(c.userId)));
      const tier = owners.get(key);
      const every = (24 / tier.runsPerDay) * 3600e3 - 5 * 60e3; // small margin so hourly timing never skips a run
      if (c.lastOptimizedAt && Date.now() - new Date(c.lastOptimizedAt).getTime() < every) continue;
      await optimizeCampaign(c, tier);
      await require('./ai/images').rotate(c._id).catch(() => {}); // sometimes a fresh product photo on one ad
      await Campaign.updateOne({ _id: c._id }, { $set: { lastOptimizedAt: new Date() }, $inc: { aiRuns: 1 } });
    } catch (e) { console.error('optimizer error:', e.message); }
  }
}

function start() {
  const timer = setInterval(() => runOnce().catch((e) => console.error('optimizer error:', e.message)), 60 * 60 * 1000);
  timer.unref();
  setTimeout(() => runOnce().catch(() => {}), 5000).unref();
  return timer;
}

module.exports = { optimizeCampaign, runOnce, start };
