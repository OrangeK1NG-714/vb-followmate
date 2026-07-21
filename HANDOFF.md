# FollowMate 项目交接文档（AI Agent Handoff）

> 本文件面向**接手本项目的智能体 / 开发者**。读完即可独立运行、修改、继续开发，无需追问原作者。
> 最后更新：2026-07-16（已完成发布前安全、持久化、调度、测试和构建基线）

---

## 0. 一句话交接

FollowMate 是一个**外贸客户跟进助手**桌面应用（Electron），核心价值是"**到点自动提醒该跟进哪个客户，防止漏跟丢单**"。当前发布前基线已具备：核心逻辑可测试、原子持久化与损坏恢复、托盘生命周期、每日 09:00 调度、CSP/导航边界、图标和未签名 DMG 验证脚本。

---

## 1. 为什么做这个（痛点推导，不要推翻）

这是产品的立身之本，改需求前先理解它：

- 调研（2025-2026 国内外贸）得到的真实痛点排序：
  | 痛点 | 能否软件解决 | 是否选它 |
  |---|---|---|
  | **客户跟进不及时**（资料散落邮箱/微信/Excel，没人提醒该跟谁，漏跟丢单） | ✅ 最适合 | **← 当前主攻** |
  | 询盘响应慢 | ✅ 适合 | 未来 |
  | 报价低效（手动算价、多币种易错） | ✅ 适合 | 未来 |
  | 招人难 / 合规报关 / 物流特货 | ❌ 非软件问题 | 排除 |

- **核心矛盾（产品的魂）**：
  > 客户信息散落各处，没有系统在提醒"今天该跟谁、上次聊到哪、报价多少"，导致漏跟丢单。

- **刻意的取舍**：不做大而全的 CRM（对标 OKKI / 孚盟那种是陷阱，一个人做不完也用不上）。只解决"跟进提醒"这一件事，做深做透。**新增功能前先问：这是不是在帮用户"不漏跟"？如果不是，谨慎加。**

---

## 2. 技术选型与理由

- **Electron**：用户要求的桌面客户端形态；用户"会一点前端、能照着改"，Electron 用 HTML/JS 即可，学习成本低。
- **单一 index.html 承载全部前端**：没有构建步骤、没有框架，双击即改。刻意保持简单——这是 MVP，不要引入 React/Vue/打包器，除非路线图明确需要。
- **数据存本地 JSON 文件**（非云端）：外贸客户资料敏感，用户明确倾向数据不上传。也降低了做后端的复杂度。
- **浏览器 / Electron 双兼容**：`index.html` 检测 `window.followmateAPI` 是否存在来判断环境。在浏览器里直接打开也能跑（用 localStorage + a 标签下载），方便快速调试 UI。

---

## 3. 文件地图

```
~/Desktop/vb/followmate/
├── index.html      # 界面结构 + CSS（逻辑由 app.js 加载）
├── app.js          # 渲染交互与浏览器降级
├── core.js         # UMD 核心规则（Node/浏览器共用）
├── main.js         # Electron 主进程：开窗、文件读写、文件对话框、桌面通知
├── preload.js      # 安全桥接层：把主进程能力挂到 window.followmateAPI
├── storage.js      # 原子 JSON 写入、滚动备份、损坏恢复
├── scheduler.js    # 每日固定时间调度辅助
├── test/            # Node 内置测试（npm test）
├── build/           # icon.svg/png/icns/ico
├── scripts/verify-release.js # 发布源与 DMG 校验
├── package.json    # 项目配置 + electron/electron-builder 依赖 + build 配置
├── node_modules/   # 已安装（Electron 33 等 416 个包）
├── package-lock.json
└── HANDOFF.md      # 本文件
```

**index.html 内部结构（按代码顺序）**：
1. `<style>` — 全部 CSS，用 CSS 变量定义配色（`:root`）
2. HTML 结构 — 顶栏统计、左侧标签栏+数据工具、中间列表、右侧详情面板、新增/编辑模态框
3. `<script>` — 逻辑，关键区块：
   - **核心规则**：`core.js` 导出 `STAGES`、`followStatus`、CSV、校验、调度辅助 ← **全项目最核心的函数**
   - **数据存取**：`storage.js` 原子写入和滚动备份；`app.js` 负责 Electron/浏览器双兼容
   - **时区**：`localTimeOf(offset)`
   - **渲染**：`renderStats` / `renderList` / `renderDetail`
   - **交互**：增删改查、`markContacted`、`addLog`
   - **CSV**：`parseCSV` / `toCSV` / `parseCSVLine`
   - **导入导出**：`bindDataTools` / `applyImport`
   - **搜索**：`bindSearch`
   - **通知**：`notifyToday`
   - **初始化**：`init()`（async）+ `seedDemo()`

---

## 4. 核心机制：跟进节奏引擎

**这是产品的技术核心，务必理解后再动。** 位于 index.html 的 `followStatus(c)`。

逻辑：每个客户按其"阶段"有一个"多少天没联系就该跟进"的阈值（`STAGES[].followDays`）。用「当前时间 − 上次联系时间」算出已过天数，对比阈值，得出三态：
- `overdue`（已逾期，红色，排最前）
- `due`（今天到期，橙色）
- `ok`（还没到，灰色）

阶段与默认节奏（可在 `STAGES` 调整）：
| 阶段 key | 中文 | followDays |
|---|---|---|
| new | 新询盘 | 1 |
| quoted | 已报价 | 3 |
| sample | 寄样中 | 7 |
| nego | 谈判中 | 2 |
| order | 已下单 | 14 |
| cold | 暂搁置 | 30 |

"记为已联系"或"记一笔跟进"会把 `lastContact` 更新为现在，从而重置倒计时。这就是防漏跟的闭环。

