/// <reference lib="webworker" />
/**
 * Import worker. Receives a File (structured-cloned handle, not its bytes) and streams it.
 * Posts only: progress numbers, the final columnar tables (transferred, zero-copy) and
 * sanitized error codes. It never logs record content.
 */
import { runPipeline } from '../engine/pipeline';
import { fileByteSource, bufferByteSource } from '../engine/zip';
import { ImportError, tableBuffers } from '../engine/types';
import { demoScenario, generateSamples, healthXml } from '../engine/synthetic';

export type WorkerRequest =
  | { type: 'import'; file: File; chunkSize: number; maxRecords: number }
  | { type: 'demo'; todayDay: number; chunkSize: number };

const ctx = self as unknown as DedicatedWorkerGlobalScope;

ctx.onmessage = async (ev: MessageEvent<WorkerRequest>) => {
  const msg = ev.data;
  try {
    let result;
    if (msg.type === 'import') {
      result = await runPipeline(fileByteSource(msg.file), {
        fileName: msg.file.name,
        chunkSize: msg.chunkSize,
        maxRecords: msg.maxRecords,
        onProgress: (p) => ctx.postMessage({ type: 'progress', progress: p }),
      });
    } else {
      const sc = demoScenario(msg.todayDay);
      const samples = generateSamples(sc.options);
      // A few synthetic 7-day-limit notifications so the exposure page has events to show.
      const events = samples.filter((_, i) => i % 2600 === 1300).map((s) => ({ start: s.end, tz: s.tz }));
      const exportMs = (msg.todayDay + 0.5) * 86_400_000;
      const xml = healthXml(samples, { devices: sc.devices, exportMs, exportTz: 480, noisePerSample: 2, seed: 5, events });
      const bytes = new TextEncoder().encode(xml);
      result = await runPipeline(bufferByteSource(bytes), {
        fileName: 'SoundArchive 演示数据（合成）',
        chunkSize: msg.chunkSize,
        maxRecords: 5_000_000,
        onProgress: (p) => ctx.postMessage({ type: 'progress', progress: p }),
      });
      result.report.fileKind = 'demo';
      result.report.fileSize = bytes.byteLength;
    }
    ctx.postMessage({ type: 'done', result }, tableBuffers(result.table));
  } catch (e) {
    const code = e instanceof ImportError ? e.code : e instanceof RangeError ? 'OUT_OF_MEMORY' : 'UNKNOWN';
    ctx.postMessage({ type: 'error', code });
  }
};
