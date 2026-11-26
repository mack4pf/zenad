// Support chat for users. Admin replies come from /api/admin/support.
const express = require('express');
const rateLimit = require('express-rate-limit');
const { z } = require('zod');
const { SupportMessage } = require('../models');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();
router.use(requireAuth);

const msg = (m) => ({ id: String(m._id), from: m.from, text: m.text, at: m.createdAt });

router.get('/', async (req, res) => {
  const list = await SupportMessage.find({ userId: req.user._id }).sort({ createdAt: -1 }).limit(200);
  await SupportMessage.updateMany({ userId: req.user._id, from: 'admin', readByUser: false }, { $set: { readByUser: true } });
  res.json({ messages: list.reverse().map(msg) });
});

router.post('/', rateLimit({ windowMs: 60 * 1000, limit: 20, keyGenerator: (req) => String(req.user._id), message: { error: 'You are sending messages too fast. Please wait a moment.' } }), async (req, res) => {
  const p = z.object({ text: z.string().trim().min(1).max(2000) }).safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: 'Type a message first (up to 2,000 characters).' });
  const m = await SupportMessage.create({ userId: req.user._id, from: 'user', text: p.data.text, readByUser: true });
  res.status(201).json({ message: msg(m) });
});

module.exports = router;
