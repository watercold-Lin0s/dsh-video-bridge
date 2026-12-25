/**
 * Official API transport for Hailuo (MiniMax) and Vidu.
 *
 * API mode and cookie mode are separate credentials and separate transports.
 * This module never reads a browser cookie and deliberately disables HTTP
 * redirects so an Authorization header cannot follow a redirect to another host.
 */

const API_PLATFORMS = ['hailuo', 'vidu'];

function assertApiKey(apiKey, platform) {
  if (!API_PLATFORMS.includes(platform)) throw new Error(`该平台没有官方 API 模式：${platform}`);
  const value = typeof apiKey === 'string' ? apiKey.trim() : '';
  if (value === '') throw new Error(`没有配置 ${platform} 官方 API Key。请先在插件设置页保存 API Key。`);
  return value;
}

function officialError(data) {
  if (data === null || typeof data !== 'object') return '';
  if (data.type === 'error') {
    return String(data.error?.message ?? data.message ?? '官方 API 返回错误');
  }
  const base = data.base_resp;
  if (base && base.status_code !== undefined && Number(base.status_code) !== 0) {
    return String(base.status_msg || `status_code=${base.status_code}`);
  }
  if (data.error) {
    if (typeof data.error === 'string') return data.error;
    if (typeof data.error.message === 'string') return data.error.message;
  }
  if (data.code !== undefined && Number(data.code) !== 0) {
    return String(data.message ?? data.msg ?? `code=${data.code}`);
  }
  return '';
}

async function officialRequest({ base, path, apiKey, scheme, method = 'GET', body, timeoutMs = 60_000, signal }) {
  const url = `${String(base).replace(/\/+$/, '')}${path.startsWith('/') ? '' : '/'}${path}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const relayAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener('abort', relayAbort, { once: true });
  }
  const headers = {
    Accept: 'application/json',
    Authorization: `${scheme} ${apiKey}`,
  };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  let response;
  let text = '';
  try {
    try {
      response = await fetch(url, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        credentials: 'omit',
        redirect: 'error',
        signal: controller.signal,
      });
    } catch (cause) {
      if (controller.signal.aborted && !signal?.aborted) throw new Error(`官方 API 请求超时（${timeoutMs}ms）`);
      throw new Error(`官方 API 网络请求失败：${cause?.message ?? String(cause)}`);
    }
    text = await response.text().catch(() => '');
  } finally {
    clearTimeout(timer);
    if (signal) signal.removeEventListener('abort', relayAbort);
  }
  let data = null;
  if (text !== '') {
    try { data = JSON.parse(text); } catch { /* retain status / bounded raw text below */ }
  }
  const reason = officialError(data);
  if (!response.ok || reason) {
    const detail = reason || (data === null ? text.slice(0, 300) : `HTTP ${response.status}`);
    throw new Error(`官方 API 请求失败（HTTP ${response.status}）：${detail}`);
  }
  return data;
}

function schemeFor(platform) {
  return platform === 'hailuo' ? 'Bearer' : 'Token';
}

function durationOf(args) {
  const value = Number(args.duration ?? 5);
  if (!Number.isInteger(value) || value <= 0) throw new Error('duration 必须是正整数秒。');
  return value;
}

/** Local credential check. No official balance/profile endpoint is called here. */
export function apiProbe(platform, apiKey) {
  try {
    assertApiKey(apiKey, platform);
    return {
      ok: true,
      platform,
      mode: 'api',
      detail: 'API Key 已配置（本地检查，未发送官方 API 请求）。',
    };
  } catch (cause) {
    return { ok: false, platform, mode: 'api', reason: String(cause?.message ?? cause) };
  }
}

/** Official video APIs do not expose a documented general credit-balance endpoint. */
export function apiBalance(platform) {
  if (!API_PLATFORMS.includes(platform)) throw new Error(`该平台没有官方 API 模式：${platform}`);
  throw new Error(`${platform} 官方 API 模式未接入余额查询；请在开放平台控制台查看余额，或切换到 Cookie 模式查询网页积分。`);
}

/** Submit a task through the documented official API. */
export async function apiGenerate(platform, apiKey, settings, args) {
  const key = assertApiKey(apiKey, platform);
  const prompt = typeof args.prompt === 'string' ? args.prompt : '';
  if (prompt.trim() === '') throw new Error('prompt 不能为空。');
  const image = typeof args.image === 'string' ? args.image.trim() : '';
  const duration = durationOf(args);
  const resolution = String(args.resolution || settings.apiResolution || '').trim();
  let path;
  let body;
  if (platform === 'hailuo') {
    if (duration < 4 || duration > 15) throw new Error('海螺 H3 官方 API 的 duration 须为 4–15 秒的整数。');
    const content = [{ type: 'text', text: prompt }];
    if (image !== '') {
      content.push({ type: 'image_url', image_url: { url: image }, role: 'first_frame' });
    }
    path = '/v2/video_generation';
    body = {
      model: String(args.model || settings.apiModel || 'MiniMax-H3'),
      content,
      duration,
      resolution: resolution || '2K',
    };
    // MiniMax-H3 text-to-video requires a ratio; image-to-video derives it from the image.
    if (image === '') body.ratio = String(args.ratio || '16:9');
    if (typeof args.audio === 'boolean') body.generate_audio = args.audio;
  } else {
    path = image === '' ? '/ent/v2/text2video' : '/ent/v2/img2video';
    body = {
      model: String(args.model || settings.apiModel || 'viduq2'),
      prompt,
      duration,
      resolution: resolution || '720p',
    };
    if (image === '') body.aspect_ratio = String(args.ratio || '16:9');
    else body.images = [image];
    if (typeof args.audio === 'boolean') body.audio = args.audio;
  }
  const data = await officialRequest({
    base: settings.apiBase, path, apiKey: key, scheme: schemeFor(platform), method: 'POST', body,
  });
  const taskId = data?.task_id ?? data?.task?.id ?? '';
  if (typeof taskId !== 'string' || taskId === '') throw new Error('官方 API 未返回 task_id。');
  return { platform, mode: 'api', submitted: data };
}

/** Query a task created by the matching official API. */
export async function apiStatus(platform, apiKey, settings, taskId) {
  const key = assertApiKey(apiKey, platform);
  const id = String(taskId ?? '').trim();
  if (id === '') throw new Error('task_id 不能为空。');
  const path = platform === 'hailuo'
    ? `/v2/query/video_generation/${encodeURIComponent(id)}`
    : `/ent/v2/tasks/${encodeURIComponent(id)}/creations`;
  const data = await officialRequest({ base: settings.apiBase, path, apiKey: key, scheme: schemeFor(platform) });
  return { platform, mode: 'api', taskId: id, data };
}
