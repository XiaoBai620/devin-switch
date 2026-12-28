/** Error kinds and their retry schedules (seconds). `client` errors are final and never retried. */
const KINDS = {
  network: { delays: [5, 15, 30] },
  rate: { delays: [15, 45, 90] },
  server: { delays: [5, 15, 30] },
  flaky: { delays: [5, 15, 30] },
  auth: { delays: [5, 15, 30] },
  client: { delays: [] },
};

const NETWORK_REASONS = {
  UND_ERR_CONNECT_TIMEOUT: '连接超时',
  ETIMEDOUT: '连接超时',
  ENOTFOUND: '域名解析失败',
  EAI_AGAIN: '域名解析失败',
  ECONNRESET: '连接被重置',
  ECONNREFUSED: '连接被拒绝',
  UND_ERR_SOCKET: '连接中断',
  EPIPE: '连接中断',
};

function classify(status, body = '') {
  if (!status) return 'network';
  if (status === 429) return 'rate';
  if (status >= 500) return 'server';
  if (status === 401) return 'auth';
  if (status === 400 && /internal error/i.test(body)) return 'flaky';
  return 'client';
}

function describeStatus(kind, status, body) {
  const text = {
    rate: `服务端限流(HTTP ${status})`,
    server: `服务端错误(HTTP ${status})`,
    auth: `登录已失效(HTTP ${status})`,
    flaky: `服务端偶发错误(HTTP ${status} internal error)`,
  }[kind];
  return text || `被服务端拒绝(HTTP ${status}):${body}`;
}

function networkReason(e) {
  if (e.name === 'TimeoutError' || e.name === 'AbortError') return '请求超时(15 秒无响应)';
  const code = e.cause?.code || e.code;
  return NETWORK_REASONS[code] || code || e.message;
}

class ApiError extends Error {
  constructor(message, status, kind = classify(status, message), retryAfter) {
    super(message);
    this.status = status;
    this.kind = kind;
    this.retryAfter = retryAfter;
  }
}

const kindOf = e => e.kind ?? 'client';
const isTransient = e => kindOf(e) !== 'client';

const sleep = ms => new Promise(r => setTimeout(r, ms));

/** Run `fn`, retrying transient failures on the schedule of their kind. */
async function retry(fn, { onRetry = () => {}, wait = sleep, limit = Infinity } = {}) {
  for (let attempt = 0; ; attempt++) {
    try { return await fn(); } catch (e) {
      const delays = KINDS[kindOf(e)].delays.slice(0, limit);
      if (attempt >= delays.length) throw e;
      const seconds = Math.min(e.retryAfter || delays[attempt], 120);
      onRetry(`${e.message},${seconds} 秒后重试(${attempt + 1}/${delays.length})`);
      await wait(seconds * 1000);
    }
  }
}

module.exports = { ApiError, classify, describeStatus, networkReason, isTransient, retry };
