// Zenad AI plans. Paid plans are billed yearly (crypto only) and last 365 days.
// Every limit below is enforced by the API; the feature lists only describe what the code really does.
// engine: which Zenad AI engine writes and optimizes the ads (see src/ai/builtin.js and src/optimizer.js)
//   adsPerPlatform - ad versions written for each platform
//   runsPerDay     - how many times a day the AI reviews results and moves budget to what brings customers
//   minViews       - views an ad needs before the AI acts on it (lower = acts sooner)
//   safeRewrite    - risky wording is replaced by safe wording before you see the ads
const ENGINES = {
  lite: { id: 'lite', name: 'Zenad Lite', level: 1, adsPerPlatform: 1, runsPerDay: 1, minViews: 1500, safeRewrite: false, audienceDepth: 3,
    summary: 'A light engine for trying Zenad AI.' },
  standard: { id: 'standard', name: 'Zenad Standard', level: 2, adsPerPlatform: 2, runsPerDay: 2, minViews: 1000, safeRewrite: false, audienceDepth: 4,
    summary: 'Our normal engine for steady results.' },
  advanced: { id: 'advanced', name: 'Zenad Advanced', level: 3, adsPerPlatform: 3, runsPerDay: 4, minViews: 700, safeRewrite: true, audienceDepth: 6,
    summary: 'Smarter targeting that finds more customers for the same credit.' },
  max: { id: 'max', name: 'Zenad Max', level: 4, adsPerPlatform: 4, runsPerDay: 8, minViews: 400, safeRewrite: true, audienceDepth: 8,
    summary: 'Our most intelligent and fastest engine, with top-priority processing.' },
};

const PLANS = {
  free: {
    id: 'free', name: 'Free', yearlyUsd: 0, monthlyUsd: 0, rank: 0, engine: 'lite',
    liveCampaigns: 3, platformsPerCampaign: 2, apiKeys: 1, imagesPerCampaign: 3, analyticsDays: 30, brandRules: false,
    tagline: 'Try Zenad AI with the Lite engine.',
    features: ['Zenad Lite AI engine', 'AI works on your ads once a day', '1 ad version per platform', '3 running campaigns', 'Up to 2 platforms per campaign', '1 connected store', '30 days of analytics'],
  },
  starter: {
    id: 'starter', name: 'Starter', yearlyUsd: 300, monthlyUsd: 25, rank: 1, engine: 'standard',
    liveCampaigns: 25, platformsPerCampaign: 6, apiKeys: 2, imagesPerCampaign: 8, analyticsDays: 90, brandRules: true,
    tagline: 'The normal engine, on every platform.',
    features: ['Zenad Standard AI engine', 'AI works on your ads 2 times a day', '2 ad versions per platform', '25 running campaigns', 'All 6 platforms', '2 connected stores', '90 days of analytics', 'Brand rules (always / never say)', 'Priority ad review'],
  },
  growth: {
    id: 'growth', name: 'Growth', yearlyUsd: 540, monthlyUsd: 45, rank: 2, popular: true, engine: 'advanced',
    liveCampaigns: 100, platformsPerCampaign: 6, apiKeys: 5, imagesPerCampaign: 12, analyticsDays: 365, brandRules: true,
    tagline: 'Smarter targeting: more customers for less credit.',
    features: ['Zenad Advanced AI engine', 'AI works on your ads 4 times a day', '3 ad versions per platform', 'Deeper audience targeting', 'Acts on results sooner, so less credit is wasted', 'Risky wording rewritten before you see it', '100 running campaigns', '5 connected stores', '1 year of analytics', 'Faster ad review and priority support'],
  },
  scale: {
    id: 'scale', name: 'Scale', yearlyUsd: 900, monthlyUsd: 75, rank: 3, engine: 'max',
    liveCampaigns: Infinity, platformsPerCampaign: 6, apiKeys: 10, imagesPerCampaign: 12, analyticsDays: 365, brandRules: true,
    tagline: 'Our most intelligent, fastest engine.',
    features: ['Zenad Max AI engine, our most intelligent', 'AI works on your ads 8 times a day (every 3 hours)', '4 ad versions per platform', 'Deepest audience targeting', 'Acts on results fastest', 'Top-priority processing, review and support', 'Unlimited running campaigns', '10 connected stores', '1 year of analytics'],
  },
};
const PAID = ['starter', 'growth', 'scale'];

// The plan a user has right now. Expired paid plans fall back to Free.
function planOf(user) {
  const id = user && PAID.includes(user.plan) && user.planExpiresAt && new Date(user.planExpiresAt) > new Date() ? user.plan : 'free';
  return PLANS[id];
}

const engineOf = (user) => ENGINES[planOf(user).engine];

const publicPlan = (p) => ({
  id: p.id, name: p.name, yearlyUsd: p.yearlyUsd, monthlyUsd: p.monthlyUsd, rank: p.rank, popular: !!p.popular, tagline: p.tagline, features: p.features,
  engine: (({ id, name, level, adsPerPlatform, runsPerDay, safeRewrite, summary }) => ({ id, name, level, adsPerPlatform, runsPerDay, safeRewrite, summary }))(ENGINES[p.engine]),
  limits: { liveCampaigns: Number.isFinite(p.liveCampaigns) ? p.liveCampaigns : null, platformsPerCampaign: p.platformsPerCampaign, apiKeys: p.apiKeys, imagesPerCampaign: p.imagesPerCampaign, analyticsDays: p.analyticsDays, brandRules: p.brandRules },
});

const upgradeMsg = (what, plan) => `${what} Your ${plan.name} plan allows this many. Upgrade your plan to do more.`;

module.exports = { PLANS, PAID, ENGINES, planOf, engineOf, publicPlan, upgradeMsg };
