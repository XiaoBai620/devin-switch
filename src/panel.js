const vscode = require('vscode');
const crypto = require('crypto');

const CSS = `
:root{--ok:#3fb950;--warn:#d29922;--bad:#f85149}
*{box-sizing:border-box}
body{padding:0 10px 16px;font:12px/1.45 var(--vscode-font-family);color:var(--vscode-foreground)}
button{font:inherit;color:inherit;cursor:pointer}
.bar{position:sticky;top:0;z-index:2;background:var(--vscode-sideBar-background);padding:10px 0 8px;display:flex;gap:6px;flex-wrap:wrap;align-items:center;border-bottom:1px solid var(--vscode-widget-border,#3333)}
.btn{background:var(--vscode-button-secondaryBackground);color:var(--vscode-button-secondaryForeground);border:0;border-radius:4px;padding:4px 9px}
.btn:hover{background:var(--vscode-button-secondaryHoverBackground)}
.btn.primary{background:var(--vscode-button-background);color:var(--vscode-button-foreground)}
.btn.primary:hover{background:var(--vscode-button-hoverBackground)}
.btn:disabled{opacity:.5;cursor:default}
.btn.ghost{background:transparent;padding:3px 6px}
.btn.ghost:hover{background:var(--vscode-toolbar-hoverBackground)}
.sp{flex:1}
.auto{display:flex;align-items:center;gap:6px;margin:10px 0;padding:8px 10px;border-radius:6px;background:var(--vscode-editor-background);border:1px solid var(--vscode-widget-border,#3333)}
.auto label{display:flex;align-items:center;gap:6px;cursor:pointer;flex:1}
.auto input[type=number]{width:44px;background:var(--vscode-input-background);color:var(--vscode-input-foreground);border:1px solid var(--vscode-input-border,#3333);border-radius:3px;padding:2px 4px}
.card{margin:8px 0;padding:10px;border-radius:6px;background:var(--vscode-editor-background);border:1px solid var(--vscode-widget-border,#3333)}
.card.cur{border-color:var(--vscode-focusBorder)}
.head{display:flex;align-items:center;gap:6px}
.mail{font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1}
.tag{font-size:10px;padding:1px 6px;border-radius:9px;white-space:nowrap}
.plan{background:var(--vscode-badge-background);color:var(--vscode-badge-foreground)}
.now{background:var(--ok);color:#000}
.sub{color:var(--vscode-descriptionForeground);margin:2px 0 6px;font-size:11px}
.q{margin:6px 0}
.q .row{display:flex;justify-content:space-between;font-size:11px;margin-bottom:2px}
.q .row span:last-child{color:var(--vscode-descriptionForeground)}
.track{height:6px;border-radius:3px;background:var(--vscode-progressBar-background,#888)22;overflow:hidden;background:#8883}
.fill{height:100%;border-radius:3px}
.err{color:var(--bad);font-size:11px;margin:6px 0;word-break:break-word}
.acts{display:flex;gap:4px;margin-top:8px}
.card.mini{display:grid;grid-template-columns:auto 1fr;gap:4px 10px;align-items:center;padding:8px 10px}
.rings{display:flex;gap:6px}
.ring{position:relative;width:38px;text-align:center}
.ring svg{display:block;width:38px;height:38px;transform:rotate(-90deg)}
.ring .bg{fill:none;stroke:#8883;stroke-width:4}
.ring .fg{fill:none;stroke-width:4;stroke-linecap:round}
.ring b{position:absolute;left:0;right:0;top:11px;font-size:10px;font-weight:600}
.ring i{display:block;font-style:normal;font-size:10px;color:var(--vscode-descriptionForeground);margin-top:1px}
.mini .body{min-width:0}
.mini .mail{font-size:12px}
.mini .acts{margin-top:4px}
.mini .btn{padding:2px 7px;font-size:11px}
.mini .tag.now{padding:1px 5px}
.empty{text-align:center;color:var(--vscode-descriptionForeground);padding:28px 8px}
dialog{width:calc(100% - 24px);max-width:420px;padding:12px;border-radius:6px;border:1px solid var(--vscode-focusBorder);background:var(--vscode-editor-background);color:var(--vscode-foreground)}
dialog::backdrop{background:#0008}
textarea{width:100%;height:150px;resize:vertical;background:var(--vscode-input-background);color:var(--vscode-input-foreground);border:1px solid var(--vscode-input-border,#3333);border-radius:4px;padding:6px;font:11px var(--vscode-editor-font-family)}
.hint{color:var(--vscode-descriptionForeground);font-size:11px;margin:6px 0}
.hint code{font-family:var(--vscode-editor-font-family)}
.foot{display:flex;justify-content:flex-end;gap:6px;margin-top:8px}
`;

