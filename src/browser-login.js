/**
 * Browser-backed cookie login.
 *
 * The plugin opens a separate Chromium-family browser window with a throwaway
 * profile. After the user signs in there, the host reads only cookies for the
 * platform's permitted domains over the DevTools protocol, validates them, and
 * stores the resulting Cookie header in the DSH credential vault.
 *
 * No cookie value is returned to the settings page or written to logs. Closing
 * the window removes the temporary profile.
 */

import { spawn, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { accessSync, constants as fsConstants, existsSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, delimiter, join } from 'node:path';
import { settingsFor } from './adapters.js';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Login page and cookie-domain defaults for every cookie-backed platform. */
export const LOGIN_TARGETS = Object.freeze({
  dramily: Object.freeze({
    name: 'Dramily',
    loginUrl: 'https://dramily.com/',
    domains: Object.freeze(['dramily.com']),
  }),
  hailuo: Object.freeze({
    name: '海螺',
    loginUrl: 'https://hailuoai.video/',
    domains: Object.freeze(['hailuoai.video']),
  }),
  vidu: Object.freeze({
    name: 'Vidu',
    // www.vidu.cn is the consumer login site; service.vidu.cn is only the API backend.
    loginUrl: 'https://www.vidu.cn/login',
    domains: Object.freeze(['vidu.cn']),
    followsBase: false,
  }),
  jimeng: Object.freeze({
    name: '即梦',
    loginUrl: 'https://jimeng.jianying.com/ai-tool/home',
    domains: Object.freeze(['jianying.com']),
  }),
});

export function isLoginPlatform(platform) {
  return Object.prototype.hasOwnProperty.call(LOGIN_TARGETS, platform);
}

/**
 * Resolve a platform's login URL and allowed cookie domains. For bridge
 * platforms a configured `base` URL widens/redirects the target to that origin,
 * so self-hosted or alternate regional endpoints still capture their own login.
 * A platform may opt out with `followsBase: false` when its API base is not a
 * browsable site (Vidu keeps its login on www.vidu.cn while `base` is the API).
 */
export function loginTargetFor(platform, config = {}) {
  if (!isLoginPlatform(platform)) throw new Error(`该平台不支持浏览器登录：${platform}`);
  const base = LOGIN_TARGETS[platform];
  if (platform === 'jimeng') {
    return { platform, name: base.name, loginUrl: base.loginUrl, domains: [...base.domains] };
  }
  let loginUrl = base.loginUrl;
  let host = '';
  try {
    const settings = settingsFor(platform, config);
    const parsed = new URL(settings.base);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      if (base.followsBase !== false) loginUrl = `${parsed.origin}/`;
      host = parsed.hostname.toLowerCase();
    }
  } catch {
    // An invalid override falls back to the built-in login page.
  }
  const domains = new Set(base.domains);
  if (host !== '') {
    domains.add(host);
    for (const known of base.domains) {
      if (host === known || host.endsWith(`.${known}`)) domains.add(known);
    }
  }
  return { platform, name: base.name, loginUrl, domains: [...domains] };
}

function normalizeDomain(value) {
  return String(value ?? '').trim().toLowerCase().replace(/^\.+/, '');
}

/**
 * Build a Cookie header from CDP cookie objects, keeping only cookies that
 * belong to the allowed domains and have not expired. Longer paths come first,
 * matching how browsers order duplicate-name cookies.
 */
export function cookieHeaderFrom(cookies, domains, nowMs = Date.now()) {
  const allowed = [...new Set((domains ?? []).map(normalizeDomain).filter((value) => value !== ''))];
  if (allowed.length === 0 || !Array.isArray(cookies)) return '';
  const now = nowMs / 1000;
  const seen = new Set();
  const rows = [];
  for (const cookie of cookies) {
    if (!cookie || typeof cookie.name !== 'string' || cookie.name === '') continue;
    if (typeof cookie.value !== 'string' || cookie.value === '') continue;
    const domain = normalizeDomain(cookie.domain);
    if (domain === '') continue;
    if (!allowed.some((suffix) => domain === suffix || domain.endsWith(`.${suffix}`))) continue;
    const expires = Number(cookie.expires);
    if (Number.isFinite(expires) && expires > 0 && expires <= now) continue;
    const cookiePath = typeof cookie.path === 'string' && cookie.path !== '' ? cookie.path : '/';
    const key = `${cookie.name}\u0000${cookiePath}`;
    if (seen.has(key)) continue;
    seen.add(key);
    rows.push({ name: cookie.name, value: cookie.value, pathLength: cookiePath.length });
  }
  rows.sort((a, b) => b.pathLength - a.pathLength);
  return rows.map((row) => `${row.name}=${row.value}`).join('; ');
}

