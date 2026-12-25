const test = require('node:test');
const assert = require('node:assert');
const { parseAccounts } = require('../src/importer');
const { stringField, firstStrings } = require('../src/proto');
const { parseStatus } = require('../src/devinApi');

test('parses bare tokens and email/password variants', () => {
  const text = [
    'auth1_AbC123-x',
    'devin-session-token$aaa.bbb.ccc',
    'a@x.com----p@ss:word',
    'b@x.com:secret',
    'c@x.com secret with space',
    'd@x.com|auth1_zzz',
    '# comment',
    'garbage',
  ].join('\n');
  const { entries, invalid } = parseAccounts(text);
  assert.strictEqual(invalid, 1);
  assert.deepStrictEqual(entries, [
    { auth1: 'auth1_AbC123-x' },
    { session: 'devin-session-token$aaa.bbb.ccc' },
    { email: 'a@x.com', password: 'p@ss:word' },
    { email: 'b@x.com', password: 'secret' },
    { email: 'c@x.com', password: 'secret with space' },
    { email: 'd@x.com', auth1: 'auth1_zzz' },
  ]);
});

test('email----password----auth1 keeps both credentials, extra segments ignored', () => {
  const { entries } = parseAccounts('a@x.com----pw1----auth1_k\nb@x.com----pw2----note');
  assert.deepStrictEqual(entries, [
    { email: 'a@x.com', auth1: 'auth1_k', password: 'pw1' },
    { email: 'b@x.com', password: 'pw2' },
  ]);
});

test('parses JSON arrays and wrapped objects', () => {
  const json = JSON.stringify({ accounts: [{ email: 'a@x.com', auth1_token: 'auth1_q' }, { email: 'b@x.com', password: 'p' }, { foo: 1 }] });
  const { entries, invalid } = parseAccounts(json);
  assert.strictEqual(invalid, 1);
  assert.strictEqual(entries[0].auth1, 'auth1_q');
  assert.strictEqual(entries[1].password, 'p');
});

test('parseStatus treats a missing quota beside a present one as exhausted', () => {
  const s = parseStatus({ userStatus: { planStatus: { planInfo: { planName: 'Pro' }, weeklyQuotaRemainingPercent: 50 } } });
  assert.strictEqual(s.daily, 0);
  assert.strictEqual(s.weekly, 50);
  const none = parseStatus({ userStatus: { planStatus: { planInfo: { planName: 'X' } } } });
  assert.strictEqual(none.daily, undefined);
  assert.strictEqual(none.weekly, undefined);
});

test('proto string fields round trip, skipping varints', () => {
  const buf = Buffer.concat([stringField(1, 'devin-session-token$x'), Buffer.from([0x10, 0x01]), stringField(4, 'acct'), stringField(300, 'big')]);
  assert.deepStrictEqual(firstStrings(buf), { 1: 'devin-session-token$x', 4: 'acct', 300: 'big' });
});

test('parseStatus reads both field spellings', () => {
  const s = parseStatus({ userStatus: { name: 'n', email: 'e@x.com', planStatus: { planEnd: '2027-01-24T23:47:03Z', planInfo: { planName: 'Free' }, dailyQuotaRemainingPercent: 40, weeklyRemainingPercent: '70' } } });
  assert.strictEqual(s.plan, 'Free');
  assert.strictEqual(s.planEnd, '2027-01-24T23:47:03Z');
  assert.strictEqual(s.email, 'e@x.com');
  assert.strictEqual(s.daily, 40);
  assert.strictEqual(s.weekly, 70);
});

test('isNewer compares semver numerically', () => {
  const { isNewer } = require('../src/version.js');
  assert.ok(isNewer('0.10.0', '0.9.9'));
  assert.ok(isNewer('v1.0.0', '0.99.99'));
  assert.ok(!isNewer('0.3.0', '0.3.0'));
  assert.ok(!isNewer('0.2.9', '0.3.0'));
});

test('errors are classified and only non-client kinds retry', async () => {
  const { ApiError, classify, networkReason, isTransient, retry } = require('../src/errors.js');
  assert.strictEqual(classify(0), 'network');
  assert.strictEqual(classify(429), 'rate');
  assert.strictEqual(classify(503), 'server');
  assert.strictEqual(classify(401), 'auth');
  assert.strictEqual(classify(400, '{"message":"an internal error occurred"}'), 'flaky');
  assert.strictEqual(classify(400, 'bad password'), 'client');
  assert.ok(!isTransient(new ApiError('邮箱或密码错误', 403)));
  assert.ok(!isTransient(new Error('parse failure')));
  assert.strictEqual(networkReason({ cause: { code: 'UND_ERR_CONNECT_TIMEOUT' } }), '连接超时');
  assert.strictEqual(networkReason({ name: 'TimeoutError' }), '请求超时(30 秒无响应)');

  const waits = []; let calls = 0;
  const result = await retry(async () => { if (++calls < 4) throw new ApiError('x', 0, 'network'); return 'ok'; }, { wait: ms => waits.push(ms) });
  assert.strictEqual(result, 'ok');
  assert.deepStrictEqual(waits, [5000, 15000, 30000]);

  calls = 0;
  await assert.rejects(retry(async () => { calls++; throw new ApiError('bad', 403); }, { wait: () => {} }));
  assert.strictEqual(calls, 1);

  waits.length = 0;
  await retry(async () => { if (!waits.length) throw new ApiError('limit', 429, 'rate', 7); return 1; }, { wait: ms => waits.push(ms) });
  assert.deepStrictEqual(waits, [7000]);
});

test('store migrates v1 data to v2 and removes v1 credentials', async () => {
  const { Store } = require('../src/store.js');
  const mem = new Map([['devinSwitch.accounts', [{ id: 'a1', email: 'a@x.com' }]], ['devinSwitch.current', 'a1']]);
  const secrets = new Map([['devinSwitch.cred.a1', '{"auth1":"auth1_x"}']]);
  const store = new Store({
    globalState: { get: (k, d) => (mem.has(k) ? mem.get(k) : d), update: async (k, v) => (v === undefined ? mem.delete(k) : mem.set(k, v)) },
    secrets: { get: async k => secrets.get(k), store: async (k, v) => secrets.set(k, v), delete: async k => secrets.delete(k) },
  });
  assert.strictEqual(await store.migrate(), 1);
  assert.deepStrictEqual(store.list().map(a => a.id), ['a1']);
  assert.strictEqual(store.currentId, 'a1');
  assert.deepStrictEqual(await store.credentials('a1'), { auth1: 'auth1_x' });
  assert.ok(!secrets.has('devinSwitch.cred.a1'));
  assert.deepStrictEqual(mem.get('devinSwitch.accounts'), []);
  assert.strictEqual(await store.migrate(), 0);
});
