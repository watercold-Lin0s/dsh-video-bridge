# 原生结构与边界

本仓库只有一个 DSH 插件，对外显示名为「视频生成」，Cordis 插件名和包名基名为 `dsh-video-bridge`（本地安装包名 `@local/dsh-video-bridge`）。根 `src/index.js` 负责全部装配；`src/bridge.js`、`src/updream/index.js` 的 `mountUpdream` 和 `src/jimeng/index.js` 的 `mountJimeng` 是内部模块，不导出独立 DSH `apply`，不需要同时安装上游插件。

## 宿主

- 根入口声明 `tools`、`credentials`，依次挂载桥接、Updream、即梦。各模块注册的工具名字互不重叠，不修改模型系统提示词。
- 路由统一位于 `/plugins/dsh-video-bridge/`：桥接使用根路径，另两组使用 `/updream/*` 与 `/jimeng/*`。桥接保持原有探测、余额、生成和状态调用方式。
- 浏览器端是一个模块，只显示一个设置区段「视频生成」（区段 id 仍为 `dsh-video-bridge`）。Dramily、海螺 Hailuo、Vidu、Updream、即梦各占一个页签，但所有页签都由根入口随 `/catalog` 提供的同一份 `src/catalog.js` 生成，没有供应商专用设置组件。每个页签依次展示概览、凭据、操作按钮、能力矩阵、通用配置表单、工具列表和原始状态。没有移植上游的画布编辑器或模型选择弹窗；生成、画布、项目等操作仍通过宿主工具完成，设置页展示工具契约和开关。`showCreditsBadge` 只有持久化开关，没有徽标渲染。
- 通用配置表单覆盖该供应商运行时的全部配置字段，由目录声明类型（text、url、textarea、checkbox、number、select、list）、范围、分组与选项。桥接与 Updream/Jimeng 的 `/config` 路由仍负责校验和重新组装前缀；浏览器不直接修改 profile。桥接和无原生模块的 Updream/Jimeng 配置保存都会触发插件重载，所以响应里的 `applied: true` 只表示已交给 `configEditor`，刷新后的状态才是生效证据。
- 配置写入通过 DSH `configEditor`。桥接使用短键；Updream 用 `updream_` 前缀，即梦用 `jimeng_` 前缀。Updream 兼容合并前的无前缀旧键，前缀键优先；即梦仍只读取前缀键。嵌套配置及旧安装标识不生效。

## 凭据与外部动作

| 模块 | 凭据位置 | 外部动作 |
| --- | --- | --- |
| 桥接 | `dsh-video-bridge/cookie-{platform}`，`api-key` 记录 | 通过独立浏览器登录窗口获取 Cookie，或携带 Cookie 请求各平台；高级配置可改变端点和模板 |
| Updream | `dsh-video-bridge/updream/*`，独立账号后选活动账号 | Bearer API 或本机 `updream` CLI；CLI 写 `~/.updream/cli.json` |
| 即梦 | `dsh-video-bridge/cookie-jimeng`；回退桌面 SQLite | 请求即梦网页接口并下载资产 |

Updream 保留 CLI 行为：`cliPath` 默认解析 PATH 中的 `updream`，不存在时相关调用会失败；参数由 `spawn` 直接传递，不经过 shell。但若调用带 Key 的 CLI 方法，`--api-key` 会出现在子进程参数中，可能被同机其他进程或日志看到。应保持 Key 私密，不在不可信的本机账户环境运行。

## 安全边界

- 路由的本地判断只基于请求 `remoteAddress` 是否回环，没有额外令牌或自定义 Origin/CSRF 校验；同机进程或恶意网页能否影响这些路由取决于 DSH 宿主中间件。不要将该插件路由暴露到公网。
- Updream 的 API/CLI Key 和即梦手动 Cookie 保存在宿主凭据库，不在 profile 中。工具返回上游错误和原始响应，调用前应意识到这些数据可能进入会话。
- 即梦允许付费默认关闭，但仍可读取桌面登录态；Updream 删除项目等工具是否注册由对应开关控制，开关本身不是逐次确认弹窗。设置页会按真实接口显示这些开关，并明确标注它会扩大到哪些操作。
- 设置页的操作按钮只在你点击时调用对应接口：验证会带已保存凭据访问上游；余额/模型/项目是读取；CLI 同步会写入 `~/.updream/cli.json`。状态区会展开原始响应，其中可能含账号名、余额、项目或上游错误，不应在共享屏幕时随意展示。
- 没有在线端到端、真实生成、真实删除或额度测试；仓库测试为离线语法/结构/模拟宿主检查，不代表对上游服务、外部 CLI 或运行时安全性的保证。
