// Practice mode (one file). The admin switches it on from Admin > Overview (the only place:
// the big button there), then sends practice orders to a store
// connected through the Zenad API (Shoplinea). The store creates them as practice orders:
// labelled "Practice" everywhere, kept apart from real orders, and never counted toward real
// revenue, balances or payouts. Works only while Zenad is not running in production.
// ON by default so practice orders keep flowing unchanged; users never see practice text anywhere
// (Shoplinea hides its labels), and the big switch on Admin > Overview turns the demo on/off.
const express = require('express');
const { z } = require('zod');
const mongoose = require('mongoose');
const { PracticeBatch, PracticeState, Campaign } = require('./models');

const allowed = () => process.env.NODE_ENV !== 'production';
async function isOn() {
  if (!allowed()) return false;
  const s = await PracticeState.findOne({ key: 'main' });
  return s ? !!s.on : true; // on by default: practice orders keep flowing exactly as before; the admin can turn it off from Admin > Overview
}

const admin = express.Router();

admin.get('/', async (req, res) => {
  const batches = await PracticeBatch.find({}).sort({ createdAt: -1 }).limit(20);
  const camps = await Campaign.find({ _id: { $in: batches.map((b) => b.campaignId) } });
  const names = Object.fromEntries(camps.map((c) => [String(c._id), c.name]));
  res.json({ allowed: allowed(), on: await isOn(), batches: batches.map((b) => ({
    id: String(b._id), campaignName: names[String(b.campaignId)] || 'Campaign', orders: b.orders,
    countries: b.countries || [], status: b.status, createdAt: b.createdAt, deliveredAt: b.deliveredAt || null })) });
});

admin.put('/', async (req, res) => {
  if (!allowed()) return res.status(403).json({ error: 'Practice mode only works when Zenad runs in development mode.' });
  const on = !!(req.body && req.body.on);
  await PracticeState.findOneAndUpdate({ key: 'main' }, { $set: { on, by: req.user.email } }, { upsert: true });
  res.json({ ok: true, on });
});

admin.post('/orders', async (req, res) => {
  const p = z.object({ campaignId: z.string(), orders: z.number().int().min(1).max(50),
    countries: z.array(z.string().trim().min(2).max(60)).max(20).optional(),
    states: z.array(z.string().trim().min(2).max(80)).max(20).optional(),
    cities: z.array(z.string().trim().min(2).max(80)).max(20).optional() }).safeParse(req.body || {});
  if (!p.success) return res.status(400).json({ error: 'Pick a campaign and 1 to 50 orders.' });
  if (!(await isOn())) return res.status(409).json({ error: 'Switch practice mode on first.' });
  if (!mongoose.isValidObjectId(p.data.campaignId)) return res.status(404).json({ error: 'Campaign not found.' });
  const c = await Campaign.findById(p.data.campaignId);
  if (!c) return res.status(404).json({ error: 'Campaign not found.' });
  const b = await queue(c, p.data.orders, p.data.countries || [], p.data.states || [], p.data.cities || [], req.user.email);
  res.json({ ok: true, id: String(b._id) });
});

// One practice order per sale, in batches of up to 50.
async function queue(c, orders, countries, states, cities, by) {
  let first = null;
  for (let left = Math.min(orders, 2000); left > 0; left -= 50) {
    const b = await PracticeBatch.create({ campaignId: c._id, userId: c.userId, orders: Math.min(50, left), countries, states, cities, status: 'queued', createdBy: by });
    first = first || b;
  }
  return first;
}

// For the partner sync: mark what the store has created, then hand over what is still waiting.
async function forPartner(ownerId, delivered = []) {
  const ids = delivered.filter((id) => mongoose.isValidObjectId(id));
  if (ids.length) await PracticeBatch.updateMany({ _id: { $in: ids }, userId: ownerId }, { $set: { status: 'delivered', deliveredAt: new Date() } });
  if (!(await isOn())) return { on: false, batches: [] };
  const list = await PracticeBatch.find({ userId: ownerId, status: 'queued' }).sort({ createdAt: 1 }).limit(10);
  return { on: true, batches: list.map((b) => ({ id: String(b._id), campaignId: String(b.campaignId), orders: b.orders, countries: b.countries || [], states: b.states || [], cities: b.cities || [] })) };
}

module.exports = { admin, forPartner, isOn, allowed, queue };
