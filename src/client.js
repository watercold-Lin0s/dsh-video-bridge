/* Native browser half of dsh-video-bridge: one module, catalog-driven settings page. */
window.__ModuleLoader__.load({
  id: '@local/dsh-video-bridge',
  factory: (require) => {
    const React = require('react');
    const h = React.createElement;
    const { useState, useEffect, useCallback, useRef } = React;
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
    const readJson = (path) => call(path, { method: 'GET' });

    const STATUS_PATH = {
      bridge: `${BASE}/status`, updream: `${BASE}/updream/status`, jimeng: `${BASE}/jimeng/status`,
    };
    function statusPath(provider) {
      const path = STATUS_PATH[provider.family === 'bridge' ? 'bridge' : provider.id];
      if (!path) throw new Error(`未配置状态路由：${provider.id}`);
      return path;
    }
    const css = `
.dvb-page{display:flex;flex-direction:column;gap:16px;padding:16px 0 8px;color:var(--dsw-alias-label-primary);font-size:13px;line-height:20px;font-family:inherit}
.dvb-head{display:flex;align-items:center;gap:12px}
.dvb-head-icon{flex:none;width:32px;height:32px;border-radius:7px;display:grid;place-items:center;background:var(--dsw-alias-brand-primary);color:var(--dsw-alias-bg-layer-1);font-size:13px;font-weight:700}
.dvb-head-copy{display:flex;flex-direction:column;gap:3px;min-width:0}
.dvb-head-title{margin:0;font-size:15px;font-weight:600;line-height:1.4}
.dvb-head-desc{margin:0;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary)}
.dvb-tabs{display:flex;flex-wrap:wrap;gap:8px;align-items:stretch}
.dvb-tab{appearance:none;font:inherit;cursor:pointer;flex:1 1 120px;min-width:0;border:1px solid var(--dsw-alias-border-l2);border-radius:10px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);padding:8px 12px;font-size:13px;font-weight:600;line-height:20px;text-align:center}
.dvb-tab-on{border-color:var(--dsw-alias-brand-primary);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary)}
.dvb-tab:focus-visible,.dvb-btn:focus-visible,.dvb-input:focus-visible,.dvb-textarea:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.dvb-stack{display:flex;flex-direction:column;gap:12px}
.dvb-card{border:1px solid var(--dsw-alias-border-l2);border-radius:12px;background:var(--dsw-alias-bg-layer-2);overflow:hidden}
.dvb-card-head{display:flex;flex-direction:column;gap:4px;padding:13px 16px;border-bottom:1px solid var(--dsw-alias-border-l1)}
.dvb-card-title-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.dvb-card-title{margin:0;font-size:14px;font-weight:600;line-height:20px}
.dvb-badge{display:inline-flex;align-items:center;gap:5px;padding:2px 9px;border-radius:999px;font-size:11px;font-weight:500;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-secondary)}
.dvb-badge-ok{border-color:var(--dsw-alias-state-success-primary);color:var(--dsw-alias-state-success-primary)}
.dvb-badge-warn{border-color:var(--dsw-alias-state-warn-primary);color:var(--dsw-alias-state-warn-primary)}
.dvb-desc{margin:0;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}
.dvb-mono{font-family:ui-monospace,SFMono-Regular,Consolas,monospace}
.dvb-body{display:flex;flex-direction:column;gap:10px;padding:14px 16px}
.dvb-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:12px}
.dvb-grid-wide{grid-column:1/-1}
.dvb-label{display:flex;flex-direction:column;gap:4px;font-size:12px;font-weight:500;color:var(--dsw-alias-label-secondary)}
.dvb-input,.dvb-textarea,.dvb-select{width:100%;box-sizing:border-box;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);padding:8px 10px;font-size:12px;font-family:inherit;line-height:18px}
.dvb-textarea{min-height:84px;font-family:ui-monospace,SFMono-Regular,Consolas,monospace;resize:vertical}
.dvb-textarea-sm{min-height:52px}
.dvb-row{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.dvb-row-between{justify-content:space-between}
.dvb-check{display:flex;align-items:flex-start;gap:7px;font-size:12px;color:var(--dsw-alias-label-primary);line-height:18px}
.dvb-check input{margin-top:2px}
.dvb-btn{appearance:none;font:inherit;cursor:pointer;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;padding:5px 14px;font-size:13px;line-height:1.5;font-weight:500;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-1)}
.dvb-btn:hover:not(:disabled){border-color:var(--dsw-alias-label-secondary)}
.dvb-btn:disabled{opacity:.4;cursor:default}
.dvb-btn-primary{background:var(--dsw-alias-label-primary);color:var(--dsw-alias-bg-layer-1);border-color:transparent}
.dvb-btn-danger{color:var(--dsw-alias-state-error-primary)}
.dvb-btn-sm{padding:3px 10px;font-size:12px}
.dvb-result{padding:9px 12px;border-radius:8px;border:1px solid var(--dsw-alias-state-warn-primary);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-state-warn-primary);font-size:12px;line-height:18px;white-space:pre-wrap;word-break:break-word;max-height:260px;overflow:auto}
.dvb-result-ok{border-color:var(--dsw-alias-state-success-primary);color:var(--dsw-alias-state-success-primary)}
.dvb-result-err{border-color:var(--dsw-alias-state-error-primary);color:var(--dsw-alias-state-error-primary)}
.dvb-caps{display:flex;flex-wrap:wrap;gap:6px}
.dvb-cap{display:inline-flex;align-items:center;padding:2px 8px;border-radius:6px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1);font-size:11px;line-height:18px;color:var(--dsw-alias-label-secondary)}
.dvb-cap-on{border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary)}
.dvb-cap-off{opacity:.55;text-decoration:line-through}
.dvb-list{display:flex;flex-direction:column;gap:8px;margin:0;padding:0;list-style:none}
.dvb-item{border:1px solid var(--dsw-alias-border-l1);border-radius:8px;padding:8px 10px;background:var(--dsw-alias-bg-layer-1);display:flex;flex-direction:column;gap:5px}
.dvb-item-title{font-weight:600;font-size:12px}
.dvb-details{border:1px solid var(--dsw-alias-border-l1);border-radius:8px;padding:8px 10px;background:var(--dsw-alias-bg-layer-1)}
.dvb-details summary{cursor:pointer;font-size:12px;font-weight:500;color:var(--dsw-alias-label-secondary)}
.dvb-pre{margin:8px 0 0;padding:8px;border-radius:6px;background:var(--dsw-alias-bg-layer-2);font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:11px;line-height:17px;white-space:pre-wrap;word-break:break-word;max-height:300px;overflow:auto}
.dvb-hr{width:100%;border:0;border-top:1px solid var(--dsw-alias-border-l1);margin:2px 0}
`;

    function Notice({ tone, children }) {
      if (children === undefined || children === null || children === '') return null;
      return h('div', { className: `dvb-result${tone === 'ok' ? ' dvb-result-ok' : tone === 'err' ? ' dvb-result-err' : ''}`, role: 'status' }, children);
    }

    function pretty(value) {
      if (typeof value === 'string') return value;
      if (value === undefined) return '（空）';
      try { return JSON.stringify(value, null, 2); } catch { return String(value); }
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
      return { busy, notice, run, setNotice };
    }

    function TextField({ label, value, onChange, type = 'text', ...rest }) {
      return h('label', { className: 'dvb-label' }, label,
        h('input', { className: 'dvb-input', type, value: value ?? '', onChange: (event) => onChange(event.target.value), ...rest }));
    }

    function Check({ label, checked, onChange }) {
      return h('label', { className: 'dvb-check' },
        h('input', { type: 'checkbox', checked: checked === true, onChange: (event) => onChange(event.target.checked) }), h('span', null, label));
    }

    function ConfigField({ field, value, onChange }) {
      const common = { label: field.label, value: value ?? '', onChange };
      let control;
      if (field.type === 'checkbox') {
        control = h(Check, { label: field.label, checked: value === true, onChange: (checked) => onChange(checked) });
      } else if (field.type === 'select') {
        control = h('label', { className: 'dvb-label' }, field.label,
          h('select', { className: 'dvb-select', value: String(value ?? ''), onChange: (event) => {
            const picked = (field.options ?? []).find((option) => String(option.value) === event.target.value);
            onChange(picked ? picked.value : event.target.value);
          } },
            (field.options ?? []).map((option) => h('option', { key: String(option.value), value: String(option.value) }, option.label))));
      } else if (field.type === 'textarea') {
        control = h('label', { className: `dvb-label${field.format === 'json' ? ' dvb-grid-wide' : ''}` }, field.label,
          h('textarea', { className: 'dvb-textarea', value: value ?? '', placeholder: field.placeholder ?? '', spellCheck: false, onChange: (event) => onChange(event.target.value) }));
      } else if (field.type === 'list') {
        control = h('label', { className: 'dvb-label dvb-grid-wide' }, field.label,
          h('textarea', { className: 'dvb-textarea dvb-textarea-sm', value: Array.isArray(value) ? value.join('\n') : (value ?? ''), placeholder: field.placeholder ?? '每行一个模型 id', spellCheck: false, onChange: (event) => onChange(event.target.value) }));
      } else {
        control = h(TextField, { ...common, type: field.type === 'number' ? 'number' : field.type === 'url' ? 'url' : 'text', placeholder: field.placeholder ?? '', min: field.min, max: field.max, autoComplete: 'off', spellCheck: false });
      }
      return h('div', { className: field.type === 'checkbox' ? 'dvb-grid-wide' : undefined },
        control, field.hint && h('p', { className: 'dvb-desc' }, field.hint));
    }

    function buildDraft(provider, status) {
      const draft = {};
      for (const group of provider.configGroups) {
        for (const field of group.fields) {
          const cfg = status?.config;
          const raw = provider.family === 'bridge' ? cfg?.[provider.id]?.[field.configKey] : cfg?.[field.key];
          if (field.type === 'checkbox') draft[field.configKey] = raw === true;
          else if (field.type === 'list') draft[field.configKey] = Array.isArray(raw) ? raw.join('\n') : String(raw ?? '');
          else if (field.type === 'select') draft[field.configKey] = raw ?? field.options?.[0]?.value ?? '';
          else draft[field.configKey] = raw ?? field.placeholder ?? '';
        }
      }
      return draft;
    }

    function serializeDraft(provider, draft) {
      const payload = {};
      for (const group of provider.configGroups) {
        for (const field of group.fields) {
          const value = draft[field.configKey];
          let normalized;
          if (field.type === 'checkbox') normalized = value === true;
          else if (field.type === 'list') normalized = String(value ?? '').split(/\r?\n/).map((item) => item.trim()).filter(Boolean);
          else if (field.type === 'select') {
            if (!(field.options ?? []).some((option) => String(option.value) === String(value))) throw new Error(`“${field.label}”不是有效选项。`);
            normalized = typeof field.options[0].value === 'number' ? Number(value) : String(value);
          }
          else if (field.type === 'number') {
            if (value === '' || value === undefined || value === null || !Number.isFinite(Number(value))) throw new Error(`“${field.label}”必须是数字。`);
            normalized = Number(value);
            if ((field.min !== undefined && normalized < field.min) || (field.max !== undefined && normalized > field.max)) throw new Error(`“${field.label}”超出允许范围。`);
          } else normalized = String(value ?? '');
          payload[provider.family === 'bridge' ? field.configKey : field.key] = normalized;
        }
      }
      return payload;
    }

    function ConfigSection({ provider, status, onChanged }) {
      const [draft, setDraft] = useState(() => buildDraft(provider, status));
      const hydrated = useRef(false);
      useEffect(() => {
        if (status && !hydrated.current) {
          hydrated.current = true;
          setDraft(buildDraft(provider, status));
        }
      }, [provider, status]);
      const action = useAction();
      const update = (key, value) => setDraft((current) => ({ ...current, [key]: value }));
      return h('section', { className: 'dvb-card' },
        h('div', { className: 'dvb-card-head' },
          h('h3', { className: 'dvb-card-title' }, '全部持久化配置'),
          h('p', { className: 'dvb-desc' }, `共 ${provider.configGroups.reduce((sum, group) => sum + group.fields.length, 0)} 个字段。保存只发送本供应商在白名单内的键；配置重载插件后生效。`)),
        h('div', { className: 'dvb-body' },
          provider.configGroups.map((group) => h('div', { key: group.id, className: 'dvb-details' },
            h('details', { open: true }, h('summary', null, group.title),
              h('div', { className: 'dvb-grid', style: { marginTop: '10px' } },
                group.fields.map((field) => h('div', { key: field.configKey, className: field.type === 'checkbox' || field.type === 'textarea' || field.type === 'list' ? 'dvb-grid-wide' : undefined },
                  h(ConfigField, { field, value: draft[field.configKey], onChange: (value) => update(field.configKey, value) }))))))),
          h('div', { className: 'dvb-row' },
            h('button', { className: 'dvb-btn dvb-btn-primary', disabled: action.busy || !status, onClick: () => action.run(async () => {
              const payload = serializeDraft(provider, draft);
              const result = await post(provider.family === 'bridge' ? `${BASE}/config` : `${BASE}/${provider.id}/config`, payload);
              await onChanged();
              return result;
            }, '已提交配置；插件重载后生效') }, action.busy ? '保存中…' : '保存全部配置'),
            h('button', { className: 'dvb-btn', disabled: action.busy || !status, onClick: () => { setDraft(buildDraft(provider, status)); action.setNotice({ tone: '', text: '已还原为当前生效配置。' }); } }, '还原')),
          h(Notice, action.notice)));
    }

    function CapabilitySection({ provider }) {
      return h('section', { className: 'dvb-card' },
        h('div', { className: 'dvb-card-head' },
          h('h3', { className: 'dvb-card-title' }, '能力清单'),
          h('p', { className: 'dvb-desc' }, '所有供应商使用同一组能力名称；划线项表示该供应商当前未实现。')),
        h('div', { className: 'dvb-body' },
          h('div', { className: 'dvb-caps' }, provider.capabilities.map((cap) => h('span', { key: cap.id, className: `dvb-cap${cap.supported ? ' dvb-cap-on' : ' dvb-cap-off'}`, title: cap.supported ? '支持' : '不支持' }, `${cap.label}${cap.supported ? '' : '（不支持）'}`)))));
    }

    function toolEnabled(provider, tool, status) {
      if (!tool.gate) return { text: '始终启用', on: true };
      if (provider.id === 'jimeng' && tool.gate === 'allowSpend') {
        const on = status?.config?.allowSpend === true;
        return { text: on ? '工具已注册；真实提交已允许' : '工具已注册；dryRun 可用，真实提交被拦截', on };
      }
      const on = status?.config?.[tool.gate] === true;
      return { text: on ? '已注册' : '未注册（开关关闭）', on };
    }

    function ToolsSection({ provider, status }) {
      return h('section', { className: 'dvb-card' },
        h('div', { className: 'dvb-card-head' },
          h('h3', { className: 'dvb-card-title' }, '模型工具'),
          h('p', { className: 'dvb-desc' }, `该供应商定义 ${provider.tools.length} 个工具；最终注册情况受上方的工具/消费开关控制。`)),
        h('div', { className: 'dvb-body' },
          h('ul', { className: 'dvb-list' }, provider.tools.map((tool) => {
            const enabled = toolEnabled(provider, tool, status);
            return h('li', { key: tool.name, className: 'dvb-item' },
              h('div', { className: 'dvb-row dvb-row-between' },
                h('span', { className: 'dvb-item-title dvb-mono' }, tool.name),
                h('span', { className: `dvb-badge${enabled.on ? ' dvb-badge-ok' : ' dvb-badge-warn'}` }, enabled.text)),
              h('span', { className: 'dvb-desc' }, tool.description),
              tool.gate && h('span', { className: 'dvb-desc dvb-mono' }, `开关：${provider.id}_${tool.gate}`));
          }))));
    }

    function StatusSection({ provider, status }) {
      return h('section', { className: 'dvb-card' },
        h('div', { className: 'dvb-card-head' },
          h('h3', { className: 'dvb-card-title' }, '当前状态'),
          h('p', { className: 'dvb-desc' }, '来自宿主的完整公开状态（已保存凭据只显示掩码或来源）。')),
        h('div', { className: 'dvb-body' },
          h('details', { className: 'dvb-details' },
            h('summary', null, '展开状态 JSON'),
            h('pre', { className: 'dvb-pre' }, pretty(status)))));
    }

    function ProviderActions({ provider, onChanged }) {
      const action = useAction();
      const run = (id) => {
        if (provider.family === 'bridge') {
          const path = id === 'probe' ? `${BASE}/probe` : `${BASE}/balance`;
          return post(path, { platform: provider.id });
        }
        if (provider.id === 'updream') {
          if (id === 'probe') return post(`${BASE}/updream/verify`, {});
          if (id === 'balance') return readJson(`${BASE}/updream/credits`);
          if (id === 'models') return post(`${BASE}/updream/models`, {});
          if (id === 'projects') return post(`${BASE}/updream/projects`, {});
          if (id === 'cliSync') return post(`${BASE}/updream/cli/sync`, {});
        }
        if (provider.id === 'jimeng') {
          if (id === 'probe') return post(`${BASE}/jimeng/probe`, {});
          if (id === 'balance') return post(`${BASE}/jimeng/balance`, {});
          if (id === 'models') return post(`${BASE}/jimeng/models`, {});
        }
        throw new Error(`未定义操作：${id}`);
      };
      return h('section', { className: 'dvb-card' },
        h('div', { className: 'dvb-card-head' },
          h('h3', { className: 'dvb-card-title' }, '连接与读取操作'),
          h('p', { className: 'dvb-desc' }, '与模型工具共用同一套宿主适配器；结果直接显示在下方。')),
        h('div', { className: 'dvb-body' },
          h('div', { className: 'dvb-row' }, provider.actions.map((item) => h('button', {
            key: item.id, className: 'dvb-btn', disabled: action.busy,
            onClick: () => action.run(async () => {
              try { return await run(item.id); } finally { await onChanged(); }
            }, (value) => pretty(value)),
          }, action.busy ? `${item.label}…` : item.label))),
          h(Notice, action.notice)));
    }

    function BrowserLoginControls({ platform, name, onSaved }) {
      const [sessionId, setSessionId] = useState('');
      const [browserName, setBrowserName] = useState('');
      const action = useAction();
      // Leaving the credential section closes any login window this page opened.
      useEffect(() => () => {
        if (sessionId !== '') void post(`${BASE}/browser-login/cancel`, { sessionId }).catch(() => {});
      }, [sessionId]);
      return h('div', { className: 'dvb-details' },
        h('p', { className: 'dvb-desc' }, `推荐：点击下方按钮打开独立的浏览器登录窗口，在窗口内完成 ${name} 登录后回到这里点“我已完成登录”。插件只读取该平台域名的 Cookie，验证通过后才保存；密码不会经过插件。关闭窗口会删除临时浏览器配置。`),
        h('div', { className: 'dvb-row' },
          h('button', { className: 'dvb-btn dvb-btn-primary', disabled: action.busy, onClick: () => action.run(async () => {
            const result = await post(`${BASE}/browser-login/start`, { platform });
            setSessionId(String(result.sessionId ?? ''));
            setBrowserName(String(result.browserName ?? ''));
            return result;
          }, (value) => `已打开 ${value?.browserName || '浏览器'} 登录窗口。完成登录后请点击“我已完成登录”。`) }, action.busy ? '处理中…' : (sessionId === '' ? '打开浏览器登录窗口' : '重新打开登录窗口')),
          sessionId !== '' && h('button', { className: 'dvb-btn dvb-btn-primary', disabled: action.busy, onClick: () => action.run(async () => {
            const result = await post(`${BASE}/browser-login/finish`, { sessionId, platform });
            setSessionId('');
            setBrowserName('');
            await onSaved();
            return result;
          }, '登录已验证，Cookie 已加密保存到 DSH 凭据库。') }, action.busy ? '验证中…' : '我已完成登录'),
          sessionId !== '' && h('button', { className: 'dvb-btn', disabled: action.busy, onClick: () => action.run(async () => {
            await post(`${BASE}/browser-login/cancel`, { sessionId });
            setSessionId('');
            setBrowserName('');
          }, '已关闭登录窗口，临时浏览器配置已清理。') }, '取消登录')),
        sessionId !== '' && h('p', { className: 'dvb-desc' }, `登录窗口${browserName === '' ? '' : `（${browserName}）`}已打开；请在该窗口内完成登录，再点上方“我已完成登录”。`),
        h(Notice, action.notice));
    }

    function BridgeCredential({ provider, status, onChanged }) {
      const [cookie, setCookie] = useState('');
      const action = useAction();
      const saved = status?.cookies?.find((entry) => entry.platform === provider.id);
      const configured = saved?.configured === true;
      return h('section', { className: 'dvb-card' },
        h('div', { className: 'dvb-card-head' },
          h('div', { className: 'dvb-card-title-row' },
            h('h3', { className: 'dvb-card-title' }, '登录凭据 · Cookie'),
            h('span', { className: `dvb-badge${configured ? ' dvb-badge-ok' : ''}` }, configured ? '已配置' : '未配置')),
          h('p', { className: 'dvb-desc' }, `${provider.auth.label} · 保存在${provider.auth.storage}；保存前不会读取已存值。`)),
        h('div', { className: 'dvb-body' },
          configured && h('p', { className: 'dvb-desc dvb-mono' }, `凭据库：${saved.masked || '已保存'}${saved.label ? ` · ${saved.label}` : ''}`),
          h(BrowserLoginControls, { platform: provider.id, name: provider.name, onSaved: onChanged }),
          h('hr', { className: 'dvb-hr' }),
          h('p', { className: 'dvb-desc' }, '备用：手动粘贴 Cookie（不推荐，除非浏览器登录窗口不可用）。'),
          h('textarea', { className: 'dvb-textarea dvb-textarea-sm', 'aria-label': `${provider.name} Cookie`, placeholder: '粘贴浏览器 Cookie；留空不保存', value: cookie, spellCheck: false, onChange: (event) => setCookie(event.target.value) }),
          h('div', { className: 'dvb-row' },
            h('button', { className: 'dvb-btn dvb-btn-primary', disabled: action.busy || cookie.trim() === '', onClick: () => action.run(async () => {
              const result = await post(`${BASE}/cookie`, { platform: provider.id, cookie });
              setCookie('');
              await onChanged();
              return result;
            }, (value) => `已写入凭据库；${value?.probe?.ok ? '上游验证通过' : `已验证调用，但结果为：${pretty(value?.probe)}`}`) }, action.busy ? '验证中…' : '保存并验证'),
            configured && h('button', { className: 'dvb-btn dvb-btn-danger', disabled: action.busy, onClick: () => action.run(async () => {
              const result = await call(`${BASE}/cookie`, { method: 'DELETE', body: JSON.stringify({ platform: provider.id }) });
              await onChanged();
              return result;
            }, '已从凭据库删除') }, '删除 Cookie')),
          h(Notice, action.notice)));
    }

    function ApiKeyCredential({ provider, status, onChanged }) {
      const [apiKey, setApiKey] = useState('');
      const action = useAction();
      const saved = status?.apiKeys?.find((entry) => entry.platform === provider.id);
      const configured = saved?.configured === true;
      return h('section', { className: 'dvb-card' },
        h('div', { className: 'dvb-card-head' },
          h('div', { className: 'dvb-card-title-row' },
            h('h3', { className: 'dvb-card-title' }, '登录凭据 · 官方 API Key'),
            h('span', { className: `dvb-badge${configured ? ' dvb-badge-ok' : ''}` }, configured ? '已配置' : '未配置')),
          h('p', { className: 'dvb-desc' }, `${provider.auth.apiKey.label} · 保存在${provider.auth.apiKey.storage}；与 Cookie 分开保存。请求使用 ${provider.auth.apiKey.authorization}。`)),
        h('div', { className: 'dvb-body' },
          configured && h('p', { className: 'dvb-desc dvb-mono' }, `凭据库：${saved.masked || '已保存'}${saved.label ? ` · ${saved.label}` : ''}`),
          h('div', { className: 'dvb-desc' }, '保存 API Key 不会自动切换认证方式；请在“全部持久化配置”中把当前认证方式选为“官方 API Key”并保存。'),
          h(TextField, { label: `${provider.name} 官方 API Key（密码框，提交后不保留）`, type: 'password', value: apiKey, autoComplete: 'off', spellCheck: false, onChange: setApiKey }),
          h('div', { className: 'dvb-row' },
            h('button', { className: 'dvb-btn dvb-btn-primary', disabled: action.busy || apiKey.trim() === '', onClick: () => action.run(async () => {
              const result = await post(`${BASE}/api-key`, { platform: provider.id, apiKey });
              setApiKey('');
              await onChanged();
              return result;
            }, 'API Key 已写入凭据库；本地检查通过（未发送官方 API 请求，认证方式未切换）') }, action.busy ? '保存中…' : '保存官方 API Key'),
            configured && h('button', { className: 'dvb-btn dvb-btn-danger', disabled: action.busy, onClick: () => action.run(async () => {
              const result = await call(`${BASE}/api-key`, { method: 'DELETE', body: JSON.stringify({ platform: provider.id }) });
              await onChanged();
              return result;
            }, '已从凭据库删除官方 API Key') }, '删除官方 API Key')),
          h(Notice, action.notice)));
    }

    function UpdreamCredential({ status, onChanged }) {
      const [key, setKey] = useState('');
      const [label, setLabel] = useState('');
      const [renameId, setRenameId] = useState('');
      const [renameLabel, setRenameLabel] = useState('');
      const action = useAction();
      const accounts = Array.isArray(status?.accounts) ? status.accounts : [];
      return h('section', { className: 'dvb-card' },
        h('div', { className: 'dvb-card-head' },
          h('div', { className: 'dvb-card-title-row' },
            h('h3', { className: 'dvb-card-title' }, '登录凭据 · Updream API Key 多账号'),
            h('span', { className: `dvb-badge${status?.connected ? ' dvb-badge-ok' : ''}` }, status?.connected ? '已连接' : '未连接')),
          h('p', { className: 'dvb-desc' }, `API Key 按账号加密保存在${status?.config?.apiKeyConfigured !== undefined ? ' DSH 凭据库 dsh-video-bridge/updream 命名空间' : ' DSH 凭据库'}；切换账号会同步 updream CLI。`)),
        h('div', { className: 'dvb-body' },
          status?.lastError && h(Notice, { tone: 'err' }, status.lastError),
          accounts.length === 0 && h('p', { className: 'dvb-desc' }, '还没有添加 Updream 账号。'),
          h('ul', { className: 'dvb-list' }, accounts.map((account) => h('li', { key: account.id, className: 'dvb-item' },
            h('div', { className: 'dvb-row' },
              h('span', { className: `dvb-badge${account.active ? ' dvb-badge-ok' : ''}` }, account.active ? '当前' : '已保存'),
              h('strong', null, account.label || account.username || account.id),
              account.username && h('span', { className: 'dvb-desc' }, `@${account.username}`),
              h('span', { className: 'dvb-desc dvb-mono' }, account.id)),
            renameId === account.id && h('div', { className: 'dvb-row' },
              h('div', { style: { flex: '1 1 180px' } }, h(TextField, { label: '新备注名（空则恢复上游用户名）', value: renameLabel, onChange: setRenameLabel })),
              h('button', { className: 'dvb-btn dvb-btn-sm', disabled: action.busy, onClick: () => action.run(async () => {
                const result = await post(`${BASE}/updream/accounts/rename`, { id: account.id, label: renameLabel });
                setRenameId(''); setRenameLabel('');
                await onChanged();
                return result;
              }, '备注名已更新') }, '确认重命名'),
              h('button', { className: 'dvb-btn dvb-btn-sm', onClick: () => setRenameId('') }, '取消')),
            h('div', { className: 'dvb-row' },
              !account.active && h('button', { className: 'dvb-btn dvb-btn-sm', disabled: action.busy, onClick: () => action.run(async () => {
                const result = await post(`${BASE}/updream/accounts/activate`, { id: account.id });
                await onChanged();
                return result;
              }, '已切换当前账号') }, '设为当前'),
              h('button', { className: 'dvb-btn dvb-btn-sm', disabled: action.busy, onClick: () => action.run(async () => {
                const result = await post(`${BASE}/updream/accounts/credits`, { id: account.id });
                return result;
              }, (value) => pretty(value)) }, '查询此账号积分'),
              h('button', { className: 'dvb-btn dvb-btn-sm', disabled: action.busy, onClick: () => { setRenameId(account.id); setRenameLabel(account.label ?? ''); } }, '重命名'),
              h('button', { className: 'dvb-btn dvb-btn-sm dvb-btn-danger', disabled: action.busy, onClick: () => action.run(async () => {
                const result = await post(`${BASE}/updream/accounts/remove`, { id: account.id });
                if (renameId === account.id) setRenameId('');
                await onChanged();
                return result;
              }, '已移除账号') }, '移除'))))),
          h('hr', { className: 'dvb-hr' }),
          h('div', { className: 'dvb-grid' },
            h(TextField, { label: '新增 Updream API Key（密码框，提交后不保留）', type: 'password', value: key, autoComplete: 'off', onChange: setKey }),
            h(TextField, { label: '账号备注（可选）', value: label, autoComplete: 'off', onChange: setLabel })),
          h('div', { className: 'dvb-row' },
            h('button', { className: 'dvb-btn dvb-btn-primary', disabled: action.busy || key.trim() === '', onClick: () => action.run(async () => {
              const result = await post(`${BASE}/updream/verify`, { apiKey: key, label });
              setKey(''); setLabel('');
              await onChanged();
              return result;
            }, '账号已通过验证并保存，CLI 登录态已同步') }, action.busy ? '验证中…' : '验证并添加账号')),
          h(Notice, action.notice)));
    }

    function JimengCredential({ status, onChanged }) {
      const [cookie, setCookie] = useState('');
      const action = useAction();
      const fromVault = status?.cookieSource === 'vault';
      return h('section', { className: 'dvb-card' },
        h('div', { className: 'dvb-card-head' },
          h('div', { className: 'dvb-card-title-row' },
            h('h3', { className: 'dvb-card-title' }, '登录凭据 · 即梦 Cookie'),
            h('span', { className: 'dvb-badge' }, fromVault ? '来源：DSH 凭据库' : '来源：桌面端自动读取')),
          h('p', { className: 'dvb-desc' }, `${'手动 Cookie 可留空；'}保存在 DSH 凭据库时优先于桌面端 Cookies 数据库。`)),
        h('div', { className: 'dvb-body' },
          status?.error && h(Notice, { tone: 'err' }, status.error),
          h('p', { className: 'dvb-desc' }, fromVault ? '当前使用 DSH 凭据库中的手动 Cookie；删除后恢复读取桌面端数据库。' : '当前读取桌面端 Cookies 数据库；可在下方粘贴网页 Cookie 保存到 DSH 凭据库，凭据库优先。'),
          h(BrowserLoginControls, { platform: 'jimeng', name: '即梦', onSaved: onChanged }),
          h('hr', { className: 'dvb-hr' }),
          h('p', { className: 'dvb-desc' }, '备用：手动粘贴即梦网页 Cookie。'),
          h('textarea', { className: 'dvb-textarea dvb-textarea-sm', 'aria-label': '即梦 Cookie', placeholder: '可选：粘贴即梦网页登录 Cookie；保存前不会读取已存值', value: cookie, spellCheck: false, onChange: (event) => setCookie(event.target.value) }),
          h('div', { className: 'dvb-row' },
            h('button', { className: 'dvb-btn dvb-btn-primary', disabled: action.busy || cookie.trim() === '', onClick: () => action.run(async () => {
              const result = await post(`${BASE}/jimeng/cookie`, { cookie });
              setCookie('');
              await onChanged();
              return result;
            }, '已加密保存到 DSH 凭据库') }, '保存手动 Cookie'),
            fromVault && h('button', { className: 'dvb-btn dvb-btn-danger', disabled: action.busy, onClick: () => action.run(async () => {
              const result = await call(`${BASE}/jimeng/cookie`, { method: 'DELETE' });
              await onChanged();
              return result;
            }, '已删除手动 Cookie，恢复桌面端自动读取') }, '删除手动 Cookie')),
          h(Notice, action.notice)));
    }

    function CredentialSection({ provider, status, onChanged }) {
      if (provider.family === 'bridge') {
        return h('div', { className: 'dvb-stack' },
          h(BridgeCredential, { provider, status, onChanged }),
          provider.auth.apiKey && h(ApiKeyCredential, { provider, status, onChanged }));
      }
      if (provider.id === 'updream') return h(UpdreamCredential, { status, onChanged });
      return h(JimengCredential, { status, onChanged });
    }

    function authModeOf(provider, status) {
      if (provider.family !== 'bridge' || !provider.auth.apiKey) return 'cookie';
      return status?.config?.[provider.id]?.[`${provider.id}_authMode`] === 'api' ? 'api' : 'cookie';
    }

    function connectionOf(provider, status) {
      if (!status) return false;
      if (provider.family === 'bridge') {
        if (authModeOf(provider, status) === 'api') {
          return status.apiKeys?.some((entry) => entry.platform === provider.id && entry.configured === true) === true;
        }
        return status.cookies?.some((entry) => entry.platform === provider.id && entry.configured === true) === true;
      }
      return status.connected === true;
    }

    function ProviderPanel({ provider, status, error, onChanged }) {
      const connected = connectionOf(provider, status);
      const mode = authModeOf(provider, status);
      return h('div', { className: 'dvb-stack' },
        error && h(Notice, { tone: 'err' }, error),
        h('section', { className: 'dvb-card' },
          h('div', { className: 'dvb-card-head' },
            h('div', { className: 'dvb-card-title-row' },
              h('h3', { className: 'dvb-card-title' }, `${provider.name} · 供应商概览`),
              h('span', { className: `dvb-badge${connected ? ' dvb-badge-ok' : ''}` }, connected ? '已连接' : (status ? '未连接' : '读取中')),
              provider.family === 'bridge' && h('span', { className: 'dvb-badge' }, mode === 'api' ? '当前模式：官方 API Key' : '当前模式：浏览器 Cookie'),
              h('span', { className: 'dvb-badge' }, provider.family === 'bridge' ? 'HTTP 桥接' : '原生适配器')),
            h('p', { className: 'dvb-desc' }, provider.tagline)),
          h('div', { className: 'dvb-body' },
            h('p', { className: 'dvb-desc' }, `凭据类型：${provider.auth.label} · 存储：${provider.auth.storage}。`),
            provider.family === 'bridge' && h('p', { className: 'dvb-desc' }, mode === 'api'
              ? '当前使用官方 API Key：视频提交与任务查询走开放平台接口，可能扣官方平台账户额度；官方 API 模式暂不提供余额查询。'
              : '当前使用浏览器 Cookie：视频提交、任务查询与余额通过 HTTP 直连平台网页端点；可配置端点、请求模板与海螺签名参数，当前没有独立上传调用。'),
            provider.id === 'updream' && h('p', { className: 'dvb-desc' }, '账号操作、模型生成、项目/画布/素材/任务工具通过 updream CLI 执行；删除项目和真实生成会消耗 Updream 积分。'),
            provider.id === 'jimeng' && h('p', { className: 'dvb-desc' }, '使用桌面登录态或手动 Cookie 调用即梦接口；真实生成是否允许消耗积分由 jimeng_allowSpend 控制，默认关闭。'),
            !status && h('p', { className: 'dvb-desc' }, '正在读取状态…'))),
        h(CredentialSection, { provider, status: status ?? {}, onChanged }),
        h(ProviderActions, { provider, onChanged }),
        h(CapabilitySection, { provider }),
        h(ConfigSection, { provider, status }),
        h(ToolsSection, { provider, status }),
        h(StatusSection, { provider, status }));
    }

    function App() {
      const [catalog, setCatalog] = useState([]);
      const [catalogError, setCatalogError] = useState('');
      const [tab, setTab] = useState('dramily');
      const [states, setStates] = useState({});
      const [errors, setErrors] = useState({});
      const refresh = useCallback(async () => {
        const providers = catalog;
        if (providers.length === 0) return;
        const results = await Promise.allSettled(providers.map((provider) => readJson(statusPath(provider))));
        const nextStates = {};
        const nextErrors = {};
        results.forEach((result, index) => {
          const provider = providers[index];
          if (result.status === 'fulfilled') nextStates[provider.id] = result.value;
          else nextErrors[provider.id] = String(result.reason?.message ?? result.reason);
        });
        setStates(nextStates);
        setErrors(nextErrors);
      }, [catalog]);
      useEffect(() => {
        let cancelled = false;
        (async () => {
          try {
            const data = await readJson(`${BASE}/catalog`);
            if (!cancelled) setCatalog(Array.isArray(data?.providers) ? data.providers : []);
          } catch (cause) {
            if (!cancelled) setCatalogError(String(cause?.message ?? cause));
          }
        })();
        return () => { cancelled = true; };
      }, []);
      useEffect(() => { void refresh(); }, [refresh]);
      useEffect(() => {
        if (catalog.length > 0 && !catalog.some((provider) => provider.id === tab)) setTab(catalog[0].id);
      }, [catalog, tab]);
      const provider = catalog.find((item) => item.id === tab);
      return h('div', { className: 'dvb-page' },
        h('style', { 'data-dsh-video-bridge': '' }, css),
        h('div', { className: 'dvb-head' },
          h('div', { className: 'dvb-head-icon', 'aria-hidden': true }, 'VB'),
          h('div', { className: 'dvb-head-copy' },
            h('h2', { className: 'dvb-head-title' }, 'dsh-video-bridge'),
            h('p', { className: 'dvb-head-desc' }, '所有供应商共用同一套页签结构：概览 → 凭据 → 操作 → 能力 → 持久配置 → 模型工具 → 完整状态。'))),
        catalogError && h(Notice, { tone: 'err' }, `读取供应商目录失败：${catalogError}`),
        !catalogError && catalog.length === 0 && h(Notice, { tone: '' }, '正在读取供应商目录…'),
        catalog.length > 0 && h('div', { className: 'dvb-tabs', role: 'tablist' },
          catalog.map((item) => h('button', { key: item.id, type: 'button', role: 'tab', 'aria-selected': tab === item.id, className: `dvb-tab${tab === item.id ? ' dvb-tab-on' : ''}`, onClick: () => setTab(item.id) }, item.name))),
        provider && h(ProviderPanel, { key: provider.id, provider, status: states[provider.id], error: errors[provider.id], onChanged: refresh }));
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
            label: () => 'dsh-video-bridge',
          }, App);
          return () => { try { dispose(); } catch { /* already gone */ } };
        });
      },
      __internals: { App, ProviderPanel, ConfigSection, CredentialSection, CapabilitySection, ToolsSection, buildDraft, serializeDraft, statusPath, authModeOf },
    };
  },
});
