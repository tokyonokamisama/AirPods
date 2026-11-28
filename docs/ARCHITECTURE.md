# 技术架构说明

## 1. 总体架构

SoundArchive 是**纯静态前端应用**。Node.js 只用于开发、测试与构建；运行时没有任何服务端组件。

```
┌──────────────────────────── 浏览器（同一台设备） ────────────────────────────┐
│                                                                                │
│  File API（用户选择的文件，不上传）                                            │
│      │  file.slice() 分块                                                     │
│      ▼                                                                         │
│  ┌──────────────── Web Worker：import.worker ────────────────┐                │
│  │ zip.ts        EOCD/ZIP64 → 中央目录 → 定位 HealthData XML  │                │
│  │               → 只流式解压这一个条目（fflate Inflate）      │                │
│  │ TextDecoder(stream)                                         │                │
│  │ healthXml.ts  专用 SAX 风格扫描器：只解析耳机记录的属性     │                │
│  │ collector.ts  校验 / 标准化 → 列式 TypedArray 表            │                │
│  │ dedupe.ts     排序 + 去重 + 重叠计数                        │                │
│  └───────────────────────────┬────────────────────────────────┘                │
│        postMessage（进度数字 / 列式表，ArrayBuffer 零拷贝转移）                 │
│                              ▼                                                 │
│  store（zustand） ── Dataset + DeviceProfile[]                                 │
│      │                                                                         │
│      ├─ stats/cube.ts   一次性构建「设备 × 本地日 × 小时」立方体               │
│      ├─ stats/query.ts  任意时间范围查询（毫秒级）                              │
│      ├─ pages/*         React 页面 + ECharts（按需加载）                       │
│      ├─ export/*        Canvas 渲染分享卡片 / PDF，本地 CSV / 备份              │
│      └─ persist/*       IndexedDB（仅本地档案模式）                             │
│                                                                                │
│  Service Worker：只缓存应用自身文件，只处理同源 GET                             │
└────────────────────────────────────────────────────────────────────────────────┘
```

## 2. 技术栈与依赖调整

| 需求中的技术 | 实际使用 | 说明 |
| --- | --- | --- |
| React + TypeScript + Vite | React 19 · TypeScript 5.9 · Vite 8 | — |
| Tailwind CSS | Tailwind 4（`@tailwindcss/vite`） | 主题全部通过 CSS 变量实现 |
| Motion / Framer Motion | `motion` 14 | 统一 `MotionConfig`，尊重系统与用户的动画设置 |
| Apache ECharts | ECharts 6（按需注册组件） | 分析页按需懒加载；首页不加载 ECharts |
| Web Worker | 原生 module worker | 不支持时回退到主线程分块处理（带 yield） |
| IndexedDB | 自写 50 行封装 | 不引入额外依赖 |
| 流式 ZIP 库 | **fflate 的流式 `Inflate` + 自写随机访问 ZIP 读取器** | 见 2.1 |
| SAX 风格 XML 解析库 | **自写专用扫描器**（仍保留 `saxes` 作为基准对照） | 见 2.2 |
| PWA | **自写 Service Worker（约 60 行）+ 构建插件生成预缓存清单** | 不使用 Workbox，确保可审计、无 CDN |
| PDF | **自写最小 PDF 写入器**（JPEG 页面） | 不引入 jsPDF 等库 |
| 截图 / 图片导出 | **Canvas 2D 直接绘制** | 不使用 html-to-image（避免 foreignObject 在 Safari 上的兼容问题） |
| Vitest / Playwright | Vitest 5 · Playwright 1.63 | — |

### 2.1 为什么 ZIP 不整体解压

多年的 Apple 健康导出解压后可达数 GB（`export.xml`、`export_cda.xml`、运动路线 GPX、心电图 CSV……）。我们只需要一个条目，因此：

1. 读取文件末尾的 End Of Central Directory（支持 ZIP64 定位器与 ZIP64 EOCD）；
2. 读取并校验中央目录（大小与条目数有上限）；
3. 对 `.xml` 候选条目（排除 `_cda.xml`、运动路线等）**嗅探前 8 KB** 是否包含 `<HealthData` 根元素——这样无论文件名是 `export.xml` 还是本地化名称都能识别；
4. 只对选中的条目执行 `File.slice()` 分块读取 → fflate 流式 `Inflate`。

内存峰值 ≈ 一个压缩块 + 一个解压块，与文件大小无关。

