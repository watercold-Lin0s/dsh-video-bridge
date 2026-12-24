# 视频桥接（dsh-video-bridge）

用本机登录态把 Dramily、海螺（Hailuo）、Vidu、Updream 与即梦 AI 接入 DeepSeek Harness。视频桥接复用浏览器 Cookie；Updream 使用自身 API Key；即梦复用已登录的桌面客户端。

## 功能

- 在「设置 → 视频桥接」为每个平台粘贴登录 Cookie，保存在本机凭据库。
- 模型获得四个工具：`video_bridge_probe`（验证登录态）、`video_bridge_balance`（查余额）、`video_bridge_generate`（提交生成）、`video_bridge_status`（查任务状态）。
- Cookie 在执行时从凭据库读取，设置页替换后立即生效，无需重启。

## 三个平台的实测接口（静态逆向自前端 JS）

| 平台 | API Base | 登录态 | 余额 | 提交生成 | 状态查询 |
|---|---|---|---|---|---|
| Dramily | `https://dramily.com` | better-auth session cookie | `/api/account/credit-balance` | 需抓包 | 需抓包 |
| 海螺 | `https://hailuoai.video` | cookie `_token` → `token` header + `yy` 签名 | `/v1/api/billing/credit` | `/v2/api/multimodal/generate/video` | `/api/feed/detail?id=` |
| Vidu | `https://service.vidu.cn` | httpOnly cookie（自动携带） | `/credit/v1/credits/me` | `/vidu/v1/tasks` | `/vidu/v1/tasks/{id}` |

- **海螺**的请求拦截器会自动复刻签名：`yy = md5(encodeURIComponent(path?query) + "_" + bodyStr + md5(unix) + "ooui")`，并携带公共参数与 `token` 头。Cookie 里必须包含 `_token`、`UNIQUE_USER_ID`、`USER_HARD_WARE_INFO`（后两者用于 uuid/device_id，缺失时留空）。
- **Vidu** 的 Web API 走 `service.vidu.cn`，不是官方 `api.vidu.cn`；请求带 `X-Platform: web` 等头。
- **Dramily** 的登录 chunk 未出现在公开页面，生成端点需在浏览器 Network 面板抓包后填入高级配置。

## 使用

1. 在浏览器登录目标平台。
2. 按 F12 → Network，刷新页面，点任意请求，从请求头复制完整的 `Cookie` 值。
3. 打开 DSH「设置 → 视频桥接」，粘贴到对应平台卡片，点「保存并验证」。
4. 让模型调用 `video_bridge_*` 工具即可。

## 高级配置（JSON）

设置页底部可编辑各平台端点与请求体模板，结构：

```json
{
  "dramily": { "generatePath": "/api/...", "bodyTemplate": "{}" },
  "hailuo": { "hailuo_lang": "zh-Hans", "hailuo_appId": "3001" },
  "vidu": { "generatePath": "/vidu/v1/tasks" }
}
```

`bodyTemplate` 是与公共参数合并的请求体模板：海螺映射到 `parameter.desc/modelID`，Vidu 映射到 `input.prompts[0].content/settings.model_version`。

## 限制

- 私有接口不是公开 API，路径随网站更新可能变化；工具在端点未配置或返回错误时会明确报错，不会盲目试探。
- Cookie 等同于登录态，请妥善保管；平台可能检测自动化请求并限制。
- 海外 Vidu 站点需要 AWS WAF challenge token，本插件未实现；请在国内站点使用。
- 本插件只调用用户自己配置的端点，不上传 Cookie 到任何第三方。

## 已融合 Updream（v0.2.0）

`dsh-connect-updream` v0.3.2 已完整并入本插件，原 Updream 插件已在 profile 中禁用。

- 「设置 → Updream」保留账号池、模型开关、能力开关、诊断、项目与画布全部配置，且原配置值原样迁移。
- 「设置 → 视频桥接」保留三平台 Cookie 与端点配置，UI 参考 WorkBuddy 插件重做：品牌方块标题、绿点状态徽章、卡片化分区、胶囊页签与主题令牌配色（明暗双主题自适应）。
- 输入框右侧的 Updream 积分读数、13 个 `updream_*` 工具与 4 个 `video_bridge_*` 工具同时可用。
- 宿主端 `src/index.js` 同时调用 `applyBridge` 与 `applyUpdream`；浏览器端 `src/client.js` 由 `src/client-video-bridge.js` 与 `src/client-updream.js` 拼接而成，各自注册独立的 `settings.section`。
- 详见 `docs/UP-DREAM-DETAIL.md` 与 `docs/UP-DREAM-UI-REDESIGN.md`。

## 已融合即梦 AI（v0.3.0）

上游 [`MokoKing666/dsh-jimeng`](https://github.com/MokoKing666/dsh-jimeng) 的精确 commit [`5860d43453bce57e76fe734fcb568bdb7338851c`](https://github.com/MokoKing666/dsh-jimeng/commit/5860d43453bce57e76fe734fcb568bdb7338851c)（MIT，© MokoKing666）已并入 `src/jimeng/`。

- 新增 4 个工具：`jimeng_models`、`jimeng_status`、`jimeng_image`、`jimeng_video`；模型列表实时读取，图像/视频生成会真实消耗即梦账号积分。
- 配置统一放在 `config.jimeng`，与视频桥接和 Updream 的通用字段隔离；默认 `allowSpend: false`，需要用户显式开启付费生成。先看余额、用 `dryRun: true` 规划请求，再提交。
- 轮询超时适配 DSH 约 600 秒的工具上限，下载目录限制在工作区内，下载有协议/内网字面地址过滤、重定向次数与大小限制。完整说明、限制和配置示例见 `docs/JIMENG.md`。
- 许可证归档在 `LICENSES/dsh-jimeng-MIT.txt`。本地已安装的旧版插件不会因修改本仓库源码而自动更新；需要重新打包并在官方界面安装后才会生效。
