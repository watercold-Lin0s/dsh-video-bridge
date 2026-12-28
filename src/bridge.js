/**
 * Host half of dsh-video-bridge.
 *
 * Keeps browser login cookies in the credential vault, serves the settings
 * page's loopback-only routes, and registers tools that talk to the three
 * platforms' private endpoints.
 */

import {
  PLATFORMS, API_PLATFORMS, readCookie, saveCookie, deleteCookie, listCookies,
  readApiKey, saveApiKey, deleteApiKey, listApiKeys, saveJimengCookie,
} from './credentials.js';
import { probe, balance, DEFAULTS, authModeFor } from './adapters.js';
import { apiProbe } from './official.js';
import { registerTools } from './tools.js';
import { PROVIDERS, fieldsOf, providerById } from './catalog.js';
import { createBrowserLoginManager, isLoginPlatform } from './browser-login.js';
import { readCredit } from './jimeng/lib/jimeng.js';

const ROUTE_BASE = '/plugins/dsh-video-bridge';


function json(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
}

async function readBody(req, limit = 256 * 1024) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > limit) throw new Error('请求体过大');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

function isLoopback(req) {
  const address = req.socket?.remoteAddress ?? '';
  return address === '127.0.0.1' || address === '::1' || address === '::ffff:127.0.0.1';
}

/**
 * Public config: every catalog field by its persisted key, defaulted, no secrets.
 */
function publicConfig(config) {
  const out = {};
  for (const platform of PLATFORMS) {
    const values = {};
    for (const field of fieldsOf(providerById(platform))) {
      const raw = config?.[field.configKey];
      const fallback = field.key === 'bodyTemplate' ? '' : DEFAULTS[platform][field.key];
      values[field.configKey] = raw !== undefined && raw !== null && raw !== '' ? String(raw) : String(fallback ?? '');
    }
    out[platform] = values;
  }
  return out;
}

