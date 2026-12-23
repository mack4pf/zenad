// Admin dashboard API. Admins = ADMIN_SEED_EMAIL and the emails in ADMIN_EMAILS (.env).
const express = require('express');
const mongoose = require('mongoose');
const { z } = require('zod');
const { Deposit, User, Campaign, CreditTx, UserWallet, SupportMessage, PaymentSetting, Ad, Brand, CreditTransfer, TrafficRun, Activity, Metric } = require('../models');
const traffic = require('../traffic');
const emailer = require('../email');
const review = require('../review');
const { PLANS, PAID, planOf } = require('../plans');
const { activatePlan } = require('../planBilling');
const { requireAuth } = require('../middleware/auth');
const pay = require('../payments');
const credit = require('../credit');
const serialize = require('../serialize');

const router = express.Router();
router.use(requireAuth, (req, res, next) => (pay.isAdmin(req.user) ? next() : res.status(404).json({ error: 'Not found.' })));

const validId = (v) => mongoose.isValidObjectId(v);
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/* ---------------- overview */
router.get('/overview', async (req, res) => {
  const week = new Date(Date.now() - 7 * 864e5);
  const [users, newUsers, credit, pending, live, unread, reviews, transfers] = await Promise.all([
    User.countDocuments(), User.countDocuments({ createdAt: { $gte: week } }),
    User.aggregate([{ $group: { _id: null, c: { $sum: '$creditCents' } } }]),
    Deposit.countDocuments({ status: 'submitted' }), Campaign.countDocuments({ status: 'live' }),
    SupportMessage.distinct('userId', { from: 'user', readByAdmin: false }),
    Campaign.countDocuments({ status: 'admin_review' }),
    CreditTransfer.countDocuments({ status: 'pending' }),
  ]);
  res.json({ users, newUsers, creditCents: (credit[0] && credit[0].c) || 0, pendingPayments: pending, liveCampaigns: live, unreadChats: unread.length, pendingReviews: reviews, pendingTransfers: transfers, practiceOn: await require('../practice').isOn(), noTraffic: (await require('../noTraffic').staleCampaigns()).length });
});

/* ---------------- users */
router.get('/users', async (req, res) => {
  const q = String(req.query.q || '').trim().slice(0, 100);
  const filter = q ? { $or: [{ email: new RegExp(escapeRe(q), 'i') }, { name: new RegExp(escapeRe(q), 'i') }] } : {};
  const users = await User.find(filter).sort({ createdAt: -1 }).limit(200);
  const counts = await Campaign.aggregate([{ $match: { userId: { $in: users.map((u) => u._id) } } }, { $group: { _id: '$userId', n: { $sum: 1 } } }]);
  const byUser = Object.fromEntries(counts.map((c) => [String(c._id), c.n]));
  res.json({ users: users.map((u) => ({ id: String(u._id), email: u.email, name: u.name || '', creditCents: u.creditCents || 0, plan: planOf(u).name, campaigns: byUser[String(u._id)] || 0, createdAt: u.createdAt, isAdmin: pay.isAdmin(u) })) });
});

async function userDetail(id) {
  const u = await User.findById(id);
  if (!u) return null;
  const cfg = await pay.settings();
  const [wallets, deposits, txs, campaigns] = await Promise.all([
    UserWallet.find({ userId: u._id }), Deposit.find({ userId: u._id }).sort({ createdAt: -1 }).limit(20),
    CreditTx.find({ userId: u._id }).sort({ createdAt: -1 }).limit(30), Campaign.find({ userId: u._id }).sort({ createdAt: -1 }).limit(50),
  ]);
  const w = Object.fromEntries(wallets.map((x) => [x.method, x]));
  const addresses = [];
  for (const m of pay.METHODS) {
    const c = cfg[m.id];
    const current = await pay.addressFor(u._id, m, cfg).catch(() => null);
    addresses.push({ method: m.id, coin: m.coin, network: m.network, logo: m.logo, enabled: c.enabled, mode: c.mode, address: current, override: !!(w[m.id] && w[m.id].override) });
  }
  return {
    user: { id: String(u._id), email: u.email, name: u.name || '', creditCents: u.creditCents || 0, createdAt: u.createdAt, isAdmin: pay.isAdmin(u), plan: planOf(u).id, planExpiresAt: planOf(u).id === 'free' ? null : u.planExpiresAt },
    addresses,
    deposits: deposits.map((d) => serialize.deposit(d, pay.byId(d.method))),
    transactions: txs.map(serialize.creditTx),
    campaigns: campaigns.map((c) => ({ id: String(c._id), goal: c.goal, status: c.status, dailyBudget: c.dailyBudget, platforms: c.platforms, createdAt: c.createdAt })),
  };
}

