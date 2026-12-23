const test = require('node:test');
const assert = require('node:assert');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

process.env.JWT_SECRET = 'test-secret-test-secret';
process.env.ENC_KEY = 'a'.repeat(64);
process.env.AI_PROVIDER = 'builtin'; // built-in engine, no API key
process.env.NODE_ENV = 'test';

let mongod, server, base;
const jar = {};
async function call(user, method, path, body, headers = { 'X-Zenad': '1' }) {
  const res = await fetch(base + path, {
    method, body: body ? JSON.stringify(body) : undefined,
    headers: { 'Content-Type': 'application/json', ...headers, ...(jar[user] ? { Cookie: jar[user] } : {}) },
  });
  const sc = res.headers.get('set-cookie');
  if (sc) jar[user] = sc.split(';')[0];
  return { status: res.status, json: await res.json().catch(() => ({})) };
}

let skip = false;
test.before(async () => {
  try { mongod = await (process.env.MONGODB_TEST_URI ? Promise.resolve({ getUri: () => process.env.MONGODB_TEST_URI, stop: async () => {} }) : MongoMemoryServer.create()); }
  catch (e) { skip = 'No MongoDB available here (' + e.message.split('\n')[0] + '). Set MONGODB_TEST_URI or allow the mongod download.'; return; }
  await mongoose.connect(process.env.MONGODB_TEST_URI || mongod.getUri());
  const { buildApp } = require('../server');
  server = buildApp().listen(0);
  base = 'http://127.0.0.1:' + server.address().port;
});
test.after(async () => { if (server) server.close(); await mongoose.disconnect(); if (mongod) await mongod.stop(); });

const cryptoEnvNames = ['CRYPTO_USDT_TRC20','CRYPTO_USDT_ERC20','CRYPTO_USDT_BEP20','CRYPTO_USDC_ERC20','CRYPTO_USDC_SOL','CRYPTO_BTC','CRYPTO_ETH'];
function resetCryptoEnv() { for (const name of cryptoEnvNames) delete process.env[name]; }

const form = { brand: { name: 'Acme <script>alert(1)</script>', description: 'Handmade soap', country: 'United States', rules: ['no competitors'] }, goal: 'sales', dailyBudget: 20, platforms: ['facebook', 'tiktok'], style: 'realistic' };
let campaignId;

test('signup, login and session', async (t) => {
  if (skip) return t.skip(skip);
  assert.strictEqual((await call('a', 'POST', '/api/auth/signup', { email: 'a@x.com', password: 'password123' })).status, 201);
  assert.strictEqual((await call('a', 'GET', '/api/auth/me')).status, 200);
  assert.strictEqual((await call('x', 'GET', '/api/auth/me')).status, 401);
  assert.strictEqual((await call('b', 'POST', '/api/auth/login', { email: 'a@x.com', password: 'wrongpass1' })).status, 401);
});

test('state-changing requests without the CSRF header are blocked', async (t) => {
  if (skip) return t.skip(skip);
  const r = await call('a', 'POST', '/api/campaigns', form, {});
  assert.strictEqual(r.status, 403);
});

test('creating a campaign returns ads and never internal AI data', async (t) => {
  if (skip) return t.skip(skip);
  const r = await call('a', 'POST', '/api/campaigns', form);
  assert.strictEqual(r.status, 201);
  assert.strictEqual(r.json.ads.length, 2); // Free plan: 1 ad per platform x 2 platforms
  campaignId = r.json.campaign.id;
  const blob = JSON.stringify(r.json);
  for (const secret of ['rawOutput', 'promptVersion', 'audiencePlan', 'decisions', 'ai_internal', 'p1.0', 'zenad-builtin-1', 'userId', 'passwordHash']) {
    assert.ok(!blob.includes(secret), 'leaked: ' + secret);
  }
  // internal record exists server-side
  const internal = await mongoose.connection.collection('ai_internal').findOne({});
  assert.ok(internal && internal.rawOutput && internal.promptVersion);
});

