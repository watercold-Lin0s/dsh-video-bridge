// Merged client bundle check: both factories load, register distinct settings
// sections, render with real React, and the video-bridge stylesheet follows the
// WorkBuddy design-token contract.
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const HERE = __dirname;
const need = (file) => {
  const full = path.join(HERE, '_p', file);
  if (!fs.existsSync(full)) {
    console.log(`skip  merged client render check (${file} missing)`);
    process.exit(0);
  }
  return fs.readFileSync(full, 'utf8');
};

const sandbox = {
  console, setTimeout, clearTimeout, Promise, Symbol,
  TextEncoder, TextDecoder, URL, ArrayBuffer, Uint8Array,
};
sandbox.self = sandbox;
sandbox.window = sandbox;
vm.createContext(sandbox);
vm.runInContext(need('react.js'), sandbox, { filename: 'react.js' });
vm.runInContext(need('react-dom-server.js'), sandbox, { filename: 'react-dom-server.js' });
const React = sandbox.React;
const ReactDOMServer = sandbox.ReactDOMServer ?? sandbox.ReactDOM;
if (typeof React === 'undefined' || typeof ReactDOMServer?.renderToString !== 'function') {
  console.log('skip  merged client render check (vendored React did not expose renderToString)');
  process.exit(0);
}

const bundle = fs.readFileSync(path.join(HERE, '..', 'src', 'client.js'), 'utf8');
const vbCss = fs.readFileSync(path.join(HERE, '..', 'src', 'client-video-bridge.js'), 'utf8');

const STATUS = {
  connected: true,
  apiKeyConfigured: true,
  config: {
    baseURL: 'https://www.updream.cn/api', teamId: '', defaultProjectId: '',
    allowImageTools: true, allowVideoTools: true, allowTextTool: false,
    allowCanvasTools: true, allowProjectDelete: true, showCreditsBadge: true,
    pollIntervalMs: 300000, imageModels: ['qwen-image-3.0-pro'], videoModels: [], textModels: [],
  },
  accounts: [{ id: 'a1', label: '账号甲', username: 'demo-user', maskedKey: 'sk-…' }],
  activeAccountId: 'a1',
  user: { id: '100001', username: 'demo-user' },
  credits: { available: '28750.0000' },
  lastError: '',
  cookies: [
    { platform: 'dramily', configured: true, masked: 'abc***xyz' },
    { platform: 'hailuo', configured: false, masked: '' },
    { platform: 'vidu', configured: false, masked: '' },
  ],
};

globalThis.navigator = { language: 'zh-CN' };
globalThis.document = {
  addEventListener() {}, removeEventListener() {},
  body: {}, createElement: () => ({ style: {}, appendChild() {}, setAttribute() {} }),
};
globalThis.window = {
  __ModuleLoader__: { load(d) { (globalThis.__mods ??= []).push(d); } },
  innerWidth: 1440, innerHeight: 900,
  addEventListener() {}, removeEventListener() {},
  setInterval: () => 0, clearInterval: () => {},
};
globalThis.fetch = async () => ({ json: async () => ({ ok: true, data: STATUS }) });
const requireStub = (name) => {
  if (name === 'react') return React;
  if (name === 'react-dom') return { createPortal: (el) => el };
  return require(name);
};

let loadError = null;
try { new Function('require', bundle)(requireStub); }
catch (error) { loadError = error; }

const mods = globalThis.__mods ?? [];
const registry = [];
let applyError = null;
try {
  for (const mod of mods) {
    const api = mod.factory(requireStub);
    api.apply({
      slots: {
        inject: (_n, f) => f(),
        register: (d, c) => { registry.push({ id: d.id, name: d.name, c }); return () => {}; },
      },
      locale: { getLocale: () => ({ id: 'zh-CN' }), getSnapshot: () => ({ id: 'zh-CN' }), subscribe: () => () => {} },
      effect: () => () => {},
    });
  }
} catch (error) { applyError = error; }

function render(id) {
  const entry = registry.find((row) => row.id === id || row.name === id);
  if (!entry) return { registered: false, html: '', error: null };
  try { return { registered: true, html: ReactDOMServer.renderToString(React.createElement(entry.c)), error: null }; }
  catch (error) { return { registered: true, html: '', error }; }
}

const bridge = render('dsh-video-bridge');
const updream = render('dsh-connect-updream');
const allowed = new Set([
  'bg-base', 'bg-layer-1', 'bg-layer-2', 'bg-overlay', 'border-l1', 'border-l2',
  'brand-primary', 'label-primary', 'label-secondary',
  'state-error-primary', 'state-idle-primary', 'state-success-primary',
  'state-warn-primary', 'specific-sidebar-fill',
]);
const tokens = [...vbCss.matchAll(/var\(--dsw-alias-([a-z0-9-]+)\)/g)].map((m) => m[1]);
const badTokens = tokens.filter((t) => !allowed.has(t));

const checks = [
  ['bundle evaluates without throwing', loadError === null],
  ['both factories loaded', mods.length === 2],
  ['apply registers without throwing', applyError === null],
  ['video-bridge settings section registered', bridge.registered],
  ['Updream settings section registered', updream.registered],
  ['video-bridge renders without throwing', bridge.error === null],
  ['video-bridge carries WorkBuddy-style root class', bridge.html.includes('dvb-page')],
  ['Updream renders without throwing', updream.error === null],
  ['Updream carries its root class', updream.html.includes('dcu-page')],
  ['bridge CSS uses only real theme tokens', badTokens.length === 0],
  ['bridge CSS has no inline token fallback', !/var\(--dsw-alias-[^,)]+,/.test(vbCss)],
  ['bridge CSS has no hardcoded hex colours', !/#[0-9a-fA-F]{3,8}\b/.test(vbCss)],
];

let failed = 0;
for (const [name, ok] of checks) {
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${name}`);
  if (!ok) failed += 1;
}
if (loadError) console.error(`bundle threw: ${loadError.message}`);
if (applyError) console.error(`apply threw: ${applyError.message}`);
if (bridge.error) console.error(`bridge render threw: ${bridge.error.message}`);
if (updream.error) console.error(`updream render threw: ${updream.error.message}`);
if (badTokens.length) console.error(`unknown tokens: ${[...new Set(badTokens)].join(', ')}`);

if (failed > 0) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log('\nPASS');