router.get('/users/:id', async (req, res) => {
  if (!validId(req.params.id)) return res.status(404).json({ error: 'Not found.' });
  const d = await userDetail(req.params.id);
  if (!d) return res.status(404).json({ error: 'Not found.' });
  res.json(d);
});

// Add (positive) or remove (negative) ad credit.
router.post('/users/:id/balance', async (req, res) => {
  if (!validId(req.params.id)) return res.status(404).json({ error: 'Not found.' });
  const p = z.object({ amountUsd: z.number().refine((v) => v !== 0 && Math.abs(v) <= pay.MAX_USD), note: z.string().trim().max(200).optional() }).safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: 'Enter an amount to add (for example 50) or remove (for example -20).' });
  const u = await User.findById(req.params.id);
  if (!u) return res.status(404).json({ error: 'Not found.' });
  const cents = Math.round(p.data.amountUsd * 100);
  if ((u.creditCents || 0) + cents < 0) return res.status(400).json({ error: `This user only has ${((u.creditCents || 0) / 100).toFixed(2)} USD of credit.` });
  await credit.addCredit(u._id, cents, cents > 0 ? 'adjustment' : 'adjustment', { note: p.data.note || (cents > 0 ? 'Credit added by Zenad support' : 'Credit removed by Zenad support') });
  res.json(await userDetail(u._id));
});

// Set this user's deposit address for a coin (or clear it to go back to automatic).
router.put('/users/:id/wallets/:method', async (req, res) => {
  if (!validId(req.params.id)) return res.status(404).json({ error: 'Not found.' });
  const m = pay.byId(req.params.method);
  if (!m) return res.status(404).json({ error: 'Unknown coin.' });
  const address = String((req.body && req.body.address) || '').trim();
  if (address.length > 200) return res.status(400).json({ error: 'That address is too long.' });
  if (!address) {
    await UserWallet.deleteOne({ userId: req.params.id, method: m.id, override: true });
  } else {
    const other = await UserWallet.findOne({ method: m.id, address, userId: { $ne: req.params.id } });
    if (other) return res.status(409).json({ error: 'That address is already linked to another user.' });
    await UserWallet.findOneAndUpdate({ userId: req.params.id, method: m.id }, { $set: { address, override: true } }, { upsert: true });
  }
  res.json(await userDetail(req.params.id));
});

/* ---------------- support inbox */
router.get('/support', async (req, res) => {
  const threads = await SupportMessage.aggregate([
    { $sort: { createdAt: -1 } },
    { $group: { _id: '$userId', last: { $first: '$$ROOT' }, unread: { $sum: { $cond: [{ $and: [{ $eq: ['$from', 'user'] }, { $eq: ['$readByAdmin', false] }] }, 1, 0] } } } },
    { $sort: { 'last.createdAt': -1 } }, { $limit: 200 },
  ]);
  const users = await User.find({ _id: { $in: threads.map((t) => t._id) } });
  const email = Object.fromEntries(users.map((u) => [String(u._id), u]));
  // Priority support: unread chats from paid plans come first.
  const rows = threads.map((t) => {
    const u = email[String(t._id)];
    const plan = planOf(u);
    return { userId: String(t._id), email: u ? u.email : 'deleted user', name: u ? u.name || '' : '', plan: plan.name, rank: plan.rank, lastText: t.last.text, lastFrom: t.last.from, lastAt: t.last.createdAt, unread: t.unread };
  }).sort((a, b) => (b.unread > 0) - (a.unread > 0) || (b.unread > 0 ? b.rank - a.rank : 0) || new Date(b.lastAt) - new Date(a.lastAt));
  res.json({ threads: rows });
});

router.get('/support/:userId', async (req, res) => {
  if (!validId(req.params.userId)) return res.status(404).json({ error: 'Not found.' });
  const u = await User.findById(req.params.userId);
  if (!u) return res.status(404).json({ error: 'Not found.' });
  const list = await SupportMessage.find({ userId: u._id }).sort({ createdAt: -1 }).limit(300);
  await SupportMessage.updateMany({ userId: u._id, from: 'user', readByAdmin: false }, { $set: { readByAdmin: true } });
  res.json({ user: { id: String(u._id), email: u.email, name: u.name || '', creditCents: u.creditCents || 0 }, messages: list.reverse().map((m) => ({ id: String(m._id), from: m.from, text: m.text, at: m.createdAt })) });
});