test('campaign detail and listing leak nothing internal either', async (t) => {
  if (skip) return t.skip(skip);
  const d = await call('a', 'GET', '/api/campaigns/' + campaignId);
  const l = await call('a', 'GET', '/api/campaigns');
  for (const r of [d, l]) {
    const blob = JSON.stringify(r.json);
    for (const secret of ['rawOutput', 'promptVersion', 'audiencePlan', 'decisions', 'userId']) assert.ok(!blob.includes(secret), secret);
  }
});

test('other users cannot see or change someone else\'s campaign', async (t) => {
  if (skip) return t.skip(skip);
  await call('b', 'POST', '/api/auth/signup', { email: 'b@x.com', password: 'password123' });
  assert.strictEqual((await call('b', 'GET', '/api/campaigns/' + campaignId)).status, 404);
  assert.strictEqual((await call('b', 'POST', `/api/campaigns/${campaignId}/pause`)).status, 404);
  assert.strictEqual((await call('b', 'GET', '/api/campaigns')).json.campaigns.length, 0);
});

test('review, launch rules', async (t) => {
  if (skip) return t.skip(skip);
  const d = await call('a', 'GET', '/api/campaigns/' + campaignId);
  assert.strictEqual((await call('a', 'POST', `/api/campaigns/${campaignId}/launch`)).status, 409); // nothing approved
  const adId = d.json.ads[0].id;
  assert.strictEqual((await call('a', 'POST', `/api/campaigns/${campaignId}/ads/${adId}/review`, { decision: 'approve' })).status, 200);
  const l = await call('a', 'POST', `/api/campaigns/${campaignId}/launch`);
  assert.strictEqual(l.status, 402); // no ad credit yet: launching needs crypto-funded credit
  assert.strictEqual(l.json.neededCents, 2000);
  const an = await call('a', 'GET', `/api/analytics?days=7&campaignId=${campaignId}`);
  assert.strictEqual(an.status, 200); assert.strictEqual(an.json.series.length, 7);
});

test('invalid input is rejected and connections are honest', async (t) => {
  if (skip) return t.skip(skip);
  assert.strictEqual((await call('a', 'POST', '/api/campaigns', { ...form, platforms: [] })).status, 400);
  assert.strictEqual((await call('a', 'GET', '/api/campaigns/not-an-id')).status, 404);

});

test('policy screen flags risky claims', () => {
  const policy = require('../src/ai/policy');
  assert.strictEqual(policy.check('Guaranteed results, risk-free!').ok, false);
  assert.strictEqual(policy.check('Handmade soap for soft skin.').ok, true);
});

test('optimizer retires weak ads and records the decision privately', async (t) => {
  if (skip) return t.skip(skip);
  const { Campaign, Ad, Metric, AiInternal, Activity } = require('../src/models');
  const c = await Campaign.findById(campaignId);
  const ads = await Ad.find({ campaignId });
  const [good, bad] = [ads[0], ads[1]];
  await Ad.updateMany({ campaignId }, { status: 'approved' });
  await Metric.create([
    { userId: c.userId, campaignId, adId: good._id, date: new Date(), impressions: 5000, clicks: 250, spend: 10, results: 5 },
    { userId: c.userId, campaignId, adId: bad._id, date: new Date(), impressions: 5000, clicks: 20, spend: 10, results: 0 },
  ]);
  const decision = await require('../src/optimizer').optimizeCampaign(c);
  assert.ok(decision && decision.weak.includes(String(bad._id)));
  assert.strictEqual((await Ad.findById(bad._id)).status, 'rejected');
  const internal = await AiInternal.findOne({ campaignId });
  assert.ok(internal.decisions.some((x) => x.type === 'optimize'));
  const feed = await Activity.find({ campaignId });
  assert.ok(feed.some((a) => /Paused 1 weaker/.test(a.message)));
});

