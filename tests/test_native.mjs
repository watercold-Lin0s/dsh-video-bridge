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
import { AccountStore, CREDENTIAL_SCOPE, LEGACY_CREDENTIAL_SCOPE } from '../src/updream/accounts.js';
import { PROVIDERS, PROVIDER_IDS, fieldsOf, providerById } from '../src/catalog.js';
import { DEFAULTS } from '../src/adapters.js';
import { mountBridge } from '../src/bridge.js';
import {
  LOGIN_TARGETS, cookieHeaderFrom, findChromiumBrowser, isLoginPlatform, loginTargetFor,
} from '../src/browser-login.js';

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
    async listRecords() { return [...records.entries()].map(([key, value]) => ({ key, kind: value?.kind })); },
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
      webServer: {
        register(route) {
          // Match the real DSH host: one exact route per pathname, duplicates
          // throw and abort the remaining registrations in the same block.
          if (route.kind === 'exact' && routes.some((item) => item.kind === route.kind && item.path === route.path)) {
            throw new Error(`webserver: duplicate ${route.kind} route "${route.path}"`);
          }
          routes.push(route);
          return () => { const at = routes.indexOf(route); if (at !== -1) routes.splice(at, 1); };
        },
      },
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

// Native prefixed keys win; bare keys from pre-merge rows remain a fallback.
const upLegacy = normalizePluginConfig({ allowImageTools: true, baseURL: 'https://legacy.example/api', pollIntervalMs: 300000 });
check(upLegacy.allowImageTools === true && upLegacy.baseURL === 'https://legacy.example/api' && upLegacy.pollIntervalMs === 300000, 'bare Updream config from pre-merge rows is honored');
const upPrefixedWins = normalizePluginConfig({ allowImageTools: false, updream_allowImageTools: true, pollIntervalMs: 1234, updream_pollIntervalMs: 600000 });
check(upPrefixedWins.allowImageTools === true && upPrefixedWins.pollIntervalMs === 600000, 'prefixed Updream keys override bare keys');
const upEmpty = normalizePluginConfig({ unknown: true, pollIntervalMs: 1234 });
check(upEmpty.allowImageTools === false && upEmpty.baseURL === 'https://www.updream.cn/api' && upEmpty.pollIntervalMs === 300000, 'unknown and invalid Updream values fall back to safe defaults');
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
check(jiEmpty.allowSpend === false && jiEmpty.pollTimeoutMs === JIMENG_DEFAULTS.pollTimeoutMs, 'Jimeng defaults: spending off; unprefixed keys ignored');
const jiNative = normalizeJimengConfig({
  jimeng_allowSpend: true, jimeng_downloadDir: ' renders ', jimeng_cookieDbPath: ' C:/Cookies ',
  jimeng_pollIntervalMs: 2000, jimeng_pollTimeoutMs: 450000, jimeng_minCreditsToKeep: 10,
});
check(jiNative.allowSpend === true && jiNative.downloadDir === 'renders' && jiNative.cookieDbPath === 'C:/Cookies', 'native jimeng_* values normalize');
check(publicJimengConfig(jiNative).minCreditsToKeep === 10 && !('cookieHeader' in jiNative), 'Jimeng public config has no Cookie secret/config field');
check(normalizeJimengConfig({ jimeng_pollTimeoutMs: 900000 }).pollTimeoutMs === 420000, 'Jimeng poll timeout stays inside the native host budget');

