const AUTH1 = /^auth1_[\w.-]+$/;
const SESSION = /^devin-session-token\$\S+$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function fromObject(o) {
  const str = (...keys) => keys.map(k => o[k]).find(v => typeof v === 'string' && v.trim())?.trim();
  const auth1 = str('auth1', 'auth1_token', 'auth1Token', 'x-devin-auth1-token');
  const session = str('session_token', 'sessionToken', 'devin_session_token', 'x-devin-session-token');
  const password = str('password', 'pwd', 'pass');
  const email = str('email', 'name', 'account');
  if (!auth1 && !session && !(email && password)) return null;
  return { email: email && EMAIL.test(email) ? email : undefined, auth1, session, password };
}

function fromLine(line) {
  const token = [AUTH1, SESSION].find(re => re.test(line));
  if (token) return token === AUTH1 ? { auth1: line } : { session: line };
  const m = line.match(/^([^\s@,:|]+@[^\s@,:|]+?\.[^\s@,:|]+?)\s*(?:----|[|,:\t ])\s*(\S.*)$/);
  if (!m) return null;
  const [, email, rest] = m;
  const parts = rest.split('----').map(p => p.trim()).filter(Boolean);
  const auth1 = parts.find(p => AUTH1.test(p));
  const session = parts.find(p => SESSION.test(p));
  const password = parts.find(p => p !== auth1 && p !== session);
  return { email, ...(auth1 && { auth1 }), ...(session && { session }), ...(password && { password }) };
}

/** Parse pasted text / file content into credential entries; also reports unparsable lines. */
function parseAccounts(text) {
  const trimmed = text.trim();
  if (/^[[{]/.test(trimmed)) {
    try {
      const data = JSON.parse(trimmed);
      const list = Array.isArray(data) ? data : Array.isArray(data.accounts) ? data.accounts : [data];
      const entries = list.map(o => (o && typeof o === 'object' ? fromObject(o) : null));
      return { entries: entries.filter(Boolean), invalid: entries.filter(e => !e).length };
    } catch { /* not JSON: fall through to line parsing */ }
  }
  const entries = [];
  let invalid = 0;
  for (const line of trimmed.split(/\r?\n/).map(l => l.trim()).filter(l => l && !l.startsWith('#'))) {
    const e = fromLine(line);
    if (e) entries.push(e); else invalid++;
  }
  return { entries, invalid };
}

module.exports = { parseAccounts };
