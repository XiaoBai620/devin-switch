const vscode = require('vscode');
const api = require('./devinApi');

const AUTH_EXTENSION = 'codeium.windsurf-auth';

/** Exchange a stored email+password for a long-lived auth1 token (once), keeping only the token's reuse afterwards. */
async function ensureAuth1(store, account, cred) {
  if (cred.auth1 || !cred.password || !cred.email) return cred;
  const probe = await api.probeAccount(cred.email);
  if (probe.method === 'not_found') throw new Error('账号不存在');
  if (!probe.hasPassword) throw new Error('该账号没有密码(验证码账号),请登录 app.devin.ai 复制 auth1 令牌后导入');
  cred.auth1 = await api.passwordLogin(cred.email, cred.password);
  await store.saveCredentials(account.id, cred);
  await store.patch(account.id, { auth1Tail: cred.auth1.slice(-8) });
  return cred;
}

/** Resolve stored credentials to an authenticated backend context. */
async function sessionContext(store, account, limit) {
  const cred = await store.credentials(account.id);
  if (!cred) throw new Error('没有保存的凭据');
  await ensureAuth1(store, account, cred);
  if (cred.auth1) return api.postAuth(cred.auth1, limit);
  if (cred.session) return { sessionToken: cred.session };
  throw new Error('账号没有可用的凭据');
}

async function authProvider() {
  const ext = vscode.extensions.getExtension(AUTH_EXTENSION);
  if (!ext) throw new Error(`未找到 ${AUTH_EXTENSION},当前 IDE 版本不支持`);
  const exports = await ext.activate();
  if (typeof exports?.handleAuthToken !== 'function') throw new Error(`${AUTH_EXTENSION} 没有提供 handleAuthToken 接口`);
  return exports;
}

/** Log the IDE in as `account` without restarting. Returns the new session. */
async function switchTo(store, account) {
  const ctx = await sessionContext(store, account);
  const ott = await api.getOneTimeToken(ctx);
  const result = await (await authProvider()).handleAuthToken(ott);
  if (result.error || !result.session) throw new Error(result.message || `登录被拒绝(${JSON.stringify(result.error)})`);
  await store.setCurrent(account.id);
  const label = result.session.account?.label;
  if (label?.includes('@') && !account.email) await store.upsert({ ...(await store.credentials(account.id)), email: label });
  return result.session;
}

const SESSION_TTL = 20 * 60 * 1000;
const sessions = new Map();

/** Quota lookups reuse the backend session for a while (one request instead of two) and retry once with a fresh one if it was rejected. */
async function fetchQuota(store, account) {
  const run = async fresh => {
    let hit = sessions.get(account.id);
    if (fresh || !hit || Date.now() - hit.at > SESSION_TTL) {
      hit = { ctx: await sessionContext(store, account, 1), at: Date.now() };
      sessions.set(account.id, hit);
    }
    return api.getUserStatus(hit.ctx.sessionToken, vscode.version, 1);
  };
  try { return await run(false); } catch (e) {
    if (e.kind !== 'auth') throw e;
    return run(true);
  }
}

module.exports = { switchTo, fetchQuota };