### 2.2 为什么没有直接使用通用 SAX 库

通用 SAX 解析器会对**每一个元素的每一个属性**做分词与实体解码。一份多年的导出包含数百万条 `<Record>`，其中耳机记录通常不足 1%。专用扫描器的策略：

- 对每个 `<Record` 只做一次廉价的 `type="…"` 前缀比较；
- 只有目标类型才完整解析属性与 `<MetadataEntry>` 子元素；
- DOCTYPE（含内部子集）作为不透明块跳过，**从不展开自定义实体**。

**实测（`npm run bench`，同一份 153 MB 合成 XML，两种实现找到的耳机记录数完全一致 14,571 条）：**

| 实现 | 吞吐量（预热后） |
| --- | --- |
| saxes 6.0 | 57–80 MB/s |
| SoundArchive 扫描器 | **355 MB/s（约 5×）** |

开发过程中第一版扫描器在每个标签上调用 `indexOf("'")`，由于导出文件几乎没有单引号，每次都会扫描到缓冲区末尾，导致 O(n²) 退化、比 saxes 慢 10 倍——正是基准测试发现了这个问题，修复为单次前向扫描。

## 3. Apple 健康导出格式分析

### 3.1 文件结构

```
export.zip
└── apple_health_export/
    ├── export.xml          ← 主数据（本应用唯一读取的文件）
    ├── export_cda.xml      ← 临床文档，忽略
    ├── workout-routes/     ← GPX，忽略
    └── electrocardiograms/ ← CSV，忽略
```

### 3.2 export.xml

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE HealthData [ …内部 DTD… ]>
<HealthData locale="zh_CN">
 <ExportDate value="2026-01-02 20:00:00 +0800"/>
 <Me HKCharacteristicTypeIdentifierDateOfBirth="…" …/>          ← 不读取
 <Record type="HKQuantityTypeIdentifierHeadphoneAudioExposure"
         sourceName="…的iPhone" sourceVersion="17.4"
         device="&lt;&lt;HKDevice: 0x…&gt;, name:AirPods Pro, manufacturer:Apple Inc., model:…, localIdentifier:…&gt;"
         unit="dBASPL" creationDate="…" startDate="2024-05-01 08:00:00 +0800"
         endDate="2024-05-01 08:25:00 +0800" value="68.5">
  <MetadataEntry key="…" value="…"/>
 </Record>
 <Record type="HKCategoryTypeIdentifierHeadphoneAudioExposureEvent" … value="HKCategoryValueHeadphoneAudioExposureEvent…"/>
 …数百万条其他类型记录（步数、心率…）——只计数，不解析…
