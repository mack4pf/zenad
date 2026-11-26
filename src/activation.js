// Partner campaigns (e.g. from Shoplinea) run automatically once the user has ad credit:
// they wait as "awaiting_credit", then Zenad AI writes the ads and starts the campaign.
const { Campaign, Brand, Ad, AiInternal, Activity, User } = require('./models');
const engine = require('./ai/engine');
const credit = require('./credit');

const neededCents = (c) => Math.round((c.dailyBudget || 0) * 100);

async function writeAds(campaign) {
  if (await Ad.exists({ campaignId: campaign._id })) return;
  const brand = await Brand.findById(campaign.brandId);
  const input = { goal: campaign.goal, dailyBudget: campaign.dailyBudget, platforms: campaign.platforms, style: campaign.style, languages: campaign.languages, products: (campaign.products || []).map((p) => ({ name: p.name, price: p.price, image: p.image })) };
  const generated = await engine.generate({ brand: { name: brand.name, website: brand.website, description: brand.description, country: brand.country, tone: brand.tone, rules: brand.rules }, campaign: input, assets: [], tier: require('./plans').engineOf(await User.findById(campaign.userId)) });
  await Ad.insertMany(generated.ads.map((ad) => { const { _reasons, ...safe } = ad; return { ...safe, userId: campaign.userId, campaignId: campaign._id }; }));
  campaign.audienceSummary = generated.audienceSummary;
  require('./ai/images').later(campaign._id); // preview images by Grok, in the background
  await AiInternal.create({ userId: campaign.userId, campaignId: campaign._id, ...generated.internal, decisions: [{ at: new Date(), type: 'partner_campaign', flags: generated.ads.filter((a) => a._reasons.length).map((a) => a._reasons) }] });
}

// Moves a campaign forward:
//  - no ads yet: needs one day of ad credit, then Zenad AI writes the ads -> 'review' (the user approves them)
//  - approved by the Zenad team: takes the day's budget from ad credit -> 'live' (or 'awaiting_credit')
//  - otherwise the campaign is waiting for the user or the Zenad team: unchanged.
async function activate(campaign) {
  const owner = await User.findById(campaign.userId);
  if (!owner) return campaign.status;
  const hasAds = await Ad.exists({ campaignId: campaign._id });

  if (!hasAds) {
    if ((owner.creditCents || 0) < neededCents(campaign)) {
      if (campaign.status !== 'awaiting_credit') {
        campaign.status = 'awaiting_credit';
        await campaign.save();
        await Activity.create({ userId: campaign.userId, campaignId: campaign._id, message: `Waiting for ad credit. Zenad AI starts writing your ads once you have at least $${campaign.dailyBudget.toFixed(2)} of credit.` });
      }
      return 'awaiting_credit';
    }
    await writeAds(campaign);
    campaign.status = 'review';
    await campaign.save();
    const n = await Ad.countDocuments({ campaignId: campaign._id });
    await Activity.create({ userId: campaign.userId, campaignId: campaign._id, message: `Zenad AI wrote ${n} ads. Preview them and approve the ones you like.` });
    return 'review';
  }

  if (!campaign.adminApprovedAt) return campaign.status;

  // Needs at least one day of budget in ad credit; then the ads run and spend from credit through the day.
  const resumed = (campaign.chargedCents || 0) > 0;
  const fresh = await User.findById(campaign.userId);
  if (!credit.canStart(fresh, campaign)) {
    if (campaign.status !== 'awaiting_credit') {
      campaign.status = 'awaiting_credit'; await campaign.save();
      await Activity.create({ userId: campaign.userId, campaignId: campaign._id, message: `Approved and ready. It starts once you have at least $${campaign.dailyBudget.toFixed(2)} of ad credit.` });
    }
    return 'awaiting_credit';
  }
  campaign.status = 'live';
  if (!campaign.launchedAt) campaign.launchedAt = new Date();
  credit.startClock(campaign);
  await campaign.save();
  await Activity.create({ userId: campaign.userId, campaignId: campaign._id, message: resumed
    ? `Campaign continues. It spends $${campaign.dailyBudget.toFixed(2)} a day from your ad credit.`
    : `Campaign started on ${require('./review').platformNames(campaign.platforms)}. It spends $${campaign.dailyBudget.toFixed(2)} a day from your ad credit, through the day.` });
  await require('./review').sendLiveEmail(campaign).catch((e) => console.error('live email failed:', e.message));
  return 'live';
}

async function activatePending(userId) {
  const list = await Campaign.find({ userId, status: 'awaiting_credit' }).sort({ createdAt: 1 });
  for (const c of list) {
    try { if ((await activate(c)) === 'awaiting_credit') break; } catch (e) { console.error('activation failed:', e.message); }
  }
}

// Ad spend (credit.accrueAll) runs every minute and completes campaigns at the end of their run.
const completeFinished = () => credit.accrueAll();

async function activateAllPending() {
  const users = await Campaign.distinct('userId', { status: 'awaiting_credit' });
  for (const u of users) await activatePending(u);
}

module.exports = { activate, activatePending, activateAllPending, completeFinished };
