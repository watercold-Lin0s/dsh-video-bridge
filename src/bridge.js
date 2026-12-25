/**
 * Host half of dsh-video-bridge.
 *
 * Keeps browser login cookies in the credential vault, serves the settings
 * page's loopback-only routes, and registers tools that talk to the three
 * platforms' private endpoints.
 */

import { PLATFORMS, readCookie, saveCookie, deleteCookie, listCookies, maskCookie } from './credentials.js';
import { probe, balance, DEFAULTS } from './adapters.js';
import { registerTools } from './tools.js';
import { PROVIDERS, fieldsOf, providerById } from './catalog.js';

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

export function mountBridge(ctx, config) {
  const cfg = config && typeof config === 'object' ? config : {};
  let lastError = '';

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

  ctx.inject(['webServer'], (webCtx) => {
    const disposers = [];
    const route = (path, method, handler) => {
      disposers.push(webCtx.webServer.register({
        kind: 'exact',
        path,
        handler: async (req, res) => {
          if (req.method !== method) return json(res, 405, { ok: false, error: 'method not allowed' });
          if (!isLoopback(req)) return json(res, 403, { ok: false, error: 'loopback only' });
          try {
            const result = await handler(req);
            json(res, 200, { ok: true, data: result });
          } catch (cause) {
            lastError = String(cause?.message ?? cause);
            json(res, 200, { ok: false, error: lastError });
          }
        },
      }));
    };

    route(`${ROUTE_BASE}/status`, 'GET', async () => ({
      config: publicConfig(cfg),
      cookies: await listCookies(ctx.credentials),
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
      const result = await probe(platform, body.cookie, cfg);
      return { ...saved, probe: result };
    });

    route(`${ROUTE_BASE}/cookie`, 'DELETE', async (req) => {
      const body = JSON.parse(await readBody(req) || '{}');
      const platform = String(body.platform ?? '');
      if (!PLATFORMS.includes(platform)) throw new Error(`未知平台：${platform}`);
      await deleteCookie(ctx.credentials, platform);
      return { platform, deleted: true };
    });

    route(`${ROUTE_BASE}/probe`, 'POST', async (req) => {
      const body = JSON.parse(await readBody(req) || '{}');
      const platform = String(body.platform ?? '');
      if (!PLATFORMS.includes(platform)) throw new Error(`未知平台：${platform}`);
      const entry = await readCookie(ctx.credentials, platform);
      if (entry === undefined) throw new Error(`${platform} 尚未配置 cookie`);
      return probe(platform, entry.cookie, cfg);
    });

    route(`${ROUTE_BASE}/balance`, 'POST', async (req) => {
      const body = JSON.parse(await readBody(req) || '{}');
      const platform = String(body.platform ?? '');
      if (!PLATFORMS.includes(platform)) throw new Error(`未知平台：${platform}`);
      const entry = await readCookie(ctx.credentials, platform);
      if (entry === undefined) throw new Error(`${platform} 尚未配置 cookie`);
      return balance(platform, entry.cookie, cfg);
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
