// One-off data repairs that are safe to run on every start (they only touch rows that need it).
const { Metric } = require('./models');
const { splitTraffic } = require('./split');

// Traffic used to be split evenly across a campaign's ads, so every ad showed the same numbers
// (the last ad got any remainder). Re-split those days with per-ad weights; totals stay the same.
async function rebalanceEvenSplits() {
  const groups = await Metric.aggregate([
    { $match: { campaignId: { $ne: null } } },
    { $group: { _id: { c: '$campaignId', d: '$date' }, ids: { $push: '$_id' }, n: { $sum: 1 } } },
    { $match: { n: { $gt: 1 } } },
  ]);
  let fixed = 0;
  for (const g of groups) {
    const rows = await Metric.find({ _id: { $in: g.ids } }).sort({ _id: 1 });
    const key = (r) => `${r.impressions || 0}|${r.clicks || 0}|${r.results || 0}`;
    const counts = {};
    rows.forEach((r) => { counts[key(r)] = (counts[key(r)] || 0) + 1; });
    const top = Math.max(...Object.values(counts));
    const hasTraffic = rows.some((r) => (r.impressions || 0) + (r.clicks || 0) + (r.results || 0) > 0);
    // "even split" pattern: all rows identical, or all but one (the remainder)
    if (!hasTraffic || top < rows.length - 1 || top < 2) continue;
    const total = rows.reduce((t, r) => ({ views: t.views + (r.impressions || 0), visits: t.visits + (r.clicks || 0), sales: t.sales + (r.results || 0) }), { views: 0, visits: 0, sales: 0 });
    const parts = splitTraffic(rows.map((r) => ({ _id: r.adId })), total);
    await Promise.all(rows.map((r, i) => Metric.updateOne({ _id: r._id }, { $set: { impressions: parts[i].views, clicks: parts[i].visits, results: parts[i].sales } })));
    fixed += 1;
  }
  if (fixed) console.log(`Re-split traffic across ads for ${fixed} campaign-day(s).`);
  return fixed;
}

module.exports = { rebalanceEvenSplits };
