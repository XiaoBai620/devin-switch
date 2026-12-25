const vscode = require('vscode');
const api = require('./devinApi');

const AUTH_EXTENSION = 'codeium.windsurf-auth';

/** Resolve stored credentials to an authenticated backend context, upgrading password -> auth1 once. */
async function sessionContext(store, account) {
  const cred = await store.credentials(account.id);
  if (!cred) throw new Error('No stored credentials');
  if (!cred.auth1 && cred.password && cred.email) {
    cred.auth1 = await api.passwordLogin(cred.email, cred.password);
    await store.saveCredentials(account.id, cred);
    await store.patch(account.id, { auth1Tail: cred.auth1.slice(-8) });
  }
  if (cred.auth1) return api.postAuth(cred.auth1);
  if (cred.session) return { sessionToken: cred.session };
  throw new Error('Account has no usable credential');
}

async function authProvider() {
  const ext = vscode.extensions.getExtension(AUTH_EXTENSION);
  if (!ext) throw new Error(`${AUTH_EXTENSION} not found: this IDE build is not supported`);
  const exports = await ext.activate();
  if (typeof exports?.handleAuthToken !== 'function') throw new Error(`${AUTH_EXTENSION} does not expose handleAuthToken`);
  return exports;
}

/** Log the IDE in as `account` without restarting. Returns the new session. */
async function switchTo(store, account) {
  const ctx = await sessionContext(store, account);
  const ott = await api.getOneTimeToken(ctx);
  const result = await (await authProvider()).handleAuthToken(ott);
  if (result.error || !result.session) throw new Error(result.message || `Login rejected (${JSON.stringify(result.error)})`);
  await store.setCurrent(account.id);
  const label = result.session.account?.label;
  if (label?.includes('@') && !account.email) await store.upsert({ ...(await store.credentials(account.id)), email: label });
  return result.session;
}

async function fetchQuota(store, account) {
  const ctx = await sessionContext(store, account);
  return api.getUserStatus(ctx.sessionToken, vscode.version);
}

module.exports = { switchTo, fetchQuota };