// Browser-login cookie filtering and login targets.
const filteredCookie = cookieHeaderFrom([
  { name: 'session', value: 'root', domain: '.dramily.com', path: '/', expires: -1 },
  { name: 'session', value: 'nested', domain: 'app.dramily.com', path: '/studio', expires: -1 },
  { name: 'expired', value: 'old', domain: 'dramily.com', path: '/', expires: 1 },
  { name: 'evil', value: 'leak', domain: 'evil.test', path: '/', expires: -1 },
  { name: 'empty', value: '', domain: 'dramily.com', path: '/', expires: -1 },
], ['dramily.com']);
check(filteredCookie === 'session=nested; session=root', 'browser cookies keep only allowed domains, drop expired/empty values and order deeper paths first');
check(cookieHeaderFrom([{ name: 'x', value: '1', domain: 'notdramily.com', path: '/', expires: -1 }], ['dramily.com']) === '', 'browser cookie domain matching does not accept suffix lookalikes');
check(['dramily', 'hailuo', 'vidu', 'jimeng'].every(isLoginPlatform) && !isLoginPlatform('updream'), 'browser login targets exactly the four cookie platforms');
check(LOGIN_TARGETS.jimeng.loginUrl.startsWith('https://jimeng.jianying.com/') && LOGIN_TARGETS.hailuo.domains.includes('hailuoai.video'), 'browser login has built-in site login pages and cookie domains');
const defaultViduTarget = loginTargetFor('vidu', {});
check(defaultViduTarget.loginUrl === 'https://www.vidu.cn/login' && defaultViduTarget.domains.includes('vidu.cn') && defaultViduTarget.domains.includes('service.vidu.cn'), 'Vidu browser login opens the consumer login page instead of the API origin and still captures API-host cookies');
const customTarget = loginTargetFor('vidu', { vidu_base: 'https://test.vidu.cn/path' });
check(customTarget.loginUrl === 'https://www.vidu.cn/login' && customTarget.domains.includes('test.vidu.cn') && customTarget.domains.includes('vidu.cn'), 'Vidu browser login keeps the consumer login page while collecting configured API host cookies');
const customHailuoTarget = loginTargetFor('hailuo', { hailuo_base: 'https://test.hailuoai.video/path' });
check(customHailuoTarget.loginUrl === 'https://test.hailuoai.video/' && customHailuoTarget.domains.includes('test.hailuoai.video') && customHailuoTarget.domains.includes('hailuoai.video'), 'other bridge platforms still follow a configured base for browser login');
const browserOverride = findChromiumBrowser({ DSH_VIDEO_BRIDGE_BROWSER: process.execPath }, process.platform);
check(browserOverride?.path === process.execPath, 'browser override resolves an explicit executable path');
assert.throws(() => findChromiumBrowser({ DSH_VIDEO_BRIDGE_BROWSER: 'Z:/missing/browser.exe' }, 'win32'), /不可用/);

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

