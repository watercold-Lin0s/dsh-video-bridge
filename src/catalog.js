/**
 * One provider contract for every vendor in this plugin.
 *
 * The host serves this catalog to the settings page, validates config writes
 * against it, and uses it to describe the model-facing tool surface. Adding a
 * provider means adding one entry here, not another settings page.
 */

export const CAPABILITY_LABELS = Object.freeze({
  probe: '验证登录',
  balance: '查询余额',
  models: '模型目录',
  generate: '提交生成',
  status: '查询任务',
  projects: '项目列表',
  assets: '上传素材',
  canvas: '画布/节点',
  image: '图片',
  video: '视频',
  text: '文本',
  cli: 'CLI',
});

function capabilityList(supported) {
  return Object.entries(CAPABILITY_LABELS).map(([id, label]) => ({ id, label, supported: supported.includes(id) }));
}

const BRIDGE_ACTIONS = [
  { id: 'probe', label: '验证登录' },
  { id: 'balance', label: '查询余额' },
];

const BRIDGE_TOOLS = [
  { name: 'video_bridge_probe', description: '验证登录态并返回账号摘要。', gate: '' },
  { name: 'video_bridge_balance', description: '查询积分/余额并返回原始响应。', gate: '' },
  { name: 'video_bridge_generate', description: '按配置的端点与请求模板提交视频任务。', gate: '' },
  { name: 'video_bridge_status', description: '按任务 id 查询生成状态与产物地址。', gate: '' },
];

function bridgeFields(id, defaults, extras = []) {
  const f = (key, label, extra = {}) => ({
    key, configKey: `${id}_${key}`, label, type: 'text',
    placeholder: defaults[key] ?? '', ...extra,
  });
  const authFields = defaults.authMode === undefined ? [] : [
    f('authMode', '当前认证方式（生成与验证使用所选模式）', {
      type: 'select',
      options: [
        { value: 'cookie', label: '浏览器 Cookie（网页登录态）' },
        { value: 'api', label: '官方 API Key（开放平台）' },
      ],
      hint: '两种凭据分别保存，切换不会迁移或覆盖另一种凭据。官方 API 模式不提供余额查询。',
    }),
    f('apiBase', '官方 API 根地址', { type: 'url', hint: '仅官方 API 模式使用；与网页 API 根地址分开。' }),
    f('apiModel', '官方 API 默认模型'),
    f('apiResolution', '官方 API 默认分辨率'),
  ];
  return [
    {
      id: 'connection', title: '连接与验证端点',
      fields: [
        ...authFields,
        f('base', defaults.authMode === undefined ? 'API 根地址' : '网页 API 根地址', { type: 'url' }),
        f('sessionPath', '会话/登录验证路径'),
        f('balancePath', '积分余额路径'),
        f('statsPath', '积分统计路径（可为空）'),
      ],
    },
    {
      id: 'generation', title: '生成、任务与上传',
      fields: [
        f('generatePath', '生成提交路径', { placeholder: defaults.generatePath || '留空表示尚未配置，生成会被拒绝' }),
        f('statusPath', '任务状态路径（支持 {id} 占位；否则追加 ?id=）'),
        f('uploadPath', '上传策略路径', { placeholder: defaults.uploadPath || '当前仅保存配置，桥接适配器尚无上传调用' }),
        {
          key: 'bodyTemplate', configKey: `${id}_bodyTemplate`,
          label: '生成请求体模板（JSON 对象，与工具参数合并）', type: 'textarea', format: 'json',
          placeholder: '{}', hint: '必须是 JSON 对象；留空等价于 {}。各平台的工具参数会覆盖模板中的同名字段。',
        },
      ],
    },
    ...(extras.length ? [{ id: 'client', title: '客户端标识（海螺签名参数）', fields: extras }] : []),
  ];
}