function browserNameOf(file) {
  const lower = basename(file).toLowerCase();
  if (lower.includes('msedge') || lower.includes('edge')) return 'Microsoft Edge';
  if (lower.includes('chromium')) return 'Chromium';
  if (lower.includes('chrome')) return 'Google Chrome';
  if (lower.includes('brave')) return 'Brave';
  return basename(file);
}

function isRunnable(file) {
  try {
    if (!existsSync(file)) return false;
    if (process.platform === 'win32') return true;
    accessSync(file, fsConstants.X_OK);
    return true;
  } catch {
    return false;
  }
}

function browserCandidates(env, platform) {
  const candidates = [];
  const add = (candidate) => {
    if (typeof candidate === 'string' && candidate !== '' && !candidates.includes(candidate)) {
      candidates.push(candidate);
    }
  };
  if (platform === 'win32') {
    for (const root of [env.LOCALAPPDATA, env.ProgramFiles, env['ProgramFiles(x86)']]) {
      if (typeof root !== 'string' || root === '') continue;
      add(join(root, 'Google', 'Chrome', 'Application', 'chrome.exe'));
      add(join(root, 'Microsoft', 'Edge', 'Application', 'msedge.exe'));
      add(join(root, 'Chromium', 'Application', 'chrome.exe'));
      add(join(root, 'BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe'));
    }
    return candidates;
  }
  if (platform === 'darwin') {
    const roots = ['/Applications'];
    if (typeof env.HOME === 'string' && env.HOME !== '') roots.push(join(env.HOME, 'Applications'));
    for (const root of roots) {
      add(join(root, 'Google Chrome.app', 'Contents', 'MacOS', 'Google Chrome'));
      add(join(root, 'Microsoft Edge.app', 'Contents', 'MacOS', 'Microsoft Edge'));
      add(join(root, 'Chromium.app', 'Contents', 'MacOS', 'Chromium'));
      add(join(root, 'Brave Browser.app', 'Contents', 'MacOS', 'Brave Browser'));
    }
    return candidates;
  }
  const names = ['google-chrome', 'google-chrome-stable', 'microsoft-edge', 'microsoft-edge-stable', 'chromium', 'chromium-browser', 'brave-browser'];
  for (const dir of String(env.PATH ?? '').split(delimiter)) {
    if (dir === '') continue;
    for (const name of names) add(join(dir, name));
  }
  for (const candidate of [
    '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable',
    '/usr/bin/microsoft-edge', '/usr/bin/microsoft-edge-stable',
    '/usr/bin/chromium', '/usr/bin/chromium-browser',
    '/snap/bin/chromium', '/opt/google/chrome/google-chrome',
  ]) add(candidate);
  return candidates;
}

/**
 * Find an installed Chromium-family browser. Set DSH_VIDEO_BRIDGE_BROWSER to
 * use an explicit executable path.
 */
export function findChromiumBrowser(env = process.env, platform = process.platform) {
  const override = String(env.DSH_VIDEO_BRIDGE_BROWSER ?? '').trim();
  if (override !== '') {
    if (!isRunnable(override)) {
      throw new Error(`DSH_VIDEO_BRIDGE_BROWSER 指向的浏览器不可用：${override}`);
    }
    return { path: override, name: browserNameOf(override) };
  }
  for (const candidate of browserCandidates(env, platform)) {
    if (isRunnable(candidate)) return { path: candidate, name: browserNameOf(candidate) };
  }
  return undefined;
}

/** Minimal DevTools-protocol client over Node's built-in WebSocket. */
class CdpClient {
  constructor(url) {
    this.url = url;
    this.ws = undefined;
    this.nextId = 1;
    this.pending = new Map();
    this.closed = false;
  }