// Accounts from the standalone plugin are adopted, never overwritten.
const migrationCtx = fakeContext({});
migrationCtx.records.set(`${LEGACY_CREDENTIAL_SCOPE}/account-a`, { kind: 'api-key', key: 'sk-old-a', env: { label: 'A' } });
migrationCtx.records.set(`${LEGACY_CREDENTIAL_SCOPE}/account-b`, { kind: 'api-key', key: 'sk-old-b', env: { label: 'B' } });
migrationCtx.records.set(`${LEGACY_CREDENTIAL_SCOPE}/default`, { kind: 'api-key', key: 'sk-old-default' });
migrationCtx.records.set(`${LEGACY_CREDENTIAL_SCOPE}/active`, { kind: 'api-key', key: 'account-b' });
migrationCtx.records.set(`${CREDENTIAL_SCOPE}/account-a`, { kind: 'api-key', key: 'sk-new-a' });
const migratedStore = new AccountStore(migrationCtx.credentials, async () => ({ id: '', username: '' }));
const migrated = await migratedStore.list();
check(migrated.map((account) => account.key).sort().join(',') === ['sk-new-a', 'sk-old-a', 'sk-old-b', 'sk-old-default'].sort().join(','), 'legacy Updream accounts are adopted beside existing ones');
check(migrationCtx.records.get(`${CREDENTIAL_SCOPE}/account-a`)?.key === 'sk-new-a', 'an id collision never overwrites the current-scope account');
check(migrationCtx.records.get(`${CREDENTIAL_SCOPE}/account-b`)?.key === 'sk-old-b', 'a free legacy id is preserved');
check(await migratedStore.activeId() === 'account-b', 'the legacy active pointer follows the migrated account');
check(![...migrationCtx.records.keys()].some((key) => key.startsWith(`${LEGACY_CREDENTIAL_SCOPE}/`)), 'migrated legacy records are removed');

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
check(registered?.meta?.label?.() === '视频生成', 'settings section label uses the display name');
check(typeof registered.component === 'function', 'settings section renders the unified App');
for (const locale of ['zh', 'en']) {
  const metadata = JSON.parse(readFileSync(new URL(`../locale/${locale}.json`, import.meta.url), 'utf8'));
  check(metadata.meta.title === '视频生成', `${locale}: plugin title uses the display name`);
}
const pluginPackage = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
check(pluginPackage.name === '@local/dsh-video-bridge', 'package name keeps the dsh-video-bridge identity');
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
const { buildDraft, serializeDraft, statusPath, authModeOf } = browser.__internals;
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
for (const route of ['/status', '/catalog', '/updream/status', '/updream/verify', '/updream/credits', '/updream/models', '/updream/projects', '/updream/cli/sync', '/jimeng/status', '/jimeng/probe', '/jimeng/balance', '/jimeng/models', '/updream/accounts/activate', '/cookie', '/api-key']) {
  check(clientSource.includes(route), `browser calls consolidated route suffix ${route}`);
}
check(providerById('hailuo').auth.apiKey && providerById('vidu').auth.apiKey, 'Hailuo and Vidu advertise official API Key credentials');
check(!providerById('dramily').auth.apiKey && providerById('dramily').auth.kind === 'cookie', 'Dramily remains cookie-only');
for (const id of ['hailuo', 'vidu']) {
  const provider = providerById(id);
  check(provider.auth.kind === 'cookie+api' && provider.auth.modes.map((mode) => mode.id).join(',') === 'cookie,api', `${id}: catalog exposes separate cookie and API modes`);
  const authField = fieldsOf(provider).find((field) => field.key === 'authMode');
  check(authField?.type === 'select' && authField.options.map((option) => option.value).join(',') === 'cookie,api' && authField.configKey === `${id}_authMode`, `${id}: authMode is a selectable prefixed config field`);
  const draft = buildDraft(provider, { config: { [id]: { [`${id}_authMode`]: 'api' } } });
  check(draft[`${id}_authMode`] === 'api' && serializeDraft(provider, draft)[`${id}_authMode`] === 'api', `${id}: selected API mode survives form round-trip`);
  check(authModeOf(provider, { config: { [id]: { [`${id}_authMode`]: 'api' } } }) === 'api' && authModeOf(provider, { config: { [id]: { [`${id}_authMode`]: 'cookie' } } }) === 'cookie', `${id}: browser picks status and credential card by mode`);
}
check(authModeOf(providerById('dramily'), { config: { dramily: { dramily_authMode: 'api' } } }) === 'cookie', 'Dramily cannot enter API mode through stray config');

// Exercise the real routes with a fake host. No network, CLI, or profile write.
const smoke = fakeContext({});
const edits = [];
smoke.get = (name) => name === 'configEditor' ? { edit: async (_entry, fn) => { edits.push(await fn({})); } } : undefined;
root.apply(smoke, {});
async function invokeRoute(target, method, path, body) {
  const routes = target.routes.filter((item) => item.path === `/plugins/dsh-video-bridge${path}`);
  assert.ok(routes.length > 0, path);
  // POST and DELETE share a path. Ask each registered handler; only the
  // handler for this method gets past the host-side 405 guard.
  for (const route of routes) {
    const req = Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))]);
    req.method = method;
    req.socket = { remoteAddress: '127.0.0.1' };
    let out = '';
    await route.handler(req, { writeHead() {}, end(value) { out = value; } });
    const result = JSON.parse(out);
    if (result.error !== 'method not allowed') return result;
  }
  throw new Error(`no matching route: ${method} ${path}`);
}
const callRoute = (method, path, body) => invokeRoute(smoke, method, path, body);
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

