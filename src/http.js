/**
 * Browser-like HTTP client for private SaaS endpoints.
 *
 * These endpoints only accept a logged-in browser session, so every request
 * carries the user's cookie verbatim plus the headers a real tab would send.
 * No Authorization header, no token exchange: the cookie IS the credential.
 */

/** Default browser headers, overridable per platform. */
const BASE_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  Accept: 'application/json, text/plain, */*',
  'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
};

/**
 * An error that carries the HTTP status and the upstream response text.
 */
export class BridgeHttpError extends Error {
  constructor(message, { status = 0, body = '', url = '' } = {}) {
    super(message);
    this.name = 'BridgeHttpError';
    this.status = status;
    this.body = body;
    this.url = url;
  }

  /** Whether this looks like an expired or missing login session. */
  get authProblem() {
    return this.status === 401 || this.status === 403;
  }
}

/**
 * Build a full URL from a base and a path.
 * @param base - e.g. 'https://dramily.com'
 * @param path - absolute path or full URL.
 */
export function resolveUrl(base, path) {
  if (/^https?:\/\//i.test(path)) return path;
  return `${String(base).replace(/\/+$/, '')}${path.startsWith('/') ? '' : '/'}${path}`;
}

/**
 * Perform one JSON request.
 *
 * @param options - { base, path, method, cookie, headers, body, signal, timeoutMs, expectSuccess }
 * @returns parsed JSON (or null when the body is empty / not JSON).
 */
export async function requestJson({
  base,
  path,
  method = 'GET',
  cookie,
  headers = {},
  body,
  signal,
  timeoutMs = 30_000,
  expectSuccess = false,
}) {
  const url = resolveUrl(base, path);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const relayAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener('abort', relayAbort, { once: true });
  }
  const finalHeaders = { ...BASE_HEADERS };
  if (cookie) finalHeaders.Cookie = cookie;
  const origin = new URL(url).origin;
  finalHeaders.Origin = origin;
  finalHeaders.Referer = `${origin}/`;
  if (body !== undefined) finalHeaders['Content-Type'] = 'application/json';
  Object.assign(finalHeaders, headers);

  let response;
  try {
    response = await fetch(url, {
      method,
      headers: finalHeaders,
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'include',
      redirect: 'follow',
      signal: controller.signal,
    });
  } catch (cause) {
    if (controller.signal.aborted && !signal?.aborted) {
      throw new BridgeHttpError(`请求超时（${timeoutMs}ms）：${url}`, { url });
    }
    throw new BridgeHttpError(`网络请求失败：${cause?.message ?? String(cause)}`, { url });
  } finally {
    clearTimeout(timer);
    if (signal) signal.removeEventListener('abort', relayAbort);
  }

  const text = await response.text().catch(() => '');
  let data = null;
  if (text !== '') {
    try { data = JSON.parse(text); } catch { /* keep raw text in error */ }
  }
  if (!response.ok) {
    throw new BridgeHttpError(
      `HTTP ${response.status}${text ? `：${text.slice(0, 300)}` : ''}`,
      { status: response.status, body: text, url },
    );
  }
  if (expectSuccess && data !== null && data.success !== true) {
    throw new BridgeHttpError(
      `上游返回失败：${data.error ?? data.message ?? text.slice(0, 300)}`,
      { status: response.status, body: text, url },
    );
  }
  return data;
}

/**
 * A tiny cookie validator: a session cookie must look non-trivial.
 * Used to give a clear error before wasting a network round trip.
 */
export function assertCookie(cookie, platform) {
  if (typeof cookie !== 'string' || cookie.trim() === '') {
    throw new Error(`没有配置 ${platform} 登录 cookie。请在插件设置页粘贴浏览器里的 Cookie。`);
  }
  if (cookie.length < 20) {
    throw new Error(`${platform} cookie 看起来太短（${cookie.length} 字符），可能没复制完整。`);
  }
}
