// The ONLY shapes the API returns. Whitelisted fields mean internal AI data can never leak,
// even if a model or a query accidentally adds extra fields.
const id = (d) => String(d._id);

const user = (u) => {
  const p = require('./plans').planOf(u);
  return { id: id(u), email: u.email, name: u.name || '', plan: p.id, planName: p.name, planExpiresAt: p.id === 'free' ? null : u.planExpiresAt, limits: require('./plans').publicPlan(p).limits, engineName: require('./plans').publicPlan(p).engine.name, creditCents: u.creditCents || 0 };
};

const ad = (a) => ({
  id: id(a), platform: a.platform, hook: a.hook, script: a.script, captions: a.captions,
  cta: a.cta, storyboard: (a.storyboard || []).map((s) => ({ scene: s.scene, visual: s.visual, voiceover: s.voiceover })),
  videoUrl: a.videoUrl, imageUrl: a.aiImage ? `/api/ad-images/${a.aiImage}` : /^https:\/\//.test(a.productImage || '') ? a.productImage : a.imageId ? `/api/assets/${a.imageId}/file` : null, aiImage: !!a.aiImage, productName: a.productName || null,
  status: a.status, flagNote: a.flagNote || null,
});

const campaign = (c, brand) => ({
  id: id(c), brandName: brand ? brand.name : '', goal: c.goal, dailyBudget: c.dailyBudget,
  platforms: c.platforms, style: c.style, status: c.status, audienceSummary: c.audienceSummary || '',
  createdAt: c.createdAt, launchedAt: c.launchedAt || null, durationDays: c.durationDays || null, endsAt: c.endsAt || null, source: c.source || 'app', partnerName: c.partnerName || null,
  submittedAt: c.submittedAt || null, adminApprovedAt: c.adminApprovedAt || null, reviewNote: c.reviewNote || null,
  billedDays: c.billedDays || 0, spendCents: c.chargedCents || 0, partnerCountries: c.partnerCountries || [],
  aiRuns: c.aiRuns || 0, lastOptimizedAt: c.lastOptimizedAt || null,
});

const activity = (a) => ({ message: a.message, at: a.createdAt });

module.exports = { user, ad, campaign, activity };

const apiKey = (k) => ({ id: id(k), name: k.name, preview: k.prefix + '••••••••••••', createdAt: k.createdAt, lastUsedAt: k.lastUsedAt || null });
const asset = (a) => ({ id: id(a), kind: a.kind, name: a.name || '', url: `/api/assets/${id(a)}/file`, size: a.size, createdAt: a.createdAt });

module.exports.apiKey = apiKey;
module.exports.asset = asset;

const deposit = (d, method) => ({
  id: id(d), reference: d.reference, amountCents: d.amountCents, creditedCents: d.creditedCents || 0,
  method: d.method, coin: d.coin, network: d.network, address: d.address, txHash: d.txHash,
  explorerUrl: d.txHash && method ? method.explorer + d.txHash : null, stable: method ? method.stable : true,
  purpose: d.purpose || 'credit', plan: d.plan || null,
  status: d.status, rejectReason: d.rejectReason || null, expiresAt: d.expiresAt, createdAt: d.createdAt, submittedAt: d.submittedAt || null,
});
const creditTx = (t) => ({ id: id(t), type: t.type, amountCents: t.amountCents, balanceAfterCents: t.balanceAfterCents, note: t.note || '', at: t.createdAt });
module.exports.deposit = deposit;
module.exports.creditTx = creditTx;