function bridgeProvider(id, name, tagline, defaults, supported, extras = []) {
  const hasApi = defaults.authMode !== undefined;
  return {
    id, name, tagline, family: 'bridge',
    auth: hasApi
      ? {
          kind: 'cookie+api',
          label: '浏览器 Cookie 或官方 API Key',
          storage: 'DSH 凭据库（两种凭据分开保存）',
          modes: [
            { id: 'cookie', label: '浏览器 Cookie', description: '网页登录态，发送到网页 API；可查余额、提交和查询任务。' },
            { id: 'api', label: '官方 API Key', description: '开放平台凭据，发送到官方 API；可提交和查询任务，不支持余额查询。' },
          ],
          apiKey: {
            label: '官方 API Key', storage: 'DSH 凭据库',
            authorization: id === 'hailuo' ? 'Authorization: Bearer <key>' : 'Authorization: Token <key>',
          },
        }
      : { kind: 'cookie', label: '浏览器 Cookie', storage: 'DSH 凭据库' },
    configGroups: bridgeFields(id, defaults, extras),
    capabilities: capabilityList(supported),
    actions: BRIDGE_ACTIONS,
    tools: BRIDGE_TOOLS,
  };
}

const UPDREAM_FIELD = (key, label, type = 'text', extra = {}) => ({
  key, configKey: `updream_${key}`, label, type, ...extra,
});

const UPDREAM_CONFIG_GROUPS = [
  {
    id: 'connection', title: '连接、团队与 CLI',
    fields: [
      UPDREAM_FIELD('baseURL', 'HTTP API 根地址', 'url', { placeholder: 'https://www.updream.cn/api' }),
      UPDREAM_FIELD('teamId', '团队 ID（空表示个人）'),
      UPDREAM_FIELD('defaultProjectId', '默认项目 ID（空表示由工具参数指定）'),
      UPDREAM_FIELD('cliPath', 'updream CLI 可执行文件', 'text', { placeholder: '留空从 PATH 查找 updream', hint: '所有图片、视频、文本、画布、上传、项目和任务工具都通过该 CLI 执行。' }),
    ],
  },
  {
    id: 'tools', title: '工具暴露与消费开关',
    fields: [
      UPDREAM_FIELD('allowImageTools', '暴露图片生成工具（updream_allowImageTools）', 'checkbox'),
      UPDREAM_FIELD('allowVideoTools', '暴露视频生成工具（updream_allowVideoTools）', 'checkbox'),
      UPDREAM_FIELD('allowTextTool', '暴露文本生成工具（updream_allowTextTool）', 'checkbox'),
      UPDREAM_FIELD('allowCanvasTools', '暴露画布、节点、素材与任务工具（updream_allowCanvasTools）', 'checkbox'),
      UPDREAM_FIELD('allowProjectDelete', '允许删除项目（updream_allowProjectDelete）', 'checkbox'),
      UPDREAM_FIELD('showCreditsBadge', '积分徽标开关（updream_showCreditsBadge）', 'checkbox', { hint: '保留的原生配置项；当前版本没有注册对应的输入框徽标渲染。' }),
    ],
  },
  {
    id: 'generation', title: '模型、轮询与超时',
    fields: [
      UPDREAM_FIELD('pollIntervalMs', '轮询间隔', 'select', {
        options: [
          { value: 60000, label: '1 分钟' }, { value: 300000, label: '5 分钟' },
          { value: 600000, label: '10 分钟' }, { value: 1800000, label: '30 分钟' },
          { value: 3600000, label: '60 分钟' },
        ],
      }),
      UPDREAM_FIELD('taskTimeoutMs', '单任务等待上限（毫秒，10000–570000）', 'number', { min: 10000, max: 570000 }),
      UPDREAM_FIELD('imageModels', '图片模型白名单（每行一个；空表示全部）', 'list'),
      UPDREAM_FIELD('videoModels', '视频模型白名单（每行一个；空表示全部）', 'list'),
      UPDREAM_FIELD('textModels', '文本模型白名单（每行一个；空表示全部）', 'list'),
    ],
  },
];

