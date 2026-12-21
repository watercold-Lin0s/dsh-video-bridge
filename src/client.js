/* Browser half of dsh-video-bridge: a settings page for three login cookies. */
window.__ModuleLoader__.load({
  id: '@local/dsh-video-bridge',
  factory: (require) => {
    const React = require('react');
    const h = React.createElement;
    const { useState, useEffect } = React;
    const BASE = '/plugins/dsh-video-bridge';

    async function call(url, init) {
      const response = await fetch(url, {
        headers: { accept: 'application/json', ...(init?.body === undefined ? {} : { 'content-type': 'application/json' }) },
        ...init,
      });
      let body;
      try { body = await response.json(); }
      catch { throw new Error(`插件路由无响应（HTTP ${response.status}）`); }
      if (!body || body.ok !== true) throw new Error(body?.error || `请求失败（HTTP ${response.status}）`);
      return body.data;
    }
    const post = (url, payload) => call(url, { method: 'POST', body: JSON.stringify(payload ?? {}) });

    const PLATFORMS = [
      { id: 'dramily', name: 'Dramily', hint: 'dramily.com · AI 短剧' },
      { id: 'hailuo', name: '海螺 Hailuo', hint: 'hailuoai.video · MiniMax' },
      { id: 'vidu', name: 'Vidu', hint: 'vidu.cn · 生数科技' },
    ];

    const S = {
      wrap: { padding: '20px 24px', maxWidth: 860, color: '#e5e7eb', fontFamily: 'inherit' },
      title: { fontSize: 20, fontWeight: 600, margin: '0 0 6px' },
      sub: { fontSize: 13, color: '#9ca3af', margin: '0 0 20px', lineHeight: 1.6 },
      card: { border: '1px solid #374151', borderRadius: 10, padding: 16, marginBottom: 12, background: '#111827' },
      row: { display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 },
      name: { fontWeight: 600, fontSize: 15 },
      badge: { fontSize: 11, padding: '2px 8px', borderRadius: 999, background: '#065f46', color: '#d1fae5' },
      badgeOff: { fontSize: 11, padding: '2px 8px', borderRadius: 999, background: '#374151', color: '#9ca3af' },
      hint: { fontSize: 12, color: '#9ca3af', marginBottom: 8 },
      input: { width: '100%', boxSizing: 'border-box', background: '#1f2937', border: '1px solid #4b5563', borderRadius: 6, color: '#e5e7eb', padding: '8px 10px', fontSize: 13, fontFamily: 'monospace' },
      btn: { background: '#2563eb', color: '#fff', border: 'none', borderRadius: 6, padding: '7px 14px', fontsize: 13, cursor: 'pointer' },
      btnGhost: { background: '#374151', color: '#e5e7eb', border: 'none', borderRadius: 6, padding: '7px 14px', cursor: 'pointer' },
      btnRed: { background: '#7f1d1d', color: '#fecaca', border: 'none', borderRadius: 6, padding: '7px 14px', cursor: 'pointer' },
      result: { fontSize: 12, color: '#fbbf24', marginTop: 6, whiteSpace: 'pre-wrap', wordBreak: 'break-all' },
      section: { fontSize: 15, fontWeight: 600, margin: '24px 0 10px' },
      textarea: { width: '100%', boxSizing: 'border-box', minHeight: 120, background: '#1f2937', border: '1px solid #4b5563', borderRadius: 6, color: '#e5e7eb', padding: 8, fontSize: 12, fontFamily: 'monospace' },
      note: { fontSize: 12, color: '#6b7280', marginTop: 8, lineHeight: 1.6 },
    };

    function PlatformCard({ platform, status, onChanged }) {
      const [draft, setDraft] = useState('');
      const [result, setResult] = useState('');
      const [busy, setBusy] = useState(false);
      const meta = PLATFORMS.find((p) => p.id === platform);
      const configured = status?.configured === true;

      const act = async (fn) => {
        setBusy(true);
        setResult('');
        try { setResult(await fn()); onChanged(); }
        catch (e) { setResult(String(e?.message ?? e)); }
        finally { setBusy(false); }
      };

      return h('div', { style: S.card },
        h('div', { style: S.row },
          h('span', { style: S.name }, meta.name),
          h('span', { style: configured ? S.badge : S.badgeOff }, configured ? '已配置' : '未配置'),
        ),
        h('div', { style: S.hint }, meta.hint + (configured ? ` · ${status.masked}` : '')),
        h('input', {
          style: S.input,
          type: 'password',
          placeholder: `粘贴 ${meta.name} 浏览器 Cookie（F12 → Network → 请求头里的 Cookie）`,
          value: draft,
          onChange: (e) => setDraft(e.target.value),
        }),
        h('div', { style: { ...S.row, marginTop: 8 } },
          h('button', {
            style: S.btn, disabled: busy || draft.trim() === '',
            onClick: () => act(async () => {
              const r = await post(`${BASE}/cookie`, { platform, cookie: draft.trim() });
              return r.probe?.ok ? `${r.probe.detail}\n已保存（${r.masked}）` : `已保存，但验证失败：${r.probe?.reason ?? ''}`;
            }),
          }, busy ? '处理中…' : '保存并验证'),
          h('button', {
            style: S.btnGhost, disabled: busy,
            onClick: () => act(async () => {
              const r = await post(`${BASE}/probe`, { platform });
              return r.ok ? r.detail : `验证失败：${r.reason}`;
            }),
          }, '仅验证'),
          configured && h('button', {
            style: S.btnRed, disabled: busy,
            onClick: () => act(async () => {
              await call(`${BASE}/cookie`, { method: 'DELETE', body: JSON.stringify({ platform }) });
              setDraft('');
              return '已删除本机保存的 cookie';
            }),
          }, '删除'),
        ),
        result && h('div', { style: S.result }, result),
      );
    }

    function BridgeSettings() {
      const [status, setStatus] = useState(null);
      const [error, setError] = useState('');
      const [configText, setConfigText] = useState('');
      const [configResult, setConfigResult] = useState('');

      const load = async () => {
        try {
          const data = await call(`${BASE}/status`);
          setStatus(data);
          setConfigText(JSON.stringify(data.config ?? {}, null, 2));
          setError('');
        } catch (e) { setError(String(e?.message ?? e)); }
      };
      useEffect(() => { load(); }, []);

      const saveConfig = async () => {
        try {
          JSON.parse(configText);
          const patch = JSON.parse(configText);
          const flat = {};
          for (const [platform, values] of Object.entries(patch)) {
            for (const [key, value] of Object.entries(values ?? {})) flat[`${platform}_${key}`] = value;
          }
          await post(`${BASE}/config`, flat);
          setConfigResult('已保存，插件即将重新加载。');
        } catch (e) { setConfigResult(String(e?.message ?? e)); }
      };

      return h('div', { style: S.wrap },
        h('h2', { style: S.title }, '视频桥接'),
        h('p', { style: S.sub },
          '用浏览器登录态连接 Dramily、海螺与 Vidu，不消耗 API Key。Cookie 保存在本机凭据库，'
          + '不会写入插件配置或发给任何第三方。模型通过 video_bridge_* 工具调用。'),
        error && h('div', { style: S.result }, `加载失败：${error}`),
        PLATFORMS.map((p) => h(PlatformCard, {
          key: p.id,
          platform: p.id,
          status: status?.cookies?.find((c) => c.platform === p.id),
          onChanged: load,
        })),
        h('div', { style: S.section }, '私有端点配置（高级）'),
        h('p', { style: S.note },
          'Dramily 的余额端点已内置；视频生成端点未出现在公开页面，需要你在登录后的浏览器 Network 面板抓取并填入。'
          + 'JSON 结构：{"dramily":{"generatePath":"/api/...","statusPath":"/api/...","bodyTemplate":"{}"}}。'
          + 'bodyTemplate 是与公共参数合并的请求体模板。'),
        h('textarea', { style: S.textarea, value: configText, onChange: (e) => setConfigText(e.target.value) }),
        h('div', { style: { ...S.row, marginTop: 8 } },
          h('button', { style: S.btn, onClick: saveConfig }, '保存端点配置'),
        ),
        configResult && h('div', { style: S.result }, configResult),
      );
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
            label: () => '视频桥接',
          }, BridgeSettings);
          return () => { try { dispose(); } catch { /* gone */ } };
        });
      },
    };
  },
});