test('API keys: create, view, copy, verify from another platform, revoke', async (t) => {
  if (skip) return t.skip(skip);
  assert.strictEqual((await call('a', 'GET', '/api/auth/me')).json.user.setup.hasKey, false);
  const k = await call('a', 'POST', '/api/keys', { name: 'Main' });
  assert.strictEqual(k.status, 201); assert.match(k.json.secret, /^zk_live_[A-Za-z0-9]{40}$/);
  assert.ok(!JSON.stringify((await call('a', 'GET', '/api/keys')).json).includes(k.json.secret));
  assert.strictEqual((await call('a', 'GET', `/api/keys/${k.json.key.id}/reveal`)).json.secret, k.json.secret);
  assert.strictEqual((await call('b', 'GET', `/api/keys/${k.json.key.id}/reveal`)).status, 404);
  assert.strictEqual((await call('a', 'GET', '/api/auth/me')).json.user.setup.hasKey, true);
  const bearer = { Authorization: 'Bearer ' + k.json.secret };
  assert.strictEqual((await call('z', 'GET', '/api/v1/me', null, {})).status, 401);
  const me = await call('z', 'GET', '/api/v1/me', null, bearer);
  assert.strictEqual(me.status, 200); assert.ok(!('account' in me.json));
  assert.strictEqual((await call('z', 'GET', '/api/v1/campaigns', null, bearer)).json.campaigns.length >= 1, true);
  assert.strictEqual((await call('a', 'DELETE', '/api/keys/' + k.json.key.id)).status, 200);
  assert.strictEqual((await call('z', 'GET', '/api/v1/me', null, bearer)).status, 401);
});

test('images: upload, use in a campaign, owner-only access', async (t) => {
  if (skip) return t.skip(skip);
  const png = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8ffff3f0005fe02fea7d6a4b50000000049454e44ae426082', 'hex');
  const up = await fetch(base + '/api/assets?kind=product', { method: 'POST', body: png, headers: { 'Content-Type': 'image/png', 'X-Zenad': '1', Cookie: jar.a } });
  assert.strictEqual(up.status, 201);
  const asset = (await up.json()).asset;
  const bad = await fetch(base + '/api/assets', { method: 'POST', body: Buffer.from('not an image at all'), headers: { 'Content-Type': 'image/png', 'X-Zenad': '1', Cookie: jar.a } });
  assert.strictEqual(bad.status, 415);
  assert.strictEqual((await fetch(base + asset.url, { headers: { Cookie: jar.a } })).status, 200);
  assert.strictEqual((await fetch(base + asset.url, { headers: { Cookie: jar.b } })).status, 404);
  const c = await call('a', 'POST', '/api/campaigns', { ...form, assetIds: [asset.id] });
  assert.strictEqual(c.status, 201);
  assert.ok(c.json.ads.every((ad) => ad.imageUrl === asset.url));
  const d = await call('a', 'GET', '/api/campaigns/' + c.json.campaign.id);
  assert.strictEqual(d.json.assets.length, 1);
  assert.ok(!JSON.stringify(d.json).includes('_' + 'file'));
});

