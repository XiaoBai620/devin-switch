const vscode = require('vscode');
const fs = require('fs/promises');
const { Store } = require('./store');
const { parseAccounts } = require('./importer');
const { switchTo, fetchQuota } = require('./switcher');

const STALE_MS = 10 * 60 * 1000;
const COOLDOWN_MS = 2 * 60 * 1000;
const cfg = () => vscode.workspace.getConfiguration('devinSwitch');
const remaining = a => Math.min(a.daily ?? 100, a.weekly ?? 100);
const label = a => a.email || `auth1…${a.auth1Tail || a.id.slice(0, 6)}`;
const fmt = v => (v === undefined ? '?' : `${Math.round(v)}%`);

function activate(context) {
  const store = new Store(context);
  const changed = new vscode.EventEmitter();
  const status = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
  status.command = 'devinSwitch.switchNext';
  let lastSwitchAt = 0;
  let busy = false;

  const renderStatus = () => {
    const cur = store.get(store.currentId);
    status.text = cur ? `$(account) ${label(cur)} D${fmt(cur.daily)} W${fmt(cur.weekly)}` : '$(account) Devin Switch';
    status.tooltip = 'Devin Switch: click to switch to the best available account';
    status.show();
    changed.fire();
  };

  const guarded = fn => async (...args) => {
    if (busy) return vscode.window.showWarningMessage('Devin Switch is busy, try again in a moment.');
    busy = true;
    try { return await fn(...args); } catch (e) { vscode.window.showErrorMessage(`Devin Switch: ${e.message}`); } finally { busy = false; }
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
    renderStatus();
  }

  async function switchAccount(account, quiet = false) {
    await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: `Switching to ${label(account)}…` }, () => switchTo(store, account));
    lastSwitchAt = Date.now();
    await refreshOne(store.get(account.id));
    renderStatus();
    if (!quiet) vscode.window.showInformationMessage(`Switched to ${label(store.get(account.id))}`);
  }

  const usable = (a, threshold) => !a.error && remaining(a) > threshold;

  async function switchBest(reason) {
    await refreshAll(true);
    const threshold = cfg().get('thresholdPercent');
    const best = store.list().filter(a => a.id !== store.currentId && usable(a, threshold)).sort((a, b) => remaining(b) - remaining(a))[0];
    if (!best) throw new Error('No other account with remaining quota');
    await switchAccount(best, reason === 'auto');
    if (reason === 'auto') vscode.window.showInformationMessage(`Quota low, auto switched to ${label(best)}`);
  }

  async function autoTick() {
    const cur = store.get(store.currentId);
    if (busy || !cfg().get('autoSwitch') || !cur || Date.now() - lastSwitchAt < COOLDOWN_MS) return;
    busy = true;
    try {
      await refreshOne(cur);
      renderStatus();
      const fresh = store.get(cur.id);
      const threshold = cfg().get('thresholdPercent');
      if (fresh.error || remaining(fresh) <= threshold) await switchBest('auto');
    } catch (e) {
      vscode.window.showWarningMessage(`Devin Switch auto switch: ${e.message}`);
      lastSwitchAt = Date.now();
    } finally { busy = false; }
  }

  async function importText(text) {
    const { entries, invalid } = parseAccounts(text);
    if (!entries.length) return vscode.window.showWarningMessage(`No valid accounts found (${invalid} unrecognized lines).`);
    let created = 0;
    for (const e of entries) if ((await store.upsert(e)).created) created++;
    renderStatus();
    vscode.window.showInformationMessage(`Imported ${created} new, ${entries.length - created} updated, ${invalid} skipped. Fetching quota…`);
    await refreshAll(true);
  }

  const pickAccount = async arg => {
    if (arg?.account) return arg.account;
    const choice = await vscode.window.showQuickPick(store.list().map(a => ({ label: label(a), description: `D${fmt(a.daily)} W${fmt(a.weekly)} ${a.plan || ''}`, account: a })), { placeHolder: 'Select an account' });
    return choice?.account;
  };

  const tree = {
    onDidChangeTreeData: changed.event,
    getTreeItem: item => item,
    getChildren: () => store.list().map(a => {
      const item = new vscode.TreeItem(label(a));
      const cur = a.id === store.currentId;
      item.description = a.error ? 'error' : `D${fmt(a.daily)} W${fmt(a.weekly)} ${a.plan || ''}`.trim();
      item.tooltip = a.error || `${label(a)}\nChecked: ${a.checkedAt ? new Date(a.checkedAt).toLocaleString() : 'never'}`;
      item.iconPath = new vscode.ThemeIcon(cur ? 'check' : a.error ? 'warning' : 'account');
      item.contextValue = 'account';
      item.account = a;
      item.command = { command: 'devinSwitch.switch', title: 'Switch', arguments: [item] };
      return item;
    }),
  };

  const reg = (id, fn) => context.subscriptions.push(vscode.commands.registerCommand(id, fn));
  reg('devinSwitch.import', async () => {
    const text = await vscode.window.showInputBox({ prompt: 'Paste accounts: auth1_ tokens, email----password, email----auth1_..., devin-session-token$..., or JSON', placeHolder: 'one per line', ignoreFocusOut: true });
    if (text) await importText(text);
  });
  reg('devinSwitch.importFile', async () => {
    const [uri] = (await vscode.window.showOpenDialog({ canSelectMany: false, filters: { Accounts: ['txt', 'json', 'csv'] } })) || [];
    if (uri) await importText(await fs.readFile(uri.fsPath, 'utf8'));
  });
  reg('devinSwitch.switch', guarded(async arg => { const a = await pickAccount(arg); if (a) await switchAccount(a); }));
  reg('devinSwitch.switchNext', guarded(() => switchBest('manual')));
  reg('devinSwitch.refresh', guarded(async () => { await refreshAll(); }));
  reg('devinSwitch.remove', async arg => {
    const a = await pickAccount(arg);
    if (a && (await vscode.window.showWarningMessage(`Remove ${label(a)}?`, { modal: true }, 'Remove')) === 'Remove') { await store.remove(a.id); renderStatus(); }
  });
  reg('devinSwitch.toggleAuto', async () => {
    const next = !cfg().get('autoSwitch');
    await cfg().update('autoSwitch', next, vscode.ConfigurationTarget.Global);
    vscode.window.showInformationMessage(`Auto switch ${next ? 'enabled' : 'disabled'}`);
  });
  reg('devinSwitch.exportAccounts', async () => {
    const uri = await vscode.window.showSaveDialog({ filters: { JSON: ['json'] }, defaultUri: vscode.Uri.file('devin-switch-accounts.json') });
    if (!uri) return;
    const out = await Promise.all(store.list().map(async a => ({ email: a.email || undefined, ...(await store.credentials(a.id)) })));
    await fs.writeFile(uri.fsPath, JSON.stringify(out, null, 2), 'utf8');
    vscode.window.showWarningMessage('Exported file contains plaintext credentials. Keep it private.');
  });

  context.subscriptions.push(status, changed, vscode.window.registerTreeDataProvider('devinSwitch.accounts', tree));
  let timer;
  const schedule = () => {
    clearInterval(timer);
    timer = setInterval(autoTick, cfg().get('checkIntervalMinutes') * 60 * 1000);
  };
  schedule();
  context.subscriptions.push({ dispose: () => clearInterval(timer) }, vscode.workspace.onDidChangeConfiguration(e => e.affectsConfiguration('devinSwitch.checkIntervalMinutes') && schedule()));
  renderStatus();
}

function deactivate() {}

module.exports = { activate, deactivate };
