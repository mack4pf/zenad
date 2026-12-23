const express = require('express');
const rateLimit = require('express-rate-limit');
const mongoose = require('mongoose');
const { z } = require('zod');
const { Brand, Campaign, Ad, AiInternal, Activity, Metric, Asset, User } = require('../models');
const { PLATFORMS } = require('../platforms');
const { config } = require('../config');
const { requireAuth } = require('../middleware/auth');
const engine = require('../ai/engine');
const serialize = require('../serialize');

const credit = require('../credit');
const review = require('../review');
const { planOf, upgradeMsg } = require('../plans');
const router = express.Router();
router.use(requireAuth);

// Generation is the costly step: cap it per user.
const generateLimit = rateLimit({
  windowMs: 60 * 60 * 1000, limit: 10,
  keyGenerator: (req) => String(req.user._id),
  message: { error: 'Hourly limit reached. Please try again later.' },
});

const NewCampaign = z.object({
  brand: z.object({
    name: z.string().min(1).max(120),
    website: z.string().max(300).optional(),
    description: z.string().max(2000).optional(),
    country: z.string().max(80).optional(),
    tone: z.string().max(60).optional(),
    rules: z.array(z.string().max(200)).max(10).optional(),
  }),
  goal: z.enum(['sales', 'leads', 'installs', 'traffic', 'awareness']),
  dailyBudget: z.number().min(1).max(100000),
  platforms: z.array(z.enum(PLATFORMS)).min(1).max(PLATFORMS.length),
  style: z.enum(['realistic', 'demo', 'ugc', 'carousel']).default('realistic'),
  languages: z.array(z.string().max(20)).max(5).default(['English']),
  assetIds: z.array(z.string()).max(12).default([]),
  durationDays: z.number().int().min(1).max(365).nullable().optional(),
});

const validId = (v) => mongoose.isValidObjectId(v);

async function owned(req, res) {
  if (!validId(req.params.id)) { res.status(404).json({ error: 'Not found.' }); return null; }
  const c = await Campaign.findOne({ _id: req.params.id, userId: req.user._id });
  if (!c) { res.status(404).json({ error: 'Not found.' }); return null; }
  return c;
}

router.post('/', generateLimit, async (req, res) => {
  const p = NewCampaign.safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: 'Please check the form and try again.' });
  const input = p.data;
  const userId = req.user._id;
  const plan = planOf(req.user);
  if (input.platforms.length > plan.platformsPerCampaign) return res.status(403).json({ error: upgradeMsg(`This campaign uses ${input.platforms.length} platforms.`, plan).replace('this many', `up to ${plan.platformsPerCampaign}`), upgrade: true });
  if (input.assetIds.length > plan.imagesPerCampaign) return res.status(403).json({ error: `Your ${plan.name} plan allows ${plan.imagesPerCampaign} images per campaign. Remove some images or upgrade your plan.`, upgrade: true });
  if (input.brand.rules && input.brand.rules.length && !plan.brandRules) input.brand.rules = []; // brand rules are a paid feature

  const assets = await Asset.find({ userId, _id: { $in: input.assetIds.filter(validId) } });
  const brand = await Brand.create({ userId, ...input.brand });
  const campaign = await Campaign.create({
    userId, brandId: brand._id, goal: input.goal, dailyBudget: input.dailyBudget,
    platforms: input.platforms, style: input.style, languages: input.languages, assetIds: assets.map((a) => a._id), durationDays: input.durationDays || null,
  });
  if (campaign.durationDays) {
    const neededCents = credit.dailyCentsOf(campaign) * campaign.durationDays;
    const owner = await credit.reserveCampaignBudget(campaign, neededCents);
    if (!owner) {
      await Promise.all([Campaign.deleteOne({ _id: campaign._id }), Brand.deleteOne({ _id: brand._id })]);
      return res.status(402).json({ error: `Add $${(neededCents / 100).toFixed(2)} of ad credit to cover this campaign's full budget.`, neededCents });
    }
  }

  try {
    const result = await engine.generate({ brand: input.brand, campaign: input, assets: assets.map((a) => ({ kind: a.kind, name: a.name })), tier: require('../plans').engineOf(req.user) });

    // Each ad is built around one of the user's images: product and lifestyle shots first, then the logo.
    const visuals = [...assets.filter((a) => a.kind !== 'logo'), ...assets.filter((a) => a.kind === 'logo')];
    const ads = await Ad.insertMany(result.ads.map((a, i) => {
      const { _reasons, ...safe } = a;
      return { ...safe, userId, campaignId: campaign._id, imageId: visuals.length ? visuals[i % visuals.length]._id : null };
    }));
    campaign.audienceSummary = result.audienceSummary;
    await campaign.save();

    await AiInternal.create({
      userId, campaignId: campaign._id, ...result.internal,
      decisions: [{ at: new Date(), type: 'policy', flags: result.ads.filter((a) => a._reasons.length).map((a) => a._reasons) }],
    });
    await Activity.create({ userId, campaignId: campaign._id, message: `Created ${ads.length} ads for review.` });
    require('../ai/images').later(campaign._id); // preview images by Grok, in the background

    return res.status(201).json({ campaign: serialize.campaign(campaign, brand), ads: ads.map(serialize.ad) });
  } catch (err) {
    console.error('campaign creation failed:', err.message);
    await credit.refundCampaignBudget(campaign);
    await Promise.all([
      Ad.deleteMany({ campaignId: campaign._id }),
      AiInternal.deleteMany({ campaignId: campaign._id }),
      Activity.deleteMany({ campaignId: campaign._id }),
    ]);
    await Campaign.deleteOne({ _id: campaign._id });
    await Brand.deleteOne({ _id: brand._id });
    return res.status(502).json({ error: 'We could not create your ads right now. Please try again.' });
  }
});

