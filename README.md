<div align="center">

# SoundArchive · 声迹

**Every hour has a sound.**

那些戴着耳机度过的日子，都值得被记录。

[在线使用](https://tokyonokamisama.github.io/AirPods/) · [下载离线版](release/SoundArchive-v1.0.0-offline.zip) · [使用指南](docs/USER_GUIDE.md) · [隐私说明](docs/PRIVACY_SECURITY.md)

<img src="docs/screenshots/landing.jpg" alt="SoundArchive 首页" width="900" />

</div>

---

SoundArchive 是一个私人耳机聆听档案。导入 iPhone「健康」App 导出的数据，它会在**你自己的浏览器里**整理出这些年你戴着每一副耳机度过的时间：累计聆听了多少小时、哪副耳机陪你最久、你最常在一天中的什么时候听、音量是否在健康范围内，并为每一年生成一份可以分享的年度回顾。

- **完全本地**：没有服务器、没有账号、没有追踪。健康数据从不离开你的设备。
- **断网可用**：首次打开后即可离线使用，iPhone 上可以添加到主屏幕。
- **免费开源**：不需要注册、付费或 API Key。

## 三分钟上手

1. 在 iPhone 上打开「健康」App，点右上角头像。
2. 滑到底部，点「导出所有健康数据」→「导出」。
3. 选择「存储到文件」，保存 `export.zip`（不用解压）。
4. 打开 [SoundArchive](https://tokyonokamisama.github.io/AirPods/)，点「导入健康数据」，选择刚才的文件。

在电脑上，几百 MB 的导出文件几秒钟就能分析完。想先看看效果，点首页的「查看模拟演示」，会用一份合成的示例数据展示全部功能。

## 你能看到什么

### 总览

全部耳机的累计记录聆听时长，换算成「相当于多少个完整的日夜、多少部电影、多少个工作日」；还有每日平均、有记录的天数、最长单日、最长连续使用天数，以及最常使用的耳机。

<img src="docs/screenshots/overview.jpg" alt="总览" width="900" />

### 每副耳机的独立档案

每副耳机都有自己的产品页：首次和最近使用时间、陪伴天数、累计时长、使用天数、平均音量、最近半年的使用趋势。AirPods 显示官方产品图，AirPods Max 可以切换成你那副的机身配色。

填上购买价格，**「耳机回本了吗？」**会算出每小时、每分钟的购买成本。比如 4000 元的耳机听了 2000 小时，就是每小时 2 元。

<img src="docs/screenshots/devices.jpg" alt="耳机档案" width="900" />

### 聆听分析

| 一天中的聆听习惯 | 聆听日历 |
| :---: | :---: |
| <img src="docs/screenshots/habits.jpg" alt="聆听习惯" /> | <img src="docs/screenshots/calendar.jpg" alt="聆听日历" /> |
| 24 小时分布、早晨 / 夜晚 / 深夜习惯、工作日与周末对比 | 类似 GitHub 贡献图的年度热力图，点任意一天看详情 |

还有**趋势**（按日 / 周 / 月 / 年，带移动平均、同比环比、累计增长）和**设备对比**（份额变化、时段偏好、对比一览表）。所有页面都可以切换时间范围：全部时间、最近一年、180 / 90 / 30 / 7 天、某一年、某个月，或自定义区间。

### 音量与听力

按声学方法计算的等效平均音量（能量平均，而不是把分贝直接相加求平均）、分贝分布、音量变化趋势，以及参照 WHO‑ITU 安全聆听标准（每周 80 dB × 40 小时）计算的 7 日音频暴露剂量。

<img src="docs/screenshots/exposure.jpg" alt="音量与听力" width="900" />

> 这些数据反映的是播放音量，不代表你的听力水平，也不能用于医学诊断。

### Replay 年度回顾

十幕全屏叙事，滑动或按方向键翻页：这一年总共听了多少小时、陪你最久的耳机、听得最久的一天、最喜欢的时间段、陪伴最多的月份、设备的更替、全年音量，最后是一张年度档案卡片。所有文字都由你的真实数据生成，不会编造你听过的歌或做过的事。

| | |
| :---: | :---: |
| <img src="docs/screenshots/replay.jpg" alt="Replay 年度总时长" /> | <img src="docs/screenshots/replay-device.jpg" alt="Replay 年度耳机" /> |

### 分享与导出

生成 9:16、3:4、1:1、16:9 的分享卡片，每一项都可以选择是否显示。默认隐藏具体日期和价格这类会透露生活规律的信息。还可以导出 PDF 报告、CSV 表格，以及可加密的 `.soundarchive` 备份。图片和文件全部在本机生成。

<img src="docs/screenshots/share.jpg" alt="分享与导出" width="900" />

### 在 iPhone 上

<table>
  <tr>
    <td><img src="docs/screenshots/mobile-overview.jpg" alt="iPhone 总览" width="260" /></td>
    <td><img src="docs/screenshots/mobile-devices.jpg" alt="iPhone 耳机档案" width="260" /></td>
    <td><img src="docs/screenshots/mobile-calendar.jpg" alt="iPhone 聆听日历" width="260" /></td>
  </tr>
</table>

每一页的顶部都是一个深色「舞台」：一个主角数字、一张产品图或一个发光的可视化，光的颜色跟着你的耳机走。点右上角的**全屏**（或按 `F`）进入全屏模式，界面元素全部隐藏，舞台铺满整个屏幕，适合在大屏幕或 iPad 上展示。

还可以把自己喜欢的几句歌词粘贴进**流动歌词**，它们会排成几行小字，在舞台和整个页面背景里横向缓缓流动。应用本身不带任何歌词，也不会联网查找；这些句子只保存在你自己的设备上。

此外还有**聆听成就**（百小时旅程、四季同行、年度伙伴、温柔音量……，不设任何鼓励大音量或熬夜的成就），以及 **9 套主题**（Midnight、Snow、Sakura、Ocean、Forest、Lavender、Titanium、Aurora，以及跟随你耳机颜色变化的 Adaptive），支持浅色、深色和跟随系统。

## 隐私承诺

你的健康数据只属于你。

- 文件在浏览器的后台线程里读取和分析，**从不上传**。网站本身是纯静态页面，没有服务器可以接收数据。
- 页面设置了严格的内容安全策略，在技术上**无法建立任何网络连接**。没有统计、追踪、广告或错误监控。
- 默认是**临时模式**：关闭页面，所有分析结果随之消失。只有你在设置中开启「本地档案」，耳机记录才会保存在本机浏览器里。
- 只提取耳机相关的记录。步数、心率等其他健康数据只会被跳过，不会被读取或保存。
- 「数据与隐私中心」里可以一键清除全部本地数据。

这些承诺都有自动化测试验证：断网完成整套流程、记录所有网络请求并断言没有外部请求、检查浏览器存储中没有残留，等等。详见 [隐私与安全说明](docs/PRIVACY_SECURITY.md) 和 [测试报告](docs/TEST_REPORT.md)。

## 使用方式

| 方式 | 怎么做 | 适合 |
| --- | --- | --- |
| **在线使用** | 打开 [tokyonokamisama.github.io/AirPods](https://tokyonokamisama.github.io/AirPods/) | iPhone / iPad / 电脑，可添加到主屏幕并离线使用 |
| **离线版（Windows）** | 下载 [离线包](release/SoundArchive-v1.0.0-offline.zip)，解压后双击 `start-windows.bat` | 不想联网；无需安装任何软件 |
| **离线版（macOS）** | 解压后右键 `start-macos.command` →「打开」 | 需要 Node.js 或 Python 3 |
| **离线版（Linux）** | 解压后运行 `./start-linux.sh` | 需要 Node.js 或 Python 3 |
| **局域网** | 运行 `start-windows.bat lan`，在 iPad 上打开显示的地址 | 用电脑当服务器，在平板上看 |

> 不要直接双击 `dist/index.html`：浏览器在 `file://` 下会禁止应用运行所需的脚本。iPhone 上也无法直接打开本地 HTML 文件，请使用在线地址。

**支持导入**：`export.zip`（健康 App 原始导出）、`export.xml`、`.soundarchive` / JSON 备份、耳机记录 CSV（格式见 [使用指南](docs/USER_GUIDE.md#csv-格式)）。

## 关于数据，你需要知道

- 健康 App 记录的是**耳机音频暴露样本**，只在播放媒体音频时产生。所以这里的时长叫「累计记录聆听时长」，它不等于蓝牙连接时间或佩戴时间。在电脑、安卓手机等其他设备上的使用不会被记录。
- 型号识别依据健康数据中的设备信息，每副耳机都会标注识别可信度。确定不了第几代时会显示「代数未知」，完全无法识别时显示「未知设备」，不会猜一个型号给你。你可以手动修改名称和型号，也可以合并或拆分设备。
- 同一副耳机被记成两个（比如改过名，或真无线耳机左右耳轮流做主耳机），或者出现了不是你的耳机时，「耳机档案」顶部的**整理耳机**会给出建议，一键合并或排除。
- 多次导入时选择「合并并去重」，重复的记录只计算一次，时长不会翻倍。
- 浏览器本地存储可能被系统清理，长期使用请定期导出 `.soundarchive` 备份。

更多见 [已知问题及限制](docs/KNOWN_ISSUES.md)。

## 开发者

技术栈：React 19 · TypeScript · Vite · Tailwind CSS · Motion · ECharts · fflate · zustand · Vitest · Playwright。纯静态前端，没有后端。

```bash
npm ci
npm run dev          # 开发服务器
npm run build        # 类型检查 + 生产构建 + 构建产物网络审计
npm run serve        # 预览 dist/（http://localhost:4173）
npm test             # 单元测试（86 项）
npm run test:e2e     # 端到端测试（42 项，需先 build）
npm run package      # 打包离线发布 zip
```

<details>
<summary>项目结构</summary>

```
src/
  engine/    解析引擎：ZIP 流式读取、健康数据 XML 扫描、记录校验、设备识别、去重合并、CSV
  stats/     统计引擎：设备 × 日 × 小时数据立方体、时间范围查询、价值分析、成就、Replay
  workers/   导入用的 Web Worker
  persist/   IndexedDB 与 .soundarchive 备份（gzip + PBKDF2 / AES‑GCM）
  export/    分享卡片与 PDF 渲染、CSV、下载
  pages/     各页面；ui/ 组件；store/ 状态；lib/ 主题、配色、路由
  sw/        Service Worker（构建时生成预缓存清单）
public/products/  AirPods 产品图片
tools/     零依赖本地服务器（Node / PowerShell）
scripts/   网络审计、合成测试数据、性能基准、发布打包
tests/     unit/（Vitest）与 e2e/（Playwright）
docs/      全部文档
```

</details>

几项值得一提的工程细节：

- **大文件**：只从 ZIP 中流式解压那一个健康数据文件，不把整个压缩包展开。实测 1 GB 的 XML（249 万条记录）在浏览器中 12 秒完成，导入后主线程内存只占 23 MB。
- **专用解析器**：自写的流式扫描器只完整解析耳机记录，同一文件上比通用 SAX 库快约 5 倍，并且在结构上不展开任何 XML 实体，杜绝 XXE 和实体膨胀攻击。
- **统计正确性**：同一设备的重叠记录合并后再计时；跨午夜记录按实际时间拆分；按每条记录自带的时区计算本地时间。全部规则见 [数据计算规则](docs/DATA_RULES.md)。

GitHub Actions 会在每次推送时运行类型检查、单元测试、构建审计和端到端测试；推送到 `main` 后自动部署到 GitHub Pages。

## 文档

| 文档 | 内容 |
| --- | --- |
| [使用指南](docs/USER_GUIDE.md) | 导出教程、每个页面的说明、常见问题 |
| [技术架构](docs/ARCHITECTURE.md) | 架构、Apple 健康导出格式分析、依赖选择 |
| [数据计算规则](docs/DATA_RULES.md) | 每一个数字是怎么算出来的 |
| [隐私与安全](docs/PRIVACY_SECURITY.md) | 隐私设计与对应的验证方式 |
| [测试报告](docs/TEST_REPORT.md) | 测试结果、性能数据、尚未验证的事项 |
| [已知问题](docs/KNOWN_ISSUES.md) | 局限与已知问题 |
| [后续计划](docs/ROADMAP.md) | 下一步要做的事 |

## 版权与致谢

代码以 [MIT](LICENSE) 许可发布。

AirPods 产品图片来自 [Apple 官网](https://www.apple.com/airpods/compare/)，版权归 Apple Inc. 所有，**不在 MIT 许可范围内**（见 [`public/products/NOTICE.txt`](public/products/NOTICE.txt)）。其他耳机为原创示意图。AirPods、Apple Health、HealthKit、Beats 是 Apple Inc. 的商标。SoundArchive 是独立项目，与 Apple 没有任何关联。

听力健康参考：[WHO‑ITU 安全聆听设备与系统标准（H.870）](https://www.who.int/publications/i/item/9789241515276) · [Apple：耳机通知](https://support.apple.com/108968)

截图中的数据均为合成的演示数据。