  async open(timeoutMs = 10000) {
    if (typeof globalThis.WebSocket !== 'function') {
      throw new Error('当前运行环境不支持 WebSocket，无法读取浏览器登录态。');
    }
    const ws = new globalThis.WebSocket(this.url);
    this.ws = ws;
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        try { ws.close(); } catch { /* already gone */ }
        reject(new Error('连接浏览器调试通道超时。'));
      }, timeoutMs);
      if (typeof timer.unref === 'function') timer.unref();
      ws.addEventListener('open', () => {
        clearTimeout(timer);
        resolve();
      }, { once: true });
      ws.addEventListener('error', () => {
        clearTimeout(timer);
        reject(new Error('无法连接浏览器调试通道。'));
      }, { once: true });
    });
    ws.addEventListener('message', (event) => {
      let text = event.data;
      if (typeof text !== 'string') {
        try { text = Buffer.from(text).toString('utf8'); } catch { return; }
      }
      let message;
      try { message = JSON.parse(text); } catch { return; }
      if (!message || typeof message.id !== 'number') return;
      const pending = this.pending.get(message.id);
      if (pending === undefined) return;
      this.pending.delete(message.id);
      if (message.error) pending.reject(new Error(message.error.message || '浏览器调试命令失败'));
      else pending.resolve(message.result ?? {});
    });
    ws.addEventListener('close', () => {
      this.closed = true;
      for (const pending of this.pending.values()) pending.reject(new Error('浏览器调试连接已关闭。'));
      this.pending.clear();
    });
  }

  send(method, params = {}, timeoutMs = 10000) {
    if (this.closed || this.ws === undefined) return Promise.reject(new Error('浏览器调试连接已关闭。'));
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`浏览器调试命令超时：${method}`));
      }, timeoutMs);
      if (typeof timer.unref === 'function') timer.unref();
      this.pending.set(id, {
        resolve: (value) => { clearTimeout(timer); resolve(value); },
        reject: (error) => { clearTimeout(timer); reject(error); },
      });
      try {
        this.ws.send(JSON.stringify({ id, method, params }));
      } catch (cause) {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(new Error(`无法发送浏览器调试命令：${String(cause?.message ?? cause)}`));
      }
    });
  }

  close() {
    this.closed = true;
    try { this.ws?.close(); } catch { /* already gone */ }
    for (const pending of this.pending.values()) pending.reject(new Error('浏览器调试连接已关闭。'));
    this.pending.clear();
  }
}

async function stopChild(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  try { child.kill(); } catch { /* already gone */ }
  const exited = await Promise.race([
    once(child, 'exit').then(() => true, () => true),
    sleep(2500).then(() => false),
  ]);
  if (exited || child.exitCode !== null || child.signalCode !== null) return;
  if (process.platform === 'win32' && Number.isInteger(child.pid)) {
    try {
      spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], {
        stdio: 'ignore', windowsHide: true, timeout: 5000,
      });
    } catch { /* best effort */ }
  } else {
    try { child.kill('SIGKILL'); } catch { /* best effort */ }
  }
  await Promise.race([
    once(child, 'exit').then(() => true, () => true),
    sleep(1500).then(() => false),
  ]);
}

async function removeProfile(profileDir) {
  if (typeof profileDir !== 'string' || profileDir === '') return;
  await rm(profileDir, { recursive: true, force: true, maxRetries: 20, retryDelay: 150 }).catch(() => {});
}

/**
 * One launched browser window. Used by the manager below and directly by the
 * opt-in real-browser regression test.
 */
export class BrowserLoginSession {
  constructor(fields) {
    Object.assign(this, fields);
    this.closed = false;
    this.exited = false;
    this.closePromise = undefined;
    this.stderrTail = '';
  }