// Official API Key transport and the original Cookie transport are independent.
const originalFetch = globalThis.fetch;
let fetchCalls = [];
let fetchHandler = async (url) => { throw new Error(`unexpected offline fetch: ${url}`); };
globalThis.fetch = async (url, init = {}) => {
  fetchCalls.push({ url: String(url), init });
  return fetchHandler(String(url), init);
};
const reply = (body, status = 200) => ({ ok: status >= 200 && status < 300, status, text: async () => JSON.stringify(body) });
const toolNamed = (target, name) => target.toolList.find((tool) => tool.name === name);
const HAILUO_KEY = 'sk-hailuo-test-key';
const VIDU_KEY = 'sk-vidu-test-key';
const HAILUO_COOKIE = 'session=hailuo-cookie-sentinel-never-send-to-api';
const VIDU_COOKIE = 'session=vidu-cookie-sentinel-never-send-to-api';
try {
  const apiConfig = { hailuo_authMode: 'api', vidu_authMode: 'api' };
  const apiCtx = fakeContext(apiConfig);
  root.apply(apiCtx, apiConfig);
  apiCtx.records.set('dsh-video-bridge/cookie-hailuo', { kind: 'api-key', key: HAILUO_COOKIE, env: {} });
  apiCtx.records.set('dsh-video-bridge/cookie-vidu', { kind: 'api-key', key: VIDU_COOKIE, env: {} });

  for (const [platform, apiKey, recordKey] of [
    ['hailuo', HAILUO_KEY, 'dsh-video-bridge/api-key-hailuo'],
    ['vidu', VIDU_KEY, 'dsh-video-bridge/api-key-vidu'],
  ]) {
    const saved = await invokeRoute(apiCtx, 'POST', '/api-key', { platform, apiKey });
    check(saved.ok && saved.data.probe?.ok === true && saved.data.probe?.mode === 'api', `${platform}: saving API Key performs only the free local check`);
    check(apiCtx.records.get(recordKey)?.kind === 'api-key' && apiCtx.records.get(recordKey)?.key === apiKey, `${platform}: API Key is stored under its own vault address`);
    check(fetchCalls.length === 0, `${platform}: saving API Key sends no HTTP request`);
  }
  const apiStatus = await invokeRoute(apiCtx, 'GET', '/status');
  check(apiStatus.ok && apiStatus.data.apiKeys.filter((entry) => entry.configured).length === 2, 'status lists both configured API Keys');
  check(!JSON.stringify(apiStatus.data).includes(HAILUO_KEY) && !JSON.stringify(apiStatus.data).includes(VIDU_KEY), 'status response never includes a raw API Key');
  check(apiStatus.data.config.hailuo.hailuo_authMode === 'api' && apiStatus.data.config.vidu.vidu_authMode === 'api', 'status returns the selected authentication mode');
  check(apiStatus.data.cookies.filter((entry) => ['hailuo', 'vidu'].includes(entry.platform)).every((entry) => entry.configured), 'saving API Keys leaves existing Cookie records intact');

  for (const platform of ['hailuo', 'vidu']) {
    const probeResult = await invokeRoute(apiCtx, 'POST', '/probe', { platform });
    check(probeResult.ok && probeResult.data.ok === true && probeResult.data.mode === 'api', `${platform}: active API mode resolves the API Key and checks it locally`);
    const balanceResult = await invokeRoute(apiCtx, 'POST', '/balance', { platform });
    check(!balanceResult.ok && balanceResult.error.includes('官方 API 模式未接入余额查询'), `${platform}: API mode clearly reports that no balance endpoint is integrated`);
  }
  check(fetchCalls.length === 0, 'API probe and balance refuse to guess a balance endpoint or leak the Cookie');

  fetchHandler = async (url) => {
    if (url === 'https://api.minimax.cn/v2/video_generation') return reply({ task_id: 'hailuo-task-1' });
    if (url === 'https://api.minimax.cn/v2/query/video_generation/hailuo-task-1') return reply({ task: { id: 'hailuo-task-1', status: 'succeeded', content: { url: 'https://cdn.example.test/h.mp4' } } });
    if (url === 'https://api.vidu.cn/ent/v2/img2video') return reply({ task_id: 'vidu-task-1' });
    if (url === 'https://api.vidu.cn/ent/v2/tasks/vidu-task-1/creations') return reply({ state: 'success', creations: [{ url: 'https://cdn.example.test/v.mp4' }] });
    throw new Error(`unexpected official API URL: ${url}`);
  };
  const generateTool = toolNamed(apiCtx, 'video_bridge_generate');
  const statusTool = toolNamed(apiCtx, 'video_bridge_status');

  fetchCalls = [];
  const hailuoGen = await generateTool.execute({
    platform: 'hailuo', prompt: 'a paper boat on a quiet river', image: 'https://assets.example.test/frame.png',
    duration: 6, resolution: '1080p', audio: true, ratio: '9:16',
  });
  check(hailuoGen.mode === 'api' && hailuoGen.submitted.task_id === 'hailuo-task-1', 'Hailuo generation uses the official API task contract');
  const hCall = fetchCalls[0];
  const hBody = JSON.parse(hCall.init.body);
  check(hCall.url === 'https://api.minimax.cn/v2/video_generation' && hCall.init.method === 'POST', 'Hailuo API uses its configured official endpoint');
  check(hCall.init.headers.Authorization === `Bearer ${HAILUO_KEY}` && !('Cookie' in hCall.init.headers), 'Hailuo API sends only its API Key, never the stored browser Cookie');
  check(hCall.init.credentials === 'omit' && hCall.init.redirect === 'error', 'official transport disables ambient credentials and redirect following');
  check(hBody.model === 'MiniMax-H3' && hBody.duration === 6 && hBody.resolution === '1080p' && hBody.generate_audio === true, 'Hailuo API body carries documented model, duration, resolution and audio fields');
  check(hBody.content?.[0]?.type === 'text' && hBody.content?.[1]?.type === 'image_url' && hBody.content[1].image_url.url === 'https://assets.example.test/frame.png' && hBody.content[1].role === 'first_frame', 'Hailuo image-to-video body uses documented content roles');
  check(!('ratio' in hBody), 'Hailuo image-to-video omits ratio so the input image determines it');

  await assert.rejects(() => generateTool.execute({ platform: 'hailuo', prompt: 'x', duration: 3 }), /4–15/, );
  check(fetchCalls.length === 1, 'invalid Hailuo official duration is rejected before any network request');

  const hailuoStatus = await statusTool.execute({ platform: 'hailuo', task_id: 'hailuo-task-1' });
  check(hailuoStatus.mode === 'api' && hailuoStatus.data.task.status === 'succeeded', 'Hailuo task polling uses the official query result');
  const hsCall = fetchCalls[1];
  check(hsCall.url === 'https://api.minimax.cn/v2/query/video_generation/hailuo-task-1' && hsCall.init.method === 'GET', 'Hailuo status uses the documented query route');
  check(hsCall.init.headers.Authorization === `Bearer ${HAILUO_KEY}` && !('Cookie' in hsCall.init.headers), 'Hailuo status is authenticated with the API Key only');

  const viduGen = await generateTool.execute({
    platform: 'vidu', prompt: 'a lantern drifting through mist', image: 'https://assets.example.test/vframe.png',
    duration: 8, resolution: '1080p', audio: false, ratio: '9:16',
  });
  check(viduGen.mode === 'api' && viduGen.submitted.task_id === 'vidu-task-1', 'Vidu generation uses the official API task contract');
  const vCall = fetchCalls[2];
  const vBody = JSON.parse(vCall.init.body);
  check(vCall.url === 'https://api.vidu.cn/ent/v2/img2video' && vCall.init.headers.Authorization === `Token ${VIDU_KEY}` && !('Cookie' in vCall.init.headers), 'Vidu API uses its Token header and never sends the stored browser Cookie');
  check(vCall.init.credentials === 'omit' && vCall.init.redirect === 'error', 'Vidu official transport disables ambient credentials and redirect following');
  check(vBody.model === 'viduq2' && vBody.prompt === 'a lantern drifting through mist' && vBody.duration === 8 && vBody.resolution === '1080p' && vBody.audio === false, 'Vidu image-to-video body carries documented fields');
  check(Array.isArray(vBody.images) && vBody.images[0] === 'https://assets.example.test/vframe.png' && !('aspect_ratio' in vBody), 'Vidu image-to-video uses images[] and omits aspect_ratio');

  const viduStatus = await statusTool.execute({ platform: 'vidu', task_id: 'vidu-task-1' });
  check(viduStatus.mode === 'api' && viduStatus.data.state === 'success', 'Vidu task polling uses the official creations result');
  const vsCall = fetchCalls[3];
  check(vsCall.url === 'https://api.vidu.cn/ent/v2/tasks/vidu-task-1/creations' && vsCall.init.headers.Authorization === `Token ${VIDU_KEY}` && !('Cookie' in vsCall.init.headers), 'Vidu status uses its official route with the API Key only');

  const deleted = await invokeRoute(apiCtx, 'DELETE', '/api-key', { platform: 'hailuo' });
  check(deleted.ok && deleted.data.deleted === true, 'API Key can be deleted independently');
  check(!apiCtx.records.has('dsh-video-bridge/api-key-hailuo') && apiCtx.records.has('dsh-video-bridge/cookie-hailuo'), 'deleting an API Key does not delete the Cookie credential');
  const missingKey = await invokeRoute(apiCtx, 'POST', '/probe', { platform: 'hailuo' });
  check(!missingKey.ok && missingKey.error.includes('尚未配置 API Key'), 'API mode does not silently fall back to a stored Cookie');

  // Cookie mode still uses the original website endpoints unchanged.
  fetchCalls = [];
  fetchHandler = async (url) => {
    if (url === 'https://service.vidu.cn/iam/v1/users/me') return reply({ email: 'cookie@example.test' });
    if (url === 'https://service.vidu.cn/credit/v1/credits/me') return reply({ credits: 7 });
    if (url === 'https://service.vidu.cn/vidu/v1/tasks') return reply({ id: 'cookie-task-1' });
    throw new Error(`unexpected cookie URL: ${url}`);
  };
  const cookieCtx = fakeContext({ vidu_authMode: 'cookie' });
  root.apply(cookieCtx, { vidu_authMode: 'cookie' });
  cookieCtx.records.set('dsh-video-bridge/cookie-vidu', { kind: 'api-key', key: VIDU_COOKIE, env: {} });
  const cookieProbe = await invokeRoute(cookieCtx, 'POST', '/probe', { platform: 'vidu' });
  check(cookieProbe.ok && cookieProbe.data.ok && cookieProbe.data.detail.includes('cookie@example.test'), 'Cookie mode still probes the original website session');
  const cookieBalance = await invokeRoute(cookieCtx, 'POST', '/balance', { platform: 'vidu' });
  check(cookieBalance.ok && cookieBalance.data.credits === 7, 'Cookie mode still reads website credits');
  const cookieGen = await toolNamed(cookieCtx, 'video_bridge_generate').execute({
    platform: 'vidu', prompt: 'cookie mode still works', duration: 5, ratio: '16:9',
  });
  check(cookieGen.platform === 'vidu' && cookieGen.submitted.id === 'cookie-task-1', 'Cookie mode still submits through the original bridge path');
  check(fetchCalls.length === 3 && fetchCalls.every((entry) => entry.init.headers.Cookie === VIDU_COOKIE && entry.init.headers.Authorization === undefined && entry.init.credentials === 'include' && entry.init.redirect === 'follow'), 'Cookie transport keeps sending only the Cookie to the website base URL');

  // Browser-backed login routes, with a fake login manager and offline probe.
  const loginCalls = [];
  const loginCookies = new Map();
  const fakeLogin = {
    async start(platform, config) {
      loginCalls.push({ op: 'start', platform, config });
      loginCookies.set(platform, `session=browser-cookie-${platform}-0123456789; ab=cd`);
      return { sessionId: `session-${platform}`, platform, browserName: 'Fake Chromium', loginUrl: 'https://example.test/', status: 'waiting' };
    },
    async capture(sessionId) {
      const platform = String(sessionId).replace(/^session-/, '');
      loginCalls.push({ op: 'capture', sessionId });
      const cookie = loginCookies.get(platform);
      if (typeof cookie !== 'string') throw new Error('missing fake login session');
      return { platform, cookie, cookieCount: cookie.split('; ').length };
    },
    async close(sessionId) { loginCalls.push({ op: 'close', sessionId }); return true; },
    async closeAll() { loginCalls.push({ op: 'closeAll' }); },
  };
  const loginCtx = fakeContext({});
  mountBridge(loginCtx, {}, { browserLogin: fakeLogin });
  fetchHandler = async (url, init = {}) => {
    if (url === 'https://service.vidu.cn/iam/v1/users/me') {
      if (String(init.headers?.Cookie ?? '').includes('browser-cookie-vidu')) return reply({ email: 'browser@example.test' });
      return { ok: false, status: 401, text: async () => 'unauthorized' };
    }
    if (url.startsWith('https://jimeng.jianying.com/commerce/v1/benefits/user_credit')) {
      if (!String(init.headers?.Cookie ?? '').includes('browser-cookie-jimeng')) {
        return reply({ ret: '1001', errmsg: 'not signed in' });
      }
      return reply({ data: { credit: { vip_credit: 5, gift_credit: 2, purchase_credit: 1 } } });
    }
    throw new Error(`unexpected browser login URL: ${url}`);
  };

  const startLogin = await invokeRoute(loginCtx, 'POST', '/browser-login/start', { platform: 'vidu' });
  check(startLogin.ok && startLogin.data.sessionId === 'session-vidu' && !('cookie' in startLogin.data), 'browser login start opens a session without returning a Cookie');
  check(loginCalls[0]?.op === 'start' && loginCalls[0]?.platform === 'vidu', 'browser login start reaches the host login manager');
  const finishLogin = await invokeRoute(loginCtx, 'POST', '/browser-login/finish', { sessionId: 'session-vidu' });
  check(finishLogin.ok && finishLogin.data.saved === true && finishLogin.data.probe?.ok === true, 'browser login finish validates the captured Cookie and writes the vault');
  check(loginCtx.records.get('dsh-video-bridge/cookie-vidu')?.key === 'session=browser-cookie-vidu-0123456789; ab=cd', 'browser login stores the validated Cookie in the vault');
  check(!JSON.stringify(startLogin).includes('browser-cookie-vidu') && !JSON.stringify(finishLogin).includes('browser-cookie-vidu'), 'browser login responses never expose the raw Cookie');
  check(loginCalls.some((call) => call.op === 'close' && call.sessionId === 'session-vidu'), 'browser login closes the session after saving');

  const previousCookie = loginCtx.records.get('dsh-video-bridge/cookie-vidu')?.key;
  const closeCountBefore = loginCalls.filter((call) => call.op === 'close').length;
  await invokeRoute(loginCtx, 'POST', '/browser-login/start', { platform: 'vidu' });
  loginCookies.set('vidu', 'session=invalid-cookie-0123456789; ab=cd');
  const finishBad = await invokeRoute(loginCtx, 'POST', '/browser-login/finish', { sessionId: 'session-vidu' });
  check(!finishBad.ok && finishBad.error.includes('登录验证失败'), 'browser login rejects an upstream-invalid Cookie');
  check(loginCtx.records.get('dsh-video-bridge/cookie-vidu')?.key === previousCookie, 'failed browser login does not overwrite the existing vault Cookie');
  check(loginCalls.filter((call) => call.op === 'close').length === closeCountBefore, 'failed browser login keeps the window open for another attempt');
  check(!JSON.stringify(finishBad).includes('invalid-cookie-0123456789'), 'failed browser login does not echo the Cookie in the error');
  const cancelLogin = await invokeRoute(loginCtx, 'POST', '/browser-login/cancel', { sessionId: 'session-vidu' });
  check(cancelLogin.ok && cancelLogin.data.closed === true, 'browser login cancel closes the login session');

  const startJimeng = await invokeRoute(loginCtx, 'POST', '/browser-login/start', { platform: 'jimeng' });
  check(startJimeng.ok && startJimeng.data.platform === 'jimeng', 'browser login supports Jimeng');
  const finishJimeng = await invokeRoute(loginCtx, 'POST', '/browser-login/finish', { sessionId: 'session-jimeng' });
  check(finishJimeng.ok && finishJimeng.data.saved === true && finishJimeng.data.credit?.total === 8, 'Jimeng browser login validates credits before saving');
  check(loginCtx.records.get('dsh-video-bridge/cookie-jimeng')?.key === 'session=browser-cookie-jimeng-0123456789; ab=cd', 'Jimeng browser login stores its Cookie in the shared vault namespace');
  check(!JSON.stringify(finishJimeng).includes('browser-cookie-jimeng'), 'Jimeng browser login response never exposes the raw Cookie');

  check(!(await invokeRoute(loginCtx, 'POST', '/browser-login/start', { platform: 'unknown' })).ok, 'browser login rejects an unknown platform');
  check(!(await invokeRoute(loginCtx, 'POST', '/browser-login/finish', { sessionId: 'missing' })).ok, 'browser login rejects an unknown session');
} finally {
  globalThis.fetch = originalFetch;
}

console.log(`\nPASS — ${passed} checks`);
