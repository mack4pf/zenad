// Public API for partner platforms. Authenticate with a user's API key:
//   Authorization: Bearer zk_live_...
const express = require('express');
const rateLimit = require('express-rate-limit');
const mongoose = require('mongoose');
const { z } = require('zod');
const { ApiKey, User, Campaign, Brand, Ad, AiInternal, Activity, Metric, PartnerConnection, CreditTransfer } = require('../models');
const { hashKey, looksLikeKey } = require('../apikeys');
const { PLATFORMS } = require('../platforms');
const engine = require('../ai/engine');
const serialize = require('../serialize');
const { activate } = require('../activation');
const review = require('../review');
const { planOf } = require('../plans');
const credit = require('../credit');

const router = express.Router();

async function requireApiKey(req, res, next) {
  const header = req.get('Authorization') || '';
  const key = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!looksLikeKey(key)) return res.status(401).json({ error: 'Missing or invalid API key.' });
  const doc = await ApiKey.findOne({ hash: hashKey(key), revokedAt: null });
  if (!doc) return res.status(401).json({ error: 'Missing or invalid API key.' });
  req.apiKey = doc;
  req.owner = await User.findById(doc.userId);
  if (!req.owner) return res.status(401).json({ error: 'Missing or invalid API key.' });
  ApiKey.updateOne({ _id: doc._id }, { $set: { lastUsedAt: new Date() } }).catch(() => {});
  next();
}

router.use(rateLimit({ windowMs: 60 * 1000, limit: 120, keyGenerator: (req) => (req.get('Authorization') || req.ip).slice(0, 80) }));
router.use(requireApiKey);

