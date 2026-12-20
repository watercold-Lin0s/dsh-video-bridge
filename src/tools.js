/**
 * Model-facing tools. Every call resolves the platform's cookie from the
 * credential vault at execution time, so a cookie replaced in the settings
 * page takes effect without restarting the plugin.
 */
import { readCookie } from './credentials.js';
import { probe, balance, generate, status } from './adapters.js';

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

async function cookieFor(settings, platform) {
  const entry = await readCookie(settings.credentials, platform);
  if (entry === undefined) {
    throw new Error(
      `${platform} 还没有配置登录 cookie。请打开 DSH 设置 → 视频桥接，粘贴浏览器里的 Cookie。`,
    );
  }
  return entry.cookie;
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
      '验证某个平台的登录 cookie 是否仍然有效。返回是否成功以及探测到的账户/余额信息。'
      + '在调用生成工具前，如果不确定 cookie 是否过期，先用它检查。',
    parameters: {
      type: 'object', additionalProperties: false, required: ['platform'],
      properties: { platform: platformParam('目标平台：dramily、hailuo 或 vidu。') },
    },
    output: OUTPUT,
    async execute(args) {
      const cookie = await cookieFor(settings, args.platform);
      return probe(args.platform, cookie, settings.config);
    },
  });

  add({
    name: 'video_bridge_balance',
    description:
      '查询某平台的账户积分/余额。只有平台暴露了余额端点时才可用；未配置的平台会返回明确提示，不会猜测。',
    parameters: {
      type: 'object', additionalProperties: false, required: ['platform'],
      properties: { platform: platformParam('目标平台：dramily、hailuo 或 vidu。') },
    },
    output: OUTPUT,
    async execute(args) {
      const cookie = await cookieFor(settings, args.platform);
      return balance(args.platform, cookie, settings.config);
    },
  });

  add({
    name: 'video_bridge_generate',
    description:
      '通过已登录的浏览器会话，在指定平台提交一个视频生成任务。'
      + '这是私有接口，端点必须在插件设置页配置好；未配置时不会盲目试探。'
      + '返回上游原始响应，通常包含任务 id，可用 video_bridge_status 轮询。',
    parameters: {
      type: 'object', additionalProperties: false, required: ['platform', 'prompt'],
      properties: {
        platform: platformParam('目标平台：dramily、hailuo 或 vidu。'),
        prompt: { type: 'string', description: '视频内容描述。' },
        image: { type: 'string', description: '图生视频的首帧图片 URL；不传则文生视频。' },
        duration: { type: 'number', description: '时长（秒），由平台决定合法值。' },
        ratio: { type: 'string', description: '画面比例，例如 16:9、9:16。' },
        model: { type: 'string', description: '模型标识，由平台决定。' },
      },
    },
    output: OUTPUT,
    async execute(args) {
      const cookie = await cookieFor(settings, args.platform);
      return generate(args.platform, cookie, settings.config, args);
    },
  });

  add({
    name: 'video_bridge_status',
    description: '用任务 id 查询某平台的生成任务状态与结果地址。',
    parameters: {
      type: 'object', additionalProperties: false, required: ['platform', 'task_id'],
      properties: {
        platform: platformParam('目标平台：dramily、hailuo 或 vidu。'),
        task_id: { type: 'string', description: '提交时返回的任务 id。' },
      },
    },
    output: OUTPUT,
    async execute(args) {
      const cookie = await cookieFor(settings, args.platform);
      return status(args.platform, cookie, settings.config, args.task_id);
    },
  });

  return () => { for (const dispose of disposers) try { dispose(); } catch { /* gone */ } };
}
