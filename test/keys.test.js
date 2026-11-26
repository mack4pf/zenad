const test = require('node:test');
const assert = require('node:assert');
process.env.ENC_KEY = process.env.ENC_KEY || 'c'.repeat(64);
const { generateKey, hashKey, looksLikeKey } = require('../src/apikeys');
const { sniffImage } = require('../src/images');
const serialize = require('../src/serialize');
const { encrypt, decrypt } = require('../src/crypto');

test('API keys are random and well-formed; hash and encrypted copy round-trip', () => {
  const a = generateKey(), b = generateKey();
  assert.ok(looksLikeKey(a.key)); assert.notStrictEqual(a.key, b.key);
  assert.strictEqual(a.hash, hashKey(a.key));
  assert.strictEqual(decrypt(encrypt(a.key)), a.key);
  assert.ok(!looksLikeKey('zk_live_short'));
});

test('key listings never include the full key, hash or encrypted copy', () => {
  const k = generateKey();
  const out = JSON.stringify(serialize.apiKey({ _id: 'x', name: 'n', prefix: k.prefix, hash: k.hash, keyEnc: encrypt(k.key), createdAt: 1 }));
  assert.ok(!out.includes(k.key) && !out.includes(k.hash) && !out.includes('keyEnc'));
});

test('image type is detected from file bytes, not the name', () => {
  assert.strictEqual(sniffImage(Buffer.from('89504e470d0a1a0a0000000d', 'hex')).mime, 'image/png');
  assert.strictEqual(sniffImage(Buffer.from('ffd8ffe000104a4649460001', 'hex')).mime, 'image/jpeg');
  assert.strictEqual(sniffImage(Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBP')])).mime, 'image/webp');
  assert.strictEqual(sniffImage(Buffer.from('<svg onload=alert(1)>')), null);
});

test('serialized assets expose a safe URL, never the stored file name', () => {
  const out = serialize.asset({ _id: 'a1', kind: 'logo', name: 'logo.png', file: 'u_secret.png', size: 10, createdAt: 1 });
  assert.strictEqual(out.url, '/api/assets/a1/file'); assert.ok(!JSON.stringify(out).includes('u_secret'));
});