router.get('/', async (req, res) => {
  const list = await Campaign.find({ userId: req.user._id }).sort({ createdAt: -1 }).limit(100);
  const brands = await Brand.find({ _id: { $in: list.map((c) => c.brandId) } });
  const byId = Object.fromEntries(brands.map((b) => [String(b._id), b]));
  res.json({ campaigns: list.map((c) => serialize.campaign(c, byId[String(c.brandId)])) });
});

router.get('/:id', async (req, res) => {
  const c = await owned(req, res); if (!c) return;
  const [brand, ads, activity, metrics, assets] = await Promise.all([
    Brand.findById(c.brandId),
    Ad.find({ campaignId: c._id }),
    Activity.find({ campaignId: c._id }).sort({ createdAt: -1 }).limit(30),
    Metric.aggregate([
      { $match: { campaignId: c._id } },
      { $group: { _id: null, spend: { $sum: '$spend' }, impressions: { $sum: '$impressions' }, clicks: { $sum: '$clicks' }, results: { $sum: '$results' } } },
    ]),
    Asset.find({ _id: { $in: c.assetIds || [] }, userId: req.user._id }),
  ]);
  const m = metrics[0] || { spend: 0, impressions: 0, clicks: 0, results: 0 };
  m.spend = (c.chargedCents || 0) / 100; // spend = what was taken from ad credit
  res.json({
    campaign: serialize.campaign(c, brand),
    ads: ads.map(serialize.ad),
    activity: activity.map(serialize.activity),
    assets: assets.map(serialize.asset),
    metrics: { spend: m.spend, impressions: m.impressions, clicks: m.clicks, results: m.results,
      costPerResult: m.spend > 0 && m.results > 0 ? +(m.spend / m.results).toFixed(2) : null },
  });
});

router.post('/:id/ads/:adId/review', async (req, res) => {
  const c = await owned(req, res); if (!c) return;
  const d = z.object({ decision: z.enum(['approve', 'reject']) }).safeParse(req.body);
  if (!d.success || !validId(req.params.adId)) return res.status(400).json({ error: 'Invalid request.' });
  try { res.json({ ad: serialize.ad(await review.decideAd(c, req.params.adId, d.data.decision)) }); }
  catch (e) { if (e instanceof review.ReviewError) return res.status(e.status).json({ error: e.message }); throw e; }
});

router.post('/:id/ads/approve-all', async (req, res) => {
  const c = await owned(req, res); if (!c) return;
  if (c.adminApprovedAt) return res.status(409).json({ error: 'These ads were already approved by Zenad AI.' });
  await review.approveAll(c);
  res.json({ ok: true });
});

// Before the Zenad team approved the ads: sends the approved ads for final review.
// After approval: resumes a paused campaign (takes the day's budget from ad credit if it is not paid yet).
router.post('/:id/launch', async (req, res) => {
  const c = await owned(req, res); if (!c) return;
  if (c.status === 'completed') return res.status(409).json({ error: 'This campaign has finished. Create a new one to run again.' });
  if (!c.adminApprovedAt && !(await Ad.countDocuments({ campaignId: c._id, status: 'approved' }))) return res.status(409).json({ error: 'Approve at least one ad first.' });
  const owner = await User.findById(req.user._id);
  const neededCents = c.durationDays
    ? credit.reservationNeededOf(c)
    : Math.round(c.dailyBudget * 100);
  const funded = c.durationDays
    ? await credit.ensureCampaignBudget(c)
    : credit.canStart(owner, c);
  if (!funded) {
    return res.status(402).json({ error: `You need at least $${(neededCents / 100).toFixed(2)} of ad credit to cover this campaign.`, neededCents, balanceCents: owner.creditCents || 0 });
  }
  try {
    if (!c.adminApprovedAt) {
      await review.submit(c, owner);
      return res.json({ status: c.status });
    }
    if (c.status !== 'paused') return res.status(409).json({ error: 'This campaign is not paused.' });
    const status = await require('../activation').activate(c);
    res.json({ status });
  } catch (e) {
    if (e instanceof review.ReviewError) return res.status(e.status).json({ error: e.message, upgrade: e.status === 403 });
    throw e;
  }
});

router.post('/:id/pause', async (req, res) => {
  const c = await owned(req, res); if (!c) return;
  if (c.status !== 'live') return res.status(409).json({ error: 'Only a running campaign can be paused.' });
  await credit.stopClock(c); // spend up to now, then nothing while paused
  if (c.status !== 'live') return res.json({ status: c.status }); // credit ran out or the run ended just now
  c.status = 'paused';
  await c.save();
  await Activity.create({ userId: req.user._id, campaignId: c._id, message: 'Campaign paused.' });
  res.json({ status: c.status });
});

module.exports = router;