router.post('/support/:userId', async (req, res) => {
  if (!validId(req.params.userId)) return res.status(404).json({ error: 'Not found.' });
  const p = z.object({ text: z.string().trim().min(1).max(2000) }).safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: 'Type a reply first.' });
  if (!(await User.exists({ _id: req.params.userId }))) return res.status(404).json({ error: 'Not found.' });
  const m = await SupportMessage.create({ userId: req.params.userId, from: 'admin', text: p.data.text, readByAdmin: true });
  res.status(201).json({ message: { id: String(m._id), from: m.from, text: m.text, at: m.createdAt } });
});

/* ---------------- payment settings */
router.get('/payment-settings', async (req, res) => {
  const cfg = await pay.settings();
  res.json({ methods: pay.METHODS.map((m) => ({ ...pay.publicMethod(m), ...cfg[m.id] })) });
});

router.put('/payment-settings/:method', async (req, res) => {
  const m = pay.byId(req.params.method);
  if (!m) return res.status(404).json({ error: 'Unknown coin.' });
  const p = z.object({
    enabled: z.boolean(), mode: z.enum(['shared', 'pool']),
    addresses: z.array(z.string().trim().max(200)).max(1000),
  }).safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: 'Check the settings and try again.' });
  const addresses = [...new Set(p.data.addresses.filter(Boolean))];
  if (p.data.enabled && !addresses.length) return res.status(400).json({ error: 'Add at least one address before turning this coin on.' });
  await PaymentSetting.findOneAndUpdate({ method: m.id }, { $set: { enabled: p.data.enabled, mode: p.data.mode, addresses } }, { upsert: true });
  const cfg = await pay.settings();
  res.json({ method: { ...pay.publicMethod(m), ...cfg[m.id] } });
});

/* ---------------- payments to confirm */
router.get('/deposits', async (req, res) => {
  const status = ['submitted', 'awaiting_payment', 'confirmed', 'rejected'].includes(req.query.status) ? req.query.status : 'submitted';
  const list = await Deposit.find({ status }).sort({ submittedAt: -1, createdAt: -1 }).limit(100);
  const users = await User.find({ _id: { $in: list.map((d) => d.userId) } });
  const email = Object.fromEntries(users.map((u) => [String(u._id), u.email]));
  res.json({ deposits: list.map((d) => ({ ...serialize.deposit(d, pay.byId(d.method)), userId: String(d.userId), userEmail: email[String(d.userId)] || '' })) });
});

router.post('/deposits/:id/approve', async (req, res) => {
  if (!validId(req.params.id)) return res.status(404).json({ error: 'Not found.' });
  const p = z.object({ creditUsd: z.number().min(0.01).max(pay.MAX_USD).optional() }).safeParse(req.body || {});
  if (!p.success) return res.status(400).json({ error: 'Enter a valid amount to credit.' });
  const d = await Deposit.findOneAndUpdate({ _id: req.params.id, status: 'submitted' }, { $set: { status: 'confirmed', reviewedAt: new Date() } }, { new: true });
  if (!d) return res.status(409).json({ error: 'This payment is not waiting for confirmation.' });
  if (d.purpose === 'plan' && PAID.includes(d.plan)) {
    await activatePlan(d.userId, d.plan, { via: `${d.coin} (${d.network})` });
    return res.json({ ok: true, plan: d.plan });
  }
  const cents = p.data.creditUsd != null ? Math.round(p.data.creditUsd * 100) : d.amountCents;
  d.creditedCents = cents; await d.save();
  await credit.addCredit(d.userId, cents, 'deposit', { ref: d.reference, note: `Crypto payment ${d.reference} (${d.coin}, ${d.network})` });
  res.json({ ok: true });
});

router.post('/deposits/:id/reject', async (req, res) => {
  if (!validId(req.params.id)) return res.status(404).json({ error: 'Not found.' });
  const reason = String((req.body && req.body.reason) || 'Payment not found on the blockchain.').slice(0, 200);
  const d = await Deposit.findOneAndUpdate({ _id: req.params.id, status: 'submitted' }, { $set: { status: 'rejected', rejectReason: reason, reviewedAt: new Date() } }, { new: true });
  if (!d) return res.status(409).json({ error: 'This payment is not waiting for confirmation.' });
  res.json({ ok: true });
});

