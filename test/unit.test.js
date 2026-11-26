const test = require('node:test');
const assert = require('node:assert');

process.env.JWT_SECRET = 'test-secret-test-secret';
process.env.ENC_KEY = 'b'.repeat(64);
process.env.ANTHROPIC_API_KEY = '';

const engine = require('../src/ai/engine');
const policy = require('../src/ai/policy');
const serialize = require('../src/serialize');
const { encrypt, decrypt } = require('../src/crypto');

test('built-in engine creates 2 ads per selected platform and passes the schema', async () => {
  const r = await engine.generate({
    brand: { name: 'Acme', description: 'Handmade soap', country: 'United States' },
    campaign: { goal: 'sales', dailyBudget: 20, platforms: ['meta', 'tiktok'], style: 'realistic', languages: ['English'] },
  });
  assert.strictEqual(r.ads.length, 4);
  assert.ok(r.ads.every((a) => ['meta', 'tiktok'].includes(a.platform) && a.hook && a.storyboard.length));
  assert.strictEqual(r.internal.mode, 'builtin');
});

test('engine rejects malformed model output', () => {
  assert.throws(() => engine.OutputSchema.parse({ ads: [], audience: { summary: 'x' } }));
  assert.throws(() => engine.OutputSchema.parse({ ads: [{ platform: 'myspace', hook: 'abc', script: 'abcdefghijk' }], audience: { summary: 'x' } }));
});

test('policy screen flags risky claims and passes normal copy', () => {
  assert.strictEqual(policy.check('Guaranteed results, risk-free!').ok, false);
  assert.strictEqual(policy.check('Make $500 a day from home').ok, false);
  assert.strictEqual(policy.check('Handmade soap for soft skin.').ok, true);
});

test('serializers only return whitelisted fields (no internal AI data, no ids of owners)', () => {
  const doc = {
    _id: 'a1', userId: 'u1', campaignId: 'c1', platform: 'meta', hook: 'h', script: 's', captions: ['c'], cta: 'go', storyboard: [{ scene: 1, visual: 'v', voiceover: 'o', secret: 'x' }],
    status: 'pending', rawOutput: { prompt: 'SECRET' }, promptVersion: 'p1.0', audiencePlan: { a: 1 }, decisions: [1], passwordHash: 'hash',
  };
  const out = JSON.stringify(serialize.ad(doc)) + JSON.stringify(serialize.campaign({ ...doc, goal: 'sales', dailyBudget: 1, platforms: [], style: 'x', createdAt: 1 }, { name: 'B' })) + JSON.stringify(serialize.user({ ...doc, email: 'e', plan: 'trial' }));
  for (const bad of ['SECRET', 'p1.0', 'rawOutput', 'audiencePlan', 'decisions', 'passwordHash', 'userId', 'secret']) assert.ok(!out.includes(bad), 'leaked ' + bad);
});

test('token encryption round-trips and is not plain text', () => {
  const e = encrypt('access-token-123');
  assert.ok(!e.includes('access-token-123'));
  assert.strictEqual(decrypt(e), 'access-token-123');
  assert.notStrictEqual(encrypt('same'), encrypt('same')); // random IV
});

test('prompts file is not reachable from the public folder', () => {
  const fs = require('node:fs'); const path = require('node:path');
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
  const pub = walk(path.join(__dirname, '..', 'public')).map((f) => fs.readFileSync(f, 'utf8')).join('\n');
  assert.ok(!pub.includes('PROMPT_VERSION') && !pub.includes('You are the creative'), 'prompt text found in public files');
});

test('static site and health endpoint work without a database; CSRF header is enforced', async () => {
  const { buildApp } = require('../server');
  const srv = buildApp().listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  try {
    const health = await (await fetch(base + '/api/health')).json();
    assert.strictEqual(health.ok, true); assert.strictEqual(health.engine, 'builtin');
    const page = await fetch(base + '/');
    assert.strictEqual(page.status, 200);
    assert.ok((await page.text()).includes('Zenad'));
    assert.ok((page.headers.get('content-security-policy') || '').includes("script-src 'self'"));
    const blocked = await fetch(base + '/api/campaigns', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    assert.strictEqual(blocked.status, 403);
    const unauth = await fetch(base + '/api/campaigns', { headers: { 'X-Zenad': '1' } });
    assert.strictEqual(unauth.status, 401);
    const missing = await fetch(base + '/api/nope', { headers: { 'X-Zenad': '1' } });
    assert.strictEqual(missing.status, 404);
  } finally { srv.close(); }
});

test('built-in engine understands the business, follows rules and writes per platform', async () => {
  const r = await engine.generate({
    brand: { name: 'Lumi Skin', description: 'Natural skincare for busy women in the United States.', country: 'United States', tone: 'friendly', rules: ['Never mention competitors', 'Always say "free delivery in the United States"'] },
    campaign: { goal: 'sales', dailyBudget: 20, platforms: ['tiktok', 'google'], style: 'ugc' },
  });
  assert.strictEqual(r.internal.audiencePlan.interests[0], 'Skincare');
  assert.match(r.audienceSummary, /Busy women in the United States/);
  assert.ok(r.ads.every((a) => /Free delivery in the United States/.test(a.script)));
  assert.ok(r.ads.every((a) => !/competitor/i.test(a.script + a.hook)));
  assert.strictEqual(new Set(r.ads.filter((a) => a.platform === 'tiktok').map((a) => a.hook)).size, 2);
  assert.ok(r.ads.every((a) => a.status === 'pending'));
});
