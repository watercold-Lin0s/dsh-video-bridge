/* Native browser half of dsh-video-bridge: one module, one settings page. */
window.__ModuleLoader__.load({
  id: '@local/dsh-video-bridge',
  factory: (require) => {
    const React = require('react');
    const h = React.createElement;
    const { useState, useEffect, useCallback } = React;
    const BASE = '/plugins/dsh-video-bridge';

    async function call(path, init) {
      const response = await fetch(path, {
        headers: { accept: 'application/json', ...(init?.body === undefined ? {} : { 'content-type': 'application/json' }) },
        ...init,
      });
      let body;
      try { body = await response.json(); } catch { throw new Error(`插件路由无响应（HTTP ${response.status}）`); }
      if (!body || body.ok !== true) throw new Error(body?.error || `请求失败（HTTP ${response.status}）`);
      return body.data;
    }
    const post = (path, payload) => call(path, { method: 'POST', body: JSON.stringify(payload ?? {}) });

    const PLATFORMS = [
      { id: 'dramily', name: 'Dramily', hint: 'dramily.com · AI 短剧' },
      { id: 'hailuo', name: '海螺 Hailuo', hint: 'hailuoai.video · MiniMax' },
      { id: 'vidu', name: 'Vidu', hint: 'vidu.cn · 生数科技' },
    ];

    const CSS = `
.dvb-page{display:flex;flex-direction:column;gap:16px;padding:16px 0 8px;color:var(--dsw-alias-label-primary);font-size:13px;line-height:20px;font-family:inherit}
.dvb-head{display:flex;align-items:center;gap:12px}
.dvb-head-icon{flex:none;width:32px;height:32px;border-radius:7px;display:grid;place-items:center;background:var(--dsw-alias-brand-primary);color:var(--dsw-alias-bg-layer-1);font-size:13px;font-weight:700}
.dvb-head-copy{display:flex;flex-direction:column;gap:3px;min-width:0}
.dvb-head-title{margin:0;font-size:15px;font-weight:600;line-height:1.4}
.dvb-head-desc{margin:0;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary)}
.dvb-tabs{display:flex;gap:8px;align-items:stretch}
.dvb-tab{appearance:none;font:inherit;cursor:pointer;flex:1;min-width:0;border:1px solid var(--dsw-alias-border-l2);border-radius:10px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);padding:8px 12px;font-size:13px;font-weight:600;line-height:20px;text-align:left}
.dvb-tab-on{border-color:var(--dsw-alias-brand-primary);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary)}
.dvb-tab:focus-visible,.dvb-btn:focus-visible,.dvb-input:focus-visible,.dvb-textarea:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.dvb-stack{display:flex;flex-direction:column;gap:12px}
.dvb-card{border:1px solid var(--dsw-alias-border-l2);border-radius:12px;background:var(--dsw-alias-bg-layer-2);overflow:hidden}
.dvb-card-head{display:flex;flex-direction:column;gap:4px;padding:13px 16px;border-bottom:1px solid var(--dsw-alias-border-l1)}
.dvb-card-title-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.dvb-card-title{margin:0;font-size:14px;font-weight:600;line-height:20px}
.dvb-badge{display:inline-flex;align-items:center;gap:5px;padding:2px 9px;border-radius:999px;font-size:11px;font-weight:500;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-secondary)}
.dvb-badge-ok{border-color:var(--dsw-alias-state-success-primary);color:var(--dsw-alias-state-success-primary)}
.dvb-desc{margin:0;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}
.dvb-body{display:flex;flex-direction:column;gap:10px;padding:14px 16px}
.dvb-label{display:flex;flex-direction:column;gap:4px;font-size:12px;font-weight:500;color:var(--dsw-alias-label-secondary)}
.dvb-input,.dvb-textarea{width:100%;box-sizing:border-box;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);padding:8px 10px;font-size:12px;font-family:inherit;line-height:18px}
.dvb-textarea{min-height:84px;font-family:ui-monospace,SFMono-Regular,Consolas,monospace;resize:vertical}
.dvb-row{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.dvb-check{display:flex;align-items:center;gap:7px;font-size:12px;color:var(--dsw-alias-label-primary)}
.dvb-btn{appearance:none;font:inherit;cursor:pointer;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;padding:5px 14px;font-size:13px;line-height:1.5;font-weight:500;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-1)}
.dvb-btn:hover:not(:disabled){border-color:var(--dsw-alias-label-secondary)}
.dvb-btn:disabled{opacity:.4;cursor:default}
.dvb-btn-primary{background:var(--dsw-alias-label-primary);color:var(--dsw-alias-bg-layer-1);border-color:transparent}
.dvb-btn-danger{color:var(--dsw-alias-state-error-primary)}
.dvb-result{padding:9px 12px;border-radius:8px;border:1px solid var(--dsw-alias-state-warn-primary);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-state-warn-primary);font-size:12px;line-height:18px;white-space:pre-wrap;word-break:break-word}
.dvb-result-ok{border-color:var(--dsw-alias-state-success-primary);color:var(--dsw-alias-state-success-primary)}
.dvb-result-err{border-color:var(--dsw-alias-state-error-primary);color:var(--dsw-alias-state-error-primary)}
`;

    function Notice({ tone, children }) {
      if (children === undefined || children === null || children === '') return null;
      return h('div', { className: `dvb-result${tone === 'ok' ? ' dvb-result-ok' : tone === 'err' ? ' dvb-result-err' : ''}`, role: 'status' }, children);
    }

    function useAction() {
      const [busy, setBusy] = useState(false);
      const [notice, setNotice] = useState(null);
      const run = useCallback(async (fn, okText) => {
        setBusy(true); setNotice(null);
        try {
          const value = await fn();
          setNotice({ tone: 'ok', text: typeof okText === 'function' ? okText(value) : (okText || '完成') });
          return value;
        } catch (cause) {
          setNotice({ tone: 'err', text: String(cause?.message ?? cause) });
          return undefined;
        } finally { setBusy(false); }
      }, []);
      return { busy, notice, run };
    }

    function Field({ label, value, onChange, type = 'text', ...rest }) {
      return h('label', { className: 'dvb-label' }, label,
        h('input', { className: 'dvb-input', type, value: value ?? '', onChange: (event) => onChange(event.target.value), ...rest }));
    }

    function Check({ label, checked, onChange }) {
      return h('label', { className: 'dvb-check' },
        h('input', { type: 'checkbox', checked: checked === true, onChange: (event) => onChange(event.target.checked) }), label);
    }

    function PlatformCard({ platform, status, onChanged }) {
      const [cookie, setCookie] = useState('');
      const action = useAction();
      const state = status?.cookies?.find((entry) => entry.platform === platform.id);
      const configured = state?.configured === true;
      return h('section', { className: 'dvb-card' },
        h('div', { className: 'dvb-card-head' },
          h('div', { className: 'dvb-card-title-row' },
            h('h3', { className: 'dvb-card-title' }, platform.name),
            h('span', { className: `dvb-badge${configured ? ' dvb-badge-ok' : ''}` }, configured ? '已配置' : '未配置')),
          h('p', { className: 'dvb-desc' }, platform.hint)),
        h('div', { className: 'dvb-body' },
          configured && h('p', { className: 'dvb-desc' }, `凭据库：${state.masked || '已保存'}${state.label ? ` · ${state.label}` : ''}`),
          h('textarea', { className: 'dvb-textarea', 'aria-label': `${platform.name} Cookie`, placeholder: '粘贴浏览器 Cookie；保存前不会读取已存 Cookie', value: cookie, onChange: (event) => setCookie(event.target.value) }),
          h('div', { className: 'dvb-row' },
            h('button', { className: 'dvb-btn dvb-btn-primary', disabled: action.busy || cookie.trim() === '', onClick: () => action.run(async () => {
              const saved = await post(`${BASE}/cookie`, { platform: platform.id, cookie });
              setCookie('');
              await onChanged();
              return saved;
            }, '已写入 DSH 凭据库并通过上游验证') }, action.busy ? '验证中…' : '保存并验证'),
            configured && h('button', { className: 'dvb-btn', disabled: action.busy, onClick: () => action.run(async () => {
              try { return await post(`${BASE}/probe`, { platform: platform.id }); } finally { await onChanged(); }
            }, (value) => `Cookie 有效${value?.email ? ` · ${value.email}` : ''}`) }, '验证现有 Cookie'),
            configured && h('button', { className: 'dvb-btn dvb-btn-danger', disabled: action.busy, onClick: () => action.run(async () => {
              try { return await call(`${BASE}/cookie`, { method: 'DELETE', body: JSON.stringify({ platform: platform.id }) }); } finally { await onChanged(); }
            }, '已从凭据库删除') }, '删除')),
          h(Notice, action.notice)));
    }

    function BridgePanel({ status, onChanged, error }) {
      return h('div', { className: 'dvb-stack' },
        h('p', { className: 'dvb-desc' }, '原版视频桥接：Cookie 仅保存在 DSH 凭据库（dsh-video-bridge），由本机服务读取，不写入配置或浏览器存储。'),
        error && h(Notice, { tone: 'err' }, error),
        PLATFORMS.map((platform) => h(PlatformCard, { key: platform.id, platform, status, onChanged })));
    }

    function JimengPanel({ status, onChanged, error }) {
      const { config, credit, cookieSource, connected, error: statusError } = status ?? {};
      const [draft, setDraft] = useState(config ?? {});
      const [cookie, setCookie] = useState('');
      const action = useAction();
      useEffect(() => { if (config) setDraft(config); }, [status]);
      if (!status) return h(Notice, { tone: 'err' }, error || '正在读取即梦状态…');
      const patch = (value) => setDraft((current) => ({ ...current, ...value }));
      return h('div', { className: 'dvb-stack' },
        error && h(Notice, { tone: 'err' }, error),
        h('section', { className: 'dvb-card' },
          h('div', { className: 'dvb-card-head' },
            h('div', { className: 'dvb-card-title-row' }, h('h3', { className: 'dvb-card-title' }, '即梦 Seedance'), h('span', { className: `dvb-badge${connected ? ' dvb-badge-ok' : ''}` }, connected ? '已连接' : '未连接')),
            h('p', { className: 'dvb-desc' }, '使用即梦桌面端的登录态，提供 jimeng_models / jimeng_status / jimeng_image / jimeng_video 四个原生工具。')),
          h('div', { className: 'dvb-body' },
            h('p', { className: 'dvb-desc' }, `登录来源：${cookieSource === 'vault' ? 'DSH 凭据库（手动 Cookie）' : '即梦桌面端 Cookie 数据库（自动检测）'}${connected && credit?.total !== undefined ? ` · 可用积分 ${credit.total}` : ''}`),
            statusError && h(Notice, { tone: 'err' }, statusError),
            h('p', { className: 'dvb-desc' }, cookieSource === 'vault' ? '当前使用凭据库 Cookie；删除后恢复读取桌面端数据库。' : '可留空自动读取桌面端；也可粘贴 Cookie 保存到 DSH 凭据库，凭据库优先。'),
            h('textarea', { className: 'dvb-textarea', 'aria-label': '即梦 Cookie', placeholder: '可选：粘贴即梦网页登录 Cookie', value: cookie, onChange: (event) => setCookie(event.target.value) }),
            h('div', { className: 'dvb-row' },
              h('button', { className: 'dvb-btn dvb-btn-primary', disabled: action.busy || cookie.trim() === '', onClick: () => action.run(async () => { const result = await post(`${BASE}/jimeng/cookie`, { cookie }); setCookie(''); await onChanged(); return result; }, '已加密保存到 DSH 凭据库') }, '保存 Cookie'),
              cookieSource === 'vault' && h('button', { className: 'dvb-btn dvb-btn-danger', disabled: action.busy, onClick: () => action.run(async () => { try { return await call(`${BASE}/jimeng/cookie`, { method: 'DELETE' }); } finally { await onChanged(); } }, '已删除，恢复桌面端自动读取') }, '删除手动 Cookie')),
            h(Notice, action.notice))),
        h('section', { className: 'dvb-card' },
          h('div', { className: 'dvb-card-head' }, h('h3', { className: 'dvb-card-title' }, '生成与保存设置'), h('p', { className: 'dvb-desc' }, '写入同一个配置行，键名为 jimeng_*。允许消耗积分默认关闭。')),
          h('div', { className: 'dvb-body' },
            h(Check, { label: '允许真实提交并消耗即梦积分（jimeng_allowSpend）', checked: draft.allowSpend === true, onChange: (value) => patch({ allowSpend: value }) }),
            h('p', { className: 'dvb-desc' }, '关闭时仅允许 dryRun、模型目录和余额查询；开启后 jimeng_image / jimeng_video 才可提交扣费任务。'),
            h(Field, { label: '保留积分下限（jimeng_minCreditsToKeep）', type: 'number', value: draft.minCreditsToKeep, onChange: (value) => patch({ minCreditsToKeep: Number(value) }) }),
            h(Field, { label: '产物保存目录（jimeng_downloadDir，相对于会话工作目录）', value: draft.downloadDir, onChange: (value) => patch({ downloadDir: value }) }),
            h(Field, { label: 'Cookie 数据库路径（jimeng_cookieDbPath，留空自动检测）', value: draft.cookieDbPath, onChange: (value) => patch({ cookieDbPath: value }) }),
            h('button', { className: 'dvb-btn dvb-btn-primary', disabled: action.busy, onClick: () => action.run(async () => {
              const result = await post(`${BASE}/jimeng/config`, draft);
              return result;
            }, '已提交配置；插件重载后生效') }, '保存即梦设置'),
            h(Notice, action.notice))));
    }

    function UpdreamPanel({ status, onChanged, error }) {
      const [key, setKey] = useState('');
      const [label, setLabel] = useState('');
      const action = useAction();
      if (!status) return h(Notice, { tone: 'err' }, error || '正在读取 Updream 状态…');
      const config = status.config ?? {};
      const accounts = Array.isArray(status.accounts) ? status.accounts : [];
      const save = (patch) => action.run(async () => { const result = await post(`${BASE}/updream/config`, { ...config, ...patch }); await onChanged(); return result; }, '已提交配置；插件重载后生效');
      const toggle = (field) => (value) => save({ [field]: value });
      return h('div', { className: 'dvb-stack' },
        error && h(Notice, { tone: 'err' }, error),
        h('section', { className: 'dvb-card' },
          h('div', { className: 'dvb-card-head' },
            h('div', { className: 'dvb-card-title-row' }, h('h3', { className: 'dvb-card-title' }, 'Updream 账号'), h('span', { className: `dvb-badge${status.connected ? ' dvb-badge-ok' : ''}` }, status.connected ? '已连接' : '未连接')),
            h('p', { className: 'dvb-desc' }, 'API Key 保存在同一个 DSH 凭据库的 dsh-video-bridge/updream 命名空间；一个 Key 即一个可切换账号。')),
          h('div', { className: 'dvb-body' },
            status.lastError && h(Notice, { tone: 'err' }, status.lastError),
            accounts.length === 0 && h('p', { className: 'dvb-desc' }, '还没有添加 Updream 账号。'),
            accounts.map((account) => h('div', { className: 'dvb-row', key: account.id },
              h('span', { className: 'dvb-badge' }, account.active ? '当前' : '已保存'),
              h('strong', null, account.label || account.username || account.id),
              account.username && h('span', { className: 'dvb-desc' }, `@${account.username}`),
              !account.active && h('button', { className: 'dvb-btn', disabled: action.busy, onClick: () => action.run(async () => { const result = await post(`${BASE}/updream/accounts/activate`, { id: account.id }); await onChanged(); return result; }, '已切换当前账号') }, '切换'),
              h('button', { className: 'dvb-btn dvb-btn-danger', disabled: action.busy, onClick: () => action.run(async () => { const result = await post(`${BASE}/updream/accounts/remove`, { id: account.id }); await onChanged(); return result; }, '已移除账号') }, '移除'))),
            h('hr', { style: { width: '100%', border: 0, borderTop: '1px solid var(--dsw-alias-border-l1)' } }),
            h(Field, { label: 'Updream API Key（只读密码框，提交后不在页面保留）', type: 'password', value: key, autoComplete: 'off', onChange: setKey }),
            h(Field, { label: '账号备注（可选）', value: label, onChange: setLabel }),
            h('div', { className: 'dvb-row' },
              h('button', { className: 'dvb-btn dvb-btn-primary', disabled: action.busy || key.trim() === '', onClick: () => action.run(async () => { const result = await post(`${BASE}/updream/verify`, { apiKey: key, label }); setKey(''); setLabel(''); await onChanged(); return result; }, '账号已通过验证并保存') }, action.busy ? '验证中…' : '添加账号'),
              h('button', { className: 'dvb-btn', disabled: action.busy, onClick: () => action.run(async () => { try { return await call(`${BASE}/updream/cli/sync`, { method: 'POST', body: '{}' }); } finally { await onChanged(); } }, '已同步 Updream CLI 登录态') }, '同步 CLI 登录态')),
            h(Notice, action.notice))),
        h('section', { className: 'dvb-card' },
          h('div', { className: 'dvb-card-head' }, h('h3', { className: 'dvb-card-title' }, '原生工具开关'), h('p', { className: 'dvb-desc' }, '配置键名 updream_*。关闭的类别不会向模型注册；删除项目和真实生成会消耗 Updream 积分。')),
          h('div', { className: 'dvb-body' },
            h(Check, { label: '图片生成工具（updream_allowImageTools）', checked: config.allowImageTools === true, onChange: toggle('allowImageTools') }),
            h(Check, { label: '视频生成工具（updream_allowVideoTools）', checked: config.allowVideoTools === true, onChange: toggle('allowVideoTools') }),
            h(Check, { label: '文本生成工具（updream_allowTextTool）', checked: config.allowTextTool === true, onChange: toggle('allowTextTool') }),
            h(Check, { label: '画布与节点工具（updream_allowCanvasTools）', checked: config.allowCanvasTools === true, onChange: toggle('allowCanvasTools') }),
            h(Check, { label: '允许删除项目（updream_allowProjectDelete）', checked: config.allowProjectDelete === true, onChange: toggle('allowProjectDelete') }),
            h(Check, { label: '输入框显示 Updream 积分（updream_showCreditsBadge）', checked: config.showCreditsBadge === true, onChange: toggle('showCreditsBadge') }),
            h(Notice, action.notice))));
    }

    function App() {
      const [tab, setTab] = useState('bridge');
      const [bridge, setBridge] = useState(null);
      const [updream, setUpdream] = useState(null);
      const [jimeng, setJimeng] = useState(null);
      const [errors, setErrors] = useState({});
      const refresh = useCallback(async () => {
        const [bridgeResult, updreamResult, jimengResult] = await Promise.allSettled([
          call(`${BASE}/status`), call(`${BASE}/updream/status`), call(`${BASE}/jimeng/status`),
        ]);
        const next = {};
        if (bridgeResult.status === 'fulfilled') setBridge(bridgeResult.value); else next.bridge = String(bridgeResult.reason?.message ?? bridgeResult.reason);
        if (updreamResult.status === 'fulfilled') setUpdream(updreamResult.value); else next.updream = String(updreamResult.reason?.message ?? updreamResult.reason);
        if (jimengResult.status === 'fulfilled') setJimeng(jimengResult.value); else next.jimeng = String(jimengResult.reason?.message ?? jimengResult.reason);
        setErrors(next);
      }, []);
      useEffect(() => { void refresh(); }, [refresh]);
      const tabs = [['bridge', '视频桥接'], ['jimeng', '即梦'], ['updream', 'Updream']];
      return h('div', { className: 'dvb-page' },
        h('style', { 'data-dsh-video-bridge': '' }, CSS),
        h('div', { className: 'dvb-head' },
          h('div', { className: 'dvb-head-icon', 'aria-hidden': true }, 'VB'),
          h('div', { className: 'dvb-head-copy' },
            h('h2', { className: 'dvb-head-title' }, '视频与生成'),
            h('p', { className: 'dvb-head-desc' }, 'Dramily · Hailuo · Vidu · 即梦 · Updream，共用一套原生配置、凭据库和工具注册。'))),
        h('div', { className: 'dvb-tabs', role: 'tablist' },
          tabs.map(([id, label]) => h('button', { key: id, type: 'button', role: 'tab', 'aria-selected': tab === id, className: `dvb-tab${tab === id ? ' dvb-tab-on' : ''}`, onClick: () => setTab(id) }, label))),
        tab === 'bridge' && h(BridgePanel, { status: bridge, onChanged: refresh, error: errors.bridge }),
        tab === 'jimeng' && h(JimengPanel, { status: jimeng, onChanged: refresh, error: errors.jimeng }),
        tab === 'updream' && h(UpdreamPanel, { status: updream, onChanged: refresh, error: errors.updream }));
    }

    return {
      name: 'dsh-video-bridge',
      inject: ['slots'],
      apply(ctx) {
        ctx.slots.inject('settings.section', () => {
          const dispose = ctx.slots.register({
            name: 'settings.section',
            id: 'dsh-video-bridge',
            order: 37,
            label: () => '视频与生成',
          }, App);
          return () => { try { dispose(); } catch { /* already gone */ } };
        });
      },
      __internals: { App, BridgePanel, JimengPanel, UpdreamPanel, PLATFORMS },
    };
  },
});
