# FollowMate

FollowMate 是一个本地优先的外贸客户跟进助手：客户资料保存在本机，按阶段计算跟进节奏，并在每日固定时间提醒待跟进客户。

## 开发与验证

```bash
cd followmate
npm install
npm start
npm run check
```

`npm run check` 会运行 Node 内置测试、检查全部 JavaScript 语法，并验证发布源文件和安全元数据。浏览器降级模式仍可直接打开 `index.html`，使用 `localStorage` 和下载导入导出。

## 发布

```bash
npm run release          # check + 当前 macOS 的 DMG 构建 + DMG 校验
npm run build:mac       # macOS DMG
npm run build:win       # Windows NSIS（应在 Windows 或 CI 构建）
npm run release:verify  # 校验 release/ 内已生成的 DMG
```

应用数据写入 Electron `userData/customers.json`。每次保存先写同目录临时文件并替换，再保留最多 10 份滚动备份到 `userData/backups/`；主文件损坏时会自动恢复最新有效备份，并保留损坏文件供排查。

### 签名和分发门槛

当前构建包是未签名包，macOS 首次打开可能需要在“系统设置 → 隐私与安全性”中手动允许。正式公开分发前必须配置 Apple Developer ID 证书、公证（notarization）和团队凭据；Windows 正式分发应配置代码签名证书（EV/OV）并在 CI 安全存储凭据。没有这些外部资质，`npm run release` 只能证明未签名 DMG 可构建和可挂载，不能替代平台信任校验。

## 数据安全边界

- 渲染进程启用 `contextIsolation`、禁用 Node 集成和沙箱；preload 只暴露白名单 IPC。
- CSP 只允许本地脚本；任意导航和新窗口被阻止，HTTP(S) 外链交给系统浏览器。
- 导入内容限制为 CSV/JSON 且不超过 10 MB，字段和跟进记录会先校验，所有动态文本在渲染前转义。
- 托盘菜单提供“打开备份目录”和显式“退出 FollowMate”；关闭窗口默认隐藏到托盘，浏览器模式不受影响。
