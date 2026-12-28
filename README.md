# 视频生成 `@local/dsh-video-bridge`

一个原生 DSH 插件，把五类生成服务接入同一套工具、设置页和凭据库：

- **Dramily**：弹窗浏览器登录获取 Cookie → `video_bridge_*` 工具。
- **海螺、Vidu**：在浏览器登录 Cookie 与官方 API Key 两种独立认证方式中选择一种 → `video_bridge_*` 工具。
- **Updream**：账号 API Key → `updream_*` 工具。
- **即梦**：弹窗浏览器登录获取 Cookie，或本机桌面客户端登录态 → `jimeng_*` 工具。

插件对外显示名统一为「视频生成」；Cordis 插件名和包名基名为 `dsh-video-bridge`（本地安装包名 `@local/dsh-video-bridge`），路由、凭据命名空间和设置区段 id 均不变。宿主入口是 `src/index.js`，浏览器入口是唯一一个 `src/client.js` 模块。Updream 和即梦是同一插件内的原生模块，不再有独立的 `dsh-connect-updream`、`dsh-jimeng-seedance` 入口、嵌套 `apply`、拼接客户端或旧浏览器导出。旧模块名和旧路由不再读取；合并前留在本行里的 Updream 裸配置键仍兼容读取，旧账号记录会自动迁移。

设置页按**供应商**划分页签：Dramily、海螺 Hailuo、Vidu、Updream、即梦各自一个页签，但全部由同一份供应商目录（`src/catalog.js`）生成。每个页签都按相同顺序展示：概览、凭据、可用操作、能力矩阵、配置、工具和完整原始状态；不支持的能力统一标为“不支持”，不再有“三家只有一张 Cookie 卡、两家是独立后台”两套界面。

页签里的验证、余额、模型目录、项目列表、CLI 同步、配置表单和工具开关都调用各供应商的真实接口/执行路径；返回结果显示为可展开的原始 JSON。这里写的是配置和调用入口，不会在打开设置页时自动生成、扣积分或删除项目。

海螺和 Vidu 的配置页提供“认证方式”。保存 Cookie 或 API Key 都只写入凭据库并做一次免费检查，**不会自动切换模式**；必须显式选择 `api` 才会使用官方 API。官方 API 的验证只检查本地 Key 是否已填写，不发探测请求；余额在开放平台控制台查看，插件明确返回“不支持”，不会猜测余额端点。生成与查询任务分别走海螺 `/v2/video_generation`、`/v2/query/video_generation/{id}` 和 Vidu `/ent/v2/text2video|img2video`、`/ent/v2/tasks/{id}/creations`。API 请求只携带对应 `Authorization`，不发送网页 Cookie、不跟随重定向；Cookie 模式仍走原网页接口。

## 浏览器登录

Dramily、海螺、Vidu、即梦的凭据区都提供“打开浏览器登录窗口”。插件会启动本机已安装的 Chromium 内核浏览器（Microsoft Edge、Google Chrome、Chromium 或 Brave，可用环境变量 `DSH_VIDEO_BRIDGE_BROWSER` 指定可执行文件），使用独立的临时浏览器配置打开平台登录页。Vidu 的登录窗口固定打开创作平台登录页 `https://www.vidu.cn/login`；`vidu_base`（默认 `https://service.vidu.cn`）只是 API 后端地址，不会替代登录页。用户在窗口内完成登录后回到设置页点击“我已完成登录”；插件只读取该平台允许的域名下的 Cookie，先做一次上游验证，验证通过后才写入 DSH 凭据库。Cookie 原值不会返回给设置页或打印到日志。

登录窗口使用临时配置，不读取用户日常浏览器的配置、密码或 Cookie，也不会把密码交给插件。成功后窗口自动关闭，取消或关闭设置页对应凭据区会清理临时配置。浏览器登录不可用时仍保留手动粘贴 Cookie 的备用入口；即梦也继续支持本机桌面客户端登录态。

## 权限与凭据

