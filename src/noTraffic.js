// Live campaigns that have had no traffic (views, visits or sales) for a day.
// The admin sees them marked on the Traffic page and in the overview, and gets an email
// reminder listing them every 6 hours while any exist.
const { Campaign, Metric, User, Brand, PracticeState } = require('./models');
const email = require('./email');

const DAY = 864e5;
const EVERY = 6 * 36e5;

// When the campaign last got traffic: lastTrafficAt, else the end of its latest day with traffic.
async function lastTraffic(campaigns) {
  const ids = campaigns.filter((c) => !c.lastTrafficAt).map((c) => c._id);
  const rows = ids.length ? await Metric.aggregate([
    { $match: { campaignId: { $in: ids }, $or: [{ impressions: { $gt: 0 } }, { clicks: { $gt: 0 } }, { results: { $gt: 0 } }] } },
    { $group: { _id: '$campaignId', last: { $max: '$date' } } },
  ]) : [];
  const byId = Object.fromEntries(rows.map((r) => [String(r._id), new Date(new Date(r.last).getTime() + DAY)]));
  return (c) => c.lastTrafficAt || byId[String(c._id)] || null;
}

async function staleCampaigns() {
  const live = await Campaign.find({ status: 'live' });
  const last = await lastTraffic(live);
  const now = Date.now();
  const stale = live.filter((c) => {
    const since = c.adminApprovedAt || c.launchedAt || c.createdAt;
    const from = Math.max(new Date(since || now).getTime(), last(c) ? new Date(last(c)).getTime() : 0);
    return now - from >= DAY;
  });
  const users = Object.fromEntries((await User.find({ _id: { $in: stale.map((c) => c.userId) } })).map((u) => [String(u._id), u.email]));
  const brands = Object.fromEntries((await Brand.find({ _id: { $in: stale.map((c) => c.brandId) } })).map((b) => [String(b._id), b.name]));
  return stale.map((c) => {
    const l = last(c);
    return { id: String(c._id), name: brands[String(c.brandId)] || 'Campaign', email: users[String(c.userId)] || '',
      lastTrafficAt: l || null, hours: Math.floor((now - new Date(l || c.adminApprovedAt || c.launchedAt || c.createdAt).getTime()) / 36e5) };
  });
}

async function remind() {
  const state = await PracticeState.findOne({ key: 'no-traffic-reminder' });
  if (state && state.updatedAt && Date.now() - new Date(state.updatedAt).getTime() < EVERY) return;
  const list = await staleCampaigns();
  if (!list.length) return;
  await PracticeState.findOneAndUpdate({ key: 'no-traffic-reminder' }, { $set: { on: true, by: 'system', updatedAt: new Date() } }, { upsert: true });
  const to = require('./payments').adminEmails();
  for (const addr of to) {
    await email.send({ to: addr, subject: `${list.length} live campaign${list.length === 1 ? '' : 's'} with no traffic`,
      title: 'Live campaigns with no traffic',
      intro: 'These campaigns are live but have had no views, visits or sales for at least a day.',
      rows: list.slice(0, 30).map((c) => [c.name, `${c.email} · ${c.hours}h without traffic`]),
      button: { label: 'Open Traffic', url: `${email.APP()}/#/admin/traffic` },
      footnote: 'You get this reminder every 6 hours while any live campaign has no traffic.' }).catch(() => {});
  }
}

function start() {
  setTimeout(() => remind().catch((e) => console.error('[no-traffic]', e.message)), 60 * 1000);
  return setInterval(() => remind().catch((e) => console.error('[no-traffic]', e.message)), 10 * 60 * 1000);
}

module.exports = { staleCampaigns, remind, start };