const SCRIPT = `
const vscode = acquireVsCodeApi();
const $ = (s, el = document) => el.querySelector(s);
const send = (type, extra) => vscode.postMessage({ type, ...extra });
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
let st = { accounts: [], currentId: '', auto: true, threshold: 5, busy: false, viewMode: 'detailed' };

const color = p => (p > 30 ? 'var(--ok)' : p > 10 ? 'var(--warn)' : 'var(--bad)');
const pad = n => String(n).padStart(2, '0');
const date = ms => { const d = new Date(ms); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()); };
function until(unix) {
  if (!unix) return '';
  const s = unix - Date.now() / 1000;
  if (s <= 0) return '重置中';
  const h = Math.floor(s / 3600);
  return (h >= 24 ? Math.floor(h / 24) + '天' + (h % 24) + '小时' : h + '小时' + Math.floor((s % 3600) / 60) + '分') + '后重置 · ' + date(unix * 1000);
}
function quota(name, pct, reset) {
  const q = el('div', 'q'), row = el('div', 'row');
  row.append(el('span', '', name), el('span', '', pct === undefined ? '未知' : '剩余 ' + Math.round(pct) + '%'));
  const track = el('div', 'track'), fill = el('div', 'fill');
  fill.style.width = (pct ?? 0) + '%'; fill.style.background = color(pct ?? 0);
  track.append(fill); q.append(row, track);
  if (reset) q.append(el('div', 'sub', until(reset)));
  return q;
}
function expiry(a) {
  if (!a.planEnd) return '';
  const ms = Date.parse(a.planEnd), days = Math.ceil((ms - Date.now()) / 864e5);
  return '到期时间 ' + date(ms) + (days >= 0 ? '（还剩 ' + days + ' 天）' : '（已过期）');
}
function ring(name, pct) {
  const NS = 'http://www.w3.org/2000/svg', R = 15, C = 2 * Math.PI * R;
  const box = el('div', 'ring');
  const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', '0 0 38 38');
  const mk = (cls, extra) => { const c = document.createElementNS(NS, 'circle'); c.setAttribute('class', cls); c.setAttribute('cx', 19); c.setAttribute('cy', 19); c.setAttribute('r', R); for (const k in extra) c.setAttribute(k, extra[k]); return c; };
  svg.append(mk('bg', {}), mk('fg', { stroke: color(pct ?? 0), 'stroke-dasharray': C, 'stroke-dashoffset': C * (1 - (pct ?? 0) / 100) }));
  box.append(svg, el('b', '', pct === undefined ? '?' : Math.round(pct)), el('i', '', name));
  return box;
}
function shortUntil(unix) {
  if (!unix) return '';
  const s = unix - Date.now() / 1000;
  if (s <= 0) return '重置中';
  const h = Math.floor(s / 3600);
  return h >= 24 ? Math.floor(h / 24) + '天' + (h % 24) + '时' : h + '时' + Math.floor((s % 3600) / 60) + '分';
}
function miniCard(a) {
  const cur = a.id === st.currentId;
  const c = el('div', 'card mini' + (cur ? ' cur' : ''));
  const rings = el('div', 'rings');
  if (a.daily === undefined && a.weekly === undefined) { const e = el('div', a.error ? 'err' : 'sub', a.error ? '出错' : '—'); e.style.width = '82px'; rings.append(e); }
  else { rings.append(ring('日', a.daily), ring('周', a.weekly)); if (a.error) rings.style.opacity = '.45'; }
  const body = el('div', 'body'), h = el('div', 'head');
  h.append(el('div', 'mail', a.email || a.label));
  if (a.plan) h.append(el('span', 'tag plan', a.plan));
  if (cur) h.append(el('span', 'tag now', '使用中'));
  body.append(h);
  const info = a.error ? '刷新失败:' + a.error : ['日 ' + shortUntil(a.dailyResetAt) + '后重置', '周 ' + shortUntil(a.weeklyResetAt) + '后重置', a.planEnd ? '到期 ' + date(Date.parse(a.planEnd)).slice(0, 10) : ''].filter(x => x.trim().length > 2).join(' · ');
  const sub = el('div', a.error ? 'err' : 'sub', info); sub.style.margin = '2px 0';
  body.append(sub);
  const acts = el('div', 'acts');
  const sw = el('button', 'btn primary', cur ? '重新登录' : '切换'); sw.onclick = () => send('switch', { id: a.id });
  const rf = el('button', 'btn', '刷新'); rf.onclick = () => send('refresh', { id: a.id });
  const rm = el('button', 'btn ghost', '删除'); rm.onclick = () => send('remove', { id: a.id });
  acts.append(sw, rf, el('span', 'sp'), rm);
  for (const b of acts.querySelectorAll('button')) b.disabled = st.busy;
  body.append(acts);
  c.title = [a.email || a.label, '检查于 ' + (a.checkedAt ? date(a.checkedAt) : '从未'), a.planEnd ? expiry(a) : ''].filter(Boolean).join(String.fromCharCode(10));
  c.append(rings, body);
  return c;
}
function card(a) {
  if (st.viewMode === 'compact') return miniCard(a);
  const c = el('div', 'card' + (a.id === st.currentId ? ' cur' : ''));
  const h = el('div', 'head');
  h.append(el('div', 'mail', a.email || a.label));
  if (a.plan) h.append(el('span', 'tag plan', a.plan));
  if (a.id === st.currentId) h.append(el('span', 'tag now', '使用中'));
  c.append(h);
  const bits = [a.name && a.name !== a.email ? a.name : '', a.checkedAt ? '检查于 ' + date(a.checkedAt) : '从未检查'].filter(Boolean);
  c.append(el('div', 'sub', bits.join(' · ')));
  if (a.error) c.append(el('div', 'err', '最近一次刷新失败:' + a.error));
  if (a.daily !== undefined || a.weekly !== undefined) {
    c.append(quota('日额度', a.daily, a.dailyResetAt));
    c.append(quota('周额度', a.weekly, a.weeklyResetAt));
    const e = expiry(a); if (e) c.append(el('div', 'sub', e));
  }
  const acts = el('div', 'acts');
  const sw = el('button', 'btn primary', a.id === st.currentId ? '重新登录' : '切换到此账号');
  sw.onclick = () => send('switch', { id: a.id });
  const rf = el('button', 'btn', '刷新'); rf.onclick = () => send('refresh', { id: a.id });
  const rm = el('button', 'btn ghost', '删除'); rm.onclick = () => send('remove', { id: a.id });
  acts.append(sw, rf, el('span', 'sp'), rm);
  for (const b of acts.querySelectorAll('button')) b.disabled = st.busy;
  c.append(acts);
  return c;
}
function render() {
  const root = $('#root'); root.replaceChildren();
  const bar = el('div', 'bar');
  const add = el('button', 'btn primary', '导入'); add.onclick = () => $('#dlg').showModal();
  const file = el('button', 'btn', '文件导入'); file.onclick = () => send('importFile');
  const best = el('button', 'btn', '切换最优'); best.onclick = () => send('switchBest');
  const all = el('button', 'btn ghost', '刷新'); all.onclick = () => send('refreshAll');
  const more = el('button', 'btn ghost', '导出'); more.onclick = () => send('export');
  const view = el('button', 'btn ghost', st.viewMode === 'compact' ? '详细' : '简约'); view.onclick = () => send('setView', { value: st.viewMode === 'compact' ? 'detailed' : 'compact' });
  bar.append(add, file, best, el('span', 'sp'), all, view, more);
  for (const b of [best, all]) b.disabled = st.busy || !st.accounts.length;
  root.append(bar);
  const auto = el('div', 'auto');
  const lab = el('label'); const cb = el('input'); cb.type = 'checkbox'; cb.checked = st.auto; cb.onchange = () => send('setAuto', { value: cb.checked });
  lab.append(cb, el('span', '', '额度低于或等于'));
  const num = el('input'); num.type = 'number'; num.min = 0; num.max = 100; num.value = st.threshold;
  num.onchange = () => send('setThreshold', { value: Number(num.value) });
  auto.append(lab, num, el('span', '', '% 时自动切号'));
  root.append(auto);
  if (st.busy) root.append(el('div', 'sub', st.busy === true ? '处理中…' : st.busy));
  if (!st.accounts.length) root.append(el('div', 'empty', '还没有账号。点击“导入账号”,粘贴 auth1 令牌、邮箱----密码,或 JSON。'));
  for (const a of st.accounts) root.append(card(a));
  const foot = el('div', 'sub'); foot.style.textAlign = 'center'; foot.style.marginTop = '12px';
  const upd = el('a', '', '检查更新'); upd.href = '#'; upd.onclick = e => { e.preventDefault(); send('checkUpdate'); };
  const lg = el('a', '', '日志'); lg.href = '#'; lg.onclick = e => { e.preventDefault(); send('showLog'); };
  foot.append('v' + (st.version || '') + ' · ', upd, ' · ', lg);
  root.append(foot);
}
$('#cancel').onclick = () => $('#dlg').close();
$('#ok').onclick = () => { const t = $('#txt').value; if (t.trim()) send('import', { text: t }); $('#txt').value = ''; $('#dlg').close(); };
addEventListener('message', e => { if (e.data.type === 'state') { st = e.data.state; render(); } });
setInterval(() => st.accounts.length && render(), 60000);
send('ready');
`;

