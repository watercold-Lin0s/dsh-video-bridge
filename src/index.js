/**
 * Native host entry for dsh-video-bridge.
 *
 * There is one plugin, one config row and one credential namespace. The
 * original bridge cookies plus Updream accounts and the optional Jimeng cookie
 * all live under `dsh-video-bridge`. Capabilities live in internal modules;
 * only this file exports a Cordis plugin and its apply().
 */

import { mountBridge } from './bridge.js';
import { readJimengCookie } from './credentials.js';
import { mountUpdream } from './updream/index.js';
import { mountJimeng } from './jimeng/index.js';

export const name = 'dsh-video-bridge';
export const inject = ['tools', 'credentials'];

export function apply(ctx, rawConfig = {}) {
  const config = rawConfig !== null && typeof rawConfig === 'object' && !Array.isArray(rawConfig) ? rawConfig : {};
  mountBridge(ctx, config);
  mountUpdream(ctx, config);
  mountJimeng(ctx, config, { readVaultCookie: () => readJimengCookie(ctx.credentials) });
}
