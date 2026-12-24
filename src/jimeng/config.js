/**
 * Configuration boundary for the merged Jimeng tools.
 *
 * Jimeng lives under `config.jimeng` so its `pollIntervalMs` and friends never
 * collide with the video bridge or Updream settings in the same profile row.
 * The row is hand-editable, so every value is checked here before use.
 */

import { isAbsolute, resolve, sep } from 'node:path'

/** Host kills a tool at 600 s; leave 30 s below that ceiling. */
export const MAX_TOOL_TIMEOUT_MS = 570_000
const TOOL_TIMEOUT_MARGIN_MS = 120_000

/** Largest wait budget that keeps the derived tool timeout below the cap. */
export const MAX_POLL_TIMEOUT_MS = MAX_TOOL_TIMEOUT_MS - TOOL_TIMEOUT_MARGIN_MS

/** Defaults are deliberately conservative: no paid call until opted in. */
export const DEFAULT_CONFIG = {
  cookieDbPath: '',
  cookieHeader: '',
  downloadDir: 'jimeng-output',
  pollIntervalMs: 5000,
  pollTimeoutMs: MAX_POLL_TIMEOUT_MS,
  minCreditsToKeep: 0,
  allowSpend: false,
}

function isPlainRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function finiteInRange(value, min, max, fallback) {
  if (value === null || value === '' || typeof value === 'boolean') return fallback
  const number = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(number) && number >= min && number <= max ? number : fallback
}

function safeTrimmedString(value) {
  if (typeof value !== 'string') return undefined
  if (value.includes('\0')) return undefined
  return value.trim()
}

/**
 * Merge the nested Jimeng config over safe defaults. Wrong types fall back;
 * out-of-range polling values are rejected rather than reaching a timer.
 */
export function normalizeJimengConfig(raw) {
  const source = isPlainRecord(raw) ? raw : {}
  const config = { ...DEFAULT_CONFIG }

  for (const field of ['cookieDbPath', 'cookieHeader', 'downloadDir']) {
    const value = safeTrimmedString(source[field])
    if (value !== undefined) config[field] = value
  }
  // A Cookie header is one line by definition. Never let a pasted newline
  // reach fetch's Headers constructor from a profile file.
  if (/[\r\n]/.test(config.cookieHeader)) config.cookieHeader = ''
  if (!config.downloadDir) config.downloadDir = DEFAULT_CONFIG.downloadDir

  config.pollIntervalMs = finiteInRange(source.pollIntervalMs, 1_000, 60_000, DEFAULT_CONFIG.pollIntervalMs)
  config.pollTimeoutMs = finiteInRange(source.pollTimeoutMs, 10_000, MAX_POLL_TIMEOUT_MS, DEFAULT_CONFIG.pollTimeoutMs)
  config.minCreditsToKeep = finiteInRange(source.minCreditsToKeep, 0, Number.MAX_SAFE_INTEGER, DEFAULT_CONFIG.minCreditsToKeep)
  if (typeof source.allowSpend === 'boolean') config.allowSpend = source.allowSpend
  return config
}

/** A budget that the DSH host cannot kill before the Jimeng tool returns. */
export function toolTimeoutMs(config) {
  return Math.max(config.pollTimeoutMs, TOOL_TIMEOUT_MARGIN_MS) + TOOL_TIMEOUT_MARGIN_MS
}

/**
 * Resolve a download directory strictly below the session working directory.
 * `downloadDir` is a subfolder name, not an absolute path or an escape hatch.
 */
export function resolveDownloadDir(workingDir, configured) {
  const base = resolve(workingDir)
  const relative = typeof configured === 'string' && configured.trim() !== '' ? configured.trim() : DEFAULT_CONFIG.downloadDir
  if (relative.includes('\0') || isAbsolute(relative)) {
    throw new Error('jimeng downloadDir 必须是工作区内的相对子目录，不能使用绝对路径或空字节。')
  }
  const target = resolve(base, relative)
  if (target === base || !target.startsWith(base.endsWith(sep) ? base : base + sep)) {
    throw new Error('jimeng downloadDir 不能指向工作区之外。')
  }
  return target
}
