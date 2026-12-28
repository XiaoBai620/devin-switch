const { networkReason } = require('./errors');

/** Latest release via the github.com redirect (the REST API answers 403 once an IP exhausts its 60 requests/hour). */
async function githubLatest(repo, fetchFn = fetch) {
  let res;
  try { res = await fetchFn(`https://github.com/${repo}/releases/latest`, { redirect: 'manual', headers: { 'User-Agent': 'devin-switch' }, signal: AbortSignal.timeout(15000) }); } catch (e) { throw new Error(`无法连接 GitHub(${networkReason(e)})`); }
  const tag = /\/releases\/tag\/([^/?#]+)/.exec(res.headers.get('location') || '')?.[1];
  if (!tag) throw new Error(res.status === 404 || res.status === 200 ? '仓库还没有发布版本' : `GitHub 返回 HTTP ${res.status}`);
  const version = decodeURIComponent(tag).replace(/^v/, '');
  return { version, url: `https://github.com/${repo}/releases/download/${tag}/devin-switch-${version}.vsix` };
}

module.exports = { githubLatest };