  static async launch(options = {}) {
    const env = options.env ?? process.env;
    const platform = options.platform ?? process.platform;
    const browser = options.browser ?? findChromiumBrowser(env, platform);
    if (!browser) {
      throw new Error('未找到可用的 Chromium 内核浏览器（Microsoft Edge、Google Chrome、Chromium 或 Brave）。请安装其中一种，或用环境变量 DSH_VIDEO_BRIDGE_BROWSER 指定浏览器路径。');
    }
    if (typeof options.loginUrl !== 'string' || !/^https?:\/\//i.test(options.loginUrl)) {
      throw new Error('浏览器登录地址无效。');
    }
    const profileDir = await mkdtemp(join(tmpdir(), 'dsh-video-bridge-login-'));
    const args = [
      `--user-data-dir=${profileDir}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-sync',
      '--disable-background-networking',
      '--disable-component-update',
      '--disable-default-apps',
      '--disable-extensions',
      '--disable-features=msEdgeFirstRunExperience,Translate',
      '--remote-debugging-port=0',
      '--window-size=1100,820',
    ];
    if (options.headless === true) args.push('--headless=new', '--disable-gpu', '--hide-scrollbars');
    if (platform === 'linux' && typeof process.getuid === 'function' && process.getuid() === 0) args.push('--no-sandbox');
    if (Array.isArray(options.extraArgs)) args.push(...options.extraArgs.map(String));
    args.push(options.loginUrl);

    let child;
    let spawnError;
    try {
      child = spawn(browser.path, args, { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: false, env });
    } catch (cause) {
      await removeProfile(profileDir);
      throw new Error(`无法启动浏览器：${String(cause?.message ?? cause)}`);
    }
    let stderrTail = '';
    child.stderr?.setEncoding('utf8');
    child.stderr?.on('data', (chunk) => {
      stderrTail = `${stderrTail}${String(chunk)}`.slice(-3000);
    });
    child.once('error', (cause) => { spawnError = cause; });

    let port;
    let wsPath;
    const deadline = Date.now() + (Number.isFinite(options.startupTimeoutMs) ? options.startupTimeoutMs : 20000);
    while (Date.now() < deadline) {
      if (spawnError !== undefined) break;
      // Edge/Chrome on Windows may start a child browser process and let the
      // initially spawned launcher exit with code 0. The real browser is still
      // starting and will write DevToolsActivePort into this profile.
      if ((child.exitCode !== null || child.signalCode !== null) && child.exitCode !== 0) break;
      try {
        const raw = await readFile(join(profileDir, 'DevToolsActivePort'), 'utf8');
        const lines = raw.trim().split(/\r?\n/);
        const maybePort = Number.parseInt(lines[0] ?? '', 10);
        if (Number.isInteger(maybePort) && maybePort > 0 && typeof lines[1] === 'string' && lines[1].trim() !== '') {
          port = maybePort;
          wsPath = lines[1].trim();
          break;
        }
      } catch { /* not written yet */ }
      await sleep(100);
    }
    if (port === undefined || wsPath === undefined) {
      await stopChild(child);
      await removeProfile(profileDir);
      const detail = spawnError !== undefined
        ? String(spawnError?.message ?? spawnError)
        : (child.exitCode !== null || child.signalCode !== null
          ? `进程已退出（${child.exitCode ?? child.signalCode}），调试端口未出现`
          : '未找到调试端口');
      const tail = stderrTail.trim().split(/\r?\n/).filter(Boolean).slice(-3).join(' | ');
      throw new Error(`无法打开浏览器登录窗口：${detail}${tail === '' ? '' : `（${tail}）`}`);
    }

    const wsUrl = `ws://127.0.0.1:${port}${wsPath.startsWith('/') ? '' : '/'}${wsPath}`;
    const cdp = new CdpClient(wsUrl);
    try {
      await cdp.open();
    } catch (cause) {
      cdp.close();
      await stopChild(child);
      await removeProfile(profileDir);
      throw new Error(`无法连接浏览器登录窗口：${String(cause?.message ?? cause)}`);
    }

    const session = new BrowserLoginSession({
      child, profileDir, cdp, port, browserName: browser.name, executable: browser.path,
      loginUrl: options.loginUrl, platform,
    });
    session.stderrTail = stderrTail;
    session.exitHandler = () => { try { session.child.kill(); } catch { /* gone */ } };
    process.once('exit', session.exitHandler);
    child.once('exit', () => {
      session.exited = true;
      if (!session.closed) void session.close().catch(() => {});
    });
    return session;
  }

  async readCookies() {
    if (this.closed || this.exited || this.cdp?.closed === true) {
      throw new Error('登录窗口已关闭，请重新打开浏览器登录窗口。');
    }
    let primaryError;
    try {
      const result = await this.cdp.send('Storage.getCookies', {});
      if (Array.isArray(result?.cookies)) return result.cookies;
    } catch (cause) {
      primaryError = cause;
    }
    try {
      const response = await fetch(`http://127.0.0.1:${this.port}/json/list`);
      const pages = await response.json();
      const page = Array.isArray(pages)
        ? pages.find((item) => item?.type === 'page' && typeof item.webSocketDebuggerUrl === 'string')
        : undefined;
      if (page !== undefined) {
        const pageCdp = new CdpClient(page.webSocketDebuggerUrl);
        await pageCdp.open();
        try {
          const result = await pageCdp.send('Network.getAllCookies', {});
          if (Array.isArray(result?.cookies)) return result.cookies;
        } finally {
          pageCdp.close();
        }
      }
    } catch (cause) {
      primaryError = primaryError ?? cause;
    }
    throw new Error(`无法读取浏览器登录态：${String(primaryError?.message ?? primaryError ?? '未知错误')}`);
  }

  async close() {
    if (this.closePromise !== undefined) return this.closePromise;
    this.closed = true;
    this.closePromise = (async () => {
      // On Windows the spawned launcher may already be gone while the real
      // browser keeps running as a child process. Ask the browser itself to
      // close through the DevTools protocol instead of relying on child.kill().
      try {
        if (this.cdp?.closed !== true) await this.cdp.send('Browser.close', {}, 3000);
      } catch { /* browser already gone or closing */ }
      try { this.cdp?.close(); } catch { /* gone */ }
      await stopChild(this.child);
      await sleep(300);
      if (typeof this.exitHandler === 'function') {
        try { process.removeListener('exit', this.exitHandler); } catch { /* gone */ }
      }
      await removeProfile(this.profileDir);
    })();
    return this.closePromise;
  }
}

/**
 * Manages login sessions for one mounted plugin instance.
 * options.launch / options.launchOptions are injection points for tests.
 */
export function createBrowserLoginManager(options = {}) {
  const sessions = new Map();
  const launch = typeof options.launch === 'function'
    ? options.launch
    : (launchOptions) => BrowserLoginSession.launch(launchOptions);
  const launchOptions = options.launchOptions ?? {};
  const sessionTimeoutMs = Number.isFinite(options.sessionTimeoutMs) ? options.sessionTimeoutMs : 15 * 60 * 1000;

  const start = async (platform, config = {}) => {
    const target = loginTargetFor(platform, config);
    const session = await launch({ ...launchOptions, loginUrl: target.loginUrl });
    const id = randomUUID();
    const entry = { id, platform, target, session, timer: undefined };
    for (const [oldId, old] of [...sessions.entries()]) {
      if (old.platform !== platform) continue;
      sessions.delete(oldId);
      if (old.timer !== undefined) clearTimeout(old.timer);
      void old.session.close().catch(() => {});
    }
    entry.timer = setTimeout(() => {
      if (sessions.get(id) !== entry) return;
      sessions.delete(id);
      void entry.session.close().catch(() => {});
    }, sessionTimeoutMs);
    if (typeof entry.timer.unref === 'function') entry.timer.unref();
    sessions.set(id, entry);
    return {
      sessionId: id,
      platform,
      browserName: session.browserName,
      loginUrl: target.loginUrl,
      status: 'waiting',
    };
  };

  const capture = async (sessionId) => {
    const entry = sessions.get(String(sessionId ?? ''));
    if (entry === undefined) throw new Error('登录会话不存在或已结束，请重新打开浏览器登录窗口。');
    const cookies = await entry.session.readCookies();
    const cookie = cookieHeaderFrom(cookies, entry.target.domains);
    if (cookie === '') throw new Error('未在登录窗口中找到该平台的 Cookie，请确认已在该窗口完成登录后再试。');
    return { platform: entry.platform, cookie, cookieCount: cookie.split('; ').length };
  };

  const close = async (sessionId) => {
    const id = String(sessionId ?? '');
    const entry = sessions.get(id);
    if (entry === undefined) return false;
    sessions.delete(id);
    if (entry.timer !== undefined) clearTimeout(entry.timer);
    try { await entry.session.close(); } catch { /* best effort */ }
    return true;
  };

  const closeAll = async () => {
    const entries = [...sessions.values()];
    sessions.clear();
    for (const entry of entries) if (entry.timer !== undefined) clearTimeout(entry.timer);
    await Promise.allSettled(entries.map((entry) => entry.session.close()));
  };

  return { start, capture, close, closeAll };
}
