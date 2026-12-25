/**
 * Cookie vault: one login session per platform, stored in the credential vault.
 *
 * Cookies are secrets just like API keys, so they live in `ctx.credentials`
 * and never in plugin config or a settings page DOM. Three fixed addresses,
 * one per platform, keep the surface small: a user normally has one login per
 * site, and switching sessions means replacing the cookie.
 *
 * Vault layout:
 *   dsh-video-bridge/cookie-dramily  { kind: 'api-key', key: '<cookie>', env: {...} }
 *   dsh-video-bridge/cookie-hailuo   { ... }
 *   dsh-video-bridge/cookie-vidu     { ... }
 */

export const PLATFORMS = ['dramily', 'hailuo', 'vidu'];

/** Platforms with an official API Key mode in addition to browser cookies. */
export const API_PLATFORMS = ['hailuo', 'vidu'];

export const CREDENTIAL_SCOPE = 'dsh-video-bridge';

/** Optional Jimeng Cookie header kept in the same vault as the bridge cookies. */
export const JIMENG_COOKIE_KEY = `${CREDENTIAL_SCOPE}/cookie-jimeng`;

export function cookieKey(platform) {
  return `${CREDENTIAL_SCOPE}/cookie-${platform}`;
}

export function apiKeyKey(platform) {
  return `${CREDENTIAL_SCOPE}/api-key-${platform}`;
}

/** Mask a cookie for display: only the first 8 and last 4 characters survive. */
export function maskCookie(value) {
  const text = typeof value === 'string' ? value : '';
  if (text.length <= 12) return text === '' ? '' : `${text.slice(0, 3)}…`;
  return `${text.slice(0, 8)}…${text.slice(-4)}`;
}

/** Build a record's env metadata, dropping empty values (vault rejects ''). */
function envOf(meta) {
  const env = {};
  for (const [name, value] of Object.entries(meta)) {
    if (typeof value === 'string' && value.trim() !== '') env[name] = value.trim();
  }
  return Object.keys(env).length === 0 ? undefined : env;
}

/**
 * Read one platform's cookie record.
 * @param credentials - ctx.credentials.
 * @param platform - one of PLATFORMS.
 * @returns { cookie, label, addedAt } or undefined.
 */
export async function readCookie(credentials, platform) {
  if (!PLATFORMS.includes(platform)) throw new Error(`未知平台：${platform}`);
  const record = await credentials.readRecord(cookieKey(platform));
  if (record === undefined || record.kind !== 'api-key') return undefined;
  const cookie = typeof record.key === 'string' ? record.key : '';
  if (cookie === '') return undefined;
  const env = record.env !== null && typeof record.env === 'object' ? record.env : {};
  return {
    cookie,
    label: typeof env.label === 'string' ? env.label : '',
    addedAt: typeof env.addedAt === 'string' ? env.addedAt : '',
  };
}

/** Save or replace a platform's cookie. */
export async function saveCookie(credentials, platform, cookie, label = '') {
  if (!PLATFORMS.includes(platform)) throw new Error(`未知平台：${platform}`);
  const text = String(cookie ?? '').trim();
  if (text === '') throw new Error('cookie 不能为空');
  const env = envOf({ label: String(label ?? ''), platform, addedAt: new Date().toISOString() });
  await credentials.modifyRecord(cookieKey(platform), async () => ({
    kind: 'api-key',
    key: text,
    ...env === undefined ? {} : { env },
  }));
  return { platform, label: String(label ?? ''), masked: maskCookie(text) };
}

/** Delete a platform's cookie. */
export async function deleteCookie(credentials, platform) {
  if (!PLATFORMS.includes(platform)) throw new Error(`未知平台：${platform}`);
  await credentials.modifyRecord(cookieKey(platform), async () => undefined);
}

/** Read one platform's official API Key. */
export async function readApiKey(credentials, platform) {
  if (!API_PLATFORMS.includes(platform)) throw new Error(`该平台不支持官方 API Key：${platform}`);
  const record = await credentials.readRecord(apiKeyKey(platform));
  if (record === undefined || record.kind !== 'api-key') return undefined;
  const apiKey = typeof record.key === 'string' ? record.key : '';
  if (apiKey === '') return undefined;
  const env = record.env !== null && typeof record.env === 'object' ? record.env : {};
  return {
    apiKey,
    label: typeof env.label === 'string' ? env.label : '',
    addedAt: typeof env.addedAt === 'string' ? env.addedAt : '',
  };
}

/** Save or replace a platform's official API Key in the DSH vault. */
export async function saveApiKey(credentials, platform, apiKey) {
  if (!API_PLATFORMS.includes(platform)) throw new Error(`该平台不支持官方 API Key：${platform}`);
  const text = String(apiKey ?? '').trim();
  if (text === '') throw new Error('API Key 不能为空');
  const record = {
    kind: 'api-key',
    key: text,
    env: { label: `${platform} 官方 API`, platform, addedAt: new Date().toISOString() },
  };
  await credentials.modifyRecord(apiKeyKey(platform), async () => record);
  return { platform, masked: maskCookie(text) };
}

/** Delete a platform's official API Key without touching its cookie. */
export async function deleteApiKey(credentials, platform) {
  if (!API_PLATFORMS.includes(platform)) throw new Error(`该平台不支持官方 API Key：${platform}`);
  await credentials.modifyRecord(apiKeyKey(platform), async () => undefined);
}

/** Display-safe summaries of official API Keys; the key never leaves the host. */
export async function listApiKeys(credentials) {
  const rows = [];
  for (const platform of API_PLATFORMS) {
    const entry = await readApiKey(credentials, platform);
    rows.push({
      platform,
      configured: entry !== undefined,
      masked: entry === undefined ? '' : maskCookie(entry.apiKey),
      label: entry?.label ?? '',
      addedAt: entry?.addedAt ?? '',
    });
  }
  return rows;
}

/** A display-safe summary of all three platforms. */
export async function listCookies(credentials) {
  const rows = [];
  for (const platform of PLATFORMS) {
    const entry = await readCookie(credentials, platform);
    rows.push({
      platform,
      configured: entry !== undefined,
      masked: entry === undefined ? '' : maskCookie(entry.cookie),
      label: entry?.label ?? '',
      addedAt: entry?.addedAt ?? '',
    });
  }
  return rows;
}

/** Read an optional user-pasted Jimeng Cookie. Empty means "use the desktop DB". */
export async function readJimengCookie(credentials) {
  const record = await credentials.readRecord(JIMENG_COOKIE_KEY);
  return record?.kind === 'api-key' && typeof record.key === 'string' && record.key !== ''
    ? record.key
    : '';
}

/** Save or replace the optional Jimeng Cookie without touching other records. */
export async function saveJimengCookie(credentials, cookie) {
  const text = String(cookie ?? '').trim();
  if (text === '') throw new Error('cookie 不能为空');
  const env = envOf({ label: '即梦', platform: 'jimeng', addedAt: new Date().toISOString() });
  await credentials.modifyRecord(JIMENG_COOKIE_KEY, async () => ({
    kind: 'api-key',
    key: text,
    ...env === undefined ? {} : { env },
  }));
  return { platform: 'jimeng', masked: maskCookie(text) };
}

/** Return to automatic Cookie database detection. */
export async function deleteJimengCookie(credentials) {
  await credentials.modifyRecord(JIMENG_COOKIE_KEY, async () => undefined);
}
