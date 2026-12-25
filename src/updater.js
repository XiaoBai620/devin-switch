const vscode = require('vscode');
const fs = require('fs/promises');
const os = require('os');
const path = require('path');
const { isNewer } = require('./version');
const { log } = require('./log');

const VSIX = /^devin-switch-(\d+\.\d+\.\d+)\.vsix$/;
async function json(url) {
  const res = await fetch(url, { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'devin-switch' }, signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

/** Resolve the configured source to { version, file | url }. Source: local folder, "owner/repo" (GitHub releases) or manifest URL. */
async function latest(source) {
  if (/^https?:\/\//i.test(source)) {
    const m = await json(source);
    if (!m.version || !m.url) throw new Error('更新清单需要 version 和 url 字段');
    return { version: m.version, url: m.url };
  }
  if (/^[\w.-]+\/[\w.-]+$/.test(source) && !(await fs.stat(source).catch(() => null))) {
    const r = await json(`https://api.github.com/repos/${source}/releases/latest`);
    const asset = (r.assets || []).find(a => a.name.endsWith('.vsix'));
    if (!asset) throw new Error('最新发布里没有 .vsix 文件');
    return { version: r.tag_name, url: asset.browser_download_url };
  }
  const best = (await fs.readdir(source)).map(f => ({ f, m: VSIX.exec(f) })).filter(x => x.m).sort((a, b) => (isNewer(a.m[1], b.m[1]) ? -1 : 1))[0];
  if (!best) throw new Error('该文件夹里没有 devin-switch-*.vsix');
  return { version: best.m[1], file: path.join(source, best.f) };
}

async function install(release) {
  let file = release.file;
  if (!file) {
    const res = await fetch(release.url, { signal: AbortSignal.timeout(120000) });
    if (!res.ok) throw new Error(`下载失败 HTTP ${res.status}`);
    file = path.join(os.tmpdir(), `devin-switch-${release.version}.vsix`);
    await fs.writeFile(file, Buffer.from(await res.arrayBuffer()));
  }
  await vscode.commands.executeCommand('workbench.extensions.installExtension', vscode.Uri.file(file));
}

/** The repository declared in package.json, as "owner/repo". */
const defaultSource = context => /github\.com[/:]([\w.-]+\/[\w.-]+?)(?:\.git)?$/.exec(context.extension.packageJSON.repository?.url || '')?.[1] || '';

/** Returns a short status text. `manual` shows messages even when already up to date. */
async function checkForUpdate(context, { manual = false } = {}) {
  const cfg = vscode.workspace.getConfiguration('devinSwitch');
  const source = (cfg.get('updateSource') || defaultSource(context)).trim();
  if (!source) {
    if (manual) vscode.window.showWarningMessage('没有可用的更新来源。请在设置里填写 devinSwitch.updateSource(本地文件夹、GitHub 的 owner/repo,或更新清单网址)。');
    return;
  }
  try {
    const release = await latest(source);
    const current = context.extension.packageJSON.version;
    log(`检查更新:来源 ${source},最新 ${release.version},当前 ${current}`);
    if (!isNewer(release.version, current)) {
      if (manual) vscode.window.showInformationMessage(`已是最新版本(${current})`);
      return;
    }
    if (!cfg.get('autoUpdate') && (await vscode.window.showInformationMessage(`发现新版本 ${release.version}(当前 ${current}),是否更新?`, '更新')) !== '更新') return;
    log(`开始安装 ${release.version}`);
    await install(release);
    log(`已安装 ${release.version},等待重新加载窗口`);
    if ((await vscode.window.showInformationMessage(`Devin Switch 已更新到 ${release.version},重新加载窗口后生效。`, '立即重新加载')) === '立即重新加载') {
      vscode.commands.executeCommand('workbench.action.reloadWindow');
    }
  } catch (e) {
    log(`检查更新失败:${e.message}`);
    if (manual) vscode.window.showErrorMessage(`检查更新失败:${e.message}`);
  }
}

module.exports = { checkForUpdate };
