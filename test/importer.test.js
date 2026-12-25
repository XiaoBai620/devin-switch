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

test('isTransient retries network errors and the generic 400 internal error only', () => {
  const { isTransient, ApiError } = require('../src/devinApi.js');
  assert.ok(isTransient(new Error('fetch failed')));
  assert.ok(isTransient(new ApiError('GetUserStatus failed: HTTP 400 {"message":"an internal error occurred"}', 400)));
  assert.ok(isTransient(new ApiError('x', 503)));
  assert.ok(!isTransient(new ApiError('邮箱或密码错误', 403)));
  assert.ok(!isTransient(new ApiError('HTTP 400 bad password', 400)));
});