test('ad credit: launch needs credit, crypto deposit, admin confirms, credit added once', async (t) => {
  if (skip) return t.skip(skip);
  resetCryptoEnv();
  process.env.CRYPTO_USDT_TRC20 = 'TXYZexampleTronAddress000000000000';
  process.env.ADMIN_EMAILS = 'boss@x.com';
  const c = await call('a', 'POST', '/api/campaigns', form);
  const id = c.json.campaign.id;
  await call('a', 'POST', `/api/campaigns/${id}/ads/${c.json.ads[0].id}/review`, { decision: 'approve' });
  const blocked = await call('a', 'POST', `/api/campaigns/${id}/launch`);
  assert.strictEqual(blocked.status, 402);
  const b = await call('a', 'GET', '/api/billing');
  assert.deepStrictEqual(b.json.methods.map((m) => m.id), ['usdt_trc20']);
  const dep = await call('a', 'POST', '/api/billing/deposits', { amountUsd: 50, method: 'usdt_trc20' });
  assert.strictEqual(dep.status, 201); assert.strictEqual(dep.json.deposit.address, 'TXYZexampleTronAddress000000000000');
  assert.strictEqual((await call('a', 'POST', `/api/billing/deposits/${dep.json.deposit.id}/submit`, { txHash: 'nope' })).status, 400);
  assert.strictEqual((await call('a', 'POST', `/api/billing/deposits/${dep.json.deposit.id}/submit`, { txHash: 'c'.repeat(64) })).status, 200);
  assert.strictEqual((await call('a', 'GET', '/api/admin/deposits')).status, 404); // not an admin
  await call('boss', 'POST', '/api/auth/signup', { email: 'boss@x.com', password: 'password123' });
  const list = await call('boss', 'GET', '/api/admin/deposits');
  assert.strictEqual(list.json.deposits.length, 1);
  assert.strictEqual((await call('boss', 'POST', `/api/admin/deposits/${dep.json.deposit.id}/approve`, {})).status, 200);
  assert.strictEqual((await call('boss', 'POST', `/api/admin/deposits/${dep.json.deposit.id}/approve`, {})).status, 409); // never twice
  const after = await call('a', 'GET', '/api/billing');
  assert.strictEqual(after.json.balanceCents, 5000);
  assert.strictEqual(after.json.transactions[0].amountCents, 5000);
  const sent = await call('a', 'POST', `/api/campaigns/${id}/launch`);
  assert.strictEqual(sent.status, 200);
  assert.strictEqual(sent.json.status, 'admin_review'); // the Zenad team checks the ads first
  assert.strictEqual((await call('a', 'GET', '/api/billing')).json.balanceCents, 5000); // nothing charged yet
  const reviews = await call('boss', 'GET', '/api/admin/reviews');
  assert.ok(reviews.json.reviews.some((r) => r.id === id));
  const ok = await call('boss', 'POST', `/api/admin/reviews/${id}/approve`);
  assert.strictEqual(ok.json.status, 'live');
  // live now: the $20/day budget is spent from credit through the day (a little each minute)
  assert.ok((await call('a', 'GET', '/api/billing')).json.balanceCents <= 5000);
  const { Campaign } = require('../src/models');
  const liveCampaign = await Campaign.findById(id);
  liveCampaign.lastAccrualAt = new Date(Date.now() - 24 * 60 * 60 * 1000);
  liveCampaign.chargedCents = 0;
  liveCampaign.accrualCarry = 0;
  await liveCampaign.save();
  const recorded = await call('boss', 'POST', '/api/admin/traffic/record', { campaignId: id, views: 100, visits: 10, sales: 2 });
  assert.strictEqual(recorded.status, 200);
  assert.strictEqual(recorded.json.spendCents, 2000);
  const billing = await call('a', 'GET', '/api/billing');
  assert.strictEqual(billing.json.balanceCents, 3000);
  assert.ok(billing.json.transactions.some((tx) => tx.type === 'spend' && tx.amountCents === -2000));
  const analytics = await call('a', 'GET', `/api/analytics?days=7&campaignId=${id}`);
  assert.strictEqual(analytics.json.totals.spend, 20);
  assert.strictEqual(analytics.json.totals.results, 2);
  assert.strictEqual((await call('boss', 'POST', `/api/admin/reviews/${id}/approve`)).status, 409); // never twice
});

