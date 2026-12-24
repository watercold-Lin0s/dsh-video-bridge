/**
 * Jimeng settings are stored in the same flat dsh-video-bridge row as the
 * bridge and Updream settings. The `jimeng_` prefix is the permanent config
 * contract; internally the module uses short property names.
 */
export const JIMENG_DEFAULTS = Object.freeze({
  cookieDbPath: '',
  downloadDir: 'jimeng-output',
  pollIntervalMs: 5_000,
  pollTimeoutMs: 420_000,
  minCreditsToKeep: 0,
  allowSpend: false,
});

const PREFIX = 'jimeng_';

function finiteInRange(value, min, max, fallback) {
  const number = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(number) && number >= min && number <= max ? number : fallback;
}

/** Normalize the flat, user-editable plugin row into the Jimeng module config. */
export function normalizeJimengConfig(raw) {
  const source = raw !== null && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const read = (key) => source[`${PREFIX}${key}`];
  const config = { ...JIMENG_DEFAULTS };
  const dbPath = read('cookieDbPath');
  if (typeof dbPath === 'string') config.cookieDbPath = dbPath.trim();
  const downloadDir = read('downloadDir');
  if (typeof downloadDir === 'string' && downloadDir.trim() !== '') config.downloadDir = downloadDir.trim();
  config.pollIntervalMs = finiteInRange(read('pollIntervalMs'), 1_000, 60_000, JIMENG_DEFAULTS.pollIntervalMs);
  // The host kills tools at 600 s. Jimeng's outer tool timeout adds 120 s to
  // this poll budget, so the native ceiling is 450 s rather than the original
  // standalone module's 1800 s (which could never finish inside DSH).
  config.pollTimeoutMs = finiteInRange(read('pollTimeoutMs'), 120_000, 450_000, JIMENG_DEFAULTS.pollTimeoutMs);
  config.minCreditsToKeep = finiteInRange(read('minCreditsToKeep'), 0, 1_000_000_000, 0);
  const allow = read('allowSpend');
  config.allowSpend = typeof allow === 'boolean' ? allow : false;
  return config;
}

/** The browser-safe view of normalized Jimeng config. */
export function publicJimengConfig(config) {
  return {
    cookieDbPath: config.cookieDbPath,
    downloadDir: config.downloadDir,
    pollIntervalMs: config.pollIntervalMs,
    pollTimeoutMs: config.pollTimeoutMs,
    minCreditsToKeep: config.minCreditsToKeep,
    allowSpend: config.allowSpend === true,
  };
}
