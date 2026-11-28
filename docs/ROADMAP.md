# 后续扩展计划

所有扩展都必须遵守同一条底线：**数据不离开用户的设备**。

## 近期（验证与稳定）

- [ ] 用真实（经授权、脱敏）的 Apple 健康导出验证 `device` 字段格式，完善型号映射与可信度规则。
- [ ] iPhone / iPad Safari 真机测试；Firefox、WebKit 引擎的 Playwright 项目。
- [ ] Windows / macOS 启动脚本在真实系统上验证。
- [ ] 把统计立方体的构建移到 Web Worker，合并 / 拆分设备时无主线程停顿。
- [ ] 读屏软件（VoiceOver / NVDA）可用性测试。

## 中期（功能）

- [ ] **单文件离线版**：把应用打包成一个可直接双击打开的 HTML（内联 Worker、哈希 CSP），解决 file:// 限制。
- [ ] 自绘图表提示框，从 CSP 中移除 `style-src 'unsafe-inline'`。
- [ ] PDF 报告嵌入字体子集，文字可选择、可搜索；增加设备单页报告。
- [ ] 环境音频暴露（`HKQuantityTypeIdentifierEnvironmentalAudioExposure`）作为可选的对照分析。
- [ ] 「聆听会话」视图：按连续片段浏览某一天。
- [ ] 每副耳机的年度回顾（Device Replay）。
- [ ] 自定义成就阈值与隐藏成就。
- [ ] 多语言（英文、繁体中文）。
- [ ] 更多分享卡片模板（极简、海报、拼贴）。

## 远期（探索）

- [ ] 原生 iOS 伴侣 App（直接读取 HealthKit，仍然本地处理），免去手动导出。
- [ ] 端到端加密的多设备同步（用户自带存储，例如 iCloud Drive 中的加密备份文件），不引入任何服务器。
- [ ] 可选的 WebAssembly 解析器，进一步提升超大文件在低端设备上的速度。