/* ---------------- ad credit moved from stores (e.g. Shoplinea) */
router.get('/transfers', async (req, res) => {
  const status = ['pending', 'approved', 'rejected'].includes(req.query.status) ? req.query.status : 'pending';
  const list = await CreditTransfer.find({ status }).sort({ createdAt: status === 'pending' ? 1 : -1 }).limit(200);
  const users = await User.find({ _id: { $in: list.map((t) => t.userId) } });
  const u = Object.fromEntries(users.map((x) => [String(x._id), x]));
  res.json({ transfers: list.map((t) => ({ id: String(t._id), userId: String(t.userId), email: u[String(t.userId)] ? u[String(t.userId)].email : '', partner: t.partner, storeName: t.storeName || '',
    partnerRef: t.partnerRef, amountCents: t.amountCents, status: t.status, reason: t.reason || null, createdAt: t.createdAt, decidedAt: t.decidedAt || null })) });
});

router.post('/transfers/:id/approve', async (req, res) => {
  if (!validId(req.params.id)) return res.status(404).json({ error: 'Not found.' });
  const t = await CreditTransfer.findOneAndUpdate({ _id: req.params.id, status: 'pending' }, { $set: { status: 'approved', decidedAt: new Date() } }, { new: true });
  if (!t) return res.status(409).json({ error: 'This transfer was already handled.' });
  const user = await credit.addCredit(t.userId, t.amountCents, 'deposit', { ref: String(t._id), note: `Ad credit moved from ${t.partner}` });
  emailer.send({ to: user.email, subject: `$${(t.amountCents / 100).toFixed(2)} of ad credit added from ${t.partner}`,
    title: 'Your ad credit has arrived', intro: `The $${(t.amountCents / 100).toFixed(2)} you moved from ${t.partner} is now in your Zenad ad credit. Campaigns waiting for credit start automatically.`,
    rows: [['Added', `$${(t.amountCents / 100).toFixed(2)}`], ['New balance', `$${(user.creditCents / 100).toFixed(2)}`]], button: { label: 'Open Zenad AI', url: `${emailer.APP()}/#/billing` } }).catch(() => {});
  res.json({ ok: true });
});

router.post('/transfers/:id/reject', async (req, res) => {
  if (!validId(req.params.id)) return res.status(404).json({ error: 'Not found.' });
  const reason = String((req.body && req.body.reason) || '').trim().slice(0, 300) || 'Could not be confirmed.';
  const t = await CreditTransfer.findOneAndUpdate({ _id: req.params.id, status: 'pending' }, { $set: { status: 'rejected', reason, decidedAt: new Date() } }, { new: true });
  if (!t) return res.status(409).json({ error: 'This transfer was already handled.' });
  res.json({ ok: true });
});

/* ---------------- traffic (views, visits, sales added by the Zenad team) */
const runOut = (r) => ({ id: String(r._id), campaignId: String(r.campaignId), kind: r.kind, everyMinutes: r.everyMinutes || null,
  views: r.views, visits: r.visits, sales: r.sales, startedAt: r.startedAt, endsAt: r.endsAt || null, nextAt: r.nextAt || null,
  ticks: r.ticks, totals: r.totals, status: r.status });

// Campaigns to pick from (search by user email or brand), with each account's test flag.
router.use('/practice', require('../practice').admin); // practice mode, see src/practice.js

// Sends a test email to the signed-in admin through Resend, to check the email setup.
router.post('/email-test', async (req, res) => {
  const r = await require('../email').send({ to: req.user.email, subject: 'Zenad AI test email',
    title: 'Your email setup works', intro: 'This is a test from the Zenad AI admin. Approval, live-campaign, payment and reminder emails will arrive like this.',
    rows: [['Sent from', process.env.EMAIL_FROM || 'Zenad AI <support@zenadai.online>'], ['Sent to', req.user.email]] });
  if (r.skipped) return res.status(400).json({ error: 'RESEND_API_KEY is not set in the .env (restart Zenad after adding it).' });
  if (!r.ok) return res.status(502).json({ error: `Resend refused the email: ${String(r.error || r.status || 'unknown error').slice(0, 250)}` });
  res.json({ ok: true, to: req.user.email });
});

