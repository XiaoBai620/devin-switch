const vscode = require('vscode');
const fs = require('fs/promises');
const { Store } = require('./store');
const { parseAccounts } = require('./importer');
const { switchTo, fetchQuota } = require('./switcher');
const { AccountsPanel } = require('./panel');
const { checkForUpdate } = require('./updater');
const { log, showLog } = require('./log');
const crypto = require('crypto');

const LEASE_KEY = 'devinSwitch.leader';

const STALE_MS = 10 * 60 * 1000;
const COOLDOWN_MS = 5 * 60 * 1000;
const CONFIRM_TICKS = 2;
const cfg = () => vscode.workspace.getConfiguration('devinSwitch');
const remaining = a => Math.min(a.daily ?? 100, a.weekly ?? 100);
const label = a => a.email || `auth1…${a.auth1Tail || a.id.slice(0, 6)}`;
const TIER = { max: 3, pro: 2, trial: 1 };
const tier = a => TIER[Object.keys(TIER).find(k => (a.plan || '').toLowerCase().includes(k))] || 0;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Number(v) || 0));
const SETTINGS = {
  autoSwitch: v => !!v,
  thresholdPercent: v => clamp(v, 0, 100),
  checkIntervalMinutes: v => clamp(v, 1, 1440),
  autoRefreshMinutes: v => clamp(v, 0, 1440),
  autoUpdate: v => !!v,
};
const REFRESH_CAP_MS = 60000;
const REFRESH_CONCURRENCY = 4;
const withTimeout = (p, ms, message) => {
  let t;
  return Promise.race([p, new Promise((_, reject) => { t = setTimeout(() => reject(new Error(message)), ms); })]).finally(() => clearTimeout(t));
};
const fmt = v => (v === undefined ? '?' : `${Math.round(v)}%`);

