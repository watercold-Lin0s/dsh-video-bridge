# 视频桥接 `@local/dsh-video-bridge`

一个原生 DSH 插件，把五类生成服务接入同一套工具、设置页和凭据库：

- **Dramily、海螺、Vidu**：浏览器登录 Cookie → `video_bridge_*` 工具。
- **Updream**：账号 API Key → `updream_*` 工具。
- **即梦**：凭据库里的手动 Cookie，或本机桌面客户端登录态 → `jimeng_*` 工具。

所有对外身份都只有 `@local/dsh-video-bridge`：宿主入口是 `src/index.js`，浏览器入口是唯一一个 `src/client.js` 模块。Updream 和即梦是同一插件内的原生模块，不再有独立的 `dsh-connect-updream`、`dsh-jimeng-seedance` 入口、嵌套 `apply`、拼接客户端或旧配置别名。旧模块名、旧路由、旧配置键和旧浏览器导出均不读取。

设置页按**供应商**划分页签：Dramily、海螺 Hailuo、Vidu、Updream、即梦各自一个独立页签，不再把前三家合在一个“视频桥接”页签里，也不按来源插件分组。

## 权限与凭据

- 宿主只声明 `tools`、`credentials`。所有工具和 HTTP 路由由根 `apply` 统一注册。
- Updream API Key、即梦手动 Cookie 和浏览器 Cookie 写入 DSH `credentials`。命名空间分别是 `dsh-video-bridge/updream/*`、`dsh-video-bridge/cookie-jimeng` 和 `dsh-video-bridge/cookie-<platform>`；凭据值不进入 profile 或浏览器响应。
- 即梦优先使用凭据库 Cookie；没有时回退读取桌面客户端 SQLite，删除手动 Cookie 也回到桌面登录态。即梦默认 `jimeng_allowSpend=false`，只有显式改为 `true` 才允许提交可能扣积分的请求。
- Updream 的 API 与 CLI 能力仍在内部模块 `src/updream/` 中；部分 CLI 命令会把 Key 放进子进程参数，这是需要了解的本地暴露面。参见 [DETAIL](docs/DETAIL.md)。
- 即梦保留上游的下载、轮询和网络行为，配置范围及剩余限制见 [JIMENG](docs/JIMENG.md)。保存 Cookie 或打开自动付费前请先阅读。

## 配置

桥接自身的 `base`、路径等仍用原来的短键。两个新接入域使用带前缀的平铺键，避免同名配置互相影响：

- Updream：`updream_baseURL`、`updream_teamId`、`updream_cliPath`、`updream_taskTimeoutMs`、`updream_allowImageTools` 等。
- 即梦：`jimeng_cookieDbPath`、`jimeng_downloadDir`、`jimeng_pollTimeoutMs`、`jimeng_allowSpend` 等。

设置页可修改常用项、账号、验证开关和即梦 Cookie。其余高级项由 profile 的插件配置管理；修改源码或仓库不会自动替换当前实例正在运行的安装产物。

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
