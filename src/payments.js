// Crypto-only ad credit. No card processor, no personal data: users send crypto to the
// platform's wallet addresses and submit the transaction ID. Amounts are stored in US cents.
const crypto = require('crypto');

const HEX64 = /^(0x)?[0-9a-fA-F]{64}$/;
const B58SIG = /^[1-9A-HJ-NP-Za-km-z]{80,90}$/;

const METHODS = [
  { id: 'usdt_trc20', coin: 'USDT', network: 'TRON (TRC20)', env: 'CRYPTO_USDT_TRC20', stable: true, logo: 'usdt', tx: /^[0-9a-fA-F]{64}$/, explorer: 'https://tronscan.org/#/transaction/' },
  { id: 'usdt_erc20', coin: 'USDT', network: 'Ethereum (ERC20)', env: 'CRYPTO_USDT_ERC20', stable: true, logo: 'usdt', tx: /^0x[0-9a-fA-F]{64}$/, explorer: 'https://etherscan.io/tx/' },
  { id: 'usdt_bep20', coin: 'USDT', network: 'BNB Smart Chain (BEP20)', env: 'CRYPTO_USDT_BEP20', stable: true, logo: 'usdt', tx: /^0x[0-9a-fA-F]{64}$/, explorer: 'https://bscscan.com/tx/' },
  { id: 'usdc_erc20', coin: 'USDC', network: 'Ethereum (ERC20)', env: 'CRYPTO_USDC_ERC20', stable: true, logo: 'usdc', tx: /^0x[0-9a-fA-F]{64}$/, explorer: 'https://etherscan.io/tx/' },
  { id: 'usdc_sol', coin: 'USDC', network: 'Solana', env: 'CRYPTO_USDC_SOL', stable: true, logo: 'usdc', tx: B58SIG, explorer: 'https://solscan.io/tx/' },
  { id: 'btc', coin: 'BTC', network: 'Bitcoin', env: 'CRYPTO_BTC', stable: false, logo: 'btc', tx: /^[0-9a-fA-F]{64}$/, explorer: 'https://mempool.space/tx/' },
  { id: 'eth', coin: 'ETH', network: 'Ethereum', env: 'CRYPTO_ETH', stable: false, logo: 'eth', tx: /^0x[0-9a-fA-F]{64}$/, explorer: 'https://etherscan.io/tx/' },
];

const byId = (id) => METHODS.find((m) => m.id === id);
const publicMethod = (m) => ({ id: m.id, coin: m.coin, network: m.network, stable: m.stable, logo: m.logo });
const validTx = (m, tx) => !!m && typeof tx === 'string' && m.tx.test(tx.trim()) && (HEX64.test(tx.trim()) || B58SIG.test(tx.trim()));
const isTest = (a) => /^TEST-/i.test(a || '');

// .env value: one address, or a comma-separated list (one per customer). TEST- values are placeholders.
const envList = (m) => String(process.env[m.env] || '').split(',').map((a) => a.trim()).filter(Boolean);
function envDefault(m) {
  const list = envList(m);
  return { enabled: list.length > 0, mode: list.length > 1 || (list.length && list.every(isTest)) ? 'pool' : 'shared', addresses: list, source: 'env' };
}

// Settings saved by an admin in the dashboard win over .env.
async function settings() {
  const { PaymentSetting } = require('./models');
  const saved = Object.fromEntries((await PaymentSetting.find()).map((s) => [s.method, s]));
  const out = {};
  for (const m of METHODS) {
    const s = saved[m.id];
    out[m.id] = s ? { enabled: s.enabled, mode: s.mode, addresses: (s.addresses || []).filter(Boolean), source: 'admin' } : envDefault(m);
  }
  return out;
}
async function available(cfg) {
  const all = cfg || await settings();
  return METHODS.filter((m) => all[m.id].enabled && all[m.id].addresses.length);
}

// The deposit address this user should pay to for this coin.
async function addressFor(userId, m, cfg) {
  const { UserWallet } = require('./models');
  const c = (cfg || await settings())[m.id];
  const mine = await UserWallet.findOne({ userId, method: m.id });
  if (mine && mine.override) return mine.address;           // an admin set this user's address
  if (!c.enabled || !c.addresses.length) return null;
  if (c.mode === 'shared') return c.addresses[0];           // one address for every user
  const allTest = c.addresses.every(isTest);
  if (mine && (c.addresses.includes(mine.address) || (allTest && isTest(mine.address)))) return mine.address;
  if (mine) await UserWallet.deleteOne({ _id: mine._id });  // address was removed from the list
  const candidates = allTest
    ? [c.addresses[0].replace(/-?REPLACE-ME$/i, '') + '-' + crypto.createHash('sha256').update(String(userId) + m.id).digest('hex').slice(0, 10).toUpperCase()]
    : c.addresses;
  const taken = new Set((await UserWallet.find({ method: m.id, address: { $in: candidates } })).map((w) => w.address));
  for (const a of candidates) {
    if (taken.has(a)) continue;
    try {
      const wallet = await UserWallet.findOneAndUpdate(
        { userId, method: m.id },
        { $set: { address: a, override: false } },
        { upsert: true, new: true },
      );
      return wallet.address;
    } catch (e) {
      if (e.code !== 11000) throw e;
      const again = await UserWallet.findOne({ userId, method: m.id });
      if (again) return again.address;
    }
  }
  return null; // every address in the list is already linked to another user
}

async function assignAll(userId) {
  const cfg = await settings();
  const out = {};
  for (const m of await available(cfg)) out[m.id] = await addressFor(userId, m, cfg).catch(() => null);
  return out;
}

const MIN_USD = Math.max(1, Number(process.env.MIN_CREDIT_USD) || 20);
const MAX_USD = 100000;
const DEPOSIT_HOURS = 24;

function adminEmails() {
  return [process.env.ADMIN_EMAILS, process.env.ADMIN_SEED_EMAIL].join(',').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
}
const isAdmin = (user) => !!user && adminEmails().includes(String(user.email).toLowerCase());

module.exports = { METHODS, byId, publicMethod, validTx, isTest, envDefault, settings, available, addressFor, assignAll, MIN_USD, MAX_USD, DEPOSIT_HOURS, isAdmin, adminEmails };
