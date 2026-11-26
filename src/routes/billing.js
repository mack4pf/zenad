const crypto = require('crypto');
const express = require('express');
const mongoose = require('mongoose');
const rateLimit = require('express-rate-limit');
const { z } = require('zod');
const { Deposit, CreditTx, User } = require('../models');
const { requireAuth } = require('../middleware/auth');
const pay = require('../payments');
const serialize = require('../serialize');
const { PLANS, PAID, planOf, publicPlan } = require('../plans');
const { activatePlan } = require('../planBilling');
const credit = require('../credit');

const router = express.Router();
router.use(requireAuth);

const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const newReference = () => 'ZN-' + [...crypto.randomBytes(6)].map((b) => ALPHA[b % ALPHA.length]).join('');

async function expireOld(userId) {
  await Deposit.updateMany({ userId, status: 'awaiting_payment', expiresAt: { $lt: new Date() } }, { $set: { status: 'expired' } });
}

router.get('/', async (req, res) => {
  await expireOld(req.user._id);
  const [user, deposits, txs] = await Promise.all([
    User.findById(req.user._id),
    Deposit.find({ userId: req.user._id }).sort({ createdAt: -1 }).limit(25),
    CreditTx.find({ userId: req.user._id }).sort({ createdAt: -1 }).limit(40),
  ]);
  const wallets = await pay.assignAll(req.user._id);
  res.json({
    balanceCents: user.creditCents || 0,
    minUsd: pay.MIN_USD,
    // Coins whose real wallet address has not been added yet are shown as "being set up", without an address.
    methods: (await pay.available()).filter((m) => wallets[m.id]).map((m) => ({ ...pay.publicMethod(m), address: pay.isTest(wallets[m.id]) && process.env.NODE_ENV !== 'test' ? null : wallets[m.id], settingUp: pay.isTest(wallets[m.id]) })),
    deposits: deposits.map((d) => serialize.deposit(d, pay.byId(d.method))),
    transactions: txs.map(serialize.creditTx),
  });
});

const createLimit = rateLimit({ windowMs: 60 * 60 * 1000, limit: 20, keyGenerator: (req) => String(req.user._id), message: { error: 'Too many payment requests. Please try again later.' } });

router.post('/deposits', createLimit, async (req, res) => {
  const p = z.object({ amountUsd: z.number().min(pay.MIN_USD).max(pay.MAX_USD), method: z.string() }).safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: `Enter an amount between $${pay.MIN_USD} and $${pay.MAX_USD.toLocaleString()}.` });
  const method = pay.byId(p.data.method);
  if (!method || !(await pay.available()).some((x) => x.id === method.id)) return res.status(400).json({ error: 'That payment option is not available right now.' });
  const myAddress = await pay.addressFor(req.user._id, method);
  if (pay.isTest(myAddress) && process.env.NODE_ENV !== 'test') return res.status(503).json({ error: 'The payment address for this coin is being set up. Please choose another coin or contact support.' });
  if (!myAddress) return res.status(503).json({ error: 'No payment address is available for this coin right now. Please choose another coin.' });
  await expireOld(req.user._id);
  const open = await Deposit.countDocuments({ userId: req.user._id, status: 'awaiting_payment' });
  if (open >= 3) return res.status(409).json({ error: 'You already have 3 unpaid payment requests. Finish or cancel one first.' });
  const d = await Deposit.create({
    userId: req.user._id, reference: newReference(), amountCents: Math.round(p.data.amountUsd * 100),
    method: method.id, coin: method.coin, network: method.network, address: myAddress,
    expiresAt: new Date(Date.now() + pay.DEPOSIT_HOURS * 3600e3),
  });
  res.status(201).json({ deposit: serialize.deposit(d, method) });
});

// ---- Yearly plans ----
router.get('/plans', async (req, res) => {
  const current = planOf(req.user);
  res.json({ current: current.id, expiresAt: current.id === 'free' ? null : req.user.planExpiresAt, plans: Object.values(PLANS).map(publicPlan) });
});

// Pay for a plan from the ad credit balance (instant) or with a crypto payment (confirmed by the Zenad team).
router.post('/plan', createLimit, async (req, res) => {
  const p = z.object({ plan: z.enum(PAID), pay: z.string().min(1).max(40) }).safeParse(req.body || {});
  if (!p.success) return res.status(400).json({ error: 'Choose a plan and a way to pay.' });
  const plan = PLANS[p.data.plan];
  const cents = plan.yearlyUsd * 100;
  if (p.data.pay === 'credit') {
    const user = await credit.spend(req.user._id, cents, { note: `${plan.name} plan (1 year)`, type: 'plan' });
    if (!user) return res.status(402).json({ error: `Your ad credit is less than $${plan.yearlyUsd}. Pay with crypto instead.` });
    await activatePlan(req.user._id, plan.id, { via: 'Ad credit' });
    return res.json({ ok: true, activated: true });
  }
  const method = pay.byId(p.data.pay);
  if (!method || !(await pay.available()).some((x) => x.id === method.id)) return res.status(400).json({ error: 'That payment option is not available right now.' });
  const myAddress = await pay.addressFor(req.user._id, method);
  if (pay.isTest(myAddress) && process.env.NODE_ENV !== 'test') return res.status(503).json({ error: 'The payment address for this coin is being set up. Please choose another coin or contact support.' });
  if (!myAddress) return res.status(503).json({ error: 'No payment address is available for this coin right now. Please choose another coin.' });
  await expireOld(req.user._id);
  const d = await Deposit.create({
    userId: req.user._id, reference: newReference(), amountCents: cents, purpose: 'plan', plan: plan.id,
    method: method.id, coin: method.coin, network: method.network, address: myAddress,
    expiresAt: new Date(Date.now() + pay.DEPOSIT_HOURS * 3600e3),
  });
  res.status(201).json({ deposit: serialize.deposit(d, method) });
});

async function ownDeposit(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) { res.status(404).json({ error: 'Not found.' }); return null; }
  const d = await Deposit.findOne({ _id: req.params.id, userId: req.user._id });
  if (!d) { res.status(404).json({ error: 'Not found.' }); return null; }
  return d;
}

router.post('/deposits/:id/submit', async (req, res) => {
  const d = await ownDeposit(req, res); if (!d) return;
  if (d.status !== 'awaiting_payment') return res.status(409).json({ error: 'This payment request can no longer be updated.' });
  if (d.expiresAt && d.expiresAt < new Date()) { d.status = 'expired'; await d.save(); return res.status(409).json({ error: 'This payment request expired. Create a new one.' }); }
  const method = pay.byId(d.method);
  const tx = String((req.body && req.body.txHash) || '').trim();
  if (!pay.validTx(method, tx)) return res.status(400).json({ error: `That does not look like a ${d.network} transaction ID. Copy it from your wallet or a block explorer.` });
  if (await Deposit.exists({ method: d.method, txHash: tx })) return res.status(409).json({ error: 'This transaction ID was already submitted.' });
  d.txHash = tx; d.status = 'submitted'; d.submittedAt = new Date();
  await d.save();
  res.json({ deposit: serialize.deposit(d, method) });
});

router.post('/deposits/:id/cancel', async (req, res) => {
  const d = await ownDeposit(req, res); if (!d) return;
  if (d.status !== 'awaiting_payment') return res.status(409).json({ error: 'Only unpaid requests can be cancelled.' });
  d.status = 'cancelled'; await d.save();
  res.json({ deposit: serialize.deposit(d, pay.byId(d.method)) });
});

module.exports = router;