</HealthData>
```

### 3.3 字段使用与验证状态

| 字段 | 用途 | 处理 |
| --- | --- | --- |
| `type` | 筛选 | 只接受 `HKQuantityTypeIdentifierHeadphoneAudioExposure` 与 `HKCategoryTypeIdentifierHeadphoneAudioExposureEvent` |
| `startDate` / `endDate` | 时长、本地时间 | 手写解析 `YYYY-MM-DD HH:MM:SS ±HHMM`（Safari 的 `Date` 不接受这种格式）；同时兼容 ISO 8601 |
| `value` + `unit` | 音频暴露 dB | 单位应为 `dBASPL`（HealthKit 文档：decibelAWeightedSoundPressureLevel）；非 dB 单位或数值异常 → 标记无效，但保留时长 |
| `device` | 设备识别 | 见 3.4 |
| `sourceName` / `sourceVersion` | 无设备字段时的分组 | iPhone / Apple Watch 名称**从不**被当作耳机型号 |
| `creationDate` | 不用于统计 | — |
| `MetadataEntry` | 透明度中心 | 只统计键名出现次数，值被丢弃；不假设任何特定键存在 |

**验证说明：** 字段语义依据 Apple HealthKit 文档与公开的导出结构（多个开源解析项目）确认。**公开资料中没有找到 AirPods 耳机记录 `device` 字段的完整样例**，因此设备解析器不依赖任何特定字段存在，所有字段名都会被记录在透明度中心中，便于用户自行核对。

### 3.4 设备识别

1. 解析 HKDevice 描述字符串为键值对（`name`、`manufacturer`、`model`、`hardware`、`software`、`localIdentifier`/UDI…）。
2. 设备分组键：有标识符时使用标识符的不可逆指纹（因此两副同型号耳机可以区分）；否则使用 名称+型号+硬件+制造商；无设备字段时按来源分组为「未知设备」。
3. 型号判断：
   - `model` 字段与社区整理的 Apple 蓝牙产品 ID（如 `0x200E`）或 Apple 型号编号（如 `A2084`）匹配；部分较新代码标记为「未充分验证」，最多给出「低可信度」；
   - `hardware` / `name` 文本匹配；名称可被用户修改，因此单独依据名称最多「中等可信度」；只能确定系列（如「AirPods Pro」）时显示「代数未知」；
   - 两者一致 → 高可信度；冲突 → 以型号代码为准并说明原因；
   - 都无法判断 → 「未知设备」/「其他蓝牙耳机」，**绝不编造具体型号**。
4. 用户可以重命名、手动指定型号（标记为「用户指定」）、合并、拆分（最细到原始设备）、排除。

### 3.5 产品图片

- AirPods 产品图取自 apple.com/airpods/compare（透明背景 PNG，按页面 CSS 选择器确认对应型号），裁边后转为 WebP 存放在 `public/products/`（共约 426 KB），由 Service Worker 预缓存，运行时不联网。版权归 Apple，见 `public/products/NOTICE.txt`。
- 显示规则（`productPhoto()`，有单元测试）：只有能确定具体产品时才用照片。「AirPods（代数未知）」因各代外观不同而显示示意图；AirPods Pro / Max 系列外观一致，仅确定系列时也可用系列照片；AirPods 第一代与第二代外观相同共用照片；AirPods Pro 第一代使用外观接近的 Pro 2 照片。
- AirPods Max 有官方照片的配色：午夜色、星光色、蓝色、紫色、橙色；第一代的深空灰、银色、天蓝色、粉色、绿色目前官网没有图片，显示示意图。
- Beats（apple.com 已无 Beats 页面）、Sony、Bose、未知设备使用原创示意图。用户也可以为任意耳机导入自己的照片（只保存在本机）。

## 4. 数据模型

- **列式记录表 `RecordTable`**：`start/end`(Float64)、`value`(Float32)、`tz`(Int16)、`device/source`(Uint16)、`flags`(Uint8)。每条约 27 字节，100 万条约 27 MB，可零拷贝从 Worker 转移。
- **`RawDevice`**：解析后的设备字段（不含原始标识符）。
- **`DeviceProfile`**：用户可编辑层（名称、颜色、型号、购买信息、照片、合并关系、排除）。
- **`Cube`**：`(设备数 + 1) × 天数 × 24` 的秒数、能量和、有效分贝秒数；外加每日 dB 直方图与连续聆听片段。最后一行是所有未排除设备的**时间并集**。

统计规则详见 [DATA_RULES.md](DATA_RULES.md)。

## 5. 性能

| 场景 | 结果（Chromium，4 核容器） |
| --- | --- |
| 297.6 MB XML（14.2 MB zip）导入 | Worker 用时 4.2 s |
| 1.0 GB XML（45.5 MB zip，249 万条记录）导入 | Worker 用时 12.3 s；导入后主线程 JS 堆 23 MB |
| 100 万条耳机记录：去重排序 / 构建立方体 / 全时段查询 | 389 ms / 712 ms（立方体 7.1 MB）/ 每次约 8 ms |
| 200 万条耳机记录 | 604 ms / 1,171 ms（14.2 MB） |

移动设备策略（`lib/importClient.ts`）：iPhone / iPad（及 `deviceMemory ≤ 2`）使用 1 MB 分块、记录上限 300 万条；桌面 4 MB 分块、上限 800 万条。超过上限会给出明确提示，而不是让标签页崩溃。

## 6. 主题与视觉系统

- 9 套主题，每套都有浅色与深色变体；Adaptive 根据最常用耳机的颜色（或 AirPods Max 机身配色）混合生成。
- 所有颜色通过 CSS 变量下发（CSSOM，符合 CSP）。
- 图表分类配色使用经过色盲安全验证的固定顺序 8 色（在本应用的浅/深色表面上验证：相邻 CVD ΔE ≥ 10.1，正常视觉 ΔE ≥ 20.5）。颜色跟随设备而不是排名。浅色模式下部分颜色对比度 < 3:1，因此每个多系列图表都带有文字图例与「表格」视图。
- 图表不使用双 Y 轴；dB 趋势与时长分开绘制。

## 7. 安全设计

见 [PRIVACY_SECURITY.md](PRIVACY_SECURITY.md)。
