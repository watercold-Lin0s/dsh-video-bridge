/* Browser half of dsh-video-bridge: WorkBuddy-style settings for three login cookies. */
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

    /* Visual language follows dsh-connect-workbuddy: brand square masthead,
       dot status badges, 12px bordered cards, pill tab cells, outlined
       secondary buttons, and theme tokens only (light and dark safe). */
    const CSS = `
.dvb-page{display:flex;flex-direction:column;gap:16px;padding:16px 0 8px;color:var(--dsw-alias-label-primary);font-size:13px;line-height:20px;font-family:inherit}
.dvb-head{display:flex;align-items:center;gap:12px}
.dvb-head-icon{flex:none;width:32px;height:32px;border-radius:7px;display:grid;place-items:center;background:var(--dsw-alias-brand-primary);color:var(--dsw-alias-bg-layer-1);font-size:13px;font-weight:700;letter-spacing:-.02em}
.dvb-head-copy{display:flex;flex-direction:column;gap:3px;min-width:0}
.dvb-head-title{margin:0;font-size:15px;font-weight:600;line-height:1.4;color:var(--dsw-alias-label-primary)}
.dvb-head-desc{margin:0;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary)}
.dvb-tabs{display:flex;gap:8px;align-items:stretch}
.dvb-tab-cell{display:flex;align-items:center;flex:1;min-width:0;padding:8px 12px;border:1px solid var(--dsw-alias-border-l2);border-radius:10px;background:var(--dsw-alias-bg-layer-2);transition:border-color .15s,background .15s}
.dvb-tab-cell:hover{border-color:var(--dsw-alias-label-secondary)}
.dvb-tab-cell-on{border-color:var(--dsw-alias-brand-primary);background:var(--dsw-alias-bg-layer-1)}
.dvb-tab{appearance:none;font:inherit;cursor:pointer;flex:1;min-width:0;border:0;border-radius:7px;padding:0;background:transparent;color:var(--dsw-alias-label-secondary);font-size:13px;font-weight:600;line-height:20px;text-align:left;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dvb-tab-on{color:var(--dsw-alias-label-primary)}
.dvb-tab:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.dvb-dot{display:inline-block;width:7px;height:7px;border-radius:50%;margin-right:7px;vertical-align:baseline;background:var(--dsw-alias-state-idle-primary)}
.dvb-dot-ok{background:var(--dsw-alias-state-success-primary)}
.dvb-card{border:1px solid var(--dsw-alias-border-l2);border-radius:12px;background:var(--dsw-alias-bg-layer-2);overflow:hidden}
.dvb-card-head{display:flex;flex-direction:column;gap:4px;padding:13px 16px;border-bottom:1px solid var(--dsw-alias-border-l1)}
.dvb-card-title-row{display:flex;align-items:center;gap:8px}
.dvb-card-title{margin:0;font-size:14px;font-weight:600;line-height:20px;color:var(--dsw-alias-label-primary)}
.dvb-badge{display:inline-flex;align-items:center;gap:5px;padding:2px 9px;border-radius:999px;font-size:11px;font-weight:500;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-secondary)}
.dvb-badge-dot{width:6px;height:6px;border-radius:50%;flex:none;background:var(--dsw-alias-state-idle-primary)}
.dvb-badge-ok{border-color:var(--dsw-alias-state-success-primary);color:var(--dsw-alias-state-success-primary)}
.dvb-badge-ok .dvb-badge-dot{background:var(--dsw-alias-state-success-primary)}
.dvb-card-desc{margin:0;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}
.dvb-card-body{display:flex;flex-direction:column;gap:10px;padding:14px 16px}
.dvb-field-label{font-size:12px;font-weight:500;color:var(--dsw-alias-label-secondary)}
.dvb-input,.dvb-textarea{width:100%;box-sizing:border-box;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);padding:8px 10px;font-size:12px;font-family:inherit;line-height:18px}
.dvb-textarea{min-height:120px;font-family:ui-monospace,SFMono-Regular,Consolas,monospace;resize:vertical}
.dvb-input:focus,.dvb-textarea:focus{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:0}
.dvb-actions{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.dvb-btn{appearance:none;font:inherit;cursor:pointer;border:1px solid transparent;border-radius:8px;padding:5px 14px;font-size:13px;line-height:1.5;font-weight:500}
.dvb-btn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.dvb-btn:disabled{opacity:.4;cursor:default}
.dvb-btn-primary{background:var(--dsw-alias-label-primary);color:var(--dsw-alias-bg-layer-1)}
.dvb-btn-primary:hover:not(:disabled){opacity:.9}
.dvb-btn-outline{border-color:var(--dsw-alias-border-l2);color:var(--dsw-alias-label-secondary);background:transparent}
.dvb-btn-outline:hover:not(:disabled){color:var(--dsw-alias-label-primary);border-color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-bg-layer-1)}
.dvb-btn-danger{color:var(--dsw-alias-state-error-primary)}
.dvb-result{padding:9px 12px;border-radius:8px;border:1px solid var(--dsw-alias-state-warn-primary);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-state-warn-primary);font-size:12px;line-height:18px;white-space:pre-wrap;word-break:break-all}
.dvb-result-ok{border-color:var(--dsw-alias-state-success-primary);color:var(--dsw-alias-state-success-primary)}
.dvb-result-err{border-color:var(--dsw-alias-state-error-primary);color:var(--dsw-alias-state-error-primary)}
.dvb-advanced{border:1px solid var(--dsw-alias-border-l2);border-radius:12px;background:var(--dsw-alias-bg-layer-2);overflow:hidden}
.dvb-advanced-head{cursor:pointer;padding:12px 16px;font-size:13px;font-weight:600;color:var(--dsw-alias-label-primary);list-style:none;display:flex;align-items:center;justify-content:space-between}
.dvb-advanced-head::-webkit-details-marker{display:none}
.dvb-advanced-head::after{content:"";width:7px;height:7px;border-right:1.6px solid var(--dsw-alias-label-secondary);border-bottom:1.6px solid var(--dsw-alias-label-secondary);transform:rotate(45deg);transition:transform .16s}
.dvb-advanced[open] .dvb-advanced-head::after{transform:rotate(225deg)}
.dvb-advanced-body{display:flex;flex-direction:column;gap:10px;border-top:1px solid var(--dsw-alias-border-l1);padding:14px 16px}
.dvb-note{margin:0;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary)}
`;

    function StyleSheet() {
      return h('style', { 'data-dsh-video-bridge': '' }, CSS);
    }

    function PlatformCard({ platform, status, onChanged }) {
      const [draft, setDraft] = useState('');
      const [result, setResult] = useState(null);
      const [busy, setBusy] = useState(false);
      const meta = PLATFORMS.find((p) => p.id === platform);
      const configured = status?.configured === true;

      const act = async (tone, fn) => {
        setBusy(true);
        setResult(null);
        try { const text = await fn(); setResult({ tone, text }); onChanged(); }
        catch (e) { setResult({ tone: 'err', text: String(e?.message ?? e) }); }
        finally { setBusy(false); }
      };

      return h('section', { className: 'dvb-card' },
        h('div', { className: 'dvb-card-head' },
          h('div', { className: 'dvb-card-title-row' },
            h('h3', { className: 'dvb-card-title' }, meta.name),
            h('span', { className: configured ? 'dvb-badge dvb-badge-ok' : 'dvb-badge' },
              h('span', { className: 'dvb-badge-dot' }),
              configured ? '已配置' : '未配置'),
          ),
          h('p', { className: 'dvb-card-desc' }, meta.hint + (configured ? ` · ${status.masked}` : '')),
        ),
        h('div', { className: 'dvb-card-body' },
          h('label', { className: 'dvb-field-label' }, '浏览器 Cookie'),
          h('input', {
            className: 'dvb-input',
            type: 'password',
            placeholder: `粘贴 ${meta.name} 浏览器 Cookie（F12 → Network → 请求头里的 Cookie）`,
            value: draft,
            onChange: (e) => setDraft(e.target.value),
          }),
          h('div', { className: 'dvb-actions' },
            h('button', {
              className: 'dvb-btn dvb-btn-primary', disabled: busy || draft.trim() === '',
              onClick: () => act('ok', async () => {
                const r = await post(`${BASE}/cookie`, { platform, cookie: draft.trim() });
                return r.probe?.ok ? `${r.probe.detail}\n已保存（${r.masked}）` : `已保存，但验证失败：${r.probe?.reason ?? ''}`;
              }),
            }, busy ? '处理中…' : '保存并验证'),
            h('button', {
              className: 'dvb-btn dvb-btn-outline', disabled: busy,
              onClick: () => act('ok', async () => {
                const r = await post(`${BASE}/probe`, { platform });
                return r.ok ? r.detail : `验证失败：${r.reason}`;
              }),
            }, '仅验证'),
            configured && h('button', {
              className: 'dvb-btn dvb-btn-outline dvb-btn-danger', disabled: busy,
              onClick: () => act('ok', async () => {
                await call(`${BASE}/cookie`, { method: 'DELETE', body: JSON.stringify({ platform }) });
                setDraft('');
                return '已删除本机保存的 cookie';
              }),
            }, '删除'),
          ),
          result && h('div', { className: `dvb-result${result.tone === 'ok' ? ' dvb-result-ok' : result.tone === 'err' ? ' dvb-result-err' : ''}` }, result.text),
        ),
      );
    }

    function BridgeSettings() {
      const [status, setStatus] = useState(null);
      const [error, setError] = useState('');
      const [active, setActive] = useState(PLATFORMS[0].id);
      const [configText, setConfigText] = useState('');
      const [configResult, setConfigResult] = useState(null);

      const load = async () => {
        try {
          const data = await call(`${BASE}/status`);
          setStatus(data);
          setConfigText(JSON.stringify(data.config ?? {}, null, 2));
          setError('');
          if (typeof data.lastError === 'string' && data.lastError.startsWith('配置写入失败')) {
            setConfigResult({ tone: 'err', text: data.lastError });
          }
        } catch (e) { setError(String(e?.message ?? e)); }
      };
      useEffect(() => { load(); }, []);

      const saveConfig = async () => {
        try {
          const patch = JSON.parse(configText);
          const flat = {};
          for (const [platform, values] of Object.entries(patch)) {
            for (const [key, value] of Object.entries(values ?? {})) flat[`${platform}_${key}`] = value;
          }
          await post(`${BASE}/config`, flat);
          setConfigResult({ tone: 'ok', text: '已提交，插件正在重新加载…' });
          setTimeout(() => { void load(); }, 800);
        } catch (e) { setConfigResult({ tone: 'err', text: String(e?.message ?? e) }); }
      };

      return h('div', { className: 'dvb-page' },
        h(StyleSheet, { key: 'css' }),
        h('header', { className: 'dvb-head' },
          h('div', { className: 'dvb-head-icon' }, 'VB'),
          h('div', { className: 'dvb-head-copy' },
            h('h2', { className: 'dvb-head-title' }, '视频桥接'),
            h('p', { className: 'dvb-head-desc' },
              '用浏览器登录态连接 Dramily、海螺与 Vidu，不消耗 API Key。Cookie 仅保存在本机凭据库；'
              + 'Updream 生成与画布能力见左侧「Updream」设置。'),
          ),
        ),
        error && h('div', { className: 'dvb-result dvb-result-err' }, `加载失败：${error}`),
        h('div', { className: 'dvb-tabs', role: 'tablist' },
          PLATFORMS.map((p) => {
            const configured = status?.cookies?.find((c) => c.platform === p.id)?.configured === true;
            const on = active === p.id;
            return h('div', {
              key: p.id,
              className: on ? 'dvb-tab-cell dvb-tab-cell-on' : 'dvb-tab-cell',
            }, h('button', {
              role: 'tab',
              'aria-selected': on,
              className: on ? 'dvb-tab dvb-tab-on' : 'dvb-tab',
              onClick: () => setActive(p.id),
            },
            h('span', { className: configured ? 'dvb-dot dvb-dot-ok' : 'dvb-dot' }),
            p.name));
          }),
        ),
        h(PlatformCard, {
          key: active,
          platform: active,
          status: status?.cookies?.find((c) => c.platform === active),
          onChanged: load,
        }),
        h('details', { className: 'dvb-advanced' },
          h('summary', { className: 'dvb-advanced-head' }, '更多设置 · 私有端点配置（高级）'),
          h('div', { className: 'dvb-advanced-body' },
            h('p', { className: 'dvb-note' },
              'Dramily 的余额端点已内置；视频生成端点未出现在公开页面，需要你在登录后的浏览器 Network 面板抓取并填入。'
              + 'JSON 结构：{"dramily":{"generatePath":"/api/...","statusPath":"/api/...","bodyTemplate":"{}"}}。'
              + 'bodyTemplate 是与公共参数合并的请求体模板。'),
            h('textarea', { className: 'dvb-textarea', value: configText, onChange: (e) => setConfigText(e.target.value) }),
            h('div', { className: 'dvb-actions' },
              h('button', { className: 'dvb-btn dvb-btn-primary', onClick: saveConfig }, '保存端点配置'),
            ),
            configResult && h('div', {
              className: `dvb-result${configResult.tone === 'ok' ? ' dvb-result-ok' : configResult.tone === 'err' ? ' dvb-result-err' : ''}`,
            }, configResult.text),
          ),
        ),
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
