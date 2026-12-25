let channel;

const getChannel = () => (channel ??= require('vscode').window.createOutputChannel('Devin Switch'));

function log(message) {
  const d = new Date();
  const p = n => String(n).padStart(2, '0');
  getChannel().appendLine(`[${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}] ${message}`);
}

function showLog() {
  getChannel().show(true);
}

module.exports = { log, showLog };