test('finite budgets are reserved upfront, accrue once, and refund unused credit on pause', async (t) => {
  if (skip) return t.skip(skip);
  await call('finite', 'POST', '/api/auth/signup', { email: 'finite@x.com', password: 'password123' });
  const { User, Campaign } = require('../src/models');
  const owner = await User.findOne({ email: 'finite@x.com' });
  owner.creditCents = 5000;
  await owner.save();

  const created = await call('finite', 'POST', '/api/campaigns', { ...form, dailyBudget: 10, durationDays: 3 });
  assert.strictEqual(created.status, 201);
  const campaign = await Campaign.findById(created.json.campaign.id);
  assert.strictEqual(campaign.reservedCents, 3000);
  assert.strictEqual(campaign.chargedCents, 0);
  assert.strictEqual((await User.findById(owner._id)).creditCents, 2000);

  campaign.status = 'live';
  campaign.lastAccrualAt = new Date(Date.now() - 12 * 60 * 60 * 1000);
  await campaign.save();
  await require('../src/credit').accrue(campaign);
  const afterAccrual = await Campaign.findById(campaign._id);
  assert.ok(afterAccrual.chargedCents >= 499 && afterAccrual.chargedCents <= 500);
  assert.strictEqual((await User.findById(owner._id)).creditCents, 2000);

  const paused = await call('finite', 'POST', `/api/campaigns/${campaign._id}/pause`);
  assert.strictEqual(paused.status, 200);
  const finalCampaign = await Campaign.findById(campaign._id);
  const finalOwner = await User.findById(owner._id);
  assert.strictEqual(finalCampaign.reservedCents, 0);
  assert.strictEqual(finalOwner.creditCents + finalCampaign.chargedCents, 5000);
});

test('finite campaign creation refuses less than its full budget without taking credit', async (t) => {
  if (skip) return t.skip(skip);
  await call('finite-low', 'POST', '/api/auth/signup', { email: 'finite-low@x.com', password: 'password123' });
  const { User, Campaign } = require('../src/models');
  const owner = await User.findOne({ email: 'finite-low@x.com' });
  owner.creditCents = 2999;
  await owner.save();
  const response = await call('finite-low', 'POST', '/api/campaigns', { ...form, dailyBudget: 10, durationDays: 3 });
  assert.strictEqual(response.status, 402);
  assert.strictEqual(response.json.neededCents, 3000);
  assert.strictEqual((await User.findById(owner._id)).creditCents, 2999);
  assert.strictEqual(await Campaign.countDocuments({ userId: owner._id }), 0);
});

test('connected finite campaigns reserve their full budget and preserve product targets', async (t) => {
  if (skip) return t.skip(skip);
  await call('partner-finite', 'POST', '/api/auth/signup', { email: 'partner-finite@x.com', password: 'password123' });
  const key = await call('partner-finite', 'POST', '/api/keys', { name: 'Shoplinea' });
  const { User, Campaign } = require('../src/models');
  const owner = await User.findOne({ email: 'partner-finite@x.com' });
  owner.creditCents = 5000;
  await owner.save();

  const created = await call('partner', 'POST', '/api/v1/campaigns', {
    brand: { name: 'Shoplinea Store', website: 'https://store.example.com' },
    goal: 'sales', dailyBudget: 10, durationDays: 3, platforms: ['facebook'],
    partner: 'Shoplinea', targetType: 'products', targetProducts: ['Widget'],
    products: [{ name: 'Widget', price: 20 }],
  }, { Authorization: `Bearer ${key.json.secret}` });
  assert.strictEqual(created.status, 201);
  const campaign = await Campaign.findById(created.json.campaign.id);
  assert.deepStrictEqual(campaign.targetProducts, ['Widget']);
  assert.strictEqual(campaign.reservedCents, 3000);
  assert.strictEqual((await User.findById(owner._id)).creditCents, 2000);
});

test('plans: free limits, pay from credit, yearly', async (t) => {
  if (skip) return t.skip(skip);
  await call('p', 'POST', '/api/auth/signup', { email: 'plan@x.com', password: 'password123' });
  const plans = await call('p', 'GET', '/api/billing/plans');
  assert.strictEqual(plans.json.current, 'free');
  assert.deepStrictEqual(plans.json.plans.map((x) => x.yearlyUsd), [0, 300, 540, 900]);
  const many = await call('p', 'POST', '/api/campaigns', { ...form, platforms: ['facebook', 'tiktok', 'youtube'] });
  assert.strictEqual(many.status, 403); // Free allows 2 platforms
  assert.strictEqual((await call('p', 'POST', '/api/billing/plan', { plan: 'starter', pay: 'credit' })).status, 402); // no credit
});

