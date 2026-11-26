const path = require('path');
const fs = require('fs/promises');
const crypto = require('crypto');
const express = require('express');
const mongoose = require('mongoose');
const { Asset, Campaign, Ad } = require('../models');
const { requireAuth } = require('../middleware/auth');
const { sniffImage } = require('../images');
const serialize = require('../serialize');

const UPLOAD_DIR = path.join(__dirname, '..', '..', 'uploads'); // outside public/, served only through this route
const MAX_BYTES = 8 * 1024 * 1024;
const MAX_PER_USER = 200;
const KINDS = ['product', 'logo', 'lifestyle'];

const router = express.Router();
router.use(requireAuth);

const findOwn = (req) => (mongoose.isValidObjectId(req.params.id) ? Asset.findOne({ _id: req.params.id, userId: req.user._id }) : null);

router.get('/', async (req, res) => {
  const list = await Asset.find({ userId: req.user._id }).sort({ createdAt: -1 }).limit(60);
  res.json({ assets: list.map(serialize.asset) });
});

// Upload one image. Body = the raw file. ?kind=product|logo|lifestyle  Header X-File-Name (optional).
router.post('/', express.raw({ type: () => true, limit: MAX_BYTES }), async (req, res) => {
  const type = sniffImage(req.body);
  if (!type) return res.status(415).json({ error: 'Please upload a JPG, PNG, WEBP or GIF image.' });
  if (await Asset.countDocuments({ userId: req.user._id }) >= MAX_PER_USER) return res.status(409).json({ error: 'Image limit reached. Delete some images first.' });
  const kind = KINDS.includes(req.query.kind) ? req.query.kind : 'product';
  const name = String(req.get('X-File-Name') || '').replace(/[^\w .()-]/g, '').slice(0, 120);
  const file = `${req.user._id}_${crypto.randomBytes(12).toString('hex')}.${type.ext}`;
  await fs.mkdir(UPLOAD_DIR, { recursive: true });
  await fs.writeFile(path.join(UPLOAD_DIR, file), req.body);
  const doc = await Asset.create({ userId: req.user._id, kind, name, mime: type.mime, size: req.body.length, file });
  res.status(201).json({ asset: serialize.asset(doc) });
});

router.patch('/:id', express.json(), async (req, res) => {
  const doc = await findOwn(req);
  if (!doc) return res.status(404).json({ error: 'Not found.' });
  if (!KINDS.includes(req.body && req.body.kind)) return res.status(400).json({ error: 'Invalid image type.' });
  doc.kind = req.body.kind;
  await doc.save();
  res.json({ asset: serialize.asset(doc) });
});

router.get('/:id/file', async (req, res) => {
  const doc = await findOwn(req);
  if (!doc) return res.status(404).end();
  res.set({ 'Content-Type': doc.mime, 'Cache-Control': 'private, max-age=86400', 'X-Content-Type-Options': 'nosniff' });
  res.sendFile(path.join(UPLOAD_DIR, path.basename(doc.file)), (err) => { if (err && !res.headersSent) res.status(404).end(); });
});

router.delete('/:id', async (req, res) => {
  const doc = await findOwn(req);
  if (!doc) return res.status(404).json({ error: 'Not found.' });
  await Promise.all([
    Campaign.updateMany({ userId: req.user._id }, { $pull: { assetIds: doc._id } }),
    Ad.updateMany({ userId: req.user._id, imageId: doc._id }, { $set: { imageId: null } }),
  ]);
  await doc.deleteOne();
  await fs.unlink(path.join(UPLOAD_DIR, path.basename(doc.file))).catch(() => {});
  res.json({ ok: true });
});

module.exports = router;
