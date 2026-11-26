// Ad preview images.
// Each ad features one of the store's products and shows that product's own photo (free).
// When XAI_API_KEY is set, Grok also draws lifestyle shots of the product (built from the real product
// photo, so it stays the real product). Those shots are saved per product and reused: about two times in
// three an ad gets a saved shot, and a product never gets more than 4, so tokens are not wasted.
// Images are saved in uploads/ad-images and served at /api/ad-images/<file>. Prompts stay on the server.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { config } = require('../config');

const DIR = path.join(__dirname, '..', '..', 'uploads', 'ad-images');
const UPLOADS = path.join(__dirname, '..', '..', 'uploads');
const MAX_PER_CAMPAIGN = 12;
const SHAPE = { tiktok: '9:16', snapchat: '9:16', youtube: '9:16', instagram: '3:4', facebook: '1:1', google: '16:9' };

function promptFor(brand, ad, product) {
  const scene = (ad.storyboard && ad.storyboard[0] && ad.storyboard[0].visual) || ad.hook || '';
  return [
    `Professional, photorealistic lifestyle advertising photo for ${brand.name || 'a brand'}.`,
    product ? `Product: ${String(product.name).slice(0, 200)}, shown in real everyday use.` : brand.description ? `Product: ${String(brand.description).slice(0, 300)}.` : '',
    scene ? `Scene: ${String(scene).slice(0, 300)}.` : '',
    'Sharp focus, studio-quality lighting, rich natural colours, clean composition, high detail, premium commercial look.',
    'No text, words, letters, watermarks or logos in the image.',
  ].filter(Boolean).join(' ');
}

async function callXai(endpoint, body) {
  const res = await fetch(`https://api.x.ai/v1/images/${endpoint}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${config.xaiKey}` },
    body: JSON.stringify({ model: config.xaiImageModel, response_format: 'b64_json', ...body }),
    signal: AbortSignal.timeout(120000),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((json.error && (json.error.message || json.error)) || `xAI ${res.status}`);
  const b64 = json.data && json.data[0] && json.data[0].b64_json;
  if (!b64) throw new Error('xAI returned no image');
  return Buffer.from(b64, 'base64');
}

async function drawOne(ad, photo) {
  const body = { prompt: ad.imagePrompt, aspect_ratio: SHAPE[ad.platform] || '1:1' };
  const buf = photo
    ? await callXai('edits', { ...body, prompt: `Keep this exact product unchanged and place it in a lifestyle ad photo. ${ad.imagePrompt}`, image: { url: photo } })
    : await callXai('generations', body);
  fs.mkdirSync(DIR, { recursive: true });
  const name = `${crypto.randomBytes(16).toString('hex')}.jpg`;
  fs.writeFileSync(path.join(DIR, name), buf);
  return name;
}

const REUSE = 0.65; // chance an ad reuses a saved shot of its product
const MAX_SHOTS = 4; // saved shots per product before it only reuses

// Gives a campaign's ads their preview images. Runs in the background.
async function forCampaign(campaignId) {
  const { Ad, Asset, ProductImage } = require('../models');
  const ads = (await Ad.find({ campaignId, aiImage: null }).select('+imagePrompt')).slice(0, MAX_PER_CAMPAIGN);
  let done = 0;
  let canDraw = !!config.xaiKey;
  for (const ad of ads) {
    const key = ad.productName ? `p:${String(ad.productImage || ad.productName).toLowerCase()}` : null;
    const saved = key ? await ProductImage.findOne({ key }) : null;
    const shots = (saved && saved.files || []).filter((f) => fs.existsSync(path.join(DIR, f)));
    if (shots.length && (!canDraw || shots.length >= MAX_SHOTS || Math.random() < REUSE)) {
      await Ad.updateOne({ _id: ad._id }, { $set: { aiImage: shots[Math.floor(Math.random() * shots.length)] } }); // reuse, no new image
      done += 1;
      continue;
    }
    if (!canDraw || !ad.imagePrompt) continue; // the ad shows the product's own photo
    try {
      let photo = /^https:\/\//.test(ad.productImage || '') ? ad.productImage : null;
      if (!photo && ad.imageId) {
        const a = await Asset.findById(ad.imageId);
        if (a && a.kind !== 'logo' && /^image\/(jpeg|png|webp)$/.test(a.mime)) {
          photo = `data:${a.mime};base64,${fs.readFileSync(path.join(UPLOADS, a.file)).toString('base64')}`;
        }
      }
      const name = await drawOne(ad, photo);
      await Ad.updateOne({ _id: ad._id }, { $set: { aiImage: name } });
      if (key) await ProductImage.findOneAndUpdate({ key }, { $push: { files: name } }, { upsert: true });
      done += 1;
    } catch (err) {
      console.error('[ai-images]', err.message); // internal log only; the ad keeps its normal preview
      if (/auth|key|credit|permission|401|403/i.test(err.message)) canDraw = false; // keep reusing saved shots only
    }
  }
  return done;
}

// On each engine run of a live campaign: about one time in three, one ad gets a different image of its
// product (usually a saved one, so it costs nothing; a new one only while the product has fewer than 4).
async function rotate(campaignId) {
  if (Math.random() > 0.35) return;
  const { Ad } = require('../models');
  const ads = await Ad.find({ campaignId, productName: { $ne: null } });
  if (!ads.length) return;
  const ad = ads[Math.floor(Math.random() * ads.length)];
  await Ad.updateOne({ _id: ad._id }, { $set: { aiImage: null } });
  await forCampaign(campaignId);
}

function later(campaignId) {
  setImmediate(() => forCampaign(campaignId).catch((e) => console.error('[ai-images]', e.message)));
}

// GET /api/ad-images/:name
function serve(req, res) {
  const name = String(req.params.name || '');
  if (!/^[a-f0-9]{32}\.jpg$/.test(name)) return res.status(404).end();
  const file = path.join(DIR, name);
  if (!fs.existsSync(file)) return res.status(404).end();
  res.set('Cache-Control', 'public, max-age=31536000, immutable');
  res.set('Cross-Origin-Resource-Policy', 'cross-origin');
  res.type('jpg').sendFile(file);
}

module.exports = { promptFor, forCampaign, rotate, later, serve };
