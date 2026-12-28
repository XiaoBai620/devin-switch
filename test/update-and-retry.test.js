const test = require('node:test');
const assert = require('node:assert');
const Module = require('node:module');
const { githubLatest } = require('../src/github.js');
const { ApiError, retry } = require('../src/errors.js');

const redirect = (status, location) => async () => ({ status, headers: { get: () => location } });

test('github latest release is read from the redirect, not the rate-limited API', async () => {
  const r = await githubLatest('a/b', redirect(302, '/a/b/releases/tag/v1.2.3'));
  assert.deepStrictEqual(r, { version: '1.2.3', url: 'https://github.com/a/b/releases/download/v1.2.3/devin-switch-1.2.3.vsix' });
  await assert.rejects(githubLatest('a/b', redirect(404, null)), /还没有发布/);
  await assert.rejects(githubLatest('a/b', redirect(403, null)), /HTTP 403/);
  await assert.rejects(githubLatest('a/b', async () => { throw Object.assign(new Error('x'), { cause: { code: 'ETIMEDOUT' } }); }), /连接超时/);
});

test('retry limit caps the number of retries', async () => {
  const waits = []; let calls = 0;
  await assert.rejects(retry(async () => { calls++; throw new ApiError('x', 0, 'network'); }, { wait: ms => waits.push(ms), limit: 1 }));
  assert.strictEqual(calls, 2);
  assert.deepStrictEqual(waits, [5000]);
});

test('webview script is valid JavaScript', () => {
  const orig = Module._load;
  Module._load = (req, ...rest) => (req === 'vscode' ? {} : orig(req, ...rest));
  const { AccountsPanel } = require('../src/panel.js');
  Module._load = orig;
  const panel = new AccountsPanel({});
  const view = { webview: { options: {}, html: '', onDidReceiveMessage() {} }, onDidChangeVisibility() {} };
  panel.resolveWebviewView(view);
  const script = /<script nonce="[^"]+">([\s\S]*)<\/script>/.exec(view.webview.html)[1];
  assert.doesNotThrow(() => new Function(script));
});
