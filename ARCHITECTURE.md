# FollowMate 架构

## 产品与边界

- FollowMate 是本地优先的外贸客户跟进桌面应用；客户、跟进记录和备份默认只保存在本机。
- Electron 是主运行形态，直接打开 `index.html` 的浏览器降级模式仍是受支持入口。
- 当前不建设远程 CRM 后端；匿名统计是用户显式开启的可选能力，默认关闭且不得包含客户数据。
- `main.js` 是 Electron 入口，`preload.js` 是受限 IPC 边界，`index.html` + `app.js` 是渲染入口。

## 目录职责

- **delivery**：`index.html`、`app.js` 负责界面、事件和展示状态；`preload.js` 只暴露白名单能力。
- **application**：当前跟进流程、导入导出和通知编排分散在 `app.js`、`main.js`；新增用例应先做成不依赖 DOM/Electron 的函数。
- **domain**：`core.js` 保存客户校验、节奏计算、CSV/JSON 转换等纯业务规则。
- **adapter**：`storage.js` 负责原子文件与备份，`scheduler.js` 负责时钟调度，`telemetry.js` 负责可选匿名上报；`main.js` 承接 Electron OS 能力。
- **composition**：`main.js` 创建窗口、数据仓库、托盘和 IPC；浏览器模式由 `app.js` 在启动时选择 `localStorage` 适配器。
- 测试留在 `test/`，发布源审计留在 `scripts/`，生成包只进入忽略的 `release/`。

## 依赖方向

- 允许方向为 `delivery -> application -> domain`；adapter 实现 application/domain 定义的端口，composition 可以依赖并组装所有层。
- `core.js` 不得导入 DOM、Electron、文件系统、网络或计时器；相同规则必须同时服务 Electron 与浏览器模式。
- 渲染进程只能经 `window.followmateAPI` 使用本机能力，不得直接导入 Node 模块或访问客户文件。
- application 不依赖具体的文件路径、对话框或通知实现；这些差异由 adapter/composition 注入。
- 新业务规则放入 `core.js` 的纯函数；新 OS/存储/上报代码分别落入对应 adapter 文件，界面代码才进入 `app.js`。

## 禁止事项

- 不得把客户、联系方式、备注或跟进日志发送到匿名指标服务，也不得默认开启统计。
- 不得关闭 `contextIsolation`、启用渲染端 Node 集成、扩大 preload 通道或绕过导入校验。
- 不得把 Electron 专用行为写进领域规则，也不得破坏浏览器降级模式和本地数据兼容。
- 不得把构建成功表述为已签名或可公开分发；签名证书、公证、发布和凭据使用均需 Human 确认。

## 当前迁移热点

2026-07-29 首批已抽 `customer-data.js` 与 `daily-tick.js`：Electron main 成为系统通知
唯一所有者，renderer 只刷新并显示应用内提示；Electron 文件与浏览器 localStorage 双运行
格式保持不变，新模块已进入发布清单和原生测试。

- `app.js`（约 291 行）仍混合渲染、页面状态、导入导出和命令，是下一拆分点。
- `main.js`（约 167 行）仍承担安全策略、窗口、托盘、IPC、存储和统计组合，应保留入口并逐步下沉 adapter。
- `core.js`（约 175 行）已是纯规则基础；拆分时先按客户、跟进节奏、导入导出分组，不改变公开函数契约。
- 迁移顺序：双运行存储端口和通知用例已完成；下一步拆 renderer commands，再拆 IPC/托盘 adapter，最后缩小渲染文件。
- 每一步都保持现有 JSON、备份和导入格式可读；若引入子目录，须同步 `electron-builder.files` 后再迁移文件。

## 验证

- 日常架构与质量门禁：`npm run check`。
- Electron 人工验收：`npm start`，检查加载、保存、提醒、托盘和备份恢复。
- 浏览器兼容验收：直接打开 `index.html`，检查 `localStorage`、导入和导出。
- 只有明确要求产物时才运行 `npm run release`；其结果仍不代表签名、公证或公开发布完成。
