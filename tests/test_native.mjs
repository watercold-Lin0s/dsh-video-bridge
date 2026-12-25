/** Offline checks for the native, single-plugin layout. No real network or CLI. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import * as root from '../src/index.js';
import * as updream from '../src/updream/index.js';
import * as jimeng from '../src/jimeng/index.js';
import { normalizePluginConfig, annotatedModels, taskTimeoutOf } from '../src/updream/config.js';
import { normalizeJimengConfig, publicJimengConfig, JIMENG_DEFAULTS } from '../src/jimeng/config.js';
import { readJimengCookie, saveJimengCookie, deleteJimengCookie, JIMENG_COOKIE_KEY } from '../src/credentials.js';
import { CREDENTIAL_SCOPE } from '../src/updream/accounts.js';
import { PROVIDERS, PROVIDER_IDS, fieldsOf, providerById } from '../src/catalog.js';
import { DEFAULTS } from '../src/adapters.js';

let passed = 0;
function check(condition, label) {
  assert.ok(condition, label);
  passed += 1;
  console.log(`ok  ${label}`);
}
function fakeContext(config) {
  const tools = [];
  const routes = [];
  const effects = [];
  const records = new Map();
  const credentials = {
    async readRecord(key) { return records.get(key); },
    async modifyRecord(key, fn) {
      const next = await fn(records.get(key));
      if (next === undefined) records.delete(key); else records.set(key, next);
    },
    async deleteRecord(key) { records.delete(key); },
    async listRecords() { return [...records.entries()].map(([address, value]) => ({ address, ...value })); },
  };
  const ctx = {
    config, credentials, records, routes, toolList: tools,
    tools: { register(definition) { tools.push(definition); return () => {}; } },
    fiber: { entry: { id: 'dsh-video-bridge' } },
    logger: { warn() {}, info() {} },
    get(name) { return name === 'configEditor' ? { edit: async () => {} } : undefined; },
    effect(fn) { const dispose = fn(); if (typeof dispose === 'function') effects.push(dispose); return dispose; },
  };
  ctx.inject = (names, callback) => {
    if (names.includes('webServer')) callback({
      webServer: { register(route) { routes.push(route); return () => {}; } },
    });
  };
  return ctx;
}

// One Cordis plugin identity and one client loader module.
check(root.name === 'dsh-video-bridge', 'root is the plugin named dsh-video-bridge');
check(typeof root.apply === 'function', 'root exports apply');
check(!('apply' in updream) && !('name' in updream) && !('inject' in updream), 'Updream module has no independent Cordis plugin/apply');
check(!('apply' in jimeng) && !('name' in jimeng) && !('inject' in jimeng), 'Jimeng module has no independent Cordis plugin/apply');
check(CREDENTIAL_SCOPE === 'dsh-video-bridge/updream', 'Updream accounts live inside the bridge vault namespace');
check(JIMENG_COOKIE_KEY === 'dsh-video-bridge/cookie-jimeng', 'Jimeng manual cookie uses the bridge vault namespace');

// Defaults are safe; only native prefixed config is honored.
const upEmpty = normalizePluginConfig({ allowImageTools: true, baseURL: 'https://legacy.invalid', pollIntervalMs: 1234 });
check(upEmpty.allowImageTools === false && upEmpty.baseURL === 'https://www.updream.cn/api', 'unprefixed/nested legacy Updream config is ignored');
const upNative = normalizePluginConfig({
  updream_allowImageTools: true, updream_allowVideoTools: true, updream_allowTextTool: true,
  updream_allowCanvasTools: true, updream_allowProjectDelete: true, updream_showCreditsBadge: true,
  updream_pollIntervalMs: 300000, updream_taskTimeoutMs: 120000,
  updream_imageModels: [' m1 ', '', null, 'm2'], updream_unknown: 'ignored',
});
check(annotatedModels(upNative, 'image').join(',') === 'm1,m2', 'native updream_* values normalize');
check(upNative.allowImageTools && upNative.allowCanvasTools && upNative.allowProjectDelete, 'native Updream switches are read');
check(taskTimeoutOf(upNative) === 120000 && taskTimeoutOf({ taskTimeoutMs: 999999999 }) === 300000, 'Updream timeout clamps stay below the host cap');
const jiEmpty = normalizeJimengConfig({ allowSpend: true, pollTimeoutMs: 900000, jimeng: { allowSpend: true } });
check(jiEmpty.allowSpend === false && jiEmpty.pollTimeoutMs === JIMENG_DEFAULTS.pollTimeoutMs, 'Jimeng defaults: spending off; legacy/unprefixed keys ignored');
const jiNative = normalizeJimengConfig({
  jimeng_allowSpend: true, jimeng_downloadDir: ' renders ', jimeng_cookieDbPath: ' C:/Cookies ',
  jimeng_pollIntervalMs: 2000, jimeng_pollTimeoutMs: 450000, jimeng_minCreditsToKeep: 10,
});
check(jiNative.allowSpend === true && jiNative.downloadDir === 'renders' && jiNative.cookieDbPath === 'C:/Cookies', 'native jimeng_* values normalize');
check(publicJimengConfig(jiNative).minCreditsToKeep === 10 && !('cookieHeader' in jiNative), 'Jimeng public config has no Cookie secret/config field');
check(normalizeJimengConfig({ jimeng_pollTimeoutMs: 900000 }).pollTimeoutMs === 420000, 'Jimeng poll timeout stays inside the native host budget');

// Tool registration: existing bridge + both former plugins, gated by prefixed flags.
const ctxOff = fakeContext({});
root.apply(ctxOff, {});
const offNames = ctxOff.toolList.map((tool) => tool.name);
check(offNames.filter((name) => name.startsWith('video_bridge_')).length === 4, 'four original bridge tools register');
check(offNames.filter((name) => name.startsWith('jimeng_')).length === 4, 'four Jimeng tools register natively');
check(offNames.filter((name) => name.startsWith('updream_')).length === 0, 'no Updream tool registers before opt-in');
check(offNames.length === 8, 'default tool surface is exactly bridge + Jimeng');

const ctxOn = fakeContext({});
root.apply(ctxOn, {
  updream_allowImageTools: true, updream_allowVideoTools: true, updream_allowTextTool: true,
  updream_allowCanvasTools: true, updream_allowProjectDelete: true,
});
const names = ctxOn.toolList.map((tool) => tool.name);
for (const name of [
  'video_bridge_probe', 'video_bridge_balance', 'video_bridge_generate', 'video_bridge_status',
  'jimeng_models', 'jimeng_status', 'jimeng_image', 'jimeng_video',
  'updream_generate_image', 'updream_generate_video', 'updream_generate_text', 'updream_canvas',
  'updream_node_create', 'updream_node_connect', 'updream_node_delete', 'updream_task',
  'updream_projects', 'updream_node_update', 'updream_node_disconnect', 'updream_asset_upload',
  'updream_project_delete',
]) check(names.includes(name), `registers ${name}`);
check(names.length === 21 && new Set(names).size === names.length, 'all 21 tool names are unique');
for (const tool of ctxOn.toolList) {
  if (tool.name.startsWith('updream_') || tool.name.startsWith('jimeng_')) {
    check(typeof tool.timeoutMs === 'number' && tool.timeoutMs > 0 && tool.timeoutMs < 600000, `${tool.name} timeout fits host cap`);
    check(tool.parameters?.type === 'object' && tool.parameters?.additionalProperties === false, `${tool.name} has a closed input schema`);
  }
}

// Every HTTP route is under the bridge's own prefix; no connector plugin routes survive.
for (const route of ctxOn.routes) {
  check(route.path.startsWith('/plugins/dsh-video-bridge/'), `native route ${route.path}`);
  check(!route.path.includes('/plugins/dsh-connect-updream'), `${route.path} has no connector prefix`);
}
check(ctxOn.routes.some((r) => r.path === '/plugins/dsh-video-bridge/status'), 'original bridge status route remains');
check(ctxOn.routes.some((r) => r.path === '/plugins/dsh-video-bridge/updream/status'), 'Updream routes are namespaced beneath bridge');
check(ctxOn.routes.some((r) => r.path === '/plugins/dsh-video-bridge/jimeng/status'), 'Jimeng routes are namespaced beneath bridge');

// Jimeng manual Cookie shares the encrypted vault helpers; no plaintext config.
let vaultValue;
const vault = { async readRecord() { return vaultValue; }, async modifyRecord(_key, fn) { vaultValue = await fn(vaultValue); } };
check(await readJimengCookie(vault) === '', 'empty vault means desktop DB auto-detection');
await saveJimengCookie(vault, '  session=secret-value  ');
check(vaultValue.kind === 'api-key' && vaultValue.key === 'session=secret-value', 'manual Jimeng cookie is stored as a vault record');
check(await readJimengCookie(vault) === 'session=secret-value', 'saved Jimeng cookie is read back by the host only');
await deleteJimengCookie(vault);
check(await readJimengCookie(vault) === '', 'deleting manual cookie returns to desktop detection');

// Browser half: exactly one module with canonical id, one apply, one settings section.
const clientSource = readFileSync(new URL('../src/client.js', import.meta.url), 'utf8');
const loaded = [];
let registered;
const fakeSlots = {
  inject(_name, fn) { return fn(); },
  register(meta, component) { registered = { meta, component }; return () => {}; },
};
runInNewContext(clientSource, {
  window: { __ModuleLoader__: { load(module) { loaded.push(module); } } },
  fetch: async () => { throw new Error('offline test must not fetch'); },
  console,
});
check(loaded.length === 1 && loaded[0].id === '@local/dsh-video-bridge', 'client registers exactly one canonical browser module');
const fakeReact = {
  createElement() { return null; }, useState(initial) { return [initial, () => {}]; },
  useEffect() {}, useCallback(fn) { return fn; },
};
const browser = loaded[0].factory((name) => { if (name === 'react') return fakeReact; throw new Error(name); });
check(browser.name === 'dsh-video-bridge' && browser.inject.length === 1 && browser.inject[0] === 'slots', 'browser module is a plain slots client for dsh-video-bridge');
browser.apply({ slots: fakeSlots });
check(registered?.meta?.name === 'settings.section' && registered.meta.id === 'dsh-video-bridge', 'one native settings section is registered');
check(typeof registered.component === 'function', 'settings section renders the unified App');
check(PROVIDER_IDS.join(',') === 'dramily,hailuo,vidu,updream,jimeng', 'one provider schema entry exists for every vendor');
check(PROVIDERS.every((provider) => typeof provider.name === 'string' && provider.name.length > 0 && provider.auth?.kind), 'every provider has a label and credential description');
check(PROVIDERS.every((provider) => provider.configGroups.length > 0 && provider.capabilities.length > 0 && provider.actions.length > 0 && provider.tools.length > 0), 'every provider declares config, capabilities, actions and tools');
const allFields = PROVIDERS.flatMap(fieldsOf);
check(new Set(allFields.map((field) => field.configKey)).size === allFields.length, 'persisted config keys are unique across providers');
check(['text', 'url', 'textarea', 'checkbox', 'number', 'select', 'list'].every((type) => allFields.some((field) => field.type === type)), 'generic renderer schema covers every field type');
for (const id of ['dramily', 'hailuo', 'vidu']) {
  const provider = providerById(id);
  check(fieldsOf(provider).filter((field) => field.key !== 'bodyTemplate').map((field) => field.key).sort().join(',') === Object.keys(DEFAULTS[id]).sort().join(','), `${id}: every runtime config field is exposed by the catalog`);
}
const updreamFields = fieldsOf(providerById('updream'));
check(updreamFields.every((field) => field.configKey === `updream_${field.key}`), 'Updream catalog maps every canonical key to its persisted prefix');
check(updreamFields.map((field) => field.key).sort().join(',') === Object.keys(normalizePluginConfig({})).sort().join(','), 'Updream catalog exposes exactly the runtime config keys including cliPath');
const jimengFields = fieldsOf(providerById('jimeng'));
check(jimengFields.every((field) => field.configKey === `jimeng_${field.key}`), 'Jimeng catalog maps every canonical key to its persisted prefix');
check(jimengFields.map((field) => field.key).sort().join(',') === Object.keys(JIMENG_DEFAULTS).sort().join(','), 'Jimeng catalog exposes every native config key');
check(providerById('updream').tools.length === 13 && providerById('jimeng').tools.length === 4, 'native tool contracts cover every registered model tool');
const { buildDraft, serializeDraft, statusPath } = browser.__internals;
for (const [id, expected] of [['dramily', '/plugins/dsh-video-bridge/status'], ['hailuo', '/plugins/dsh-video-bridge/status'], ['vidu', '/plugins/dsh-video-bridge/status'], ['updream', '/plugins/dsh-video-bridge/updream/status'], ['jimeng', '/plugins/dsh-video-bridge/jimeng/status']]) {
  check(statusPath(providerById(id)) === expected, `${id}: browser status request uses its registered host route`);
}
const sampleUpdream = normalizePluginConfig({
  updream_allowImageTools: true, updream_cliPath: '/opt/updream', updream_imageModels: ['m1', 'm2'],
  updream_pollIntervalMs: 600000, updream_taskTimeoutMs: 120000,
});
const updreamDraft = buildDraft(providerById('updream'), { config: sampleUpdream });
check(updreamDraft.updream_allowImageTools === true && updreamDraft.updream_imageModels === 'm1\nm2', 'Updream draft renders booleans and lists in the shared form');
check(isDeepStrictEqual(JSON.parse(JSON.stringify(serializeDraft(providerById('updream'), updreamDraft))), sampleUpdream), 'Updream generic form round-trips every persistent field');
const bridgeProvider = providerById('dramily');
const bridgeDraft = buildDraft(bridgeProvider, { config: { dramily: { dramily_base: 'https://example.test', dramily_bodyTemplate: '{"a":1}' } } });
const bridgePayload = serializeDraft(bridgeProvider, bridgeDraft);
check(bridgePayload.dramily_base === 'https://example.test' && bridgePayload.dramily_bodyTemplate === '{"a":1}', 'bridge draft keeps prefixed keys and JSON template text');
const jimengDraft = buildDraft(providerById('jimeng'), { config: publicJimengConfig(normalizeJimengConfig({})) });
check(serializeDraft(providerById('jimeng'), jimengDraft).allowSpend === false, 'Jimeng generic form preserves safe default spending switch');
check(clientSource.includes('readJson(`${BASE}/catalog`)') && clientSource.includes('provider.configGroups.map') && clientSource.includes('provider.tools.map'), 'browser loads provider schema and renders config/tools generically');
check(!clientSource.includes('function UpdreamPanel') && !clientSource.includes('function JimengPanel') && !clientSource.includes('function PlatformCard'), 'no vendor has an independent hand-written settings panel');
check(clientSource.includes("useState('dramily')") && clientSource.includes('catalog.map((item) => h(\'button\''), 'the tab bar is generated from the shared catalog and opens on a vendor');
check(!clientSource.includes("tab === 'bridge'") && !clientSource.includes('function BridgePanel'), 'there is no combined bridge tab grouping multiple vendors');
check(!clientSource.includes('dsh-connect-updream') && !clientSource.includes('dsh-jimeng-seedance'), 'browser source has no independent connector module names');
for (const route of ['/status', '/catalog', '/updream/status', '/updream/verify', '/updream/credits', '/updream/models', '/updream/projects', '/updream/cli/sync', '/jimeng/status', '/jimeng/probe', '/jimeng/balance', '/jimeng/models', '/updream/accounts/activate', '/cookie']) {
  check(clientSource.includes(route), `browser calls consolidated route suffix ${route}`);
}

// Exercise the real routes with a fake host. No network, CLI, or profile write.
const smoke = fakeContext({});
const edits = [];
smoke.get = (name) => name === 'configEditor' ? { edit: async (_entry, fn) => { edits.push(await fn({})); } } : undefined;
root.apply(smoke, {});
async function callRoute(method, path, body) {
  const route = smoke.routes.find((item) => item.path === `/plugins/dsh-video-bridge${path}`);
  assert.ok(route, path);
  const req = Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))]);
  req.method = method;
  req.socket = { remoteAddress: '127.0.0.1' };
  let out = '';
  await route.handler(req, { writeHead() {}, end(value) { out = value; } });
  return JSON.parse(out);
}
const catalogResult = await callRoute('GET', '/catalog');
check(catalogResult.ok && catalogResult.data.providers.length === 5, 'host serves the five-provider catalog');
for (const path of ['/status', '/updream/status', '/jimeng/status']) {
  const statusResult = await callRoute('GET', path);
  check(statusResult.ok && typeof statusResult.data.config === 'object', `${path} exposes config for the generic form`);
}
check(!(await callRoute('POST', '/config', { dramily_bodyTemplate: '{bad' })).ok, 'bridge config route rejects invalid JSON templates');
const savedBridge = await callRoute('POST', '/config', { dramily_base: 'https://example.test', dramily_bodyTemplate: '{"x":1}', hailuo_appId: '42' });
check(savedBridge.ok && savedBridge.data.saved.hailuo_appId === '42', 'bridge config route accepts endpoints, templates and Hailuo signature fields');
const savedUpdream = await callRoute('POST', '/updream/config', { cliPath: '/opt/updream', allowProjectDelete: true, pollIntervalMs: 600000, taskTimeoutMs: 120000, imageModels: ['m1'] });
check(savedUpdream.ok && savedUpdream.data.config.cliPath === '/opt/updream' && savedUpdream.data.config.pollIntervalMs === 600000, 'Updream config route accepts CLI path and typed fields');
const savedJimeng = await callRoute('POST', '/jimeng/config', { cookieDbPath: '/tmp/c.db', downloadDir: 'out', allowSpend: false, minCreditsToKeep: 12, pollIntervalMs: 3000, pollTimeoutMs: 420000 });
check(savedJimeng.ok && savedJimeng.data.config.cookieDbPath === '/tmp/c.db' && savedJimeng.data.config.minCreditsToKeep === 12, 'Jimeng config route accepts every exposed field');
await new Promise((resolve) => setTimeout(resolve, 30));
check(edits.length === 3 && edits[1].updream_cliPath === '/opt/updream' && edits[2].jimeng_allowSpend === false, 'all three config routes hand prefixed writes to configEditor');

console.log(`\nPASS — ${passed} checks`);
