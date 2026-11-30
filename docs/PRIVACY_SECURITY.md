# 隐私与安全说明

隐私保护是 SoundArchive 优先级最高的要求。本文件逐条说明设计与验证方式。

## 1. 原则与实现对照

| # | 原则 | 实现 | 验证 |
| --- | --- | --- | --- |
| 1 | 健康数据只在浏览器内处理 | File API 分块读取 → Web Worker 解析；没有任何上传代码 | e2e「1 & 3」 |
| 2 | 禁止发送健康数据或分析结果 | CSP `connect-src 'none'`、`form-action 'none'`；无后端 | e2e「CSP forbids connections」：页面内 `fetch` 被浏览器拦截 |
| 3 | 无第三方统计 / 追踪 / 广告 / 遥测 | 依赖中不含任何此类 SDK | `scripts/audit-dist.mjs`；e2e 零外部请求 |
| 4 | 无 Google Analytics、Sentry 等 | 同上；错误只在本地显示错误代码 | 同上 |
| 5 | 运行时不调用第三方 API | 同上 | 同上 |
| 6 | 不从 CDN 加载任何资源 | 字体使用系统字体；图标、插图为内联 SVG；全部脚本本地打包 | 构建产物审计 |
| 7 | 资源随项目本地打包 | Vite 构建 + 自写 Service Worker 预缓存 | 离线 e2e |
| 8 | 不需要注册、登录、云数据库 | — | — |
| 9 | 不要求 Apple ID | 只读取用户自己导出的文件 | — |
| 10 | 原始数据不主动持久化 | 原始 XML 只在 Worker 的流式缓冲中短暂存在；导入完成后 Worker 被终止，内存释放 | e2e「4」：临时模式下无 IndexedDB、无 sessionStorage、localStorage 只有界面偏好 |
| 11 | 持久化需主动授权 | 只有在设置中开启「本地档案模式」后才写入 IndexedDB | e2e「4」 |
| 12 | 一键清除全部本地数据 | 删除 IndexedDB 数据库、全部 `sa.*` localStorage、sessionStorage、内存状态；可选同时注销 Service Worker 并清除缓存 | e2e「5」 |
| 13 | 日志不输出完整健康数据 | `ImportError` 只携带错误代码；生产环境 console 经过 `sanitizeForLog`；未捕获错误只输出错误名 | 单元测试 + e2e「6」 |
| 14 | 完全断网可运行 | Service Worker 预缓存全部文件 | e2e「2」：断网后完成导入 → 浏览全部页面 → 生成 PDF |
| 15 | 开发测试只用合成数据 | `src/engine/synthetic.ts`、`scripts/gen-synthetic.ts` | 仓库中不含任何真实健康数据；`.gitignore` 排除 `export.zip` / `export.xml` |

## 2. 内容安全策略（CSP）

正式构建在 `index.html` 中注入：

```
default-src 'self'; script-src 'self'; worker-src 'self'; child-src 'self';
style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self';
connect-src 'none'; media-src 'none'; object-src 'none'; frame-src 'none';
form-action 'none'; base-uri 'self'; manifest-src 'self'
```

- `connect-src 'none'`：页面无法发起 fetch / XHR / WebSocket / EventSource / sendBeacon。
- `script-src 'self'`：无内联脚本、无 eval、无外部脚本；构建配置关闭了 Vite 的 modulepreload polyfill（它会使用 fetch）。
- `style-src 'unsafe-inline'`：ECharts 提示框会插入带内联 style 的 HTML。在 `connect-src`、`img-src` 都被锁定的情况下，样式无法用于外传数据。
- `img-src data: blob:`：本地生成的分享卡片、SVG 插图、用户自己的照片。
- `meta` 形式的 CSP 不支持 `frame-ancestors`；本地服务器（`tools/serve.mjs`、`tools/serve.ps1`）额外以响应头发送 CSP 与 `frame-ancestors 'none'`、`X-Content-Type-Options`、`Referrer-Policy: no-referrer` 等。
- 开发服务器（`npm run dev`）不注入 CSP，因为 HMR 需要内联脚本与 WebSocket。

**关于 Worker：** 同源 module worker 的 CSP 取决于其自身响应头。导入 Worker 中没有任何网络代码；`tools/serve.mjs` 的响应头同样适用于 Worker 脚本。

## 3. 构建产物网络审计

`npm run build` 的最后一步运行 `scripts/audit-dist.mjs`：