router.get('/traffic', async (req, res) => {
  const q = String(req.query.q || '').trim().slice(0, 100);
  let userFilter = {};
  if (q) {
    const rx = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    const [users, brands] = await Promise.all([User.find({ email: rx }).limit(50), Brand.find({ name: rx }).limit(50)]);
    userFilter = { $or: [{ userId: { $in: users.map((u) => u._id) } }, { brandId: { $in: brands.map((b) => b._id) } }] };
  }
  // Live campaigns only: those are the ones traffic can go to.
  const campaigns = await Campaign.find({ ...userFilter, status: 'live' }).sort({ launchedAt: -1 }).limit(300);
  const sums = await Metric.aggregate([
    { $match: { campaignId: { $in: campaigns.map((c) => c._id) } } },
    { $group: { _id: '$campaignId', views: { $sum: '$impressions' }, visits: { $sum: '$clicks' }, sales: { $sum: '$results' } } },
  ]);
  const tot = Object.fromEntries(sums.map((x) => [String(x._id), x]));
  const [users, brands, runs] = await Promise.all([
    User.find({ _id: { $in: campaigns.map((c) => c.userId) } }),
    Brand.find({ _id: { $in: campaigns.map((c) => c.brandId) } }),
    TrafficRun.find({}).sort({ createdAt: -1 }).limit(40),
  ]);
  const u = Object.fromEntries(users.map((x) => [String(x._id), x]));
  const b = Object.fromEntries(brands.map((x) => [String(x._id), x]));
  const names = Object.fromEntries(campaigns.map((c) => [String(c._id), b[String(c.brandId)] ? b[String(c.brandId)].name : 'Campaign']));
  const stale = Object.fromEntries((await require('../noTraffic').staleCampaigns()).map((x) => [x.id, x]));
  res.json({
    noTraffic: Object.values(stale),
    campaigns: campaigns.map((c) => ({ id: String(c._id), name: names[String(c._id)], status: c.status, noTrafficHours: stale[String(c._id)] ? stale[String(c._id)].hours : null, platforms: c.platforms, partnerName: c.partnerName || null,
      userId: String(c.userId), email: u[String(c.userId)] ? u[String(c.userId)].email : '',
      dailyBudget: c.dailyBudget, launchedAt: c.launchedAt || null,
      totals: { views: (tot[String(c._id)] || {}).views || 0, visits: (tot[String(c._id)] || {}).visits || 0, sales: (tot[String(c._id)] || {}).sales || 0 },
      countries: [...new Set([...(c.partnerCountries || []), ...(c.zenadCountries || []), b[String(c.brandId)]?.country].filter(Boolean))],
      state: b[String(c.brandId)]?.state || '', city: b[String(c.brandId)]?.city || '' })),
    runs: runs.map((r) => ({ ...runOut(r), campaignName: names[String(r.campaignId)] || null })),
  });
});

