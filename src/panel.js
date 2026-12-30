const vscode = require('vscode');
const crypto = require('crypto');

const CSS = `
:root{--ok:#3fb950;--warn:#d29922;--bad:#f85149}
*{box-sizing:border-box}
body{padding:0 10px 16px;font:12px/1.45 var(--vscode-font-family);color:var(--vscode-foreground)}
button{font:inherit;color:inherit;cursor:pointer}
.top{position:sticky;top:0;z-index:2;background:var(--vscode-sideBar-background);border-bottom:1px solid var(--vscode-widget-border,#3333)}
.bar{padding:10px 0 8px;display:flex;gap:6px;flex-wrap:wrap;align-items:center}
.filt{display:flex;gap:4px;align-items:center;padding:0 0 8px}
.chips{display:flex;gap:4px;flex-wrap:wrap;flex:1}
.chip{border:1px solid var(--vscode-widget-border,#3335);background:transparent;border-radius:10px;padding:0 8px;font-size:11px;line-height:18px;color:var(--vscode-descriptionForeground)}
.chip:hover{background:var(--vscode-toolbar-hoverBackground)}
.chip.on{background:var(--vscode-button-background);border-color:transparent;color:var(--vscode-button-foreground)}
.filt select{font:inherit;font-size:11px;background:var(--vscode-dropdown-background);color:var(--vscode-dropdown-foreground);border:1px solid var(--vscode-dropdown-border,#3335);border-radius:4px;padding:1px 2px}
.btn{background:var(--vscode-button-secondaryBackground);color:var(--vscode-button-secondaryForeground);border:0;border-radius:4px;padding:4px 9px}
.btn:hover{background:var(--vscode-button-secondaryHoverBackground)}
.btn.primary{background:var(--vscode-button-background);color:var(--vscode-button-foreground)}
.btn.primary:hover{background:var(--vscode-button-hoverBackground)}
.btn:disabled{opacity:.5;cursor:default}
.btn.ghost{background:transparent;padding:3px 6px}
.btn.ghost:hover{background:var(--vscode-toolbar-hoverBackground)}
.sp{flex:1}
.plan-free{background:#8b949e33;color:var(--vscode-descriptionForeground)}
.plan-pro{background:#388bfd33;color:#58a6ff}
.plan-max{background:linear-gradient(90deg,#d29922,#f0883e);color:#1b1100;font-weight:600}
.plan-trial{background:#3fb95033;color:#3fb950}
.spin{display:inline-block;width:10px;height:10px;border:2px solid #8886;border-top-color:var(--vscode-button-background);border-radius:50%;animation:sp .8s linear infinite;vertical-align:-1px;margin-right:4px;flex:none}
@keyframes sp{to{transform:rotate(360deg)}}
.page-h{display:flex;align-items:center;gap:6px;padding:10px 0 6px;font-weight:600;font-size:13px}
.group{margin:10px 0 4px;font-size:11px;font-weight:600;color:var(--vscode-descriptionForeground)}
.srow{display:flex;align-items:center;gap:10px;padding:8px 10px;border-radius:6px;background:var(--vscode-editor-background);border:1px solid var(--vscode-widget-border,#3333);margin:4px 0}
.stext{flex:1;min-width:0}.stext .sub{margin:1px 0 0}
.stitle{font-size:12px}
.num{width:52px;background:var(--vscode-input-background);color:var(--vscode-input-foreground);border:1px solid var(--vscode-input-border,#3333);border-radius:3px;padding:2px 4px}
.switch{position:relative;width:30px;height:16px;flex:none}
.switch input{opacity:0;width:0;height:0;position:absolute}
.slider{position:absolute;inset:0;border-radius:8px;background:#8886;cursor:pointer;transition:.15s}
.slider:before{content:'';position:absolute;width:12px;height:12px;left:2px;top:2px;border-radius:50%;background:#fff;transition:.15s}
.switch input:checked+.slider{background:var(--vscode-button-background)}
.switch input:checked+.slider:before{transform:translateX(14px)}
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
.card.mini{display:grid;grid-template-columns:minmax(0,max-content) auto 1fr;gap:4px 10px;align-items:center;padding:5px 8px;margin:5px 0}
.rings{display:flex;gap:4px}
.ring{position:relative;width:34px;height:34px;text-align:center}
.ring svg{display:block;width:34px;height:34px;transform:rotate(-90deg)}
.ring .bg{fill:none;stroke:#8883;stroke-width:4}
.ring .fg{fill:none;stroke-width:4;stroke-linecap:round}
.ring b{position:absolute;left:0;right:0;top:10px;font-size:10px;font-weight:600}
.mini .body{min-width:0}
.mini .mail{font-size:12px}
.mini .btn{padding:2px 7px;font-size:11px}
.mini .tag.now{padding:1px 5px}
.ib{display:inline-flex;align-items:center;justify-content:center;gap:3px;min-width:24px;height:24px;padding:0 5px;border:0;border-radius:4px;background:transparent}
.ib:hover{background:var(--vscode-toolbar-hoverBackground)}
.ib:disabled{opacity:.4;cursor:default}
.ib svg{width:15px;height:15px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.ib.primary{background:var(--vscode-button-background);color:var(--vscode-button-foreground)}
.ib.primary:hover{background:var(--vscode-button-hoverBackground)}
.ib.danger:hover{color:var(--bad)}
.ib.spinning svg{animation:sp .8s linear infinite}
.mini .sub{margin:1px 0 0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.mini .acts{margin:0;gap:4px;justify-self:end}
.mini .ib{min-width:26px;height:22px;border-radius:5px}
.mini .ib.danger{margin-left:4px;opacity:.7}
.mini .ib.danger:hover{opacity:1}
.ib.view svg{fill:currentColor;stroke:none}
.ib.view.on{color:#388bfd}
.ib.view.off{color:#fff}
.ver{font-size:10px;color:var(--vscode-descriptionForeground);white-space:nowrap}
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
let st = { accounts: [], currentId: '', settings: {}, refreshing: [], busy: false, viewMode: 'detailed' };
let page = 'accounts';

const ICONS = {
  switch: 'M8 3 4 7l4 4M4 7h16M16 21l4-4-4-4M20 17H4',
  relogin: 'M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4M10 17l5-5-5-5M15 12H3',
  refresh: 'M21 12a9 9 0 1 1-3-6.7L21 8M21 3v5h-5',
  trash: 'M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6',
  plus: 'M12 5v14M5 12h14',
  file: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M12 18v-6M9 15l3-3 3 3',
  zap: 'M13 2 3 14h9l-1 8 10-12h-9z',
  dot: 'M12 5a7 7 0 1 0 0 14a7 7 0 1 0 0-14z',
  gear: 'M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6'
};
function iconBtn(name, title, cls, onclick, label) {
  const b = el('button', 'ib ' + (cls || '')); b.title = title; b.setAttribute('aria-label', title);
  const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path');
  svg.setAttribute('viewBox', '0 0 24 24'); p.setAttribute('d', ICONS[name]); svg.append(p); b.append(svg);
  if (label) b.append(label);
  b.onclick = onclick;
  return b;
}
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
  box.append(svg, el('b', '', pct === undefined ? '?' : Math.round(pct))); box.title = name + '额度';
  return box;
}
function shortUntil(unix) {
  if (!unix) return '';
  const s = unix - Date.now() / 1000;
  if (s <= 0) return '重置中';
  const h = Math.floor(s / 3600);
  return h >= 24 ? Math.floor(h / 24) + '天' + (h % 24) + '时' : h + '时' + Math.floor((s % 3600) / 60) + '分';
}
const PLANS = { max: 'Max', pro: 'Pro', trial: 'Trial', free: 'Free' };
const planKey = a => { const p = (a.plan || '').toLowerCase(); return p.includes('max') ? 'max' : p.includes('pro') ? 'pro' : p.includes('trial') ? 'trial' : 'free'; };
function planTag(plan) { return el('span', 'tag plan-' + planKey({ plan }), plan); }
const ui = { plan: 'all', sort: 'import', ...(vscode.getState() || {}) };
const setUi = patch => { Object.assign(ui, patch); vscode.setState(ui); render(); };
const low = a => Math.min(a.daily ?? -1, a.weekly ?? -1);
const SORTS = {
  import: ['导入顺序', null],
  remain: ['剩余额度 多→少', (a, b) => low(b) - low(a)],
  daily: ['日额度 多→少', (a, b) => (b.daily ?? -1) - (a.daily ?? -1)],
  weekly: ['周额度 多→少', (a, b) => (b.weekly ?? -1) - (a.weekly ?? -1)],
  expiry: ['到期时间 近→远', (a, b) => (a.planEnd ? Date.parse(a.planEnd) : Infinity) - (b.planEnd ? Date.parse(b.planEnd) : Infinity)],
  plan: ['套餐 Max→Free', (a, b) => Object.keys(PLANS).indexOf(planKey(a)) - Object.keys(PLANS).indexOf(planKey(b)) || low(b) - low(a)],
  email: ['邮箱 A→Z', (a, b) => (a.email || a.label).localeCompare(b.email || b.label)]
};
function filterBar() {
  const f = el('div', 'filt'), chips = el('div', 'chips');
  const count = {}; for (const a of st.accounts) count[planKey(a)] = (count[planKey(a)] || 0) + 1;
  if (ui.plan !== 'all' && !count[ui.plan]) ui.plan = 'all';
  const chip = (key, text) => { const b = el('button', 'chip' + (ui.plan === key ? ' on' : ''), text); b.onclick = () => setUi({ plan: key }); chips.append(b); };
  chip('all', '全部 ' + st.accounts.length);
  for (const k in PLANS) if (count[k]) chip(k, PLANS[k] + ' ' + count[k]);
  const sel = el('select'); sel.title = '排序方式';
  for (const k in SORTS) { const o = el('option', '', SORTS[k][0]); o.value = k; o.selected = ui.sort === k; sel.append(o); }
  sel.onchange = () => setUi({ sort: sel.value });
  f.append(chips, sel);
  return f;
}
function visibleAccounts() {
  const list = st.accounts.filter(a => ui.plan === 'all' || planKey(a) === ui.plan);
  const cmp = SORTS[ui.sort] && SORTS[ui.sort][1];
  return cmp ? list.sort(cmp) : list;
}
function actions(a, switchText) {
  const cur = a.id === st.currentId, spinning = st.refreshing.includes(a.id);
  const acts = el('div', 'acts');
  if (st.viewMode === 'compact') {
    acts.append(
      iconBtn(cur ? 'relogin' : 'switch', cur ? '重新登录' : switchText, 'primary', () => send('switch', { id: a.id })),
      iconBtn('refresh', spinning ? '刷新中…' : '刷新', spinning ? 'spinning' : '', () => send('refresh', { id: a.id })),
      iconBtn('trash', '删除', 'danger', () => send('remove', { id: a.id })));
    acts.children[0].disabled = st.busy; acts.children[1].disabled = spinning; acts.children[2].disabled = st.busy;
    return acts;
  }
  const sw = el('button', 'btn primary', cur ? '重新登录' : switchText); sw.onclick = () => send('switch', { id: a.id }); sw.disabled = st.busy;
  const rf = el('button', 'btn', spinning ? '刷新中…' : '刷新'); rf.onclick = () => send('refresh', { id: a.id }); rf.disabled = spinning;
  const rm = el('button', 'btn ghost', '删除'); rm.onclick = () => send('remove', { id: a.id }); rm.disabled = st.busy;
  acts.append(sw, rf, el('span', 'sp'), rm);
  return acts;
}
function miniCard(a) {
  const cur = a.id === st.currentId;
  const c = el('div', 'card mini' + (cur ? ' cur' : ''));
  const rings = el('div', 'rings');
  if (a.daily === undefined && a.weekly === undefined) { const e = el('div', a.error ? 'err' : 'sub', a.error ? '出错' : '—'); e.style.width = '82px'; rings.append(e); }
  else { rings.append(ring('日', a.daily), ring('周', a.weekly)); if (a.error) rings.style.opacity = '.45'; }
  const body = el('div', 'body'), h = el('div', 'head');
  h.append(el('div', 'mail', a.email || a.label));
  if (st.refreshing.includes(a.id)) h.prepend(el('span', 'spin'));
  if (a.plan) h.append(planTag(a.plan));
  if (cur) h.append(el('span', 'tag now', '使用中'));
  body.append(h);
  const info = a.error ? '刷新失败:' + a.error : [a.dailyResetAt ? '日' + shortUntil(a.dailyResetAt) : '', a.weeklyResetAt ? '周' + shortUntil(a.weeklyResetAt) : '', a.planEnd ? '至' + date(Date.parse(a.planEnd)).slice(2, 10) : ''].filter(Boolean).join(' · ');
  const sub = el('div', a.error ? 'err' : 'sub', info);
  if (a.error) sub.style.margin = '1px 0 0';
  body.append(sub);
  c.title = [a.email || a.label, '检查于 ' + (a.checkedAt ? date(a.checkedAt) : '从未'), a.planEnd ? expiry(a) : ''].filter(Boolean).join(String.fromCharCode(10));
  c.append(body, rings, actions(a, '切换'));
  return c;
}
function card(a) {
  if (st.viewMode === 'compact') return miniCard(a);
  const c = el('div', 'card' + (a.id === st.currentId ? ' cur' : ''));
  const h = el('div', 'head');
  if (st.refreshing.includes(a.id)) h.append(el('span', 'spin'));
  h.append(el('div', 'mail', a.email || a.label));
  if (a.plan) h.append(planTag(a.plan));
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
  c.append(actions(a, '切换到此账号'));
  return c;
}
function row(title, desc, control) {
  const r = el('div', 'srow'), t = el('div', 'stext');
  t.append(el('div', 'stitle', title)); if (desc) t.append(el('div', 'sub', desc));
  r.append(t, control);
  return r;
}
function toggle(key) {
  const l = el('label', 'switch'), i = el('input'); i.type = 'checkbox'; i.checked = !!st.settings[key];
  i.onchange = () => send('setConfig', { key, value: i.checked });
  l.append(i, el('span', 'slider'));
  return l;
}
function numberBox(key, min, max) {
  const i = el('input', 'num'); i.type = 'number'; i.min = min; i.max = max; i.value = st.settings[key];
  i.onchange = () => send('setConfig', { key, value: Number(i.value) });
  return i;
}
function linkBtn(text, type) { const b = el('button', 'btn', text); b.onclick = () => send(type); return b; }
function settingsPage(root) {
  const h = el('div', 'page-h'), back = el('button', 'btn ghost', '← 返回'); back.onclick = () => { page = 'accounts'; render(); };
  h.append(back, el('span', '', '设置'));
  root.append(h);
  root.append(el('div', 'group', '额度刷新'));
  root.append(row('后台自动刷新(分钟)', '定时更新所有账号额度,0 为关闭。每个账号同一时间只查一次,单次最多等 60 秒', numberBox('autoRefreshMinutes', 0, 1440)));
  root.append(el('div', 'group', '自动切号'));
  root.append(row('额度不足时自动切号', '只在成功查到额度、低于阈值且连续 2 次确认后才切换;查询失败绝不切号;切换后冷却 5 分钟', toggle('autoSwitch')));
  root.append(row('切换阈值(%)', '日额度或周额度剩余 ≤ 此值视为不足', numberBox('thresholdPercent', 0, 100)));
  root.append(row('检查间隔(分钟)', '自动切号的检查周期', numberBox('checkIntervalMinutes', 1, 1440)));
  root.append(el('div', 'group', '更新'));
  root.append(row('自动安装更新', '关闭后发现新版本会先询问', toggle('autoUpdate')));
  root.append(row('检查更新', '当前版本 v' + (st.version || ''), linkBtn('立即检查', 'checkUpdate')));
  root.append(el('div', 'group', '数据与诊断'));
  root.append(row('导出账号', '导出文件包含明文凭据', linkBtn('导出', 'export')));
  root.append(row('运行日志', '查看刷新与切号记录', linkBtn('打开', 'showLog')));
}
function accountsPage(root) {
  const bar = el('div', 'bar');
  const compact = st.viewMode === 'compact';
  const add = iconBtn('plus', '导入账号', 'primary', () => $('#dlg').showModal());
  const file = iconBtn('file', '文件导入', '', () => send('importFile'));
  const best = iconBtn('zap', '切换最优:切到「日/周额度中较低者」剩余最多的账号(额度相同时优先 Max、Pro);不会选中查询失败或额度不足的账号', '', () => send('switchBest'));
  const running = !!st.progress;
  const all = iconBtn('refresh', running ? '刷新中 ' + st.progress.done + '/' + st.progress.total : '刷新全部', running ? 'spinning' : '', () => send('refreshAll'), running ? st.progress.done + '/' + st.progress.total : '');
  all.disabled = running;
  const view = iconBtn('dot', compact ? '当前:简约视图(点击切换到详细)' : '当前:详细视图(点击切换到简约)', 'view ' + (compact ? 'on' : 'off'), () => send('setView', { value: compact ? 'detailed' : 'compact' }));
  const gear = iconBtn('gear', '设置', '', () => { page = 'settings'; render(); });
  const ver = el('span', 'ver', 'v' + (st.version || '')); ver.title = '自动切号:' + (st.settings.autoSwitch ? '开' : '关');
  bar.append(add, file, best, el('span', 'sp'), ver, all, view, gear);
  best.disabled = st.busy || !st.accounts.length;
  const top = el('div', 'top');
  top.append(bar);
  if (st.accounts.length > 1) top.append(filterBar());
  root.append(top);
  if (st.busy) root.append(el('div', 'sub', st.busy === true ? '处理中…' : st.busy));
  if (!st.accounts.length) root.append(el('div', 'empty', '还没有账号。点击左上角的 + 图标,粘贴 auth1 令牌、邮箱----密码,或 JSON。'));
  const shown = visibleAccounts();
  if (st.accounts.length && !shown.length) root.append(el('div', 'empty', '没有符合筛选条件的账号'));
  for (const a of shown) root.append(card(a));
}
function render() {
  if (page === 'settings' && document.activeElement && document.activeElement.type === 'number') return;
  const root = $('#root'); root.replaceChildren();
  (page === 'settings' ? settingsPage : accountsPage)(root);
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
    this.state = { accounts: [], currentId: '', settings: {}, refreshing: [], busy: false, viewMode: 'detailed' };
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