export function mountBridge(ctx, config, options = {}) {
  const cfg = config && typeof config === 'object' ? config : {};
  let lastError = '';
  const browserLogin = options.browserLogin ?? createBrowserLoginManager();

  /** Persist bridge settings through the config editor (never the vault). */
  const saveConfigLater = (patch) => {
    const entry = ctx.fiber.entry;
    const editor = ctx.get('configEditor');
    if (entry === undefined || editor === undefined) {
      throw new Error('当前 profile 无法保存配置：请手动编辑 cordis.patch.yml');
    }
    // A config edit reloads this plugin and tears down the route still answering.
    setTimeout(() => {
      Promise.resolve(editor.edit(entry, (current) => ({ ...current, ...patch }))).catch((cause) => {
        ctx.logger?.warn?.(`[dsh-video-bridge] 配置写入失败：${String(cause?.message ?? cause)}`);
      });
    }, 0);
  };

  const settings = {
    get config() { return cfg; },
    get credentials() { return ctx.credentials; },
  };

  ctx.effect(() => registerTools(ctx, settings));
  ctx.effect(() => () => {
    try { void Promise.resolve(browserLogin.closeAll?.()).catch(() => {}); } catch { /* already gone */ }
  });

  ctx.inject(['webServer'], (webCtx) => {
    const disposers = [];
    // The DSH webServer keys exact routes by pathname alone: registering the
    // same path twice throws and aborts the rest of this registration block.
    // A path therefore owns one dispatcher, and methods share it.
    const methodsByPath = new Map();
    const route = (path, method, handler) => {
      let methods = methodsByPath.get(path);
      if (methods === undefined) {
        methods = new Map();
        methodsByPath.set(path, methods);
        disposers.push(webCtx.webServer.register({
          kind: 'exact',
          path,
          handler: async (req, res) => {
            const run = methods.get(req.method);
            if (run === undefined) return json(res, 405, { ok: false, error: 'method not allowed' });
            if (!isLoopback(req)) return json(res, 403, { ok: false, error: 'loopback only' });
            try {
              const result = await run(req);
              json(res, 200, { ok: true, data: result });
            } catch (cause) {
              lastError = String(cause?.message ?? cause);
              json(res, 200, { ok: false, error: lastError });
            }
          },
        }));
      }
      methods.set(method, handler);
    };

    route(`${ROUTE_BASE}/status`, 'GET', async () => ({
      config: publicConfig(cfg),
      cookies: await listCookies(ctx.credentials),
      apiKeys: await listApiKeys(ctx.credentials),
      lastError,
    }));

    // The browser renders one generic provider form from this schema. No
    // browser-side list of fields is allowed to drift from the host config.
    route(`${ROUTE_BASE}/catalog`, 'GET', async () => ({ providers: PROVIDERS }));

    route(`${ROUTE_BASE}/cookie`, 'POST', async (req) => {
      const body = JSON.parse(await readBody(req) || '{}');
      const platform = String(body.platform ?? '');
      if (!PLATFORMS.includes(platform)) throw new Error(`未知平台：${platform}`);
      const saved = await saveCookie(ctx.credentials, platform, body.cookie, body.label ?? '');
      // Saving a cookie does not change authMode; probe the cookie itself with
      // that platform temporarily treated as cookie mode.
      const result = await probe(platform, body.cookie, { ...cfg, [`${platform}_authMode`]: 'cookie' });
      return { ...saved, probe: result };
    });

    route(`${ROUTE_BASE}/cookie`, 'DELETE', async (req) => {
      const body = JSON.parse(await readBody(req) || '{}');
      const platform = String(body.platform ?? '');
      if (!PLATFORMS.includes(platform)) throw new Error(`未知平台：${platform}`);
      await deleteCookie(ctx.credentials, platform);
      return { platform, deleted: true };
    });

    // Browser-backed login: the host opens a throwaway browser window, reads
    // only the platform's cookie domains through CDP, validates the session,
    // and only then replaces the vault entry. The Cookie value itself never
    // travels back to the settings page or the logs.
    route(`${ROUTE_BASE}/browser-login/start`, 'POST', async (req) => {
      const body = JSON.parse(await readBody(req) || '{}');
      const platform = String(body.platform ?? '');
      if (!isLoginPlatform(platform)) throw new Error(`未知平台：${platform}`);
      return browserLogin.start(platform, cfg);
    });

    route(`${ROUTE_BASE}/browser-login/finish`, 'POST', async (req) => {
      const body = JSON.parse(await readBody(req) || '{}');
      const sessionId = String(body.sessionId ?? '');
      if (sessionId === '') throw new Error('缺少登录会话 ID。');
      const captured = await browserLogin.capture(sessionId);
      const platform = captured.platform;
      try {
        let verification;
        let saved;
        if (platform === 'jimeng') {
          const credit = await readCredit(captured.cookie);
          saved = await saveJimengCookie(ctx.credentials, captured.cookie);
          verification = { credit };
        } else {
          const result = await probe(platform, captured.cookie, { ...cfg, [`${platform}_authMode`]: 'cookie' });
          if (result?.ok !== true) throw new Error(result?.reason ?? '上游会话验证未通过');
          saved = await saveCookie(ctx.credentials, platform, captured.cookie, body.label ?? '浏览器登录');
          verification = { probe: result };
        }
        await browserLogin.close(sessionId);
        return { platform, saved: true, ...saved, ...verification };
      } catch (cause) {
        // Do not save or expose a session that failed validation. Keep the
        // window open so the user can finish signing in and try again.
        throw new Error(`登录验证失败：${String(cause?.message ?? cause)}`);
      }
    });

    route(`${ROUTE_BASE}/browser-login/cancel`, 'POST', async (req) => {
      const body = JSON.parse(await readBody(req) || '{}');
      const closed = await browserLogin.close(String(body.sessionId ?? ''));
      return { closed };
    });

    route(`${ROUTE_BASE}/api-key`, 'POST', async (req) => {
      const body = JSON.parse(await readBody(req) || '{}');
      const platform = String(body.platform ?? '');
      if (!API_PLATFORMS.includes(platform)) throw new Error(`${platform} 不支持官方 API Key`);
      const saved = await saveApiKey(ctx.credentials, platform, body.apiKey);
      // Never auto-switch: the user explicitly chooses cookie or API mode.
      return { ...saved, probe: apiProbe(platform, body.apiKey) };
    });

    route(`${ROUTE_BASE}/api-key`, 'DELETE', async (req) => {
      const body = JSON.parse(await readBody(req) || '{}');
      const platform = String(body.platform ?? '');
      if (!API_PLATFORMS.includes(platform)) throw new Error(`${platform} 不支持官方 API Key`);
      await deleteApiKey(ctx.credentials, platform);
      return { platform, deleted: true };
    });

    const activeCredential = async (platform) => {
      const mode = authModeFor(platform, cfg);
      if (mode === 'api') {
        const entry = await readApiKey(ctx.credentials, platform);
        if (entry === undefined) throw new Error(`${platform} 当前为官方 API 模式，但尚未配置 API Key`);
        return { mode, credential: entry.apiKey };
      }
      const entry = await readCookie(ctx.credentials, platform);
      if (entry === undefined) throw new Error(`${platform} 尚未配置 cookie`);
      return { mode, credential: entry.cookie };
    };

    route(`${ROUTE_BASE}/probe`, 'POST', async (req) => {
      const body = JSON.parse(await readBody(req) || '{}');
      const platform = String(body.platform ?? '');
      if (!PLATFORMS.includes(platform)) throw new Error(`未知平台：${platform}`);
      const { credential } = await activeCredential(platform);
      return probe(platform, credential, cfg);
    });

    route(`${ROUTE_BASE}/balance`, 'POST', async (req) => {
      const body = JSON.parse(await readBody(req) || '{}');
      const platform = String(body.platform ?? '');
      if (!PLATFORMS.includes(platform)) throw new Error(`未知平台：${platform}`);
      const { credential } = await activeCredential(platform);
      return balance(platform, credential, cfg);
    });

    route(`${ROUTE_BASE}/config`, 'POST', async (req) => {
      const patch = JSON.parse(await readBody(req) || '{}');
      const allowed = new Set();
      for (const platform of PLATFORMS) for (const field of fieldsOf(providerById(platform))) allowed.add(field.configKey);
      const clean = {};
      for (const [key, value] of Object.entries(patch)) {
        if (!allowed.has(key)) continue;
        const text = typeof value === 'string' ? value : String(value ?? '');
        if (key.endsWith('_bodyTemplate') && text.trim() !== '') {
          let parsed;
          try { parsed = JSON.parse(text); } catch { throw new Error(`${key} 不是合法 JSON。`); }
          if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
            throw new Error(`${key} 必须是 JSON 对象。`);
          }
        }
        clean[key] = text;
      }
      if (Object.keys(clean).length === 0) return { applied: false, saved: {} };
      saveConfigLater(clean);
      return { applied: true, saved: clean };
    });

    return () => { for (const dispose of disposers) try { dispose(); } catch { /* gone */ } };
  });
}
