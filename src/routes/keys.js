const express = require('express');
const mongoose = require('mongoose');
const { z } = require('zod');
const { ApiKey, PartnerConnection } = require('../models');
const { requireAuth } = require('../middleware/auth');
const { generateKey } = require('../apikeys');
const { encrypt, decrypt } = require('../crypto');
const serialize = require('../serialize');

const router = express.Router();
router.use(requireAuth);

const findOwn = (req) => (mongoose.isValidObjectId(req.params.id)
  ? ApiKey.findOne({ _id: req.params.id, userId: req.user._id, revokedAt: null }) : null);

router.get('/', async (req, res) => {
  const keys = await ApiKey.find({ userId: req.user._id, revokedAt: null }).sort({ createdAt: -1 });
  // Which storefront (if any) is connected through each key, e.g. a Shoplinea store.
  const connections = await PartnerConnection.find({ userId: req.user._id });
  const byKey = Object.fromEntries(connections.map((c) => [String(c.apiKeyId), c]));
  res.json({
    keys: keys.map((k) => ({
      ...serialize.apiKey(k),
      connectedStore: byKey[String(k._id)] ? {
        partner: byKey[String(k._id)].partner,
        storeName: byKey[String(k._id)].storeName || '',
        storeUrl: byKey[String(k._id)].storeUrl || '',
        campaignCount: byKey[String(k._id)].campaignCount,
        lastSeenAt: byKey[String(k._id)].lastSeenAt,
      } : null,
    })),
  });
});

router.post('/', async (req, res) => {
  const p = z.object({ name: z.string().trim().min(1).max(60).optional() }).safeParse(req.body || {});
  if (!p.success) return res.status(400).json({ error: 'Give the key a short name.' });
  const plan = require('../plans').planOf(req.user);
  if (await ApiKey.countDocuments({ userId: req.user._id, revokedAt: null }) >= plan.apiKeys) {
    return res.status(403).json({ error: `Your ${plan.name} plan allows ${plan.apiKeys} active API key${plan.apiKeys === 1 ? '' : 's'} (one per connected store). Revoke one or upgrade your plan.`, upgrade: true });
  }
  const { key, prefix, hash } = generateKey();
  const doc = await ApiKey.create({ userId: req.user._id, name: p.data.name || 'My key', prefix, hash, keyEnc: encrypt(key) });
  res.status(201).json({ key: serialize.apiKey(doc), secret: key });
});

// Owner can view and copy the full key again.
router.get('/:id/reveal', async (req, res) => {
  const doc = await findOwn(req);
  if (!doc) return res.status(404).json({ error: 'Not found.' });
  res.set('Cache-Control', 'no-store').json({ secret: decrypt(doc.keyEnc) });
});

router.delete('/:id', async (req, res) => {
  const doc = await findOwn(req);
  if (!doc) return res.status(404).json({ error: 'Not found.' });
  doc.revokedAt = new Date();
  await doc.save();
  // A revoked key disconnects the storefront that used it.
  await PartnerConnection.deleteMany({ apiKeyId: doc._id });
  res.json({ ok: true });
});

module.exports = router;