function activate(context) {
  const store = new Store(context);
  const status = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
  status.command = 'devinSwitch.focus';
  let lastSwitchAt = 0;
  let busy = false;
  let busyText = false;
  let panel;
  const windowId = crypto.randomUUID();
  let leading = false;
  let lowStreak = 0;
  let progress;
  let allRun;
  const inflight = new Map();

  /** All windows share one login and one account list, so only one window may run auto switching at a time. */
  async function isLeader() {
    const lease = context.globalState.get(LEASE_KEY);
    const now = Date.now();
    const ttl = cfg().get('checkIntervalMinutes') * 2 * 60 * 1000 + 30000;
    if (lease && lease.id !== windowId && now - lease.ts < ttl) {
      leading = false;
      return false;
    }
    await context.globalState.update(LEASE_KEY, { id: windowId, ts: now });
    if (!leading) log(`此窗口(${windowId.slice(0, 8)})开始负责自动切号`);
    leading = true;
    return true;
  }

  const render = () => {
    const cur = store.get(store.currentId);
    status.text = cur ? `$(account) ${label(cur)}  D ${fmt(cur.daily)} · W ${fmt(cur.weekly)}` : '$(account) Devin Switch';
    status.tooltip = cur ? `${label(cur)} ${cur.plan || ''}\n点击打开 Devin Switch` : '点击打开 Devin Switch';
    status.show();
    panel.update({
      accounts: store.list().map(a => ({ ...a, label: label(a) })),
      currentId: store.currentId,
      settings: Object.fromEntries(Object.keys(SETTINGS).map(k => [k, cfg().get(k)])),
      refreshing: [...inflight.keys()],
      progress,
      busy: busyText,
      viewMode: context.globalState.get('devinSwitch.viewMode', 'detailed'),
      version: context.extension.packageJSON.version,
    });
  };

  const work = async (text, fn) => {
    if (busy) return vscode.window.showWarningMessage('Devin Switch 正在处理,请稍后再试。');
    busy = true; busyText = text; render();
    try { return await fn(); } catch (e) { log(`操作失败:${e.message}`); vscode.window.showErrorMessage(`Devin Switch:${e.message}`); } finally { busy = false; busyText = false; render(); }
  };

  /** One lookup per account at a time; never blocks the UI and always ends (hard cap) so a hung request cannot freeze a card. */
  function refreshOne(account) {
    if (inflight.has(account.id)) return inflight.get(account.id);
    const run = withTimeout(fetchQuota(store, account), REFRESH_CAP_MS, `查询超时(${REFRESH_CAP_MS / 1000} 秒无结果)`).then(async q => {
      await store.patch(account.id, { ...q, email: account.email || q.email, error: undefined, checkedAt: Date.now() });
      log(`额度 ${label(account)} ${q.plan || ''} 日 ${fmt(q.daily)} 周 ${fmt(q.weekly)}`);
    }, async e => {
      await store.patch(account.id, { error: e.message, checkedAt: Date.now() });
      log(`额度查询失败 ${label(account)}:${e.message}`);
    }).finally(() => { inflight.delete(account.id); render(); });
    inflight.set(account.id, run);
    render();
    return run;
  }

  function refreshAll(onlyStale = false) {
    if (allRun) return onlyStale ? allRun : allRun.then(() => refreshAll());
    return allRun = (async () => {
      const targets = store.list().filter(a => !onlyStale || !a.checkedAt || a.error || Date.now() - a.checkedAt > STALE_MS);
      progress = { done: 0, total: targets.length }; render();
      let next = 0;
      const worker = async () => { while (next < targets.length) { await refreshOne(targets[next++]); progress.done++; render(); } };
      await Promise.all(Array.from({ length: Math.min(REFRESH_CONCURRENCY, targets.length) }, worker));
    })().finally(() => { allRun = undefined; progress = undefined; render(); });
  }

  async function switchAccount(account) {
    busyText = `正在切换到 ${label(account)}…`; render();
    log(`开始切换到 ${label(account)}`);
    await switchTo(store, account);
    log(`已切换到 ${label(account)}`);
    lastSwitchAt = Date.now();
    lowStreak = 0;
    await new Promise(r => setTimeout(r, 2500));
    await refreshOne(store.get(account.id));
  }

  async function switchBest(auto, reason) {
    busyText = '正在检查额度…'; render();
    await refreshAll(true);
    const threshold = cfg().get('thresholdPercent');
    const best = store.list().filter(a => a.id !== store.currentId && !a.error && remaining(a) > threshold).sort((a, b) => remaining(b) - remaining(a) || tier(b) - tier(a))[0];
    if (!best) throw new Error('没有其他还有剩余额度的账号');
    log(`${auto ? '自动' : '手动'}切换最优账号,原因:${reason || '用户操作'},选中 ${label(best)}(剩余 ${fmt(remaining(best))})`);
    await switchAccount(best);
    vscode.window.showInformationMessage(`${auto ? '额度不足,已自动切换到' : '已切换到'} ${label(store.get(best.id))}`);
  }

  async function autoTick() {
    const cur = store.get(store.currentId);
    if (busy || !cfg().get('autoSwitch') || !cur || Date.now() - lastSwitchAt < COOLDOWN_MS || !(await isLeader())) return;
    try {
      await refreshOne(cur);
      await refreshAll(true);
      const fresh = store.get(cur.id);
      if (fresh.error) return log(`当前账号额度查询失败,本次不切号(只有查到额度不足才会自动切号)`);
      const threshold = cfg().get('thresholdPercent');
      if (remaining(fresh) > threshold) { lowStreak = 0; return; }
      lowStreak++;
      if (lowStreak < CONFIRM_TICKS) return log(`${label(fresh)} 额度偏低(日 ${fmt(fresh.daily)} 周 ${fmt(fresh.weekly)}),需连续 ${CONFIRM_TICKS} 次确认才切号(${lowStreak}/${CONFIRM_TICKS})`);
      lowStreak = 0;
      busy = true;
      await switchBest(true, `${label(fresh)} 日 ${fmt(fresh.daily)} 周 ${fmt(fresh.weekly)} ≤ ${threshold}%,已连续 ${CONFIRM_TICKS} 次确认`);
    } catch (e) {
      log(`自动切号失败:${e.message}`);
      vscode.window.showWarningMessage(`Devin Switch 自动切号失败:${e.message}`);
      lastSwitchAt = Date.now();
    } finally { busy = false; busyText = false; render(); }
  }

  async function importText(text) {
    const { entries, invalid } = parseAccounts(text);
    if (!entries.length) return vscode.window.showWarningMessage(`没有识别到有效账号(${invalid} 行无法识别)。`);
    await work('正在导入…', async () => {
      let created = 0;
      const ids = [];
      for (const e of entries) {
        const { account, created: isNew } = await store.upsert(e);
        ids.push(account.id);
        if (isNew) created++;
      }
      busyText = `正在登录并获取账号信息(共 ${ids.length} 个)…`; render();
      await refreshAll(true);
      const failed = ids.map(id => store.get(id)).filter(a => a.error);
      const summary = `导入完成:新增 ${created} 个,更新 ${entries.length - created} 个,跳过 ${invalid} 行,失败 ${failed.length} 个。`;
      log(summary);
      if (!failed.length) { vscode.window.showInformationMessage(summary); return; }
      const detail = failed.slice(0, 5).map(a => `${label(a)}:${a.error}`).join('\n');
      vscode.window.showWarningMessage(`${summary}\n${detail}${failed.length > 5 ? '\n…其余请在面板中查看' : ''}`);
    });
  }

  async function importFile() {
    const [uri] = (await vscode.window.showOpenDialog({ canSelectMany: false, filters: { Accounts: ['txt', 'json', 'csv'] } })) || [];
    if (uri) await importText(await fs.readFile(uri.fsPath, 'utf8'));
  }

  async function exportAccounts() {
    const uri = await vscode.window.showSaveDialog({ filters: { JSON: ['json'] }, defaultUri: vscode.Uri.file('devin-switch-accounts.json') });
    if (!uri) return;
    const out = await Promise.all(store.list().map(async a => ({ email: a.email || undefined, ...(await store.credentials(a.id)) })));
    await fs.writeFile(uri.fsPath, JSON.stringify(out, null, 2), 'utf8');
    vscode.window.showWarningMessage('导出的文件包含明文凭据,请妥善保管。');
  }

  async function removeAccount(id) {
    const a = store.get(id);
    if (a && (await vscode.window.showWarningMessage(`删除账号 ${label(a)}?`, { modal: true }, '删除')) === '删除') { await store.remove(id); render(); }
  }

  const setting = (key, value) => cfg().update(key, value, vscode.ConfigurationTarget.Global).then(render);
  const setView = value => context.globalState.update('devinSwitch.viewMode', value).then(render);

  const handlers = {
    switch: m => work('正在切换…', async () => { await switchAccount(store.get(m.id)); vscode.window.showInformationMessage(`已切换到 ${label(store.get(m.id))}`); }),
    switchBest: () => work('正在切换…', () => switchBest(false)),
    refresh: m => refreshOne(store.get(m.id)),
    refreshAll: () => refreshAll(),
    remove: m => removeAccount(m.id),
    import: m => importText(m.text),
    importFile,
    export: exportAccounts,
    setConfig: m => SETTINGS[m.key] && setting(m.key, SETTINGS[m.key](m.value)),
    checkUpdate: () => checkForUpdate(context, { manual: true }),
    setView: m => setView(m.value),
    showLog,
  };
  panel = new AccountsPanel(Object.fromEntries(Object.entries(handlers).map(([name, fn]) => [name, async m => {
    try { await fn(m); } catch (e) { log(`${name} 失败:${e.message}`); vscode.window.showErrorMessage(`Devin Switch:${e.message}`); }
  }])));

  const reg = (id, fn) => context.subscriptions.push(vscode.commands.registerCommand(id, fn));
  reg('devinSwitch.showLog', showLog);
  reg('devinSwitch.focus', () => vscode.commands.executeCommand('devinSwitch.accounts.focus'));
  reg('devinSwitch.import', async () => {
    const text = await vscode.window.showInputBox({ prompt: '粘贴账号(auth1_ 令牌、邮箱----密码、JSON)', ignoreFocusOut: true });
    if (text) await importText(text);
  });
  reg('devinSwitch.importFile', importFile);
  reg('devinSwitch.switchNext', () => work('正在切换…', () => switchBest(false)));
  reg('devinSwitch.refresh', () => refreshAll());
  reg('devinSwitch.checkUpdate', () => checkForUpdate(context, { manual: true }));
  reg('devinSwitch.toggleAuto', () => setting('autoSwitch', !cfg().get('autoSwitch')));
  reg('devinSwitch.exportAccounts', exportAccounts);

  context.subscriptions.push(status, vscode.window.registerWebviewViewProvider('devinSwitch.accounts', panel));
  let timer, refreshTimer;
  const schedule = () => {
    clearInterval(timer);
    clearInterval(refreshTimer);
    timer = setInterval(autoTick, cfg().get('checkIntervalMinutes') * 60 * 1000);
    const minutes = cfg().get('autoRefreshMinutes');
    if (minutes > 0) refreshTimer = setInterval(() => { const cur = store.get(store.currentId); if (cur) refreshOne(cur); refreshAll(true); }, minutes * 60 * 1000);
  };
  schedule();
  context.subscriptions.push(
    { dispose: () => { clearInterval(timer); clearInterval(refreshTimer); } },
    vscode.workspace.onDidChangeConfiguration(e => {
      if (e.affectsConfiguration('devinSwitch.checkIntervalMinutes') || e.affectsConfiguration('devinSwitch.autoRefreshMinutes')) schedule();
      if (e.affectsConfiguration('devinSwitch')) render();
    }),
  );
  log(`Devin Switch ${context.extension.packageJSON.version} 已启动(窗口 ${windowId.slice(0, 8)}),共 ${store.list().length} 个账号,自动切号:${cfg().get('autoSwitch') ? '开' : '关'}`);
  store.migrate().then(n => n && log(`已把 ${n} 个账号迁移到新的存储位置,旧位置的凭据已删除(防止未重载的旧窗口继续切号)`)).catch(e => log(`迁移失败:${e.message}`)).then(() => {
    render();
    return refreshAll(true);
  }).then(render);
  render();
  setTimeout(() => checkForUpdate(context), 15000);
  const updateTimer = setInterval(() => checkForUpdate(context), 6 * 60 * 60 * 1000);
  context.subscriptions.push({ dispose: () => clearInterval(updateTimer) });
}

function deactivate() {}

module.exports = { activate, deactivate };