const count = z.number().int().min(0).max(10000000);
// Traffic goes only to live campaigns: those are the ones whose daily budget is being taken from ad credit.
const LIVE_ONLY = 'Traffic can only be added to a live campaign. A campaign is live once its ads are approved and its daily budget is being taken from ad credit.';
// Record delivered numbers on a campaign (any account), for today or a past day.
router.post('/traffic/record', async (req, res) => {
  const p = z.object({ campaignId: z.string(), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), views: count, visits: count, sales: count,
    countries: z.array(z.string().trim().min(2).max(60)).max(20).optional(),
    states: z.array(z.string().trim().min(2).max(80)).max(20).optional(),
    cities: z.array(z.string().trim().min(2).max(80)).max(20).optional() }).safeParse(req.body || {});
  if (!p.success || !validId(p.data.campaignId)) return res.status(400).json({ error: 'Enter whole numbers for views, visits and sales.' });
  const { views, visits, sales } = p.data;
  if (visits > views || sales > visits) return res.status(400).json({ error: 'Visits cannot be more than views, and sales cannot be more than visits.' });
  if (!views && !visits && !sales) return res.status(400).json({ error: 'Enter at least one number.' });
  const day = p.data.date ? new Date(p.data.date + 'T00:00:00Z') : traffic.startOfUtcDay();
  if (day > new Date()) return res.status(400).json({ error: 'The date cannot be in the future.' });
  const c = await Campaign.findById(p.data.campaignId);
  if (!c) return res.status(404).json({ error: 'Campaign not found.' });
  if (c.status !== 'live') return res.status(409).json({ error: LIVE_ONLY });
  try { await traffic.addToCampaign(c, { views, visits, sales }, day); } catch (e) { return res.status(409).json({ error: e.message }); }
  const spendCents = await credit.accrue(c);
  if (p.data.countries && p.data.countries.length) await Campaign.updateOne({ _id: c._id }, { $addToSet: { zenadCountries: { $each: p.data.countries } } });
  if (p.data.states && p.data.states.length) await Campaign.updateOne({ _id: c._id }, { $addToSet: { zenadStates: { $each: p.data.states } } });
  if (p.data.cities && p.data.cities.length) await Campaign.updateOne({ _id: c._id }, { $addToSet: { zenadCities: { $each: p.data.cities } } });
  // Practice mode on: these sales also go to the store's Orders page as practice orders (labelled Practice).
  const practiceMode = require('../practice');
  if (sales > 0 && await practiceMode.isOn()) await practiceMode.queue(c, sales, p.data.countries || [], p.data.states || [], p.data.cities || [], req.user.email);
  const r = await TrafficRun.create({ campaignId: c._id, userId: c.userId, kind: 'manual', views: { min: views, max: views }, visits: { min: visits, max: visits }, sales: { min: sales, max: sales },
    ticks: 1, totals: { views, visits, sales }, status: 'done', endsAt: new Date(), createdBy: req.user.email });
  await Activity.create({ userId: c.userId, campaignId: c._id, message: `Zenad recorded ${views.toLocaleString()} views, ${visits.toLocaleString()} visits and ${sales.toLocaleString()} sales for ${day.toISOString().slice(0, 10)}.` });
  res.json({ run: runOut(r), spendCents });
});

// Start an automation: every N minutes for H hours, add a random amount within each range.
// Only on test accounts (see PUT /users/:id/test).
const rangeIn = z.object({ min: count, max: count }).refine((r) => r.max >= r.min, 'max must be at least min');
// Automations are switched off for now.
const AUTOMATIONS_ON = false;
router.post('/traffic/runs', async (req, res) => {
  if (!AUTOMATIONS_ON) return res.status(403).json({ error: 'Automations are switched off.' });
  const p = z.object({ campaignId: z.string(), everyMinutes: z.number().int().min(1).max(1440), hours: z.number().min(0.1).max(720),
    views: rangeIn, visits: rangeIn, sales: rangeIn }).safeParse(req.body || {});
  if (!p.success || !validId(p.data.campaignId)) return res.status(400).json({ error: 'Check the numbers: each range needs a min and a max (max at least min).' });
  const c = await Campaign.findById(p.data.campaignId);
  if (!c) return res.status(404).json({ error: 'Campaign not found.' });
  if (c.status !== 'live') return res.status(409).json({ error: LIVE_ONLY });
  const owner = await User.findById(c.userId);
  if (!owner || !owner.isTest) return res.status(403).json({ error: 'Automations only run on test accounts. Mark this account as a test account on its user page first.' });
  if (!(await Ad.exists({ campaignId: c._id }))) return res.status(409).json({ error: 'This campaign has no ads yet.' });
  const now = new Date();
  const r = await TrafficRun.create({ campaignId: c._id, userId: c.userId, kind: 'auto', everyMinutes: p.data.everyMinutes,
    views: p.data.views, visits: p.data.visits, sales: p.data.sales,
    startedAt: now, nextAt: now, endsAt: new Date(now.getTime() + p.data.hours * 3600e3), createdBy: req.user.email });
  await traffic.tick(r); // first step right away
  res.status(201).json({ run: runOut(r) });
});

router.post('/traffic/runs/:id/stop', async (req, res) => {
  if (!validId(req.params.id)) return res.status(404).json({ error: 'Not found.' });
  const r = await TrafficRun.findOneAndUpdate({ _id: req.params.id, status: 'running' }, { $set: { status: 'stopped' } }, { new: true });
  if (!r) return res.status(409).json({ error: 'This automation is not running.' });
  res.json({ run: runOut(r) });
});

