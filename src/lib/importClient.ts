/**
 * Starts an import in a Web Worker. Falls back to the main thread (with yielding) only if
 * module workers are unavailable. Cancel = worker.terminate(), which also frees its memory.
 */
import { runPipeline } from '../engine/pipeline';
import { bufferByteSource, fileByteSource } from '../engine/zip';
import { ImportError, type ImportErrorCode, type ImportProgress, type ParsedImport } from '../engine/types';

export interface DeviceProfileHint {
  constrained: boolean;
  chunkSize: number;
  maxRecords: number;
  label: string;
}

/** Memory strategy. iOS/iPadOS Safari kills tabs that use too much memory, so be conservative there. */
export function memoryProfile(): DeviceProfileHint {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const iOS = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && typeof navigator !== 'undefined' && navigator.maxTouchPoints > 1);
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  if (iOS || (mem !== undefined && mem <= 2)) {
    return { constrained: true, chunkSize: 1 << 20, maxRecords: 3_000_000, label: '移动设备低内存模式（1 MB 分块）' };
  }
  return { constrained: false, chunkSize: 4 << 20, maxRecords: 8_000_000, label: '桌面模式（4 MB 分块）' };
}

export interface ImportHandle {
  promise: Promise<ParsedImport>;
  cancel: () => void;
  usingWorker: boolean;
}

function createWorker(): Worker | null {
  try {
    return new Worker(new URL('../workers/import.worker.ts', import.meta.url), { type: 'module' });
  } catch {
    return null;
  }
}

function viaWorker(msg: unknown, onProgress: (p: ImportProgress) => void): ImportHandle | null {
  const w = createWorker();
  if (!w) return null;
  let settle: { reject: (e: unknown) => void } | null = null;
  const promise = new Promise<ParsedImport>((resolve, reject) => {
    settle = { reject };
    w.onmessage = (ev) => {
      const m = ev.data;
      if (m.type === 'progress') onProgress(m.progress);
      else if (m.type === 'done') {
        w.terminate();
        resolve(m.result);
      } else if (m.type === 'error') {
        w.terminate();
        reject(new ImportError(m.code as ImportErrorCode));
      }
    };
    w.onerror = (e) => {
      e.preventDefault();
      w.terminate();
      reject(new ImportError('UNKNOWN', 'worker error'));
    };
    w.postMessage(msg);
  });
  return {
    promise,
    usingWorker: true,
    cancel: () => {
      w.terminate();
      settle?.reject(new ImportError('CANCELLED'));
    },
  };
}

export function startFileImport(file: File, onProgress: (p: ImportProgress) => void): ImportHandle {
  const mp = memoryProfile();
  const h = viaWorker({ type: 'import', file, chunkSize: mp.chunkSize, maxRecords: mp.maxRecords }, onProgress);
  if (h) return h;
  // Main-thread fallback.
  let cancelled = false;
  return {
    usingWorker: false,
    cancel: () => {
      cancelled = true;
    },
    promise: runPipeline(fileByteSource(file), {
      fileName: file.name,
      chunkSize: mp.chunkSize,
      maxRecords: mp.maxRecords,
      onProgress,
      shouldCancel: () => cancelled,
      yieldFn: () => new Promise((r) => setTimeout(r, 0)),
    }),
  };
}

export function startDemoImport(todayDay: number, onProgress: (p: ImportProgress) => void): ImportHandle {
  const h = viaWorker({ type: 'demo', todayDay, chunkSize: 1 << 20 }, onProgress);
  if (h) return h;
  return {
    usingWorker: false,
    cancel: () => {},
    promise: (async () => {
      const { demoScenario, generateSamples, healthXml } = await import('../engine/synthetic');
      const sc = demoScenario(todayDay);
      const samples = generateSamples(sc.options);
      const xml = healthXml(samples, { devices: sc.devices, exportMs: (todayDay + 0.5) * 86_400_000, exportTz: 480, noisePerSample: 2, seed: 5 });
      const r = await runPipeline(bufferByteSource(new TextEncoder().encode(xml)), { fileName: 'SoundArchive 演示数据（合成）', chunkSize: 1 << 20, maxRecords: 5e6, onProgress });
      r.report.fileKind = 'demo';
      return r;
    })(),
  };
}

export const ERROR_TEXT: Record<ImportErrorCode, { title: string; hint: string }> = {
  EMPTY_FILE: { title: '文件是空的', hint: '请重新从「健康」App 导出，并确认文件已完整保存到「文件」App。' },
  NOT_ZIP: { title: '无法识别这个文件', hint: '请选择「健康」App 导出的 export.zip、其中的 export.xml，或 SoundArchive 备份文件。' },
  ZIP_CORRUPT: { title: '压缩包已损坏或不完整', hint: '可能是下载/传输中断。请重新导出，或解压后直接选择 export.xml。' },
  ZIP_ENCRYPTED: { title: '压缩包被加密', hint: '请使用「健康」App 原始导出的未加密 ZIP。' },
  ZIP_UNSUPPORTED_METHOD: { title: '不支持的压缩格式', hint: '请使用「健康」App 原始导出的 ZIP，或解压后选择 export.xml。' },
  ZIP_BOMB: { title: '压缩包异常，已安全中止', hint: '解压后体积远超声明大小或压缩比异常（可能是恶意压缩包）。为保护设备，处理已停止。' },
  ZIP_NO_EXPORT: { title: '压缩包里没有找到健康数据', hint: '没有找到包含 <HealthData> 的 XML 文件。请确认这是「导出所有健康数据」生成的文件。' },
  XML_NOT_HEALTH: { title: '这不是 Apple 健康导出文件', hint: 'XML 根元素不是 HealthData。' },
  XML_MALFORMED: { title: 'XML 结构异常', hint: '文件可能已损坏，请重新导出。' },
  XML_TAG_TOO_LARGE: { title: 'XML 结构异常，已安全中止', hint: '发现异常巨大的标签，文件可能已损坏或被篡改。' },
  TOO_MANY_RECORDS: { title: '耳机记录数量超出本设备的处理上限', hint: '请在电脑浏览器上导入，或导入更短时间范围的 CSV。' },
  CSV_INVALID: { title: 'CSV 格式无法识别', hint: '需要至少包含「开始时间」与「结束时间/时长」列。详见使用指南。' },
  BACKUP_INVALID: { title: '备份文件无效或已损坏', hint: '请确认这是 SoundArchive 导出的 .soundarchive / JSON 备份。' },
  BACKUP_PASSWORD: { title: '密码错误或需要密码', hint: '这是加密备份，请输入创建备份时设置的密码。' },
  BACKUP_VERSION: { title: '备份版本过新', hint: '这个备份来自更新版本的 SoundArchive，请先更新应用。' },
  OUT_OF_MEMORY: { title: '设备内存不足', hint: '浏览器可用内存不够。请关闭其他标签页后重试，或改用电脑处理后导出 .soundarchive 备份再在手机上恢复。' },
  CANCELLED: { title: '已取消', hint: '没有任何数据被保存。' },
  READ_FAILED: { title: '读取文件失败', hint: 'iOS 上请先将文件「存储到文件」App 的本机位置，再重新选择。' },
  UNKNOWN: { title: '处理时出现意外错误', hint: '请重试。错误详情不会包含你的健康数据。' },
};