const UPDREAM_TOOLS = [
  ['updream_generate_image', '生成图片（单张，支持参考图）', 'allowImageTools'],
  ['updream_generate_video', '生成视频（支持参考素材）', 'allowVideoTools'],
  ['updream_generate_text', '生成文本', 'allowTextTool'],
  ['updream_canvas', '读取画布快照', 'allowCanvasTools'],
  ['updream_node_create', '创建画布节点', 'allowCanvasTools'],
  ['updream_node_connect', '连接画布节点', 'allowCanvasTools'],
  ['updream_node_update', '更新画布节点', 'allowCanvasTools'],
  ['updream_node_disconnect', '断开节点连接', 'allowCanvasTools'],
  ['updream_node_delete', '删除画布节点', 'allowCanvasTools'],
  ['updream_asset_upload', '上传本地媒体素材', 'allowCanvasTools'],
  ['updream_task', '查询任务进度', 'allowCanvasTools'],
  ['updream_projects', '列出项目', 'allowCanvasTools'],
  ['updream_project_delete', '删除项目（不可撤销）', 'allowProjectDelete'],
].map(([name, description, gate]) => ({ name, description, gate }));

const JIMENG_FIELD = (key, label, type = 'text', extra = {}) => ({
  key, configKey: `jimeng_${key}`, label, type, ...extra,
});

const JIMENG_CONFIG_GROUPS = [
  {
    id: 'connection', title: '登录来源与产物保存',
    fields: [
      JIMENG_FIELD('cookieDbPath', '桌面端 Cookies 数据库路径', 'text', { placeholder: '留空自动检测即梦桌面客户端', hint: '仅当凭据库没有手动 Cookie 时读取。' }),
      JIMENG_FIELD('downloadDir', '产物保存目录', 'text', { placeholder: 'jimeng-output', hint: '相对路径基于会话工作目录；也可填写绝对路径。' }),
    ],
  },
  {
    id: 'generation', title: '生成、轮询与积分护栏',
    fields: [
      JIMENG_FIELD('allowSpend', '允许真实提交并消耗积分（jimeng_allowSpend）', 'checkbox', { hint: '关闭时仍可调用模型目录、状态与 dryRun；真实 jimeng_image / jimeng_video 会被拒绝。' }),
      JIMENG_FIELD('minCreditsToKeep', '保留积分下限（jimeng_minCreditsToKeep）', 'number', { min: 0, max: 1000000000 }),
      JIMENG_FIELD('pollIntervalMs', '任务轮询间隔（毫秒，1000–60000）', 'number', { min: 1000, max: 60000 }),
      JIMENG_FIELD('pollTimeoutMs', '任务轮询超时（毫秒，120000–450000）', 'number', { min: 120000, max: 450000 }),
    ],
  },
];

const JIMENG_TOOLS = [
  { name: 'jimeng_models', description: '读取账号可用的图片/视频模型目录（免费）。', gate: '' },
  { name: 'jimeng_status', description: '读取桌面端登录态、积分与消费开关（免费）。', gate: '' },
  { name: 'jimeng_image', description: '生成图片；真实提交受 allowSpend 和积分下限约束，dryRun 免费。', gate: 'allowSpend' },
  { name: 'jimeng_video', description: '生成视频；真实提交受 allowSpend 和积分下限约束，dryRun 免费。', gate: 'allowSpend' },
];

