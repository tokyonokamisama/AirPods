# SoundArchive · 声迹 · 私人聆听档案

> **Every hour has a sound.**
> 那些戴着耳机度过的日子，都值得被记录。

SoundArchive 是一个**本地优先（Local‑First）**的私人耳机聆听档案网站：导入 iPhone「健康」App 导出的数据，在你自己的浏览器里分析多年来使用不同耳机的经历——累计聆听时长、每副耳机的独立档案、日历热力图、一天中的聆听习惯、设备对比、音频暴露与听力健康参考、耳机「回本」分析、年度 Replay 回顾、成就与分享卡片。

**没有服务器，没有账号，没有云数据库，没有追踪。** 健康数据从不离开你的设备。

---

## 目录

- [核心特性](#核心特性)
- [快速开始](#快速开始)
- [运行方式对比](#运行方式对比)
- [隐私保护](#隐私保护)
- [项目结构](#项目结构)
- [开发命令](#开发命令)
- [文档](#文档)
- [重要说明与局限](#重要说明与局限)

## 核心特性

| 模块 | 内容 |
| --- | --- |
| 导入 | Apple 健康导出的 `export.zip`（无需解压，含 ZIP64）、`export.xml`、`.soundarchive` 备份（可加密）、JSON 备份、耳机记录 CSV；拖放导入；真实分阶段进度、取消、错误恢复 |
| 解析引擎 | Web Worker 内流式读取 → 流式解压 → 专用 SAX 风格扫描器；只提取 `HKQuantityTypeIdentifierHeadphoneAudioExposure` 与耳机音频暴露事件；防 ZIP 炸弹、路径穿越、XXE / 实体膨胀 |
| 统计 | 同设备重叠区间合并、跨设备时间并集、跨午夜/跨整点拆分、按记录自身 UTC 偏移计算本地时间（含夏令时）、去重与增量合并、能量平均 Leq、WHO‑ITU 7 日剂量 |
| 设备识别 | 解析 HKDevice 字段（名称、制造商、型号代码、硬件、标识符指纹），分级可信度；不确定时显示「代数未知」/「未知设备」；支持重命名、合并、拆分、手动指定型号、排除 |
| 产品图片 | AirPods 全系使用 Apple 官网产品图（本地打包）；只有能确定具体型号时才显示照片，否则显示通用示意图 |
| 页面 | 总览、耳机档案（含 AirPods Max 配色展示、照片、购买信息）、聆听分析（趋势 / 日历 / 习惯 / 对比 / 音量与听力）、Replay 年度回顾（十幕）、成就、分享与导出、数据与隐私中心、设置 |
| 导出 | 分享卡片 PNG / JPEG（9:16 · 3:4 · 1:1 · 16:9，可逐项隐藏信息）、PDF 报告、每日统计 / 设备汇总 / 原始记录 CSV、`.soundarchive` 与 JSON 备份——全部本地生成 |
| 存储 | 默认临时模式（不持久化）；可选本地档案模式（IndexedDB）；一键清除全部本地数据 |
| 体验 | 9 套主题 × 浅色/深色/跟随系统、自定义强调色 / 玻璃透明度 / 动画强度、减少动态效果支持、iPhone / iPad / 桌面自适应、安全区域适配、PWA 离线 |

## 快速开始

### 方式一：直接使用发布包（不需要 Node.js）

1. 下载 `release/SoundArchive-v1.0.0-offline.zip` 并解压。
2. **Windows**：双击 `start-windows.bat`（有 Node.js 时使用 Node，否则自动使用 Windows 自带 PowerShell）。
   **macOS**：右键 `start-macos.command` → 打开（首次需要在系统弹窗中确认）。需要 Node.js 或 Python 3。
   **Linux**：终端运行 `./start-linux.sh`。
3. 浏览器自动打开 `http://localhost:4173/`。

### 方式二：从源码运行

```bash
npm ci
npm run build      # 类型检查 + 构建 + 网络审计（发现任何外部地址都会失败）
npm run serve      # http://localhost:4173/
# 或开发模式：npm run dev
```

### 方式三：GitHub Pages

仓库已包含 `.github/workflows/deploy-pages.yml`。在仓库 Settings → Pages 中把 Source 设为「GitHub Actions」，推送到 `main` 后自动测试、构建、审计并部署。构建使用相对路径（`base: './'`）与 hash 路由，可部署在任意子路径下。

### 在 iPhone / iPad 上使用

1. 用 Safari 打开 HTTPS 部署地址（例如 GitHub Pages）。
2. 首次访问后所有资源会被 Service Worker 缓存；点击分享按钮 →「添加到主屏幕」，之后断网也能打开。
3. 按[导出教程](docs/USER_GUIDE.md#一导出-apple-健康数据)导出 `export.zip`，在 SoundArchive 中选择即可。

## 运行方式对比

| 方式 | 地址示例 | 安全上下文 | 离线缓存 (PWA) | 加密备份 | 说明 |
| --- | --- | --- | --- | --- | --- |
| HTTPS 部署（GitHub Pages 等） | `https://…/soundarchive/` | ✅ | ✅ | ✅ | 推荐给 iPhone / iPad，可添加到主屏幕 |
| 本地静态服务 | `http://localhost:4173` | ✅ | ✅ | ✅ | Windows / macOS / Linux 启动脚本 |
| 局域网访问 | `http://192.168.x.x:4173` | ❌ | ❌ | ❌ | `start-windows.bat lan`；解析与统计完全可用 |
| 直接打开 `dist/index.html` | `file:///…` | — | ❌ | ❌ | **不支持**：模块脚本与 Web Worker 在 file:// 下被浏览器禁止 |

> iOS Safari 无法通过「文件」App 直接打开本地 HTML 来运行本应用。请使用 HTTPS 部署或在电脑上运行本地服务后通过局域网访问。

## 隐私保护

- **纯静态前端**：没有后端、没有上传接口、没有云数据库、没有 AI API、没有统计 / 追踪 / 遥测 / 错误监控服务。
- **严格 CSP**：正式构建注入 `connect-src 'none'`、`script-src 'self'`、`object-src 'none'`、`form-action 'none'`……页面在技术上**无法**发起任何网络连接。
- **构建产物网络审计**：`scripts/audit-dist.mjs` 扫描 `dist/` 中所有文件，发现外部地址即令构建失败。
- **运行时网络审计**：Playwright 测试记录页面与 Worker 的全部请求，导入、浏览全部页面、导出后断言零外部请求、零非 GET 请求。
- **离线运行**：Playwright 在断网状态下完成完整的导入 → 分析 → 导出流程。
- **最小化存储**：只提取耳机相关记录；默认临时模式不持久化；本地档案模式只保存耳机分析结果；硬件标识符只保存不可逆指纹与脱敏显示。
- **日志卫生**：错误只携带错误代码；生产环境控制台输出经过脱敏处理。

详见 [docs/PRIVACY_SECURITY.md](docs/PRIVACY_SECURITY.md)。

## 项目结构

```
src/
  engine/      解析引擎：ZIP 读取、Health XML 流式扫描、记录校验、设备字段解析、型号目录、去重合并、CSV、合成数据
  stats/       统计引擎：数据立方体（设备×日×小时）、范围查询、设备档案、价值分析、成就、Replay
  workers/     导入 Web Worker
  persist/     IndexedDB、.soundarchive 备份（gzip + PBKDF2/AES‑GCM）
  export/      分享卡片 / PDF 报告渲染（Canvas）、最小 PDF 写入器、CSV、下载
  pages/       各页面（analysis/ 下为五个分析标签页）
  ui/          组件：玻璃卡片、图表封装、原创耳机插图、图标……
  store/       zustand 状态与派生分析模型
  lib/         主题、配色、格式化、路由、隐私日志
  sw/          Service Worker 模板（构建时注入预缓存清单）
tools/         零依赖本地服务器（Node / PowerShell）
scripts/       网络审计、合成数据生成、图标生成、性能基准、发布打包
tests/unit/    Vitest（72 项）      tests/e2e/   Playwright（38 项）
docs/          全部文档
release/       离线发布包
```

## 开发命令

| 命令 | 作用 |
| --- | --- |
| `npm run dev` | 开发服务器（无 CSP，便于 HMR） |
| `npm run build` | 类型检查 + 生产构建 + 构建产物网络审计 |
| `npm run serve` | 用零依赖服务器预览 `dist/` |
| `npm test` | Vitest 单元测试 |
| `npm run test:e2e` | Playwright 端到端测试（需先 build） |
| `npm run gen:fixtures [-- --large 300]` | 生成合成测试数据（可选生成约 300 MB 的大文件） |
| `npm run bench` / `npm run bench:stats` | 解析器与统计引擎性能基准 |
| `npm run package` | 打包离线发布 zip |

## 文档

| 文档 | 内容 |
| --- | --- |
| [docs/USER_GUIDE.md](docs/USER_GUIDE.md) | 用户操作指南 |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | 技术架构、Apple 健康数据格式分析、依赖选择与调整原因 |
| [docs/DATA_RULES.md](docs/DATA_RULES.md) | 数据计算规则 |
| [docs/PRIVACY_SECURITY.md](docs/PRIVACY_SECURITY.md) | 隐私与安全说明 |
| [docs/TEST_REPORT.md](docs/TEST_REPORT.md) | 测试报告（含性能数据与待真机验证事项） |
| [docs/KNOWN_ISSUES.md](docs/KNOWN_ISSUES.md) | 已知问题及限制 |
| [docs/ROADMAP.md](docs/ROADMAP.md) | 后续扩展计划 |

## 重要说明与局限

- 健康 App 记录的是**耳机音频暴露样本**，不是蓝牙连接时长或佩戴时长。本应用中的时长一律称为「累计记录聆听时长」。
- 音频暴露数据反映播放音量估算，**不代表听力水平，不能用于医学诊断**。
- 开发与测试**只使用了人工合成的数据**。解析器依据公开的导出结构与 HealthKit 文档编写；AirPods 记录中 `device` 字段的确切格式在公开资料中没有找到样例，解析器因此按「宽容解析 + 分级可信度」设计。请参阅 [已知问题](docs/KNOWN_ISSUES.md)。
- SoundArchive 是独立开源项目，与 Apple Inc. 无任何关联。AirPods 产品图片取自 Apple 官网（`public/products/`），版权归 Apple Inc. 所有，**不在 MIT 许可范围内**，随项目本地打包、运行时不联网加载；Beats、Sony、Bose 及无法确定型号的设备使用原创示意图。

许可证：MIT