// Verify a key. Partners only get data about the key itself: its name, the ad credit
// balance it can spend, and the store connected through it. No email, name or other personal data.
const appUrl = (req) => (process.env.APP_URL || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');
router.get('/me', async (req, res) => {
  const partner = await PartnerConnection.findOne({ apiKeyId: req.apiKey._id }).sort({ lastSeenAt: -1 });
  res.json({
    ok: true,
    key: { name: req.apiKey.name, preview: req.apiKey.prefix + '…' },
    credit: { balanceCents: req.owner.creditCents || 0, currency: 'USD' },
    plan: { id: planOf(req.owner).id, name: planOf(req.owner).name },
    buyCreditUrl: appUrl(req) + '/#/billing',
    connectedStore: partner ? {
      partner: partner.partner,
      storeName: partner.storeName || '',
      storeUrl: partner.storeUrl || '',
      campaignCount: partner.campaignCount,
      lastSeenAt: partner.lastSeenAt,
    } : null,
  });
});

// List the account's campaigns (read-only).
const partnerCampaign = (c, brand) => ({
  id: String(c._id), brand: brand ? brand.name : '', destinationUrl: brand ? brand.website || '' : '', goal: c.goal, dailyBudget: c.dailyBudget, durationDays: c.durationDays || null,
  platforms: c.platforms, status: c.status, createdAt: c.createdAt, launchedAt: c.launchedAt || null, endsAt: c.endsAt || null,
  targetType: c.targetType || 'store', targetProducts: c.targetProducts || [],
  spendCents: c.chargedCents || 0, billedDays: c.billedDays || 0,
  submittedAt: c.submittedAt || null, approvedAt: c.adminApprovedAt || null, reviewNote: c.reviewNote || null,
});

// List the account's campaigns with status and spend (spend = budget taken from ad credit).
router.get('/campaigns', async (req, res) => {
  const list = await Campaign.find({ userId: req.owner._id }).sort({ createdAt: -1 }).limit(200);
  const brands = await Brand.find({ _id: { $in: list.map((c) => c.brandId) } });
  const byId = Object.fromEntries(brands.map((b) => [String(b._id), b]));
  res.json({ campaigns: list.map((c) => partnerCampaign(c, byId[String(c.brandId)])) });
});

const PartnerCampaign = z.object({
  brand: z.object({
    name: z.string().min(1).max(120),
    website: z.string().url().max(300),
    description: z.string().max(2000).optional(),
    country: z.string().max(80).optional(),
    state: z.string().max(80).optional(),
    city: z.string().max(80).optional(),
    tone: z.string().max(60).optional(),
  }),
  goal: z.enum(['sales', 'leads', 'installs', 'traffic', 'awareness']),
  dailyBudget: z.number().min(1).max(100000),
  platforms: z.array(z.enum(PLATFORMS)).min(1).max(PLATFORMS.length),
  style: z.enum(['realistic', 'demo', 'ugc', 'carousel']).default('realistic'),
  languages: z.array(z.string().max(20)).max(5).default(['English']),
  partner: z.string().min(1).max(60).optional(),
  storeName: z.string().min(1).max(120).optional(),
  targetType: z.enum(['store', 'products']).default('store'),
  targetProducts: z.array(z.string().trim().min(1).max(200)).max(30).default([]),
  durationDays: z.number().int().min(1).max(365).nullable().optional(), // null/absent = until paused
  // The store's products to feature (name, price, photo link). Each ad shows one of them.
  products: z.array(z.object({ name: z.string().trim().min(1).max(200), price: z.number().finite().min(0).max(1000000).optional(), image: z.string().url().max(1000).regex(/^https:\/\//).optional().or(z.literal('')) })).max(30).default([]),
});

const metricNumber = z.number().finite().min(0).max(1000000000).default(0);
const PartnerMetrics = z.object({
  date: z.string().date().optional(),
  impressions: metricNumber,
  clicks: metricNumber,
  results: metricNumber,
  spend: metricNumber,
});

const startOfUtcDay = (date) => {
  const value = date ? new Date(`${date}T00:00:00.000Z`) : new Date();
  value.setUTCHours(0, 0, 0, 0);
  return value;
};

async function ownedCampaign(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) {
    res.status(404).json({ error: 'Campaign not found.' });
    return null;
  }
  const campaign = await Campaign.findOne({ _id: req.params.id, userId: req.owner._id });
  if (!campaign) {
    res.status(404).json({ error: 'Campaign not found.' });
    return null;
  }
  return campaign;
}

// Create a Zenad campaign from a connected partner such as Shoplinea.
// The API key authenticates the owner; it is never stored on the campaign.
router.post('/campaigns', async (req, res) => {
  const parsed = PartnerCampaign.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Please check the campaign details and try again.' });

  const input = parsed.data;
  const userId = req.owner._id;
  const plan = planOf(req.owner);
  if (input.platforms.length > plan.platformsPerCampaign) {
    return res.status(403).json({ error: `Your Zenad ${plan.name} plan allows up to ${plan.platformsPerCampaign} platforms per campaign. Pick fewer platforms or upgrade your plan in Zenad.`, upgrade: true });
  }
  const brand = await Brand.create({ userId, ...input.brand });
  const campaign = await Campaign.create({
    userId,
    brandId: brand._id,
    goal: input.goal,
    dailyBudget: input.dailyBudget,
    products: input.products.map((p) => ({ name: p.name, price: p.price || 0, image: p.image || '' })),
    targetType: input.targetType,
    targetProducts: input.targetProducts,
    platforms: input.platforms,
    style: input.style,
    languages: input.languages,
    source: input.partner ? 'partner' : 'app',
    partnerName: input.partner,
    durationDays: input.durationDays || null,
    status: 'awaiting_credit',
  });
  if (campaign.durationDays) {
    const neededCents = credit.dailyCentsOf(campaign) * campaign.durationDays;
    const owner = await credit.reserveCampaignBudget(campaign, neededCents);
    if (!owner) {
      await Promise.all([Campaign.deleteOne({ _id: campaign._id }), Brand.deleteOne({ _id: brand._id })]);
      return res.status(402).json({
        error: `Add $${(neededCents / 100).toFixed(2)} of ad credit to cover this campaign's full budget.`,
        neededCents,
        balanceCents: req.owner.creditCents || 0,
      });
    }
  }

  // Finite-duration budgets are already charged; until-paused campaigns need one day of credit to start.
  try {
    // Remember which storefront this key is connected to, so Zenad can show it on the API keys page.
    if (input.partner) {
      await PartnerConnection.findOneAndUpdate(
        { apiKeyId: req.apiKey._id, partner: input.partner },
        {
          $set: {
            userId,
            storeName: input.storeName || brand.name,
            storeUrl: brand.website,
            lastSeenAt: new Date(),
          },
          $inc: { campaignCount: 1 },
        },
        { upsert: true, new: true },
      );
    }

    const status = await activate(campaign);
    const fresh = await Campaign.findById(campaign._id);
    const ads = await Ad.find({ campaignId: campaign._id });
    const owner = await User.findById(userId);
    return res.status(201).json({
      campaign: serialize.campaign(fresh, brand),
      ads: ads.map(serialize.ad),
      credit: { balanceCents: owner.creditCents || 0, neededCents: campaign.durationDays
        ? credit.dailyCentsOf(campaign) * campaign.durationDays
        : Math.round(input.dailyBudget * 100) },
      buyCreditUrl: appUrl(req) + '/#/billing',
      message: status === 'review' ? 'Zenad AI wrote your ads. Preview them and approve the ones you like.'
        : status === 'awaiting_credit' ? 'Campaign saved. Zenad AI starts writing the ads once there is enough ad credit.'
          : 'Campaign saved.',
    });
  } catch (error) {
    await credit.refundCampaignBudget(campaign);
    await Promise.all([
      Ad.deleteMany({ campaignId: campaign._id }),
      AiInternal.deleteMany({ campaignId: campaign._id }),
      Activity.deleteMany({ campaignId: campaign._id }),
      Campaign.deleteOne({ _id: campaign._id }),
      Brand.deleteOne({ _id: brand._id }),
    ]);
    console.error('partner campaign failed:', error.message);
    return res.status(502).json({ error: 'Zenad could not create the campaign right now.' });
  }
});

router.get('/campaigns/:id', async (req, res) => {
  const campaign = await ownedCampaign(req, res);
  if (!campaign) return;
  const [brand, ads, totals] = await Promise.all([
    Brand.findById(campaign.brandId),
    Ad.find({ campaignId: campaign._id }),
    Metric.aggregate([{ $match: { campaignId: campaign._id } }, { $group: { _id: null, impressions: { $sum: '$impressions' }, clicks: { $sum: '$clicks' }, results: { $sum: '$results' }, spend: { $sum: '$spend' } } }]),
  ]);
  res.json({ campaign: { ...serialize.campaign(campaign, brand), ...partnerCampaign(campaign, brand) }, ads: ads.map(serialize.ad), metrics: totals[0] || { impressions: 0, clicks: 0, results: 0, spend: 0 } });
});

// Partners can report admin-verified delivery numbers (added on top). Spend is not taken from here:
// spend is the budget Zenad takes from ad credit each day.
// Partners can report admin-verified delivery numbers. Data is distributed across the
// campaign's ads so Zenad's analytics uses the same impressions/clicks/results totals.
router.post('/campaigns/:id/metrics', async (req, res) => {
  const campaign = await ownedCampaign(req, res);
  if (!campaign) return;
  const parsed = PartnerMetrics.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid performance metrics.' });
  const ads = await Ad.find({ campaignId: campaign._id });
  if (!ads.length) return res.status(409).json({ error: 'Campaign has no ads to receive metrics.' });

  const metrics = parsed.data;
  const day = startOfUtcDay(metrics.date);
  const parts = require('../split').splitTraffic(ads, { views: metrics.impressions, visits: metrics.clicks, sales: metrics.results });
  // Keep the connected storefront fresh: metrics arriving proves the link is active.
  await PartnerConnection.updateOne(
    { apiKeyId: req.apiKey._id },
    { $set: { userId: req.owner._id, lastSeenAt: new Date() } },
  );
  await Promise.all(ads.map((ad, index) => Metric.findOneAndUpdate(
    { adId: ad._id, date: day },
    {
      $set: { userId: req.owner._id, campaignId: campaign._id, adId: ad._id, date: day, platform: ad.platform, simulated: false },
      $inc: {
        impressions: parts[index].views,
        clicks: parts[index].visits,
        results: parts[index].sales,
      },
    },
    { upsert: true, new: true },
  )));
  // Keep the running totals in step so the traffic snapshot (/traffic) never counts these twice.
  await Campaign.updateOne({ _id: campaign._id }, { $inc: { 'partnerTotals.views': metrics.impressions, 'partnerTotals.visits': metrics.clicks, 'partnerTotals.sales': metrics.results }, $set: { lastTrafficAt: new Date() } });
  const partnerConn = await PartnerConnection.findOne({ apiKeyId: req.apiKey._id });
  await Activity.create({ userId: req.owner._id, campaignId: campaign._id, message: `${partnerConn ? partnerConn.partner : 'Partner'} synced performance data.` });
  res.json({ ok: true });
});

// ---- Ad approval from the partner (e.g. preview + approve inside Shoplinea) ----
const reviewErr = (res, e) => { if (e instanceof review.ReviewError) return res.status(e.status).json({ error: e.message, upgrade: e.status === 403 }); throw e; };

router.post('/campaigns/:id/ads/:adId/review', async (req, res) => {
  const campaign = await ownedCampaign(req, res); if (!campaign) return;
  const d = z.object({ decision: z.enum(['approve', 'reject']) }).safeParse(req.body);
  if (!d.success || !mongoose.isValidObjectId(req.params.adId)) return res.status(400).json({ error: 'Invalid request.' });
  try { res.json({ ad: serialize.ad(await review.decideAd(campaign, req.params.adId, d.data.decision)) }); } catch (e) { reviewErr(res, e); }
});

// Approve every ad and send them for the Zenad team's final review in one step.
router.post('/campaigns/:id/approve-all', async (req, res) => {
  const campaign = await ownedCampaign(req, res); if (!campaign) return;
  try {
    if (campaign.adminApprovedAt) throw new review.ReviewError(409, 'These ads were already approved.');
    await review.approveAll(campaign);
    const approved = await review.submit(campaign, req.owner);
    res.json({ status: campaign.status, approved });
  } catch (e) { reviewErr(res, e); }
});

// Send the ads the user approved one by one.
router.post('/campaigns/:id/submit', async (req, res) => {
  const campaign = await ownedCampaign(req, res); if (!campaign) return;
  try { const approved = await review.submit(campaign, req.owner); res.json({ status: campaign.status, approved }); } catch (e) { reviewErr(res, e); }
});

// ---- Store traffic from the partner ----
// The partner sends running totals per campaign (views, visits, sales) and the countries the traffic
// comes from. Zenad records only what is new since the last sync, so sending the same totals twice
// changes nothing. The reply carries status and spend so the partner can show Zenad's numbers.
const count = z.number().finite().min(0).max(1e10);
const TrafficSync = z.object({
  campaigns: z.array(z.object({
    id: z.string(),
    views: count.default(0), visits: count.default(0), sales: count.default(0),
    countries: z.array(z.string().trim().min(1).max(60)).max(30).default([]),
  })).max(200).default([]),
  salesByCountry: z.record(z.string().max(60), count).optional(),
  practiceDelivered: z.array(z.string().max(40)).max(50).default([]),
});

router.post('/traffic', async (req, res) => {
  const p = TrafficSync.safeParse(req.body || {});
  if (!p.success) return res.status(400).json({ error: 'Invalid traffic data.' });
  const owner = req.owner;
  const ids = p.data.campaigns.map((c) => c.id).filter((id) => mongoose.isValidObjectId(id));
  const owned = await Campaign.find({ _id: { $in: ids }, userId: owner._id });
  const byId = new Map(owned.map((c) => [String(c._id), c]));
  const day = startOfUtcDay();

  for (const row of p.data.campaigns) {
    const c = byId.get(row.id);
    if (!c) continue;
    const prev = c.partnerTotals || {};
    const add = {
      views: Math.max(0, Math.round(row.views) - (prev.views || 0)),
      visits: Math.max(0, Math.round(row.visits) - (prev.visits || 0)),
      sales: Math.max(0, Math.round(row.sales) - (prev.sales || 0)),
    };
    if (row.countries.length) c.partnerCountries = [...new Set(row.countries)].slice(0, 30);
    if (add.views || add.visits || add.sales) {
      const ads = await Ad.find({ campaignId: c._id, status: 'approved' });
      const targets = ads.length ? ads : await Ad.find({ campaignId: c._id });
      if (targets.length) {
        const parts = require('../split').splitTraffic(targets, add);
        await Promise.all(targets.map((ad, i) => Metric.findOneAndUpdate(
          { adId: ad._id, date: day },
          { $set: { userId: owner._id, campaignId: c._id, platform: ad.platform }, $inc: { impressions: parts[i].views, clicks: parts[i].visits, results: parts[i].sales } },
          { upsert: true },
        )));
        c.partnerTotals = { views: (prev.views || 0) + add.views, visits: (prev.visits || 0) + add.visits, sales: (prev.sales || 0) + add.sales };
        const dk = day.toISOString().slice(0, 10);
        const pd = c.partnerToday && c.partnerToday.day === dk ? c.partnerToday : { views: 0, visits: 0, sales: 0 };
        c.lastTrafficAt = new Date();
        c.partnerToday = { day: dk, views: (pd.views || 0) + add.views, visits: (pd.visits || 0) + add.visits, sales: (pd.sales || 0) + add.sales };
      }
    }
    await c.save();
  }

  const conn = await PartnerConnection.findOne({ apiKeyId: req.apiKey._id }).sort({ lastSeenAt: -1 });
  if (conn) {
    if (p.data.salesByCountry) conn.salesByCountry = Object.fromEntries(Object.entries(p.data.salesByCountry).slice(0, 60).map(([k, v]) => [k, Math.round(v)]));
    conn.trafficSyncedAt = new Date();
    conn.lastSeenAt = new Date();
    conn.markModified('salesByCountry');
    await conn.save();
  }

  const all = await Campaign.find({ userId: owner._id }).sort({ createdAt: -1 }).limit(200);
  const fresh = await User.findById(owner._id);
  // Full totals Zenad holds for each campaign (store traffic + traffic recorded in Zenad),
  // so the store can show traffic and sales that were added on the Zenad side.
  const sums = await Metric.aggregate([
    { $match: { campaignId: { $in: all.map((c) => c._id) } } },
    { $group: { _id: '$campaignId', views: { $sum: '$impressions' }, visits: { $sum: '$clicks' }, sales: { $sum: '$results' } } },
  ]);
  const tot = Object.fromEntries(sums.map((x) => [String(x._id), x]));
  // Today's (UTC) traffic Zenad holds, so the store can show today's numbers too.
  const todaySums = await Metric.aggregate([
    { $match: { campaignId: { $in: all.map((c) => c._id) }, date: day } },
    { $group: { _id: '$campaignId', views: { $sum: '$impressions' }, visits: { $sum: '$clicks' }, sales: { $sum: '$results' } } },
  ]);
  const todayTot = Object.fromEntries(todaySums.map((x) => [String(x._id), x]));
  const dayKey = day.toISOString().slice(0, 10);
  const practice = await require('../practice').forPartner(owner._id, p.data.practiceDelivered);
  const brandById = Object.fromEntries((await Brand.find({ _id: { $in: all.map((c) => c.brandId) } })).map((b) => [String(b._id), b]));
  res.json({ ok: true, practice, credit: { balanceCents: fresh.creditCents || 0 }, campaigns: all.map((c) => {
    const t = tot[String(c._id)] || {};
    // Traffic that came from Zenad itself (admin panel, older records included) = everything Zenad
    // holds minus what the store sent. The store adds this to what it shows.
    const pt = c.partnerTotals || {};
    const zenadAdded = { views: Math.max(0, (t.views || 0) - (pt.views || 0)), visits: Math.max(0, (t.visits || 0) - (pt.visits || 0)), sales: Math.max(0, (t.sales || 0) - (pt.sales || 0)) };
    const td = todayTot[String(c._id)] || {};
    const ptd = c.partnerToday && c.partnerToday.day === dayKey ? c.partnerToday : {};
    const zenadToday = { day: dayKey, views: Math.max(0, (td.views || 0) - (ptd.views || 0)), visits: Math.max(0, (td.visits || 0) - (ptd.visits || 0)), sales: Math.max(0, (td.sales || 0) - (ptd.sales || 0)) };
    return { ...partnerCampaign(c, brandById[String(c.brandId)]), zenadToday, totals: { views: t.views || 0, visits: t.visits || 0, sales: t.sales || 0 }, zenadAdded, zenadCountries: c.zenadCountries || [] };
  }) });
});

// ---- Move ad credit from the store into Zenad ----
// The store (e.g. Shoplinea) has already taken the amount off the seller's store balance.
// Zenad records it as pending; the Zenad team checks and approves it, then it is added to ad credit.
router.post('/credit-transfers', async (req, res) => {
  const p = z.object({ amountUsd: z.number().finite().min(1).max(100000), partnerRef: z.string().trim().min(4).max(80) }).safeParse(req.body || {});
  if (!p.success) return res.status(400).json({ error: 'Enter an amount between $1 and $100,000.' });
  const conn = await PartnerConnection.findOne({ apiKeyId: req.apiKey._id }).sort({ lastSeenAt: -1 });
  try {
    const t = await CreditTransfer.create({
      userId: req.owner._id, apiKeyId: req.apiKey._id, partner: (conn && conn.partner) || 'Store', storeName: conn ? conn.storeName : undefined,
      partnerRef: p.data.partnerRef, amountCents: Math.round(p.data.amountUsd * 100),
    });
    res.status(201).json({ transfer: { id: String(t._id), amountCents: t.amountCents, status: t.status, partnerRef: t.partnerRef } });
  } catch (e) {
    if (e && e.code === 11000) return res.status(409).json({ error: 'This transfer was already sent.' });
    throw e;
  }
});

router.get('/credit-transfers', async (req, res) => {
  const list = await CreditTransfer.find({ userId: req.owner._id, apiKeyId: req.apiKey._id }).sort({ createdAt: -1 }).limit(50);
  res.json({ transfers: list.map((t) => ({ id: String(t._id), partnerRef: t.partnerRef, amountCents: t.amountCents, status: t.status, reason: t.reason || null, createdAt: t.createdAt })) });
});

router.get('/analytics', async (req, res) => {
  const days = [7, 14, 30, 90].includes(Number(req.query.days)) ? Number(req.query.days) : 30;
  const until = startOfUtcDay();
  const from = new Date(until.getTime() - (days - 1) * 86400000);
  const match = { userId: req.owner._id, date: { $gte: from } };
  if (req.query.campaignId) {
    if (!mongoose.isValidObjectId(req.query.campaignId)) return res.status(404).json({ error: 'Campaign not found.' });
    match.campaignId = new mongoose.Types.ObjectId(req.query.campaignId);
  }
  const [totals] = await Metric.aggregate([{ $match: match }, { $group: { _id: null, impressions: { $sum: '$impressions' }, clicks: { $sum: '$clicks' }, results: { $sum: '$results' }, spend: { $sum: '$spend' } } }]);
  const current = totals || { impressions: 0, clicks: 0, results: 0, spend: 0 };
  res.json({
    days,
    totals: {
      ...current,
      ctr: current.impressions ? Number(((current.clicks / current.impressions) * 100).toFixed(2)) : 0,
      costPerResult: current.results ? Number((current.spend / current.results).toFixed(2)) : null,
    },
  });
});

router.use((req, res) => res.status(404).json({ error: 'Not found.' }));

module.exports = router;
module.exports.requireApiKey = requireApiKey;
