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
let st = { accounts: [], currentId: '', auto: true, threshold: 5, busy: false };

const color = p => (p > 30 ? 'var(--ok)' : p > 10 ? 'var(--warn)' : 'var(--bad)');
const pad = n => String(n).padStart(2, '0');
const date = ms => { const d = new Date(ms); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()); };
function until(unix) {
  if (!unix) return '';
  const s = unix - Date.now() / 1000;
  if (s <= 0) return 'resetting';
  const h = Math.floor(s / 3600);
  return 'resets in ' + (h >= 24 ? Math.floor(h / 24) + 'd ' + (h % 24) + 'h' : h + 'h ' + Math.floor((s % 3600) / 60) + 'm') + ' · ' + date(unix * 1000);
}
function quota(name, pct, reset) {
  const q = el('div', 'q'), row = el('div', 'row');
  row.append(el('span', '', name), el('span', '', pct === undefined ? 'unknown' : Math.round(pct) + '% left'));
  const track = el('div', 'track'), fill = el('div', 'fill');
  fill.style.width = (pct ?? 0) + '%'; fill.style.background = color(pct ?? 0);
  track.append(fill); q.append(row, track);
  if (reset) q.append(el('div', 'sub', until(reset)));
  return q;
}
function expiry(a) {
  if (!a.planEnd) return '';
  const ms = Date.parse(a.planEnd), days = Math.ceil((ms - Date.now()) / 864e5);
  return 'Plan ends ' + date(ms) + (days >= 0 ? ' (' + days + 'd left)' : ' (expired)');
}
function card(a) {
  const c = el('div', 'card' + (a.id === st.currentId ? ' cur' : ''));
  const h = el('div', 'head');
  h.append(el('div', 'mail', a.email || a.label));
  if (a.plan) h.append(el('span', 'tag plan', a.plan));
  if (a.id === st.currentId) h.append(el('span', 'tag now', 'In use'));
  c.append(h);
  const bits = [a.name && a.name !== a.email ? a.name : '', a.checkedAt ? 'checked ' + date(a.checkedAt) : 'never checked'].filter(Boolean);
  c.append(el('div', 'sub', bits.join(' · ')));
  if (a.error) c.append(el('div', 'err', a.error));
  else {
    c.append(quota('Daily', a.daily, a.dailyResetAt));
    c.append(quota('Weekly', a.weekly, a.weeklyResetAt));
    const e = expiry(a); if (e) c.append(el('div', 'sub', e));
  }
  const acts = el('div', 'acts');
  const sw = el('button', 'btn primary', a.id === st.currentId ? 'Re-login' : 'Switch');
  sw.onclick = () => send('switch', { id: a.id });
  const rf = el('button', 'btn', 'Refresh'); rf.onclick = () => send('refresh', { id: a.id });
  const rm = el('button', 'btn ghost', 'Remove'); rm.onclick = () => send('remove', { id: a.id });
  acts.append(sw, rf, el('span', 'sp'), rm);
  for (const b of acts.querySelectorAll('button')) b.disabled = st.busy;
  c.append(acts);
  return c;
}
function render() {
  const root = $('#root'); root.replaceChildren();
  const bar = el('div', 'bar');
  const add = el('button', 'btn primary', 'Import'); add.onclick = () => $('#dlg').showModal();
  const file = el('button', 'btn', 'From file'); file.onclick = () => send('importFile');
  const best = el('button', 'btn', 'Switch best'); best.onclick = () => send('switchBest');
  const all = el('button', 'btn ghost', 'Refresh all'); all.onclick = () => send('refreshAll');
  const more = el('button', 'btn ghost', 'Export'); more.onclick = () => send('export');
  bar.append(add, file, best, el('span', 'sp'), all, more);
  for (const b of [best, all]) b.disabled = st.busy || !st.accounts.length;
  root.append(bar);
  const auto = el('div', 'auto');
  const lab = el('label'); const cb = el('input'); cb.type = 'checkbox'; cb.checked = st.auto; cb.onchange = () => send('setAuto', { value: cb.checked });
  lab.append(cb, el('span', '', 'Auto switch at ≤'));
  const num = el('input'); num.type = 'number'; num.min = 0; num.max = 100; num.value = st.threshold;
  num.onchange = () => send('setThreshold', { value: Number(num.value) });
  auto.append(lab, num, el('span', '', '%'));
  root.append(auto);
  if (st.busy) root.append(el('div', 'sub', st.busy === true ? 'Working…' : st.busy));
  if (!st.accounts.length) root.append(el('div', 'empty', 'No accounts yet. Click Import and paste auth1 tokens, email----password lines or JSON.'));
  for (const a of st.accounts) root.append(card(a));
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
    this.state = { accounts: [], currentId: '', auto: true, threshold: 5, busy: false };
  }

  resolveWebviewView(view) {
    this.view = view;
    view.webview.options = { enableScripts: true };
    const nonce = crypto.randomBytes(16).toString('hex');
    view.webview.html = `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'"><style>${CSS}</style></head><body><div id="root"></div>
<dialog id="dlg"><b>Import accounts</b><div class="hint">One per line, or a JSON array:<br><code>auth1_xxxxxxxx</code><br><code>email----password</code><br><code>email----auth1_xxxxxxxx</code><br><code>devin-session-token$...</code></div><textarea id="txt" spellcheck="false"></textarea><div class="foot"><button class="btn" id="cancel">Cancel</button><button class="btn primary" id="ok">Import</button></div></dialog>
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
