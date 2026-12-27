/**
 * Model-facing tools. Every call resolves the platform's cookie from the
 * credential vault at execution time, so a cookie replaced in the settings
 * page takes effect without restarting the plugin.
 */
import { readCookie, readApiKey } from './credentials.js';
import { probe, balance, generate, status, authModeFor } from './adapters.js';

const PLATFORM_ENUM = ['dramily', 'hailuo', 'vidu'];

/** Every tool returns structured JSON; the host renders it as text. */
const OUTPUT = {
  schema: { type: 'object', additionalProperties: true },
  render(_args, value) {
    return [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value, null, 2) }];
  },
};

function platformParam(description) {
  return { type: 'string', enum: PLATFORM_ENUM, description };
}

async function credentialFor(settings, platform) {
  const mode = authModeFor(platform, settings.config);
  if (mode === 'api') {
    const entry = await readApiKey(settings.credentials, platform);
    if (entry === undefined) {
      throw new Error(`${platform} 当前为官方 API 模式，但还没有配置 API Key。请打开 DSH 设置 → dsh-video-bridge → ${platform} 保存官方 API Key。`);
    }
    return { credential: entry.apiKey, mode };
  }
  const entry = await readCookie(settings.credentials, platform);
  if (entry === undefined) {
    throw new Error(
      `${platform} 还没有配置浏览器 Cookie。请打开 DSH 设置 → dsh-video-bridge，粘贴浏览器里的 Cookie，或切换为已配置 API Key 的官方 API 模式。`,
    );
  }
  return { credential: entry.cookie, mode };
}

/**
 * Register every tool on the host.
 * @param ctx - plugin context (needs `ctx.tools`).
 * @param settings - live settings bundle with config + credentials.
 * @returns disposer.
 */
export function registerTools(ctx, settings) {
  const disposers = [];
  const add = (definition) => disposers.push(ctx.tools.register(definition));

  add({
    name: 'video_bridge_probe',
    description:
      '验证某个平台当前所选认证方式是否已配置且可用。Cookie 模式调用网页会话/余额端点；官方 API 模式只做本地 API Key 检查，不发网络请求。'
      + '返回结果包含 mode。调用生成工具前可先用它检查。',
    parameters: {
      type: 'object', additionalProperties: false, required: ['platform'],
      properties: { platform: platformParam('目标平台：dramily、hailuo 或 vidu。') },
    },
    output: OUTPUT,
    async execute(args) {
      const { credential } = await credentialFor(settings, args.platform);
      return probe(args.platform, credential, settings.config);
    },
  });

  add({
    name: 'video_bridge_balance',
    description:
      '查询某平台当前认证方式的账户积分/余额。只有网页 Cookie 模式且平台暴露余额端点时可用；官方 API 模式会返回明确的不支持提示，不会猜测。',
    parameters: {
      type: 'object', additionalProperties: false, required: ['platform'],
      properties: { platform: platformParam('目标平台：dramily、hailuo 或 vidu。') },
    },
    output: OUTPUT,
    async execute(args) {
      const { credential } = await credentialFor(settings, args.platform);
      return balance(args.platform, credential, settings.config);
    },
  });

  add({
    name: 'video_bridge_generate',
    description:
      '按当前认证方式在指定平台提交一个视频生成任务：Cookie 模式使用配置好的网页端点（未配置时拒绝）；'
      + '官方 API 模式（仅海螺、Vidu）向官方视频生成端点提交并可能扣费。返回上游原始响应，通常包含任务 id，可用 video_bridge_status 查询。',
    parameters: {
      type: 'object', additionalProperties: false, required: ['platform', 'prompt'],
      properties: {
        platform: platformParam('目标平台：dramily、hailuo 或 vidu。'),
        prompt: { type: 'string', description: '视频内容描述。' },
        image: { type: 'string', description: '图生视频的首帧图片 URL；不传则文生视频。' },
        duration: { type: 'number', description: '时长（秒），由平台决定合法值。' },
        ratio: { type: 'string', description: '画面比例，例如 16:9、9:16。官方 API：文生视频会使用，图生视频由图片决定。' },
        model: { type: 'string', description: '模型标识，由平台决定。' },
        resolution: { type: 'string', description: '官方 API 分辨率，例如 2K、720p；默认取插件配置。' },
        audio: { type: 'boolean', description: '官方 API 是否生成音频；不传由平台默认。' },
      },
    },
    output: OUTPUT,
    async execute(args) {
      const { credential } = await credentialFor(settings, args.platform);
      return generate(args.platform, credential, settings.config, args);
    },
  });

  add({
    name: 'video_bridge_status',
    description: '用任务 id 按当前认证方式查询某平台的生成任务状态与结果地址。Cookie 模式查网页端点；官方 API 模式查对应开放平台的视频任务。',
    parameters: {
      type: 'object', additionalProperties: false, required: ['platform', 'task_id'],
      properties: {
        platform: platformParam('目标平台：dramily、hailuo 或 vidu。'),
        task_id: { type: 'string', description: '提交时返回的任务 id。' },
      },
    },
    output: OUTPUT,
    async execute(args) {
      const { credential } = await credentialFor(settings, args.platform);
      return status(args.platform, credential, settings.config, args.task_id);
    },
  });

  return () => { for (const dispose of disposers) try { dispose(); } catch { /* gone */ } };
}