- 扫描 `dist/` 中所有 html / js / css / json / webmanifest / svg 文件中的 URL；
- 允许列表只包含**不会触发请求**的文本：SVG/XML 命名空间、React 错误码说明链接、开源许可证注释、页面中以纯文本 / 用户点击链接形式展示的参考资料（WHO、ITU、Apple 支持与开发者文档）；
- 检查 CSP 存在且包含关键指令、`script-src` 未被削弱、`index.html` 无内联脚本；
- 任何一项不符合即令构建失败。

## 4. 输入安全

### ZIP

- 不解压到磁盘，条目名从不作为路径使用；绝对路径、`..`、盘符、NUL 的条目被标记为不安全并忽略。
- ZIP 炸弹：解压输出超过「声明大小 + 1%（至少 1 MB）」、超过 24 GB 绝对上限、或压缩比 > 250（超过 64 MB 之后）时立即中止（`ZIP_BOMB`）。测试中构造了谎报大小的压缩包。
- 加密条目、未知压缩方法被拒绝；中央目录大小（64 MB）与条目数（50 万）有上限。

### XML

- 不构建 DOM。
- DOCTYPE 内部子集作为不透明块跳过：**从不展开自定义实体，从不读取外部实体或外部 DTD**——XXE 与「十亿笑声」在结构上不可能发生（单元测试中的恶意 DOCTYPE 用例）。
- 只解码 5 个预定义实体与数字字符引用（排除代理对等非法码点）。
- 单个标签 / 声明 > 400 万字符即中止（`XML_TAG_TOO_LARGE`），防止无界缓冲。
- 每条记录最多 256 个 MetadataEntry；耳机记录总数有上限（桌面 800 万 / 移动 300 万）。

### 备份文件

- 视为不可信输入，逐字段校验类型、长度、数值范围；
- 用户照片只接受 `data:image/(png|jpeg|webp|gif);base64,`；
- 数组长度必须与声明的记录数一致；设备 / 来源索引必须越界检查。

### CSV 导出

- 以 `= + - @ Tab CR` 开头的非数字单元格前加 `'`，防止电子表格公式注入。

## 5. 加密备份

- 密钥派生：PBKDF2‑SHA‑256，16 字节随机盐，600,000 次迭代（OWASP 2023 建议值）。
- 加密：AES‑256‑GCM，12 字节随机 IV；GCM 认证保证篡改可被发现。
- 密码不被保存；忘记密码无法恢复。
- 需要安全上下文（HTTPS 或 localhost）；局域网 http 访问时该选项不可用并说明原因。

## 6. 存储的数据

| 位置 | 临时模式 | 本地档案模式 |
| --- | --- | --- |
| 内存 | 耳机记录表、设备档案 | 同左 |
| IndexedDB `soundarchive` | 无 | `archive`：耳机记录表（列式）、设备字段（无原始标识符）、来源名称、导入统计、设备档案（名称/颜色/购买信息/照片）；`lyrics`：用户自己粘贴的背景歌词（如有） |
| localStorage | `sa.prefs`（主题等界面偏好）、`sa.mode` | 同左 |
| Cache Storage | 应用程序文件（不含数据） | 同左 |

硬件标识符（`localIdentifier` / UDI）只保存 13 位十六进制指纹与前 5 位脱敏显示，从不保存原始值（e2e 检查 IndexedDB 中不含原始标识符）。

浏览器本地存储可能被系统清理（例如 Safari 对长期未访问网站的存储清理）、在隐私浏览模式下不可用或受配额限制。开启本地档案时应用会请求持久化存储授权，并在数据中心显示状态；请定期导出 `.soundarchive` 备份。

## 7. 分享与导出

- 分享卡片、PDF、CSV、备份全部由 Canvas / Blob 在本地生成，通过浏览器下载或系统分享面板（Web Share API）交给用户；从不经过截图服务或 PDF 服务。
- 分享卡片默认隐藏：具体日期（只显示年份）、购买价格相关数据；卡片永远不包含每日具体聆听时刻与设备唯一标识。
- 「原始耳机记录 CSV」包含精确的作息信息，需要用户勾选「我了解」后才能导出。
- 数据中心的样例默认以「第 N 天」、整点模糊与「设备 A/B」显示。来源名称中的人名（如「张三的iPhone」）在识别依据中被部分遮挡。

## 8. 外部链接

听力健康页面中的参考资料（WHO、Apple）以普通链接显示，只有用户主动点击才会在新标签页打开，并带有 `rel="noreferrer noopener"`；页面设置了 `Referrer-Policy: no-referrer`。

## 9. 报告安全问题

请通过仓库 Issues 报告（不要附带任何真实健康数据）。