class AccountsPanel {
  constructor(handlers) {
    this.handlers = handlers;
    this.view = undefined;
    this.state = { accounts: [], currentId: '', auto: true, threshold: 5, busy: false, viewMode: 'detailed' };
  }

  resolveWebviewView(view) {
    this.view = view;
    view.webview.options = { enableScripts: true };
    const nonce = crypto.randomBytes(16).toString('hex');
    view.webview.html = `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'"><style>${CSS}</style></head><body><div id="root"></div>
<dialog id="dlg"><b>导入账号</b><div class="hint">每行一个账号,或粘贴 JSON 数组:<br><code>auth1_xxxxxxxx</code><br><code>email----password</code><br><code>email----auth1_xxxxxxxx</code><br><code>devin-session-token$...</code></div><textarea id="txt" spellcheck="false"></textarea><div class="foot"><button class="btn" id="cancel">取消</button><button class="btn primary" id="ok">导入</button></div></dialog>
<script nonce="${nonce}">${SCRIPT}</script></body></html>`;
    view.webview.onDidReceiveMessage(m => (m.type === 'ready' ? this.push() : this.handlers[m.type]?.(m)));
    view.onDidChangeVisibility(() => view.visible && this.push());
  }

  update(state) {
    this.state = state;
    this.push();
  }

  push() {
    this.view?.webview.postMessage({ type: 'state', state: this.state });
  }
}

module.exports = { AccountsPanel };
