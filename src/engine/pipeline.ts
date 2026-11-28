/**
 * Import pipeline. Runs inside the Web Worker (or on the main thread as a fallback).
 *
 *   ByteSource ──slice──▶ [ZIP: streaming inflate] ──bytes──▶ TextDecoder(stream) ──text──▶ HealthXmlScanner
 *                                                                                        │
 *                                                              RecordCollector ◀─────────┘
 *                                                                     │
 *                                                       dedupeAndSort → ParsedImport
 *
 * Every progress number reported is a real measured quantity (bytes read / inflated, records
 * seen). Stages whose total work is unknown report `fraction: null` (indeterminate).
 */
import { RecordCollector } from './collector';
import { countUnknown, importCsv } from './csv';
import { dedupeAndSort } from './dedupe';
import { HealthXmlScanner } from './healthXml';
import { findHealthExportEntry, isZip, listZipEntries, streamZipEntry, type ByteSource } from './zip';
import {
  HEADPHONE_EVENT_TYPE,
  HEADPHONE_TYPE,
  ImportError,
  emptyReport,
  type ImportProgress,
  type ParsedImport,
} from './types';

export interface PipelineOptions {
  fileName: string;
  /** Read granularity. Smaller on memory-constrained devices (iPhone). */
  chunkSize: number;
  maxRecords: number;
  onProgress?: (p: ImportProgress) => void;
  shouldCancel?: () => boolean;
  /** Called between chunks so a main-thread fallback can yield to the UI. */
  yieldFn?: () => Promise<void>;
}

export type DetectedKind = 'zip' | 'xml' | 'csv' | 'backup' | 'unknown';

const decoderLatin = new TextDecoder('utf-8');

export async function detectKind(src: ByteSource, fileName: string): Promise<DetectedKind> {
  if (src.size === 0) throw new ImportError('EMPTY_FILE');
  if (await isZip(src)) return 'zip';
  const head = decoderLatin.decode(await src.read(0, Math.min(src.size, 4096))).replace(/^﻿/, '');
  const trimmed = head.trimStart();
  if (trimmed.startsWith('<?xml') || trimmed.startsWith('<HealthData') || trimmed.startsWith('<!DOCTYPE')) return 'xml';
  if (/^\{\s*"format"\s*:\s*"soundarchive"/.test(trimmed) || /\.soundarchive$/i.test(fileName)) return 'backup';
  // gzip magic (compressed .soundarchive)
  const b = await src.read(0, 2);
  if (b[0] === 0x1f && b[1] === 0x8b) return 'backup';
  if (/\.csv$/i.test(fileName) || /^[^\n<]*(start|开始)[^\n]*,/i.test(trimmed)) return 'csv';
  return 'unknown';
}

export async function runPipeline(src: ByteSource, opts: PipelineOptions): Promise<ParsedImport> {
  const t0 = Date.now();
  const kind = await detectKind(src, opts.fileName);
  if (kind === 'csv') {
    opts.onProgress?.(progress('reading', null, 0, src.size));
    const text = new TextDecoder('utf-8').decode(await src.read(0, src.size));
    opts.onProgress?.(progress('extracting', null, src.size, src.size));
    return importCsv(text, opts.fileName, src.size, opts.maxRecords);
  }
  if (kind === 'backup') throw new ImportError('BACKUP_INVALID', 'backup must be restored via backup flow');
  if (kind === 'unknown') throw new ImportError('NOT_ZIP', 'unrecognised file');

  const report = emptyReport(opts.fileName, src.size, kind);
  const collector = new RecordCollector(report, { maxRecords: opts.maxRecords });
  const scanner = new HealthXmlScanner([HEADPHONE_TYPE, HEADPHONE_EVENT_TYPE], collector);
  const decoder = new TextDecoder('utf-8', { fatal: false });

  let lastEmit = 0;
  let bytesRead = 0;
  let inflated = 0;
  let inflatedTotal: number | null = null;
  const emit = (force = false) => {
    const now = Date.now();
    if (!force && now - lastEmit < 80) return;
    lastEmit = now;
    const total = kind === 'zip' ? compressedTotal : src.size;
    opts.onProgress?.({
      stage: 'scanning',
      fraction: total > 0 ? Math.min(1, bytesRead / total) : null,
      bytesRead,
      bytesTotal: total,
      inflatedBytes: inflated,
      inflatedTotal,
      recordsSeen: report.totalRecordElements,
      headphoneRecords: report.headphoneRecords,
      devicesFound: collector.devices.length,
    });
  };
  let compressedTotal = src.size;

  const consume = async (bytes: Uint8Array) => {
    scanner.push(decoder.decode(bytes, { stream: true }));
    emit();
    if (opts.yieldFn) await opts.yieldFn();
  };

  try {
    if (kind === 'zip') {
      opts.onProgress?.(progress('reading', null, 0, src.size));
      const entries = await listZipEntries(src);
      opts.onProgress?.({ ...progress('unzipping', null, 0, src.size), message: `${entries.length}` });
      const entry = await findHealthExportEntry(src, entries);
      if (!entry) throw new ImportError('ZIP_NO_EXPORT');
      report.entryName = entry.name.slice(0, 200);
      compressedTotal = entry.compressedSize;
      inflatedTotal = entry.uncompressedSize || null;
      await streamZipEntry(src, entry, {
        chunkSize: opts.chunkSize,
        shouldCancel: opts.shouldCancel,
        onProgress(c, inf) {
          bytesRead = c;
          inflated = inf;
        },
        onChunk: consume,
      });
    } else {
      for (let off = 0; off < src.size; off += opts.chunkSize) {
        if (opts.shouldCancel?.()) throw new ImportError('CANCELLED');
        const buf = await src.read(off, opts.chunkSize);
        bytesRead = off + buf.length;
        inflated = bytesRead;
        await consume(buf);
      }
    }
    scanner.push(decoder.decode());
    const { truncated } = scanner.end();
    report.truncated = truncated;
    if (truncated) report.warnings.push('XML_TRUNCATED');
  } catch (e) {
    if (e instanceof ImportError) throw e;
    if (e instanceof RangeError) throw new ImportError('OUT_OF_MEMORY');
    throw new ImportError('UNKNOWN', e instanceof Error ? e.name : 'error');
  }
  emit(true);
  report.bytesScanned = inflated;

  opts.onProgress?.({ ...progress('devices', null, bytesRead, compressedTotal), devicesFound: collector.devices.length, headphoneRecords: report.headphoneRecords, recordsSeen: report.totalRecordElements });
  opts.onProgress?.({ ...progress('normalizing', null, bytesRead, compressedTotal), devicesFound: collector.devices.length, headphoneRecords: report.headphoneRecords, recordsSeen: report.totalRecordElements });
  const { table, duplicates, overlaps } = dedupeAndSort(collector.table);
  report.duplicateRecords = duplicates;
  report.overlapMerged = overlaps;
  report.unknownDeviceRecords = countUnknown(table.device, collector.devices.map((d) => d.missing));
  report.durationMs = Date.now() - t0;
  if (report.headphoneRecords === 0) report.warnings.push('NO_HEADPHONE_RECORDS');
  return { table, devices: collector.devices, sources: collector.sources, events: collector.events, report };
}

function progress(stage: ImportProgress['stage'], fraction: number | null, bytesRead: number, total: number): ImportProgress {
  return {
    stage,
    fraction,
    bytesRead,
    bytesTotal: total,
    inflatedBytes: 0,
    inflatedTotal: null,
    recordsSeen: 0,
    headphoneRecords: 0,
    devicesFound: 0,
  };
}