test('every account gets its own deposit address, used for its payments', async (t) => {
  if (skip) return t.skip(skip);
  resetCryptoEnv();
  process.env.CRYPTO_USDT_TRC20 = 'TEST-USDT-TRC20-ADDRESS-REPLACE-ME';
  await call('u1', 'POST', '/api/auth/signup', { email: 'u1@x.com', password: 'password123' });
  await call('u2', 'POST', '/api/auth/signup', { email: 'u2@x.com', password: 'password123' });
  const a1 = (await call('u1', 'GET', '/api/billing')).json.methods[0].address;
  const a2 = (await call('u2', 'GET', '/api/billing')).json.methods[0].address;
  assert.ok(a1 && a2 && a1 !== a2);
  assert.strictEqual((await call('u1', 'GET', '/api/billing')).json.methods[0].address, a1); // stable
  const d = await call('u1', 'POST', '/api/billing/deposits', { amountUsd: 20, method: 'usdt_trc20' });
  assert.strictEqual(d.json.deposit.address, a1);
});

test('admin: seed login, support chat both ways, balance adjust, user address, coin settings', async (t) => {
  if (skip) return t.skip(skip);
  process.env.ADMIN_SEED_EMAIL = 'owner@zenad.ai'; process.env.ADMIN_SEED_PASSWORD = 'Owner-pass-123';
  await require('../src/seed').ensureAdmin();
  const login = await call('own', 'POST', '/api/auth/login', { email: 'owner@zenad.ai', password: 'Owner-pass-123' });
  assert.strictEqual(login.status, 200); assert.strictEqual(login.json.user.isAdmin, true);
  await call('cust', 'POST', '/api/auth/signup', { email: 'cust@x.com', password: 'password123' });
  assert.strictEqual((await call('cust', 'POST', '/api/support', { text: 'I cannot buy crypto' })).status, 201);
  const threads = await call('own', 'GET', '/api/admin/support');
  const th = threads.json.threads.find((x) => x.email === 'cust@x.com');
  assert.ok(th && th.unread === 1);
  assert.strictEqual((await call('own', 'POST', `/api/admin/support/${th.userId}`, { text: 'Try Paybis' })).status, 201);
  assert.strictEqual((await call('cust', 'GET', '/api/auth/me')).json.user.supportUnread, 1);
  const conv = await call('cust', 'GET', '/api/support');
  assert.deepStrictEqual(conv.json.messages.map((m) => m.from), ['user', 'admin']);
  assert.strictEqual((await call('cust', 'GET', '/api/admin/users')).status, 404); // customers are not admins
  const add = await call('own', 'POST', `/api/admin/users/${th.userId}/balance`, { amountUsd: 30, note: 'bonus' });
  assert.strictEqual(add.json.user.creditCents, 3000);
  assert.strictEqual((await call('own', 'POST', `/api/admin/users/${th.userId}/balance`, { amountUsd: -50 })).status, 400);
  const w = await call('own', 'PUT', `/api/admin/users/${th.userId}/wallets/btc`, { address: 'bc1qcustomaddress' });
  assert.strictEqual(w.json.addresses.find((a) => a.method === 'btc').address, 'bc1qcustomaddress');
  const set = await call('own', 'PUT', '/api/admin/payment-settings/usdt_erc20', { enabled: true, mode: 'shared', addresses: ['0xshared'] });
  assert.strictEqual(set.status, 200);
  const bill = await call('cust', 'GET', '/api/billing');
  assert.strictEqual(bill.json.methods.find((m) => m.id === 'usdt_erc20').address, '0xshared');
  assert.strictEqual(bill.json.methods.find((m) => m.id === 'btc').address, 'bc1qcustomaddress');
  await call('own', 'PUT', '/api/admin/payment-settings/usdt_erc20', { enabled: false, mode: 'shared', addresses: ['0xshared'] });
  assert.ok(!(await call('cust', 'GET', '/api/billing')).json.methods.some((m) => m.id === 'usdt_erc20'));
});
