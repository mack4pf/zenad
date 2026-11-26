const express = require('express');
const mongoose = require('mongoose');
const { Campaign, Ad, Metric, Brand, PartnerConnection, CreditTx } = require('../models');
const { planOf } = require('../plans');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();
router.use(requireAuth);

const dayStart = (d) => { const x = new Date(d); x.setUTCHours(0, 0, 0, 0); return x; };
const sums = { spend: { $sum: '$spend' }, impressions: { $sum: '$impressions' }, clicks: { $sum: '$clicks' }, results: { $sum: '$results' } };
const round = (n) => +Number(n || 0).toFixed(2);
const fine = (n) => +Number(n || 0).toFixed(6); // small costs (e.g. per view) keep their precision
function kpis(t = {}) {
  const spend = round(t.spend), impressions = t.impressions || 0, clicks = t.clicks || 0, results = t.results || 0;
  return {
    spend, impressions, clicks, results,
    ctr: impressions ? +(clicks / impressions * 100).toFixed(2) : 0,
    // null when nothing was spent yet, so the app shows "No spend yet" instead of $0
    cpc: clicks && spend > 0 ? fine(spend / clicks) : null,
    cpm: impressions && spend > 0 ? fine(spend / impressions * 1000) : null,
    costPerResult: results && spend > 0 ? fine(spend / results) : null,
  };
}

