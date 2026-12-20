/**
 * Hailuo (hailuoai.video) private request signing.
 *
 * Recovered from the site's own front-end (chunk 3340 / module 89461):
 * every request carries a `token` header (the value of cookie `_token`) plus
 * a `yy` signature:
 *
 *   unix      = Date.parse(new Date().toString())   // seconds, ms zeroed
 *   signedPath = <path>?<public params>              // relative, no origin
 *   bodyStr   = JSON.stringify(POST/DELETE body) or "{}"
 *   yy        = md5( encodeURIComponent(signedPath) + "_" + bodyStr
 *                    + md5(String(unix)) + "ooui" )
 *
 * The response envelope is { statusInfo: { code, message }, data }.
 * code 0 means success; any other code is an error.
 */
import { createHash } from 'node:crypto';

const md5 = (text) => createHash('md5').update(text, 'utf8').digest('hex');

export function parseCookie(cookie) {
  const jar = {};
  for (const part of String(cookie ?? '').split(';')) {
    const at = part.indexOf('=');
    if (at < 0) continue;
    const key = part.slice(0, at).trim();
    const value = part.slice(at + 1).trim();
    if (key) jar[key] = value;
  }
  return jar;
}

function publicParams(unix, jar, config) {
  const params = {
    device_platform: 'web',
    app_id: config.hailuo_appId || '3001',
    version_code: config.hailuo_versionCode || '22203',
    biz_id: config.hailuo_bizId || '0',
    unix,
    lang: config.hailuo_lang || 'zh-Hans',
    uuid: jar.UNIQUE_USER_ID || config.hailuo_uuid || '',
    device_id: jar.USER_HARD_WARE_INFO || config.hailuo_deviceId || '',
    os_name: 'Windows',
    browser_name: 'Chrome',
  };
  for (const [key, value] of Object.entries(params)) {
    if (value === '' || value == null) delete params[key];
  }
  return params;
}

function sign({ path, method, body, unix, jar, config }) {
  const target = new URL(path, 'https://hailuoai.video');
  const params = publicParams(unix, jar, config);
  for (const [key, value] of Object.entries(params)) target.searchParams.append(key, String(value));
  const signedPath = target.pathname + target.search;
  const verb = String(method || 'GET').toUpperCase();
  const bodyObj = (verb === 'POST' || verb === 'DELETE') ? (body ?? {}) : {};
  const bodyStr = JSON.stringify(bodyObj);
  const payload = `${encodeURIComponent(signedPath)}_${bodyStr}${md5(String(unix))}ooui`;
  return {
    url: target.toString(),
    bodyString: bodyStr,
    yy: md5(payload),
    token: jar._token || '',
  };
}

/** Perform a signed request against hailuoai.video. */
export async function hailuoRequest({
  base = 'https://hailuoai.video',
  path,
  method = 'GET',
  cookie,
  body,
  config = {},
  timeoutMs = 20_000,
}) {
  const jar = parseCookie(cookie);
  if (!jar._token) throw new Error('海螺 cookie 中缺少 _token，请从浏览器重新复制完整 cookie。');
  const unix = Math.floor(Date.now() / 1000) * 1000;
  const signed = sign({ path, method, body, unix, jar, config });
  const url = new URL(signed.url);
  url.host = new URL(base).host;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let response;
  try {
    response = await fetch(url.toString(), {
      method: String(method).toUpperCase(),
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        Accept: 'application/json',
        Origin: base,
        Referer: `${base}/`,
        Cookie: cookie,
        token: signed.token,
        yy: signed.yy,
      },
      body: ['GET', 'HEAD'].includes(String(method).toUpperCase()) ? undefined : signed.bodyString,
      signal: controller.signal,
    });
  } catch (cause) {
    if (cause?.name === 'AbortError') throw new Error(`海螺请求超时（${timeoutMs}ms）`);
    throw cause;
  } finally {
    clearTimeout(timer);
  }

  let json;
  try { json = await response.json(); }
  catch { throw new Error(`海螺返回非 JSON（HTTP ${response.status}）`); }
  if (json?.statusInfo && json.statusInfo.code !== 0) {
    const error = new Error(json.statusInfo.message || `海螺接口错误 ${json.statusInfo.code}`);
    error.code = json.statusInfo.code;
    error.authProblem = json.statusInfo.code === 1001 || json.statusInfo.code === 1002;
    throw error;
  }
  if (!response.ok) throw new Error(`海螺 HTTP ${response.status}`);
  return json?.data ?? json;
}

/** Map generic generate args onto Hailuo's nested parameter shape. */
export function hailuoBody(template, args) {
  const parameter = {
    ...(template.parameter ?? {}),
    desc: args.prompt,
    modelID: args.model || template.parameter?.modelID || 'MiniMax H3',
  };
  if (args.image) {
    parameter.fileList = Array.isArray(args.image)
      ? args.image.map((x) => ({ imageUrl: x }))
      : [{ imageUrl: args.image }];
  }
  if (args.duration) parameter.duration = args.duration;
  if (args.ratio) parameter.aspectRatio = args.ratio;
  return {
    ...template,
    quantity: template.quantity ?? 1,
    parameter,
    videoExtra: { ...(template.videoExtra ?? {}) },
  };
}
