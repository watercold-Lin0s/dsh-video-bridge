/**
 * Host half of the merged dsh-video-bridge bundle.
 *
 * Combines the original Dramily / Hailuo / Vidu cookie bridge with the full
 * Updream host plugin (generation, canvas, projects, accounts) and the Jimeng
 * image/video tools. Legacy settings stay in their original flat slots;
 * Jimeng is isolated under `config.jimeng` because generic names such as
 * `pollIntervalMs` already mean something else in this merged config.
 */

import { applyBridge } from './bridge.js';
import { applyUpdream } from './updream/index.js';
import { apply as applyJimeng } from './jimeng/index.js';

export const name = 'dsh-video-bridge';
export const inject = ['tools', 'credentials'];

export function apply(ctx, config = {}) {
  const source = config !== null && typeof config === 'object' ? config : {};
  applyBridge(ctx, source);
  applyUpdream(ctx, source);
  applyJimeng(ctx, source.jimeng);
}
