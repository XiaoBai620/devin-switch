const { stringField, firstStrings } = require('./proto');
const { log } = require('./log');

const BACKEND = 'https://web-backend.windsurf.com/exa.seat_management_pb.SeatManagementService';
const STATUS_URL = 'https://server.self-serve.windsurf.com/exa.seat_management_pb.SeatManagementService/GetUserStatus';
const PASSWORD_LOGIN_URL = 'https://windsurf.com/_devin-auth/password/login';
const CONNECTIONS_URL = 'https://windsurf.com/_devin-auth/connections';

class ApiError extends Error {
  constructor(message, status) { super(message); this.status = status; }
}

async function request(url, init, what) {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new ApiError(`${what} failed: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`, res.status);
  return res;
}

/** Network errors, 429, 5xx, 401 and the server's generic 400 "internal error" (seen right after a login) are transient. */
const isTransient = e => !e.status || e.status === 429 || e.status >= 500 || e.status === 401 || (e.status === 400 && /internal error/.test(e.message));

async function retry(fn, attempts = 3) {
  for (let i = 1; ; i++) {
    try { return await fn(); } catch (e) {
      if (i >= attempts || !isTransient(e)) throw e;
      log(`请求失败,${1.5 * i} 秒后重试(${i}/${attempts - 1}):${e.message.slice(0, 120)}`);
      await new Promise(r => setTimeout(r, 1500 * i));
    }
  }
}

function protoHeaders(extra) {
  return { 'Content-Type': 'application/proto', 'connect-protocol-version': '1', Accept: 'application/proto', Origin: 'https://windsurf.com', Referer: 'https://windsurf.com/', ...extra };
}

/** How an email signs in: { method: 'auth1' | 'not_found' | ..., hasPassword } */
async function probeAccount(email) {
  const res = await request(CONNECTIONS_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'https://windsurf.com' },
    body: JSON.stringify({ product: 'windsurf', email }),
  }, 'Account probe');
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
    }, 'Password login');
  } catch (e) {
    throw LOGIN_ERRORS[e.status] ? new ApiError(LOGIN_ERRORS[e.status], e.status) : e;
  }
  const json = await res.json();
  if (!String(json.token || '').startsWith('auth1_')) throw new Error('登录响应里没有 auth1 令牌');
  return json.token;
}

/** auth1 token -> { sessionToken, auth1, accountId, orgId } */
async function postAuth(auth1) {
  return retry(async () => {
    const res = await request(`${BACKEND}/WindsurfPostAuth`, {
      method: 'POST',
      headers: protoHeaders({ 'x-devin-auth1-token': auth1 }),
      body: stringField(1, auth1),
    }, 'WindsurfPostAuth');
    const f = firstStrings(Buffer.from(await res.arrayBuffer()));
    if (!f[1]?.startsWith('devin-session-token$')) throw new Error('WindsurfPostAuth returned no session token');
    return { sessionToken: f[1], auth1: f[3] || auth1, accountId: f[4] || '', orgId: f[5] || '' };
  });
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
    }, 'GetOneTimeAuthToken');
    const ott = firstStrings(Buffer.from(await res.arrayBuffer()))[1];
    if (!ott?.startsWith('ott$')) throw new Error('GetOneTimeAuthToken returned no ott');
    return ott;
  });
}

const pick = (obj, ...keys) => keys.map(k => obj?.[k]).find(v => v !== undefined && v !== null);
const num = v => (v === undefined ? undefined : Number(v));

function parseStatus(json) {
  const us = json.userStatus || {};
  const ps = us.planStatus || {};
  return {
    email: us.email || '',
    name: us.name || '',
    plan: ps.planInfo?.planName || '',
    planEnd: ps.planEnd || '',
    daily: num(pick(ps, 'dailyQuotaRemainingPercent', 'dailyRemainingPercent')),
    weekly: num(pick(ps, 'weeklyQuotaRemainingPercent', 'weeklyRemainingPercent')),
    dailyResetAt: num(pick(ps, 'dailyQuotaResetAtUnix', 'dailyResetAtUnix')),
    weeklyResetAt: num(pick(ps, 'weeklyQuotaResetAtUnix', 'weeklyResetAtUnix')),
  };
}

async function getUserStatus(sessionToken, ideVersion = '1.0.0') {
  return retry(async () => {
    const res = await request(STATUS_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Connect-Protocol-Version': '1', Authorization: `Bearer ${sessionToken}` },
      body: JSON.stringify({ metadata: { ide_name: 'WINDSURF', ide_version: ideVersion, extension_version: ideVersion, api_key: sessionToken } }),
    }, 'GetUserStatus');
    return parseStatus(await res.json());
  });
}

module.exports = { isTransient, ApiError, probeAccount, passwordLogin, postAuth, getOneTimeToken, getUserStatus, parseStatus };
