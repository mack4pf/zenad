const test = require('node:test');
const assert = require('node:assert');
process.env.CRYPTO_USDT_TRC20 = 'TXYZexampleTronAddress000000000000';
process.env.CRYPTO_BTC = '';
process.env.ADMIN_EMAILS = 'Boss@Zenad.ai, ops@zenad.ai';
process.env.ADMIN_SEED_EMAIL = 'owner@zenad.ai';
const pay = require('../src/payments');

test('.env defaults: a single real address is shared, a list or TEST placeholder gives each user their own', () => {
  assert.deepStrictEqual(pay.envDefault(pay.byId('usdt_trc20')).mode, 'shared');
  assert.strictEqual(pay.envDefault(pay.byId('btc')).enabled, false);
  process.env.CRYPTO_ETH = 'TEST-ETH-ADDRESS-REPLACE-ME';
  assert.strictEqual(pay.envDefault(pay.byId('eth')).mode, 'pool');
  process.env.CRYPTO_ETH = '0xaaa,0xbbb';
  assert.deepStrictEqual(pay.envDefault(pay.byId('eth')), { enabled: true, mode: 'pool', addresses: ['0xaaa', '0xbbb'], source: 'env' });
  assert.ok(!JSON.stringify(pay.publicMethod(pay.byId('eth'))).includes('env'));
});

test('transaction IDs are checked per network', () => {
  const tron = pay.byId('usdt_trc20'), erc = pay.byId('usdt_erc20'), sol = pay.byId('usdc_sol');
  assert.ok(pay.validTx(tron, 'a'.repeat(64)));
  assert.ok(!pay.validTx(tron, '0x' + 'a'.repeat(64)));
  assert.ok(pay.validTx(erc, '0x' + 'b'.repeat(64)));
  assert.ok(!pay.validTx(erc, 'hello'));
  assert.ok(pay.validTx(sol, '5'.repeat(88)));
  assert.ok(!pay.validTx(sol, '0'.repeat(88))); // 0 is not base58
});

test('admins come from ADMIN_EMAILS, case-insensitive', () => {
  assert.ok(pay.isAdmin({ email: 'boss@zenad.ai' }));
  assert.ok(pay.isAdmin({ email: 'OWNER@zenad.ai' }));
  assert.ok(!pay.isAdmin({ email: 'user@x.com' }));
});

test('test placeholders and address lists are understood', () => {
  assert.ok(pay.isTest('TEST-USDT-TRC20-ADDRESS-REPLACE-ME'));
  assert.ok(!pay.isTest('TQn9Y2khEsLJW1ChVWFMSMeRDow5KcbLSE'));
});