// GET /api/analytics?days=7|14|30|90&campaignId=<id>
router.get('/', async (req, res) => {
  const userId = req.user._id;
  const maxDays = planOf(req.user).analyticsDays;
  const asked = [7, 14, 30, 90, 180, 365].includes(Number(req.query.days)) ? Number(req.query.days) : 30;
  const days = Math.min(asked, maxDays);
  const match = { userId };
  if (req.query.campaignId) {
    if (!mongoose.isValidObjectId(req.query.campaignId)) return res.status(404).json({ error: 'Not found.' });
    match.campaignId = new mongoose.Types.ObjectId(req.query.campaignId);
  }
  const end = dayStart(new Date());
  const from = new Date(end - (days - 1) * 864e5);
  const prevFrom = new Date(from - days * 864e5);

  const [cur, prev, daily, byPlatform, byAd, campaigns] = await Promise.all([
    Metric.aggregate([{ $match: { ...match, date: { $gte: from } } }, { $group: { _id: null, ...sums } }]),
    Metric.aggregate([{ $match: { ...match, date: { $gte: prevFrom, $lt: from } } }, { $group: { _id: null, ...sums } }]),
    Metric.aggregate([{ $match: { ...match, date: { $gte: from } } }, { $group: { _id: '$date', ...sums } }]),
    Metric.aggregate([{ $match: { ...match, date: { $gte: from } } }, { $group: { _id: '$platform', ...sums } }, { $sort: { spend: -1 } }]),
    Metric.aggregate([{ $match: { ...match, date: { $gte: from } } }, { $group: { _id: '$adId', ...sums } }, { $sort: { results: -1, clicks: -1 } }, { $limit: 8 }]),
    Campaign.find({ userId }).sort({ createdAt: -1 }).limit(100),
  ]);
  const stores = await PartnerConnection.find({ userId }).sort({ lastSeenAt: -1 }).limit(20);

  // Ad spend = what was actually taken from ad credit for these campaigns (the credit ledger),
  // so it always matches the user's balance. Split across a campaign's ads like the budget is.
  const scope = match.campaignId ? campaigns.filter((c) => String(c._id) === String(match.campaignId)) : campaigns;
  const ledger = await CreditTx.find({ userId, type: 'spend', ref: { $in: scope.map((c) => String(c._id)) }, $or: [{ day: { $gte: prevFrom } }, { day: null, createdAt: { $gte: prevFrom } }] });
  const spendDay = {}, spendCampaign = {};
  let spendCur = 0, spendPrev = 0;
  for (const t of ledger) {
    const usd = -t.amountCents / 100;
    if ((t.day || t.createdAt) >= from) {
      spendCur += usd;
      const k = dayStart(t.day || t.createdAt).toISOString().slice(0, 10);
      spendDay[k] = (spendDay[k] || 0) + usd;
      spendCampaign[t.ref] = (spendCampaign[t.ref] || 0) + usd;
    } else spendPrev += usd;
  }
  const spentIds = Object.keys(spendCampaign);
  // Each campaign's spend is shared across its ads by the traffic each ad got (views, then visits),
  // so every ad shows a real cost. With no traffic yet it is shared evenly across the approved ads.
  const [campaignAds, adTraffic] = spentIds.length ? await Promise.all([
    Ad.find({ campaignId: { $in: spentIds } }),
    Metric.aggregate([{ $match: { campaignId: { $in: spentIds.map((id) => new mongoose.Types.ObjectId(id)) }, date: { $gte: from } } }, { $group: { _id: '$adId', impressions: { $sum: '$impressions' }, clicks: { $sum: '$clicks' } } }]),
  ]) : [[], []];
  const traf = Object.fromEntries(adTraffic.map((x) => [String(x._id), x]));
  const adShare = {}; // adId -> spend
  const platformSpend = {};
  for (const id of spentIds) {
    const list = campaignAds.filter((a) => String(a.campaignId) === id);
    const weightOf = (a) => { const t = traf[String(a._id)] || {}; return (t.impressions || 0) + 10 * (t.clicks || 0); };
    let use = list.filter((a) => weightOf(a) > 0);
    const even = !use.length;
    if (even) use = list.filter((a) => a.status === 'approved').length ? list.filter((a) => a.status === 'approved') : list;
    const total = even ? use.length : use.reduce((n, a) => n + weightOf(a), 0);
    for (const a of use) {
      const part = spendCampaign[id] * (even ? 1 / total : weightOf(a) / total);
      adShare[String(a._id)] = (adShare[String(a._id)] || 0) + part;
      platformSpend[a.platform] = (platformSpend[a.platform] || 0) + part;
    }
  }
  if (cur[0]) cur[0].spend = spendCur; else if (spendCur) cur.push({ spend: spendCur });
  if (prev[0]) prev[0].spend = spendPrev; else if (spendPrev) prev.push({ spend: spendPrev });
  byPlatform.forEach((pl) => { pl.spend = platformSpend[pl._id] || 0; });
  for (const [pl, v] of Object.entries(platformSpend)) if (!byPlatform.some((x) => x._id === pl)) byPlatform.push({ _id: pl, spend: v, impressions: 0, clicks: 0, results: 0 });
  byPlatform.sort((a, b) => b.spend - a.spend);
  byAd.forEach((a) => { a.spend = adShare[String(a._id)] || 0; });

  // Always return the complete requested time window, including empty days.
  const byDate = Object.fromEntries(daily.map((d) => [dayStart(d._id).toISOString().slice(0, 10), d]));
  const series = [];
  for (let t = from.getTime(); t <= end.getTime(); t += 864e5) {
    const key = new Date(t).toISOString().slice(0, 10);
    const d = byDate[key] || {};
    series.push({ date: key, spend: round(spendDay[key] || 0), impressions: d.impressions || 0, clicks: d.clicks || 0, results: d.results || 0 });
  }

  const ads = await Ad.find({ _id: { $in: byAd.map((a) => a._id) }, userId });
  const adMap = Object.fromEntries(ads.map((a) => [String(a._id), a]));
  const brands = await Brand.find({ _id: { $in: campaigns.map((c) => c.brandId) } });
  const brandName = Object.fromEntries(brands.map((b) => [String(b._id), b.name]));

  res.json({
    days,
    totals: kpis(cur[0]),
    previous: kpis(prev[0]),
    series,
    byPlatform: byPlatform.filter((p) => p._id).map((p) => ({ platform: p._id, ...kpis(p) })),
    topAds: byAd.filter((a) => adMap[String(a._id)]).map((a) => {
      const ad = adMap[String(a._id)];
      return { id: String(ad._id), campaignId: String(ad.campaignId), hook: ad.hook, platform: ad.platform, imageUrl: ad.imageId ? `/api/assets/${ad.imageId}/file` : null, status: ad.status, ...kpis(a) };
    }),
    campaigns: campaigns.map((c) => ({ id: String(c._id), name: brandName[String(c.brandId)] || 'Campaign', status: c.status })),
    maxDays,
    // Traffic reported by connected stores (e.g. Shoplinea): sales by buyer country and where each campaign's traffic comes from.
    stores: stores.map((st) => ({
      partner: st.partner, storeName: st.storeName || '', storeUrl: st.storeUrl || '', syncedAt: st.trafficSyncedAt || null,
      salesByCountry: Object.entries(st.salesByCountry || {}).map(([country, sales]) => ({ country, sales: Number(sales) || 0 })).sort((a, b) => b.sales - a.sales),
    })),
    trafficCountries: [...campaigns.reduce((m, c) => { [...new Set([...(c.partnerCountries || []), ...(c.zenadCountries || [])])].forEach((k) => m.set(k, (m.get(k) || 0) + 1)); return m; }, new Map())]
      .map(([country, campaigns]) => ({ country, campaigns })).sort((a, b) => b.campaigns - a.campaigns),
    trafficStates: [...new Set(campaigns.flatMap((c) => c.zenadStates || []))],
    trafficCities: [...new Set(campaigns.flatMap((c) => c.zenadCities || []))],
  });
});

module.exports = router;
