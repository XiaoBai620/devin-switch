const vscode = require('vscode');

let channel;

function log(message) {
  channel ??= vscode.window.createOutputChannel('Devin Switch');
  const d = new Date();
  const p = n => String(n).padStart(2, '0');
  channel.appendLine(`[${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}] ${message}`);
}

function showLog() {
  channel ??= vscode.window.createOutputChannel('Devin Switch');
  channel.show(true);
}

module.exports = { log, showLog };
