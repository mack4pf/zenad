const crypto = require('crypto');

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
function randomString(len) {
  const bytes = crypto.randomBytes(len);
  let out = '';
  for (let i = 0; i < len; i++) out += ALPHABET[bytes[i] % ALPHABET.length];
  return out;
}

// zk_live_ + 40 random chars (~230 bits). High entropy, so a fast SHA-256 hash is safe to store.
function generateKey() {
  const key = 'zk_live_' + randomString(40);
  return { key, prefix: key.slice(0, 12), hash: hashKey(key) };
}
const hashKey = (key) => crypto.createHash('sha256').update(String(key)).digest('hex');
const looksLikeKey = (k) => typeof k === 'string' && /^zk_live_[A-Za-z0-9]{40}$/.test(k);

module.exports = { generateKey, hashKey, looksLikeKey };
