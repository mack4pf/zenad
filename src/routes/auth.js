const express = require('express');
const bcrypt = require('bcryptjs');
const { z } = require('zod');
const { User, ApiKey, SupportMessage } = require('../models');
const { isAdmin, assignAll } = require('../payments');
const seed = require('../seed');
const { setSession, clearSession, requireAuth } = require('../middleware/auth');
const serialize = require('../serialize');

const router = express.Router();

async function withSetup(user) {
  const [keys, unread] = await Promise.all([
    ApiKey.countDocuments({ userId: user._id, revokedAt: null }),
    SupportMessage.countDocuments({ userId: user._id, from: 'admin', readByUser: false }),
  ]);
  return { ...serialize.user(user), setup: { hasKey: keys > 0 }, isAdmin: isAdmin(user), supportUnread: unread };
}
const Creds = z.object({
  email: z.string().trim().toLowerCase().pipe(z.string().email().max(200)),
  password: z.string().min(8).max(200),
  name: z.string().max(80).optional(),
});

router.post('/signup', async (req, res) => {
  const p = Creds.safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: 'Enter a valid email and a password of 8+ characters.' });
  const exists = await User.findOne({ email: p.data.email.toLowerCase() });
  if (exists) return res.status(409).json({ error: 'That email is already registered.' });
  const user = await User.create({
    email: p.data.email, name: p.data.name, passwordHash: await bcrypt.hash(p.data.password, 12),
  });
  // Link the user's personal crypto deposit addresses to the new account.
  await assignAll(user._id).catch((e) => console.error('address assignment failed:', e.message));
  setSession(res, user._id);
  res.status(201).json({ user: await withSetup(user) });
});

router.post('/login', async (req, res) => {
  const p = Creds.pick({ email: true, password: true }).safeParse(req.body);
  // The admin login comes from .env: make sure it exists before checking the password.
  if (p.success && seed.isSeedEmail(p.data.email)) await seed.ensureAdmin().catch((e) => console.error('admin setup failed:', e.message));
  const user = p.success && await User.findOne({ email: p.data.email.trim().toLowerCase() });
  const ok = user && await bcrypt.compare(p.data.password, user.passwordHash);
  if (!ok) return res.status(401).json({ error: 'Wrong email or password.' });
  setSession(res, user._id);
  res.json({ user: await withSetup(user) });
});

router.post('/logout', (req, res) => { clearSession(res); res.json({ ok: true }); });
router.get('/me', requireAuth, async (req, res) => res.json({ user: await withSetup(req.user) }));

module.exports = router;
