import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const result = spawnSync(process.execPath, [fileURLToPath(new URL('./test_native.mjs', import.meta.url))], {
  stdio: 'inherit',
  cwd: fileURLToPath(new URL('..', import.meta.url)),
  timeout: 120_000,
});
process.exit(result.status ?? 1);