---

## 5. 数据结构（customers.json）

存储位置：`~/Library/Application Support/followmate/customers.json`（macOS）。这是 Electron `app.getPath("userData")`，卸载 app 不会丢。

```jsonc
[
  {
    "id": "字符串唯一ID",
    "name": "联系人（必填）",
    "company": "公司",
    "email": "邮箱",
    "whatsapp": "WhatsApp号",
    "tzOffset": -5,            // 时区UTC偏移（小时），见 TIMEZONES
    "stage": "quoted",         // 阶段 key，见 STAGES
    "source": "阿里国际站",     // 询盘来源，见 SOURCES
    "notes": "备注",
    "createdAt": "ISO时间",
    "lastContact": "ISO时间",  // 跟进引擎据此计算
    "logs": [                  // 跟进时间轴
      { "date": "ISO时间", "type": "报价", "text": "内容" }
    ]
  }
]
```

**改数据结构时**：`toCSV`/`parseCSV`（CSV 列）、`saveCustomerForm`（表单）、`renderDetail`（展示）要同步改。

---

## 6. 如何运行 / 验证

```bash
cd ~/Desktop/vb/followmate
npm run check     # 测试、语法、安全和发布源检查
npm start         # 弹出应用窗口
```

**验证是否真的跑通**（不能只看窗口，因为无头环境看不到）：应用首次启动会自动写入 3 个演示客户。检查数据文件存在且内容正确即证明「主进程→窗口→渲染→preload→IPC 存储」全链路通：
```bash
cat ~/Library/Application\ Support/followmate/customers.json
```

打包成可双击的 .app / .exe（包未签名）：
```bash
npm run build:mac   # 或 build:win
```

---

## 7. ⚠️ 环境坑（务必先读，否则会卡住）

1. **`ELECTRON_RUN_AS_NODE=1` 会让 electron 退化成普通 node**，导致 `require("electron")` 返回字符串、`app` 为 undefined、报 `Cannot read properties of undefined (reading 'getPath')`。
   - 症状：启动崩溃，日志显示 `Node.js v20.x`。
   - 解法：启动前 `unset ELECTRON_RUN_AS_NODE`。某些沙盒/CI 环境默认设了它；普通用户终端没有。
   - 若在自动化环境跑，建议：`env -u ELECTRON_RUN_AS_NODE npm start`。

2. **Electron 二进制默认从 GitHub 下载，国内网络会 `ETIMEDOUT`**。
   - 解法：用淘宝镜像装依赖：
     ```bash
     export ELECTRON_MIRROR="https://npmmirror.com/mirrors/electron/"
     npm config set registry https://registry.npmmirror.com
     npm install
     ```
   - 本项目 node_modules 已用此镜像装好，无需重装；除非删了要重装。

3. **无头环境下 `npm start` 会正常退出（exit 0）而非常驻**，因为没有显示器保持窗口。这不代表失败——用第 6 节的数据文件检查法验证。

---

## 8. 路线图（接手方按优先级推进）

> 每完成一项，回到本文件更新"当前状态"并勾选。保持每次改动可运行、可验证。

### 已完成 ✅
- [x] MVP：客户增删改查、跟进节奏引擎、时区显示、跟进时间轴
- [x] Electron 化 + 本地文件存储
- [x] 导入（CSV/JSON）、导出（CSV/JSON 备份）、CSV 模板
- [x] 搜索 + 阶段/来源筛选
- [x] 启动时桌面通知今日待跟进
- [x] 原子保存、10 份滚动备份、损坏恢复与导入校验
- [x] 每日 09:00 调度、托盘菜单、显式退出和备份目录
- [x] CSP、导航/新窗口限制、系统外链打开、动态内容转义
- [x] icon 源与 macOS/Windows builder 元数据、自动检查脚本

### 待办（建议顺序）
- [x] **P1｜打包成可双击应用**：`npm run release` 会构建并校验当前 macOS DMG；Windows 包应在 Windows/CI 构建。
- [x] **P1｜每日定时通知**：应用常驻托盘时每天 09:00 检查并弹通知；系统完全退出时不会后台唤醒。
- [ ] **P2｜报价单模块**（用户提过的第二痛点）：产品库 + 多币种报价 + 生成 PI/Invoice PDF。可用 `pdfmake` 或打印 HTML。这是较大模块，建议先出最小版（单产品报价单）。
- [ ] **P2｜询盘快速回复**：邮件模板库，一键复制/填充。
- [ ] **P3｜数据统计**：按来源/阶段/国家看客户分布、转化漏斗。
- [ ] **P3｜自动备份**：每次改动或每天自动备份一份 JSON 到用户指定目录，防误删。

### 明确不做（避免范围蔓延）
- ❌ 云端同步 / 多人协作（用户要本地、单人自用）
- ❌ 对标 OKKI 的"大而全 CRM"
- ❌ 引入重型前端框架 / 后端服务（保持 MVP 简单）

---

## 9. 给接手智能体的工作守则

1. **动核心逻辑（`followStatus`、数据结构）前，先读第 1、4、5 节**，别破坏"防漏跟"这个魂。
2. **每次改完必须验证**：`npm start` + 检查 customers.json，或在浏览器直接打开 index.html 看 UI。不要只改代码不验证。
3. **保持双兼容**：新加的存储/文件操作，要同时考虑 Electron（走 `window.followmateAPI`）和浏览器（降级方案）两条路径。
4. **保持代码风格**：中文注释、无框架、函数式小函数。跟现有风格一致。
5. **遇到网络/环境报错先查第 7 节**，多半是那两个坑。
6. **完成阶段性工作后更新本文件第 8 节的勾选和"当前状态"**，方便下一棒接手。
