# 即梦：原生集成说明

即梦能力内置于本插件，由根宿主入口直接注册 `jimeng_*` 工具和 `/plugins/dsh-video-bridge/jimeng/*` 路由。不再存在独立的即梦插件入口、`jimeng-seedance` 路由或嵌套 `config.jimeng`。行为参照 `MokoKing666/dsh-jimeng` commit `5860d43453bce57e76fe734fcb568bdb7338851c`（MIT），原生重构后并非逐字节副本。

## 凭据来源

1. 在「dsh-video-bridge → 即梦」通过浏览器登录窗口获取的 Cookie（或备用手动粘贴的 Cookie），存入 DSH 凭据库 `dsh-video-bridge/cookie-jimeng`。
2. 未保存凭据库 Cookie 时，从本机即梦桌面客户端的 Cookie SQLite 数据库读取与 `jianying.com` 相关的登录 Cookie。可用 `jimeng_cookieDbPath` 指定另一个本机数据库位置。

删除凭据库 Cookie 不会删除桌面客户端文件，只回退到桌面登录态。`jimeng_status` 和 `jimeng_models` 是读取工具；`jimeng_image` / `jimeng_video` 默认拒绝可能扣积分的提交，`dryRun: true` 可用于规划。

## 配置（profile 平铺键）

| 键 | 默认 | 原生归一化 |
| --- | --- | --- |
| `jimeng_cookieDbPath` | 空 | 自动探测；手填非空路径去首尾空格 |
| `jimeng_downloadDir` | `jimeng-output` | 去空格；为空回默认 |
| `jimeng_pollIntervalMs` | 5000 | 仅接受 1000–60000 |
| `jimeng_pollTimeoutMs` | 450000 | 仅接受 120000–450000 |
| `jimeng_minCreditsToKeep` | 0 | 有限数且 0–1000000000 |
| `jimeng_allowSpend` | `false` | 仅布尔 `true` 允许付费提交 |

Cookie 不再接受 profile 明文配置；请使用设置页或宿主凭据库。异常或越界值回退默认，不中断插件加载。旧的无前缀和嵌套字段不读取，也不迁移。

## 仍保留的风险边界

- 允许付费时提交、轮询都会真实访问即梦网页端非官方接口，可能消耗积分、被限流或导致重新登录。
- 下载 URL 来自任务结果，宿主直接请求并跟随重定向，没有内网/回环地址或响应真实类型过滤，下载会读入内存。`downloadDir` 不在沙箱内，配置绝对路径或使用 `..` 时不要指向敏感目录。
- 自动读取数据库、浏览器登录/手填 Cookie、临时浏览器配置和下载的模型产物都应视为敏感数据。此文档不构成安全性或额度保证。
