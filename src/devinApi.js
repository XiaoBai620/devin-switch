const { stringField, firstStrings } = require('./proto');
const { log } = require('./log');
const { ApiError, classify, describeStatus, networkReason, isTransient, retry: retryWith } = require('./errors');

const BACKEND = 'https://web-backend.windsurf.com/exa.seat_management_pb.SeatManagementService';
const STATUS_URL = 'https://server.self-serve.windsurf.com/exa.seat_management_pb.SeatManagementService/GetUserStatus';
const PASSWORD_LOGIN_URL = 'https://windsurf.com/_devin-auth/password/login';
const CONNECTIONS_URL = 'https://windsurf.com/_devin-auth/connections';

async function request(url, init, what) {
  let res;
  try {
    res = await fetch(url, { ...init, signal: AbortSignal.timeout(15000) });
  } catch (e) {
    throw new ApiError(`${what}:网络错误(${networkReason(e)})`, 0, 'network');
  }
  if (!res.ok) {
    const body = (await res.text()).slice(0, 200);
    const kind = classify(res.status, body);
    throw new ApiError(`${what}:${describeStatus(kind, res.status, body)}`, res.status, kind, Number(res.headers.get('retry-after')) || undefined);
  }
  return res;
}

const retry = (fn, limit) => retryWith(fn, { onRetry: log, limit });

function protoHeaders(extra) {
  return { 'Content-Type': 'application/proto', 'connect-protocol-version': '1', Accept: 'application/proto', Origin: 'https://windsurf.com', Referer: 'https://windsurf.com/', ...extra };
}

/** How an email signs in: { method: 'auth1' | 'not_found' | ..., hasPassword } */
async function probeAccount(email) {
  const res = await request(CONNECTIONS_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'https://windsurf.com' },
    body: JSON.stringify({ product: 'windsurf', email }),
  }, '账号探测');
  const m = (await res.json()).auth_method || {};
  return { method: m.method, hasPassword: !!m.has_password };
}

const LOGIN_ERRORS = { 400: '邮箱或密码错误', 401: '邮箱或密码错误', 403: '邮箱或密码错误', 404: '账号不存在', 429: '登录太频繁,请稍后再试' };

async function passwordLogin(email, password) {
  let res;
  try {
    res = await request(PASSWORD_LOGIN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://windsurf.com', Referer: 'https://windsurf.com/account/login' },
      body: JSON.stringify({ email, password, product: 'Windsurf' }),
    }, '密码登录');
  } catch (e) {
    throw LOGIN_ERRORS[e.status] ? new ApiError(LOGIN_ERRORS[e.status], e.status) : e;
  }
  const json = await res.json();
  if (!String(json.token || '').startsWith('auth1_')) throw new Error('登录响应里没有 auth1 令牌');
  return json.token;
}

/** auth1 token -> { sessionToken, auth1, accountId, orgId } */
async function postAuth(auth1, limit) {
  return retry(async () => {
    const res = await request(`${BACKEND}/WindsurfPostAuth`, {
      method: 'POST',
      headers: protoHeaders({ 'x-devin-auth1-token': auth1 }),
      body: stringField(1, auth1),
    }, '换取会话');
    const f = firstStrings(Buffer.from(await res.arrayBuffer()));
    if (!f[1]?.startsWith('devin-session-token$')) throw new Error('换取会话:响应里没有会话令牌');
    return { sessionToken: f[1], auth1: f[3] || auth1, accountId: f[4] || '', orgId: f[5] || '' };
  }, limit);
}

function sessionHeaders(ctx) {
  return protoHeaders({
    'x-auth-token': ctx.sessionToken,
    'x-devin-session-token': ctx.sessionToken,
    'x-devin-account-id': ctx.accountId || '',
    'x-devin-primary-org-id': ctx.orgId || '',
    ...(ctx.auth1 ? { 'x-devin-auth1-token': ctx.auth1 } : {}),
  });
}

/** session context -> one-time token ("ott$...") consumable by the IDE auth provider */
async function getOneTimeToken(ctx) {
  return retry(async () => {
    const res = await request(`${BACKEND}/GetOneTimeAuthToken`, {
      method: 'POST',
      headers: sessionHeaders(ctx),
      body: stringField(1, ctx.sessionToken),
    }, '获取一次性令牌');
    const ott = firstStrings(Buffer.from(await res.arrayBuffer()))[1];
    if (!ott?.startsWith('ott$')) throw new Error('获取一次性令牌:响应里没有令牌');
    return ott;
  });
}

const pick = (obj, ...keys) => keys.map(k => obj?.[k]).find(v => v !== undefined && v !== null);
const num = v => (v === undefined ? undefined : Number(v));

function parseStatus(json) {
  const us = json.userStatus || {};
  const ps = us.planStatus || {};
  let daily = num(pick(ps, 'dailyQuotaRemainingPercent', 'dailyRemainingPercent'));
  let weekly = num(pick(ps, 'weeklyQuotaRemainingPercent', 'weeklyRemainingPercent'));
  // The JSON omits zero-valued fields, so a missing quota next to a present one means it is used up.
  if (daily === undefined && weekly !== undefined) daily = 0;
  if (weekly === undefined && daily !== undefined) weekly = 0;
  return {
    email: us.email || '',
    name: us.name || '',
    plan: ps.planInfo?.planName || '',
    planEnd: ps.planEnd || '',
    daily,
    weekly,
    dailyResetAt: num(pick(ps, 'dailyQuotaResetAtUnix', 'dailyResetAtUnix')),
    weeklyResetAt: num(pick(ps, 'weeklyQuotaResetAtUnix', 'weeklyResetAtUnix')),
  };
}

async function getUserStatus(sessionToken, ideVersion = '1.0.0', limit) {
  return retry(async () => {
    const res = await request(STATUS_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Connect-Protocol-Version': '1', Authorization: `Bearer ${sessionToken}` },
      body: JSON.stringify({ metadata: { ide_name: 'WINDSURF', ide_version: ideVersion, extension_version: ideVersion, api_key: sessionToken } }),
    }, '查询额度');
    return parseStatus(await res.json());
  }, limit);
}

module.exports = { probeAccount, passwordLogin, postAuth, getOneTimeToken, getUserStatus, parseStatus };
