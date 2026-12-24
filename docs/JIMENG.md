# 即梦 AI（Jimeng）集成

本仓库把 [`MokoKing666/dsh-jimeng`](https://github.com/MokoKing666/dsh-jimeng) 的即梦图像/视频工具并入同一个 `@local/dsh-video-bridge` 宿主插件。来源基线为 commit [`5860d43453bce57e76fe734fcb568bdb7338851c`](https://github.com/MokoKing666/dsh-jimeng/commit/5860d43453bce57e76fe734fcb568bdb7338851c)，上游作者 MokoKing666，MIT 许可；许可全文见 `LICENSES/dsh-jimeng-MIT.txt`。

## 工具

| 工具 | 作用 | 是否消耗即梦积分 |
| --- | --- | --- |
| `jimeng_models` | 从账号实时读取可用生图/生视频模型 | 否 |
| `jimeng_status` | 检查桌面端登录态与余额 | 否 |
| `jimeng_image` | 文生图，可选择保存到工作区 | 默认请求会；`dryRun: true` 不会提交 |
| `jimeng_video` | 文生视频，可选择保存到工作区 | 默认请求会；`dryRun: true` 不会提交 |

模型、比例、时长以工具实时返回为准。当前只支持文生图和文生视频，不含图生视频、首尾帧或一个人物/产品参考图的编辑能力。任务会真实提交到即梦非官方网页端接口，账号可能被平台限流或要求重新登录。

## 与上游的适配

- **独立配置命名空间**：全部 Jimeng 选项放在 `dsh-video-bridge` 的 `config.jimeng` 下，不再以独立插件 id `jimeng-seedance` 安装。它不会读取或覆盖同级的 Updream `pollIntervalMs: 300000` 等设置。
- **付费默认关闭**：上游默认 `allowSpend: true`，本融合包把默认值改为 `false`。查询工具及 `dryRun` 的请求规划可用；真正提交前必须在配置里显式改为 `true`。
- **超时适配宿主上限**：宿主每次工具调用约 600 秒会结束。上游默认 900 秒轮询再派生 1020 秒的工具预算，宿主会先杀掉调用。这里把 `pollTimeoutMs` 规范到 10–450 秒，实际工具超时为 `max(pollTimeoutMs, 120000) + 120000 ≤ 570000` 毫秒。
- **下载约束**：`downloadDir` 必须是会话工作区内、不能等于工作区根目录本身的相对子目录；拒绝绝对路径和 `..` 逃逸。资源地址只允许 http(s)，拒绝带 userinfo 的 URL、本机/内网字面 IP 和内部主机名；最多跟随 3 次重定向，单个文件流式读取上限 256 MiB。远端响应文件名中的任务 ID 会过滤为安全字符，扩展名只允许 `.png` / `.mp4`。
- **安全校验的边界**：URL 检查在请求前执行，但没有把 DNS 解析结果固定为 fetch 实际连接的地址，因此不是防 DNS rebinding 的完整网络沙箱；配置中的 `cookieDbPath` 仍可由用户指向任意可读的 SQLite 数据库。下载前不验证媒体内容真实类型。
- **提示词补充透明可见**：`apply` 会向宿主 `systemPrompt` 追加一段 `name: 'tool:jimeng'` 成本提醒，建议先看模型/余额并用 `dryRun`。除这段成本提示外不包含权限提升或隐藏指令。

## 配置示例

以下只示意 profile 的 `config.jimeng` 部分，不应直接覆盖已有行：

```yaml
jimeng:
  cookieDbPath: ''          # 留空自动查找即梦桌面端 Cookies；也可填绝对路径
  cookieHeader: ''          # 手填 Cookie 会优先使用，且会留在 profile 明文里
  downloadDir: jimeng-output
  pollIntervalMs: 5000      # 1–60 秒
  pollTimeoutMs: 450000     # 10–450 秒；超过 450000 回落到默认
  minCreditsToKeep: 50      # 余额小于等于该值时不提交
  allowSpend: true          # 仅在核实无误后显式开启
```

优先使用桌面端 Cookies 数据库，避免把 `cookieHeader` 写进可同步/共享的 profile。已有即梦客户端登录态是敏感凭据；本插件只把它们发给 `https://jimeng.jianying.com`，不会把 Cookie 值作为工具结果返回。

## 运行要求与核验

- 需要 Node.js ≥ 22.5 才能使用内置 `node:sqlite` 读取桌面端数据库（DSH 自带 Node 24 满足）。
- 本次融合只做离线静态与单元检查，没有启动即梦客户端、没有调用真实生成接口、没有扣积分。不会自动安装或替换 profile 中已经安装的旧版产物。
- 相关上游风险与适配说明：读取桌面端数据库时若客户端正占用文件会报错；`jimeng_image` / `jimeng_video` 在 `dryRun` 前仍会读取登录态并获取实时模型列表（免费、联网），只有非 `dryRun` 提交前才调用积分守卫。
