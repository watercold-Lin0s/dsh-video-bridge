/**
 * Offline checks for the merged Jimeng tools: config isolation, host-safe
 * timeouts, workspace-only download paths, asset URL validation and the four
 * registered tool definitions. No desktop client, account or network needed.
 *
 * Run: node tests/test_jimeng.mjs
 */
import { resolve, sep } from 'node:path';
import {
  DEFAULT_CONFIG,
  MAX_POLL_TIMEOUT_MS,
  MAX_TOOL_TIMEOUT_MS,
  normalizeJimengConfig,
  resolveDownloadDir,
  toolTimeoutMs,
} from '../src/jimeng/config.js';
import { apply } from '../src/jimeng/index.js';
import { validateAssetUrl } from '../src/jimeng/lib/jimeng.js';

let failed = 0;
const check = (ok, label) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}`);
  if (!ok) failed += 1;
};
const eq = (actual, expected, label) => {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  check(ok, `${label}${ok ? '' : ` (got ${JSON.stringify(actual)}, want ${JSON.stringify(expected)})`}`);
};
const throws = (fn, label) => {
  let caught = null;
  try { fn(); } catch (error) { caught = error; }
  check(caught !== null, label);
};

/* --- safe defaults and normalization --------------------------------- */

eq(DEFAULT_CONFIG.allowSpend, false, 'paid generation is off by default');
eq(DEFAULT_CONFIG.downloadDir, 'jimeng-output', 'default download directory is a relative subfolder');
eq(DEFAULT_CONFIG.pollIntervalMs, 5000, 'default poll interval is 5 s');
check(MAX_POLL_TIMEOUT_MS === 450_000, 'poll timeout ceiling is clamped for the host tool budget');
check(toolTimeoutMs(DEFAULT_CONFIG) === 570_000, 'default derived timeout is 570 s');
check(MAX_TOOL_TIMEOUT_MS < 600_000, 'derived Jimeng tool timeout stays below the 600 s host cap');

for (const raw of [undefined, null, true, 42, 'nope', [], () => {}]) {
  eq(normalizeJimengConfig(raw), DEFAULT_CONFIG, `raw ${JSON.stringify(raw)} falls back to defaults`);
}
eq(normalizeJimengConfig({ allowSpend: 'true' }).allowSpend, false, 'string true does not enable spending');
eq(normalizeJimengConfig({ allowSpend: true }).allowSpend, true, 'real boolean true enables spending');
eq(normalizeJimengConfig({ pollIntervalMs: 100 }).pollIntervalMs, 5000, 'sub-second poll interval is rejected');
eq(normalizeJimengConfig({ pollIntervalMs: 120000 }).pollIntervalMs, 5000, 'over-slow poll interval is rejected');
eq(normalizeJimengConfig({ pollIntervalMs: '12000' }).pollIntervalMs, 12_000, 'numeric string poll interval is accepted');
eq(normalizeJimengConfig({ pollTimeoutMs: 900_000 }).pollTimeoutMs, 450_000, 'upstream 15 min timeout is clamped to the host-safe default');
eq(normalizeJimengConfig({ pollTimeoutMs: 60_000 }).pollTimeoutMs, 60_000, 'valid poll timeout is kept');
eq(normalizeJimengConfig({ pollTimeoutMs: 5_000 }).pollTimeoutMs, 450_000, 'too-small poll timeout falls back');
eq(normalizeJimengConfig({ pollTimeoutMs: 60_000, allowSpend: true }).pollTimeoutMs, 60_000, 'explicit poll timeout survives');
check(toolTimeoutMs(normalizeJimengConfig({ pollTimeoutMs: 450_000 })) < 600_000, 'max normalized timeout still fits the host cap');
eq(normalizeJimengConfig({ minCreditsToKeep: -1 }).minCreditsToKeep, 0, 'negative credit floor falls back to zero');
eq(normalizeJimengConfig({ minCreditsToKeep: '50' }).minCreditsToKeep, 50, 'numeric string credit floor is accepted');
eq(normalizeJimengConfig({ minCreditsToKeep: 'lots' }).minCreditsToKeep, 0, 'non-numeric credit floor falls back');
eq(normalizeJimengConfig({ cookieHeader: ' sessionid=a; sid_tt=b \r\nX-Evil: 1' }).cookieHeader, '', 'newline in cookieHeader is dropped');
eq(normalizeJimengConfig({ cookieHeader: ' sessionid=a; sid_tt=b ' }).cookieHeader, 'sessionid=a; sid_tt=b', 'cookieHeader is trimmed');
eq(normalizeJimengConfig({ downloadDir: '   ' }).downloadDir, 'jimeng-output', 'blank downloadDir falls back');

/* --- download path containment --------------------------------------- */

const workspace = resolve('C:/review-workspace');
eq(resolveDownloadDir(workspace, undefined), resolve(workspace, 'jimeng-output'), 'default downloadDir joins the workspace');
eq(resolveDownloadDir(workspace, 'assets/jimeng'), resolve(workspace, 'assets', 'jimeng'), 'relative nested downloadDir is allowed');
for (const raw of ['../escape', '..', 'assets/../../escape', '.', '.\\']) {
  throws(() => resolveDownloadDir(workspace, raw), `downloadDir ${JSON.stringify(raw)} cannot escape the workspace`);
}
for (const raw of ['C:\\outside', '/outside', '\\\\server\\share', 'bad\0dir']) {
  throws(() => resolveDownloadDir(workspace, raw), `downloadDir ${JSON.stringify(raw)} is rejected as absolute or malformed`);
}
check(resolveDownloadDir(workspace, 'jimeng-output').startsWith(workspace + sep), 'resolved directory stays below the workspace prefix');

/* --- URL boundary ---------------------------------------------------- */

check(validateAssetUrl('https://p3-sign.douyinpic.com/obj/tos-cn-i/test.png?x=1').hostname === 'p3-sign.douyinpic.com', 'public https asset URL is accepted');
check(validateAssetUrl('http://cdn.example.com/video.mp4').hostname === 'cdn.example.com', 'public http asset URL is accepted');
for (const raw of [
  'not a url',
  'file:///C:/Windows/win.ini',
  'ftp://example.com/a.mp4',
  'https://user:pass@example.com/a.png',
  'http://localhost/a.png',
  'http://foo.localhost/a.png',
  'http://service.internal/a.png',
  'http://127.0.0.1/a.png',
  'http://127.0.0.1./a.png',
  'http://2130706433/a.png',
  'http://10.0.0.8/a.png',
  'http://100.64.0.1/a.png',
  'http://169.254.169.254/latest/meta-data',
  'http://172.16.1.1/a.png',
  'http://192.168.1.1/a.png',
  'http://198.18.0.1/a.png',
  'http://0.0.0.0/a.png',
  'http://224.0.0.1/a.png',
  'http://[::1]/a.png',
  'http://[fe80::1]/a.png',
  'http://[fd00::1]/a.png',
]) {
  throws(() => validateAssetUrl(raw), `asset URL rejected: ${raw}`);
}

/* --- tool surface and transparent system-prompt section -------------- */

const registered = [];
const sections = [];
const ctx = {
  tools: { register: (definition) => { registered.push(definition); return () => {}; } },
  get(name) {
    if (name === 'systemPrompt') return { section: (section) => sections.push(section) };
    return undefined;
  },
};
apply(ctx, { pollIntervalMs: 7000, allowSpend: false });
eq(registered.map((tool) => tool.name), ['jimeng_models', 'jimeng_status', 'jimeng_image', 'jimeng_video'], 'exactly the four Jimeng tools are registered');
eq(sections.length, 1, 'one Jimeng system-prompt section is added');
check(sections[0]?.name === 'tool:jimeng' && sections[0]?.order === 900, 'prompt section keeps namespaced id and order');
check(sections[0]?.text.includes('dryRun') && sections[0]?.text.includes('积分'), 'prompt section only reminds the model about paid generation and dryRun');

for (const tool of registered) {
  const properties = tool.parameters?.properties ?? {};
  const declared = Object.keys(properties);
  const required = tool.parameters?.required ?? [];
  check(required.every((name) => declared.includes(name)), `${tool.name}: required names are declared`);
  check(tool.parameters?.additionalProperties === false, `${tool.name}: rejects unknown parameters`);
  check(typeof tool.description === 'string' && tool.description.length > 0, `${tool.name}: has a description`);
  check(typeof tool.execute === 'function', `${tool.name}: has execute()`);
  check(typeof tool.output?.render === 'function', `${tool.name}: has render()`);
  check(typeof tool.timeoutMs === 'number' && Number.isFinite(tool.timeoutMs), `${tool.name}: has finite timeoutMs`);
  check(tool.timeoutMs < 600_000, `${tool.name}: timeout stays below the 600 s host cap (${tool.timeoutMs})`);
}
try {
  for (const tool of registered) {
    const sample = {
      images: [], videos: [], signedIn: true, cookieDbPath: '', allowSpend: false,
      minCreditsToKeep: 0, total: 0, vip: 0, gift: 0, purchase: 0, key: '', name: '',
      kind: 'all', supportsReference: false, ratios: [], durations: [], tip: '',
      model: 'm', modelName: 'Model', ratio: '1:1', count: 1, dryRun: true, request: '{}',
      duration: 5, historyId: '', urls: [], savedPaths: [], bytes: [], savedPath: '', url: '',
      creditsBefore: 0, error: '', cached: false,
    };
    const blocks = tool.output.render({}, sample);
    check(Array.isArray(blocks) && blocks.length > 0, `${tool.name}: render() returns content blocks`);
  }
} catch (error) {
  check(false, `Jimeng output render threw: ${String(error?.message ?? error)}`);
}

if (failed > 0) {
  console.error(`\n${String(failed)} check(s) failed`);
  process.exit(1);
}
console.log('\nPASS');
