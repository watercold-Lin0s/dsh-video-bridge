/**
 * Platform adapters. Each adapter knows one site's base URL, its session
 * cookie, and the private endpoints used for balance / submit / status.
 *
 * Endpoints are configurable because private SaaS routes change without notice
 * and some are only visible after login. The built-in defaults are the ones
 * recovered from each site's public front-end; a user can override any path
 * from the settings page after inspecting their own browser traffic.
 */
import { requestJson, assertCookie } from './http.js';
import { hailuoRequest, hailuoBody } from './hailuo.js';
import { apiProbe, apiBalance, apiGenerate, apiStatus } from './official.js';

/** Built-in defaults. Override any field through plugin config. */
export const DEFAULTS = {
  dramily: {
    base: 'https://dramily.com',
    balancePath: '/api/account/credit-balance',
    statsPath: '/api/account/credit-stats',
    sessionPath: '/api/auth/get-session',
    generatePath: '',
    statusPath: '',
    uploadPath: '',
  },
  hailuo: {
    authMode: 'cookie',
    apiBase: 'https://api.minimax.cn',
    apiModel: 'MiniMax-H3',
    apiResolution: '2K',
    base: 'https://hailuoai.video',
    sessionPath: '/v1/api/user/info',
    balancePath: '/v1/api/billing/credit',
    statsPath: '',
    generatePath: '/v2/api/multimodal/generate/video',
    statusPath: '/api/feed/detail?id={id}',
    uploadPath: '/v1/api/files/request_policy',
    // Extra identifiers read by hailuo.js when producing the `yy` signature.
    appId: '3001',
    versionCode: '22203',
    bizId: '0',
    lang: 'zh-Hans',
    uuid: '',
    deviceId: '',
  },
  vidu: {
    authMode: 'cookie',
    apiBase: 'https://api.vidu.cn',
    apiModel: 'viduq2',
    apiResolution: '720p',
    base: 'https://service.vidu.cn',
    balancePath: '/credit/v1/credits/me',
    sessionPath: '/iam/v1/users/me',
    statsPath: '',
    generatePath: '/vidu/v1/tasks',
    statusPath: '/vidu/v1/tasks/{id}',
    uploadPath: '/tools/v1/files/uploads',
  },
};

/** Merge defaults with the user's config for one platform. */
export function settingsFor(platform, config) {
  const defaults = DEFAULTS[platform];
  if (!defaults) throw new Error(`未知平台：${platform}`);
  const out = { ...defaults };
  for (const [key, value] of Object.entries(defaults)) {
    const override = config?.[`${platform}_${key}`];
    if (typeof override === 'string' && override.trim() !== '') out[key] = override.trim();
  }
  return out;
}

/** `api` only for platforms that support it; everything else stays on cookies. */
export function authModeFor(platform, config) {
  const settings = settingsFor(platform, config);
  return settings.authMode === 'api' && platform !== 'dramily' ? 'api' : 'cookie';
}

function call(platform, settings, config, options) {
  if (platform === 'hailuo') {
    return hailuoRequest({ ...options, base: settings.base, config });
  }
  const headers = platform === 'vidu'
    ? { 'X-Platform': 'web', 'X-App-Version': 'web', 'X-Request-Id': globalThis.crypto?.randomUUID?.() ?? '' }
    : undefined;
  return requestJson({
    ...options,
    base: settings.base,
    cookie: options.cookie,
    expectSuccess: platform === 'dramily',
    headers,
  });
}

/** Check a saved cookie by calling the platform's session/balance endpoint. */
export async function probe(platform, cookie, config) {
  const settings = settingsFor(platform, config);
  if (authModeFor(platform, config) === 'api') return apiProbe(platform, cookie);
  assertCookie(cookie, platform);
  const path = settings.sessionPath || settings.balancePath || settings.statsPath;
  if (!path) {
    return { ok: false, platform, reason: '该平台尚未配置会话/余额探测端点，无法自动验证 cookie。' };
  }
  try {
    const data = await call(platform, settings, config, { path, cookie, timeoutMs: 20_000 });
    return { ok: true, platform, detail: summarize(data, platform) };
  } catch (cause) {
    return {
      ok: false,
      platform,
      reason: cause?.authProblem
        ? '登录态无效或已过期，请重新从浏览器复制 cookie。'
        : (cause?.message ?? String(cause)),
    };
  }
}