// Mark or unmark a test account.
router.put('/users/:id/test', async (req, res) => {
  if (!AUTOMATIONS_ON) return res.status(404).json({ error: 'Not found.' });
  if (!validId(req.params.id)) return res.status(404).json({ error: 'Not found.' });
  const isTest = !!(req.body && req.body.isTest);
  await User.updateOne({ _id: req.params.id }, { $set: { isTest } });
  if (!isTest) await TrafficRun.updateMany({ userId: req.params.id, status: 'running' }, { $set: { status: 'stopped' } });
  res.json(await userDetail(req.params.id));
});

/* ---------------- plans */
// Give a user a plan (e.g. paid outside the app) or move them back to Free.
router.put('/users/:id/plan', async (req, res) => {
  if (!validId(req.params.id)) return res.status(404).json({ error: 'Not found.' });
  const p = z.object({ plan: z.enum(['free', ...PAID]) }).safeParse(req.body || {});
  if (!p.success) return res.status(400).json({ error: 'Choose a plan.' });
  if (p.data.plan === 'free') {
    await User.updateOne({ _id: req.params.id }, { $set: { plan: 'free', planExpiresAt: null } });
  } else {
    await activatePlan(req.params.id, p.data.plan, { via: 'Set by the Zenad team' });
  }
  res.json(await userDetail(req.params.id));
});

/* ---------------- ad reviews (final check before ads run) */
// Paid plans come first (Scale, Growth, Starter, Free), then the oldest request.
router.get('/reviews', async (req, res) => {
  const list = await Campaign.find({ status: 'admin_review' }).sort({ submittedAt: 1 }).limit(200);
  const users = await User.find({ _id: { $in: list.map((c) => c.userId) } });
  const brands = await Brand.find({ _id: { $in: list.map((c) => c.brandId) } });
  const u = Object.fromEntries(users.map((x) => [String(x._id), x]));
  const b = Object.fromEntries(brands.map((x) => [String(x._id), x]));
  const rows = list.map((c) => {
    const owner = u[String(c.userId)];
    const plan = planOf(owner);
    return { id: String(c._id), brandName: b[String(c.brandId)] ? b[String(c.brandId)].name : 'Campaign', website: b[String(c.brandId)] ? b[String(c.brandId)].website : '',
      userEmail: owner ? owner.email : '', plan: plan.name, rank: plan.rank, platforms: c.platforms, dailyBudget: c.dailyBudget, durationDays: c.durationDays || null,
      partnerName: c.partnerName || null, submittedAt: c.submittedAt, creditCents: owner ? owner.creditCents || 0 : 0 };
  }).sort((x, y) => y.rank - x.rank || new Date(x.submittedAt) - new Date(y.submittedAt));
  res.json({ reviews: rows });
});

router.get('/reviews/:id', async (req, res) => {
  if (!validId(req.params.id)) return res.status(404).json({ error: 'Not found.' });
  const c = await Campaign.findById(req.params.id);
  if (!c) return res.status(404).json({ error: 'Not found.' });
  const [brand, ads, owner] = await Promise.all([Brand.findById(c.brandId), Ad.find({ campaignId: c._id }), User.findById(c.userId)]);
  res.json({ campaign: serialize.campaign(c, brand), brand: brand ? { name: brand.name, website: brand.website || '', description: brand.description || '' } : null,
    owner: owner ? { email: owner.email, plan: planOf(owner).name, creditCents: owner.creditCents || 0 } : null, ads: ads.map(serialize.ad) });
});

router.post('/reviews/:id/approve', async (req, res) => {
  if (!validId(req.params.id)) return res.status(404).json({ error: 'Not found.' });
  const c = await Campaign.findById(req.params.id);
  if (!c) return res.status(404).json({ error: 'Not found.' });
  try { res.json({ status: await review.adminApprove(c) }); }
  catch (e) { if (e instanceof review.ReviewError) return res.status(e.status).json({ error: e.message }); throw e; }
});

router.post('/reviews/:id/reject', async (req, res) => {
  if (!validId(req.params.id)) return res.status(404).json({ error: 'Not found.' });
  const note = String((req.body && req.body.note) || '').trim().slice(0, 300);
  if (note.length < 5) return res.status(400).json({ error: 'Tell the user what to change.' });
  const c = await Campaign.findById(req.params.id);
  if (!c) return res.status(404).json({ error: 'Not found.' });
  try { await review.adminReject(c, note); res.json({ ok: true }); }
  catch (e) { if (e instanceof review.ReviewError) return res.status(e.status).json({ error: e.message }); throw e; }
});

module.exports = router;