- 宿主只声明 `tools`、`credentials`。所有工具和 HTTP 路由由根 `apply` 统一注册。
- Updream API Key、即梦 Cookie、浏览器登录所得 Cookie 和官方 API Key 写入 DSH `credentials`。命名空间分别是 `dsh-video-bridge/updream/*`、`dsh-video-bridge/cookie-jimeng`、`dsh-video-bridge/cookie-<platform>` 和 `dsh-video-bridge/api-key-<platform>`；凭据值不进入 profile 或浏览器响应。删除一种凭据不会删除另一种。合并前存放在 `dsh-connect-updream/*` 的 Updream 账号会在首次读取时自动迁移到新命名空间并移出旧命名空间；id 冲突时生成新 id，不覆盖当前账号。
- 即梦优先使用凭据库 Cookie；没有时回退读取桌面客户端 SQLite，删除凭据库 Cookie 也回到桌面登录态。即梦默认 `jimeng_allowSpend=false`，只有显式改为 `true` 才允许提交可能扣积分的请求。
- Updream 的 API 与 CLI 能力仍在内部模块 `src/updream/` 中；部分 CLI 命令会把 Key 放进子进程参数，这是需要了解的本地暴露面。参见 [DETAIL](docs/DETAIL.md)。
- 即梦保留上游的下载、轮询和网络行为，配置范围及剩余限制见 [JIMENG](docs/JIMENG.md)。保存 Cookie 或打开自动付费前请先阅读。

## 配置

桥接自身的 `base`、路径、海螺和 Vidu 的 `authMode`、`apiBase`、`apiModel`、`apiResolution` 等仍用原来的短键。两个新接入域使用带前缀的平铺键，避免同名配置互相影响：

- Updream：`updream_baseURL`、`updream_teamId`、`updream_cliPath`、`updream_taskTimeoutMs`、`updream_allowImageTools` 等。
- 即梦：`jimeng_cookieDbPath`、`jimeng_downloadDir`、`jimeng_pollTimeoutMs`、`jimeng_allowSpend` 等。

Updream 同时兼容合并前不带前缀的旧键（例如 `allowImageTools`）；两种写法同时存在时以 `updream_` 前缀为准，设置页保存的也始终是前缀键。即梦只读取 `jimeng_` 前缀键，避免共享配置行里的同名字段意外打开付费提交。

每个页签的“配置”区列出该供应商运行时会读取的全部字段，包括桥接的端点、上传策略路径、请求体模板，海螺的客户端签名参数，Updream 的 CLI 路径、工具开关、轮询和模型白名单，以及即梦的数据库路径、下载目录、轮询与积分护栏。字段按组展示，读取真实状态回填；保存通过宿主 `configEditor` 写入 profile 并重载插件。需要重启后才能生效的字段会在保存后由新状态确认，不能把“已提交”当成字段已立即生效。`updream_showCreditsBadge` 可以保存，但当前没有对应徽标界面。

设置页的凭据区和工具区会改变真实行为：添加 Cookie/API Key、通过浏览器登录保存 Cookie 会写入凭据库；打开 Updream 工具开关或即梦“允许真实提交”会扩大工具可执行的操作；桥接的端点与模板会直接决定请求发往哪里、带什么内容。修改源码或仓库不会自动替换当前实例已经加载的代码。

## 工具

| 域 | 工具 |
| --- | --- |
| 桥接 | `video_bridge_probe`、`video_bridge_balance`、`video_bridge_generate`、`video_bridge_status` |
| Updream | `updream_projects`、`updream_generate_image`、`updream_generate_video`、`updream_generate_text`、`updream_canvas`、`updream_node_create`、`updream_node_update`、`updream_node_connect`、`updream_node_disconnect`、`updream_node_delete`、`updream_task`、`updream_asset_upload`、`updream_project_delete` |
| 即梦 | `jimeng_models`、`jimeng_status`、`jimeng_image`、`jimeng_video` |

工具按各自能力开关注册；生成、删除、上传和自动付费都可能产生真实后果。

## 来源与许可

- Updream 行为参照 `watercold-Lin0s/dsh-connect-updream` 的 `ec9014047b5b1f741f625bc5284b2d0802120a7e`，MIT。
- 即梦行为参照 `MokoKing666/dsh-jimeng` 的 `5860d43453bce57e76fe734fcb568bdb7338851c`，MIT，许可见 `LICENSES/dsh-jimeng-MIT.txt`。

这是原生重构，不是上游文件的逐字节副本；不宣称与上游或此前安装版本具有线上兼容性。详见 [DETAIL](docs/DETAIL.md) 和 [JIMENG](docs/JIMENG.md)。