/** Read the credit balance, if the platform exposes one. */
export async function balance(platform, cookie, config) {
  const settings = settingsFor(platform, config);
  if (authModeFor(platform, config) === 'api') return apiBalance(platform);
  assertCookie(cookie, platform);
  if (!settings.balancePath) throw new Error(`${platform} 未配置余额端点，无法查询余额。`);
  const data = await call(platform, settings, config, { path: settings.balancePath, cookie });
  const credits = data?.credits ?? data?.data?.credits ?? data?.data?.balance ?? data?.balance;
  return { platform, credits: typeof credits === 'number' ? credits : null, raw: data };
}

/** Submit a generation task. */
export async function generate(platform, cookie, config, args) {
  const settings = settingsFor(platform, config);
  if (authModeFor(platform, config) === 'api') return apiGenerate(platform, cookie, settings, args);
  assertCookie(cookie, platform);
  if (!settings.generatePath) {
    throw new Error(
      `${platform} 的私有生成端点尚未确定。请在插件设置页填写 ${platform}_generatePath`
      + '（从浏览器 Network 面板复制），或先抓包提供该接口。',
    );
  }
  let template = {};
  const raw = config?.[`${platform}_bodyTemplate`];
  if (typeof raw === 'string' && raw.trim() !== '') {
    try { template = JSON.parse(raw); } catch { throw new Error(`${platform}_bodyTemplate 不是合法 JSON。`); }
  }
  let body;
  if (platform === 'hailuo') {
    body = hailuoBody(template, args);
  } else if (platform === 'vidu') {
    const settings0 = template.settings ?? {};
    body = {
      ...template,
      type: template.type || 'text2video',
      input: {
        ...(template.input ?? {}),
        prompts: [{ type: 'text', content: args.prompt, ...(args.image ? { image: args.image } : {}) }],
      },
      settings: {
        ...settings0,
        model_version: args.model || settings0.model_version || '3.1',
        ...args.duration ? { duration: args.duration } : {},
        ...args.ratio ? { aspect_ratio: args.ratio } : {},
      },
    };
  } else {
    body = {
      ...template,
      prompt: args.prompt,
      ...args.image ? { image: args.image } : {},
      ...args.duration ? { duration: args.duration } : {},
      ...args.ratio ? { ratio: args.ratio } : {},
      ...args.model ? { model: args.model } : {},
    };
  }
  const data = await call(platform, settings, config, {
    path: settings.generatePath, method: 'POST', cookie, body,
  });
  return { platform, submitted: data };
}

/** Poll a task's status. */
export async function status(platform, cookie, config, taskId) {
  const settings = settingsFor(platform, config);
  if (authModeFor(platform, config) === 'api') return apiStatus(platform, cookie, settings, taskId);
  assertCookie(cookie, platform);
  if (!settings.statusPath) throw new Error(`${platform} 未配置任务状态端点。`);
  const path = settings.statusPath.includes('{id}')
    ? settings.statusPath.replace('{id}', encodeURIComponent(taskId))
    : `${settings.statusPath}${settings.statusPath.includes('?') ? '&' : '?'}id=${encodeURIComponent(taskId)}`;
  const data = await call(platform, settings, config, { path, cookie });
  return { platform, taskId, data };
}

function summarize(data, platform) {
  if (data === null) return '（空响应）';
  if (platform === 'dramily') {
    if (typeof data?.credits === 'number') return `Dramily 积分余额 ${data.credits}`;
    if (data?.user?.email) return `Dramily 已登录：${data.user.email}`;
  }
  if (platform === 'hailuo') {
    if (data?.user?.email) return `海螺已登录：${data.user.email}`;
    if (data?.credits !== undefined) return `海螺贝壳余额 ${data.credits}`;
  }
  if (platform === 'vidu') {
    if (data?.credits !== undefined) return `Vidu 积分余额 ${data.credits}`;
    if (data?.email) return `Vidu 已登录：${data.email}`;
  }
  const keys = Object.keys(data).slice(0, 6);
  return `响应字段：${keys.join(', ')}`;
}
