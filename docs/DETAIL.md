# 原生结构与边界

本仓库只有一个 DSH 插件，包名和插件名均为 `@local/dsh-video-bridge`。根 `src/index.js` 负责全部装配；`src/bridge.js`、`src/updream/index.js` 的 `mountUpdream` 和 `src/jimeng/index.js` 的 `mountJimeng` 是内部模块，不导出独立 DSH `apply`，不需要同时安装上游插件。

## 宿主

- 根入口声明 `tools`、`credentials`，依次挂载桥接、Updream、即梦。各模块注册的工具名字互不重叠，不修改模型系统提示词。
- 路由统一位于 `/plugins/dsh-video-bridge/`：桥接使用根路径，另两组使用 `/updream/*` 与 `/jimeng/*`。桥接保持原有探测、余额、生成和状态调用方式。
- 浏览器端是一个模块，只显示一个设置区段「视频与生成」，页签按供应商划分：Dramily、海螺 Hailuo、Vidu、Updream、即梦各占一个页签。账号、验证、同步、常用开关和 Cookie 在对应供应商页签修改；没有移植上游所有画布/模型选择控件。全部域能力仍通过宿主工具暴露，高级配置在 profile 中设置。
- 配置写入通过 DSH `configEditor`。桥接使用短键；Updream 用 `updream_` 前缀，即梦用 `jimeng_` 前缀。无前缀的 Updream/即梦配置、嵌套配置及旧安装标识不生效。

## 凭据与外部动作

| 模块 | 凭据位置 | 外部动作 |
| --- | --- | --- |
| 桥接 | `dsh-video-bridge/cookie-{platform}`，`api-key` 记录 | 携带 Cookie 请求各平台；高级配置可改变端点和模板 |
| Updream | `dsh-video-bridge/updream/*`，独立账号后选活动账号 | Bearer API 或本机 `updream` CLI；CLI 写 `~/.updream/cli.json` |
| 即梦 | `dsh-video-bridge/cookie-jimeng`；回退桌面 SQLite | 请求即梦网页接口并下载资产 |

Updream 保留 CLI 行为：`cliPath` 默认解析 PATH 中的 `updream`，不存在时相关调用会失败；参数由 `spawn` 直接传递，不经过 shell。但若调用带 Key 的 CLI 方法，`--api-key` 会出现在子进程参数中，可能被同机其他进程或日志看到。应保持 Key 私密，不在不可信的本机账户环境运行。

## 安全边界

- 路由的本地判断只基于请求 `remoteAddress` 是否回环，没有额外令牌或自定义 Origin/CSRF 校验；同机进程或恶意网页能否影响这些路由取决于 DSH 宿主中间件。不要将该插件路由暴露到公网。
- Updream 的 API/CLI Key 和即梦手动 Cookie 保存在宿主凭据库，不在 profile 中。工具返回上游错误和原始响应，调用前应意识到这些数据可能进入会话。
- 即梦允许付费默认关闭，但仍可读取桌面登录态；Updream 删除项目等工具是否注册由对应开关控制，开关本身不是逐次确认弹窗。
- 没有在线端到端、真实生成、真实删除或额度测试；仓库测试为离线语法/结构/模拟宿主检查，不代表对上游服务、外部 CLI 或运行时安全性的保证。