export const PROVIDERS = Object.freeze([
  bridgeProvider('dramily', 'Dramily', 'dramily.com · 通用视频桥接', {
    base: 'https://dramily.com', balancePath: '/api/account/credit-balance', statsPath: '/api/account/credit-stats',
    sessionPath: '/api/auth/get-session', generatePath: '', statusPath: '', uploadPath: '',
  }, ['probe', 'balance', 'generate', 'status', 'video']),
  bridgeProvider('hailuo', '海螺 Hailuo', 'hailuoai.video · MiniMax', {
    authMode: 'cookie', apiBase: 'https://api.minimax.cn', apiModel: 'MiniMax-H3', apiResolution: '2K',
    base: 'https://hailuoai.video', sessionPath: '/v1/api/user/info', balancePath: '/v1/api/billing/credit',
    statsPath: '', generatePath: '/v2/api/multimodal/generate/video', statusPath: '/api/feed/detail?id={id}',
    uploadPath: '/v1/api/files/request_policy',
  }, ['probe', 'balance', 'generate', 'status', 'video'], [
    { key: 'appId', configKey: 'hailuo_appId', label: 'app_id', type: 'text', placeholder: '3001' },
    { key: 'versionCode', configKey: 'hailuo_versionCode', label: 'version_code', type: 'text', placeholder: '22203' },
    { key: 'bizId', configKey: 'hailuo_bizId', label: 'biz_id', type: 'text', placeholder: '0' },
    { key: 'lang', configKey: 'hailuo_lang', label: 'lang', type: 'text', placeholder: 'zh-Hans' },
    { key: 'uuid', configKey: 'hailuo_uuid', label: 'uuid 回退值', type: 'text', placeholder: '优先读取 cookie 的 UNIQUE_USER_ID' },
    { key: 'deviceId', configKey: 'hailuo_deviceId', label: 'device_id 回退值', type: 'text', placeholder: '优先读取 cookie 的 USER_HARD_WARE_INFO' },
  ]),
  bridgeProvider('vidu', 'Vidu', 'vidu.cn · 生数科技', {
    authMode: 'cookie', apiBase: 'https://api.vidu.cn', apiModel: 'viduq2', apiResolution: '720p',
    base: 'https://service.vidu.cn', balancePath: '/credit/v1/credits/me', sessionPath: '/iam/v1/users/me',
    statsPath: '', generatePath: '/vidu/v1/tasks', statusPath: '/vidu/v1/tasks/{id}', uploadPath: '/tools/v1/files/uploads',
  }, ['probe', 'balance', 'generate', 'status', 'video']),
  {
    id: 'updream', name: 'Updream', tagline: 'updream.cn · CLI 驱动的全链路视频创作', family: 'native',
    auth: { kind: 'accounts', label: 'Updream API Key / 多账号', storage: 'DSH 凭据库 dsh-video-bridge/updream' },
    configGroups: UPDREAM_CONFIG_GROUPS,
    capabilities: capabilityList(['probe', 'balance', 'models', 'generate', 'status', 'projects', 'assets', 'canvas', 'image', 'video', 'text', 'cli']),
    actions: [
      { id: 'probe', label: '验证当前账号' }, { id: 'balance', label: '查询当前积分' },
      { id: 'models', label: '读取模型目录' }, { id: 'projects', label: '读取项目列表' },
      { id: 'cliSync', label: '同步 CLI 登录态' },
    ],
    tools: UPDREAM_TOOLS,
  },
  {
    id: 'jimeng', name: '即梦', tagline: '即梦 Seedance · 桌面登录态生成图片与视频', family: 'native',
    auth: { kind: 'optional-cookie', label: '凭据库 Cookie（可选，优先）或桌面端数据库', storage: 'DSH 凭据库 / 桌面 Cookies SQLite' },
    configGroups: JIMENG_CONFIG_GROUPS,
    capabilities: capabilityList(['probe', 'balance', 'models', 'generate', 'image', 'video']),
    actions: [
      { id: 'probe', label: '检查登录态与积分' }, { id: 'balance', label: '查询余额' }, { id: 'models', label: '读取模型目录' },
    ],
    tools: JIMENG_TOOLS,
  },
]);

export const PROVIDER_IDS = Object.freeze(PROVIDERS.map((provider) => provider.id));
export const BRIDGE_PROVIDER_IDS = Object.freeze(PROVIDERS.filter((provider) => provider.family === 'bridge').map((provider) => provider.id));

export function providerById(id) {
  return PROVIDERS.find((provider) => provider.id === id);
}

/** Flat config fields for one provider, all carrying their persisted key. */
export function fieldsOf(provider) {
  return provider.configGroups.flatMap((group) => group.fields);
}
