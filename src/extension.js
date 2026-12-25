const vscode = require('vscode');
const fs = require('fs/promises');
const { Store } = require('./store');
const { parseAccounts } = require('./importer');
const { switchTo, fetchQuota } = require('./switcher');
const { AccountsPanel } = require('./panel');

const STALE_MS = 10 * 60 * 1000;
const COOLDOWN_MS = 2 * 60 * 1000;
const cfg = () => vscode.workspace.getConfiguration('devinSwitch');
const remaining = a => Math.min(a.daily ?? 100, a.weekly ?? 100);
const label = a => a.email || `auth1…${a.auth1Tail || a.id.slice(0, 6)}`;
const fmt = v => (v === undefined ? '?' : `${Math.round(v)}%`);

function activate(context) {
  const store = new Store(context);
  const status = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
  status.command = 'devinSwitch.focus';
  let lastSwitchAt = 0;
  let busy = false;
  let busyText = false;
  let panel;

  const render = () => {
    const cur = store.get(store.currentId);
    status.text = cur ? `$(account) ${label(cur)}  D ${fmt(cur.daily)} · W ${fmt(cur.weekly)}` : '$(account) Devin Switch';
    status.tooltip = cur ? `${label(cur)} ${cur.plan || ''}\nClick to open Devin Switch` : 'Click to open Devin Switch';
    status.show();
    panel.update({
      accounts: store.list().map(a => ({ ...a, label: label(a) })),
      currentId: store.currentId,
      auto: cfg().get('autoSwitch'),
      threshold: cfg().get('thresholdPercent'),
      busy: busyText,
    });
  };

  const work = async (text, fn) => {
    if (busy) return vscode.window.showWarningMessage('Devin Switch is busy, try again in a moment.');
    busy = true; busyText = text; render();
    try { return await fn(); } catch (e) { vscode.window.showErrorMessage(`Devin Switch: ${e.message}`); } finally { busy = false; busyText = false; render(); }
  };

  async function refreshOne(account) {
    try {
      const q = await fetchQuota(store, account);
      await store.patch(account.id, { ...q, email: account.email || q.email, error: undefined, checkedAt: Date.now() });
    } catch (e) {
      await store.patch(account.id, { error: e.message, checkedAt: Date.now() });
    }
  }

  async function refreshAll(onlyStale = false) {
    const targets = store.list().filter(a => !onlyStale || !a.checkedAt || Date.now() - a.checkedAt > STALE_MS);
    for (let i = 0; i < targets.length; i += 3) await Promise.all(targets.slice(i, i + 3).map(refreshOne));
  }

  async function switchAccount(account) {
    busyText = `Switching to ${label(account)}…`; render();
    await switchTo(store, account);
    lastSwitchAt = Date.now();
    await refreshOne(store.get(account.id));
  }

  async function switchBest(auto) {
    busyText = 'Checking quotas…'; render();
    await refreshAll(true);
    const threshold = cfg().get('thresholdPercent');
    const best = store.list().filter(a => a.id !== store.currentId && !a.error && remaining(a) > threshold).sort((a, b) => remaining(b) - remaining(a))[0];
    if (!best) throw new Error('No other account with remaining quota');
    await switchAccount(best);
    vscode.window.showInformationMessage(`${auto ? 'Quota low, auto switched' : 'Switched'} to ${label(store.get(best.id))}`);
  }

  async function autoTick() {
    const cur = store.get(store.currentId);
    if (busy || !cfg().get('autoSwitch') || !cur || Date.now() - lastSwitchAt < COOLDOWN_MS) return;
    busy = true;
    try {
      await refreshOne(cur);
      const fresh = store.get(cur.id);
      if (fresh.error || remaining(fresh) <= cfg().get('thresholdPercent')) await switchBest(true);
    } catch (e) {
      vscode.window.showWarningMessage(`Devin Switch auto switch: ${e.message}`);
      lastSwitchAt = Date.now();
    } finally { busy = false; busyText = false; render(); }
  }

  async function importText(text) {
    const { entries, invalid } = parseAccounts(text);
    if (!entries.length) return vscode.window.showWarningMessage(`No valid accounts found (${invalid} unrecognized lines).`);
    await work('Importing…', async () => {
      let created = 0;
      for (const e of entries) if ((await store.upsert(e)).created) created++;
      busyText = 'Fetching account info…'; render();
      await refreshAll(true);
      vscode.window.showInformationMessage(`Imported ${created} new, ${entries.length - created} updated, ${invalid} skipped.`);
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
    vscode.window.showWarningMessage('Exported file contains plaintext credentials. Keep it private.');
  }

  async function removeAccount(id) {
    const a = store.get(id);
    if (a && (await vscode.window.showWarningMessage(`Remove ${label(a)}?`, { modal: true }, 'Remove')) === 'Remove') { await store.remove(id); render(); }
  }

  const setting = (key, value) => cfg().update(key, value, vscode.ConfigurationTarget.Global).then(render);

  panel = new AccountsPanel({
    switch: m => work('Switching…', () => switchAccount(store.get(m.id)).then(() => vscode.window.showInformationMessage(`Switched to ${label(store.get(m.id))}`))),
    switchBest: () => work('Switching…', () => switchBest(false)),
    refresh: m => work('Refreshing…', () => refreshOne(store.get(m.id))),
    refreshAll: () => work('Refreshing…', () => refreshAll()),
    remove: m => removeAccount(m.id),
    import: m => importText(m.text),
    importFile,
    export: exportAccounts,
    setAuto: m => setting('autoSwitch', m.value),
    setThreshold: m => setting('thresholdPercent', Math.min(100, Math.max(0, m.value || 0))),
  });

  const reg = (id, fn) => context.subscriptions.push(vscode.commands.registerCommand(id, fn));
  reg('devinSwitch.focus', () => vscode.commands.executeCommand('devinSwitch.accounts.focus'));
  reg('devinSwitch.import', async () => {
    const text = await vscode.window.showInputBox({ prompt: 'Paste accounts (auth1_ tokens, email----password, JSON)', ignoreFocusOut: true });
    if (text) await importText(text);
  });
  reg('devinSwitch.importFile', importFile);
  reg('devinSwitch.switchNext', () => work('Switching…', () => switchBest(false)));
  reg('devinSwitch.refresh', () => work('Refreshing…', () => refreshAll()));
  reg('devinSwitch.toggleAuto', () => setting('autoSwitch', !cfg().get('autoSwitch')));
  reg('devinSwitch.exportAccounts', exportAccounts);

  context.subscriptions.push(status, vscode.window.registerWebviewViewProvider('devinSwitch.accounts', panel));
  let timer;
  const schedule = () => {
    clearInterval(timer);
    timer = setInterval(autoTick, cfg().get('checkIntervalMinutes') * 60 * 1000);
  };
  schedule();
  context.subscriptions.push(
    { dispose: () => clearInterval(timer) },
    vscode.workspace.onDidChangeConfiguration(e => {
      if (e.affectsConfiguration('devinSwitch.checkIntervalMinutes')) schedule();
      if (e.affectsConfiguration('devinSwitch')) render();
    }),
  );
  render();
  refreshAll(true).then(render);
}

function deactivate() {}

module.exports = { activate, deactivate };
