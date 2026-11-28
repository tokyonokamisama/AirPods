/**
 * Core data types for the SoundArchive engine.
 *
 * Records are stored COLUMNAR in typed arrays — this keeps one million headphone samples
 * at roughly 27 MB instead of hundreds of MB of JS objects, and lets the whole table be
 * transferred from the Web Worker to the UI thread without copying.
 */

export const HEADPHONE_TYPE = 'HKQuantityTypeIdentifierHeadphoneAudioExposure';
export const HEADPHONE_EVENT_TYPE = 'HKCategoryTypeIdentifierHeadphoneAudioExposureEvent';

/** Bit flags stored per record. */
export const RecordFlag = {
  /** dB value missing / non-numeric / out of plausible range / non-dB unit. Time still counts. */
  InvalidValue: 1,
  /** Record came from a user-supplied CSV rather than an Apple Health export. */
  FromCsv: 2,
} as const;

export interface RecordTable {
  count: number;
  /** UTC milliseconds. */
  start: Float64Array;
  /** UTC milliseconds. */
  end: Float64Array;
  /** dB(A) SPL, NaN when invalid. */
  value: Float32Array;
  /** UTC offset (minutes) written in the record's startDate, e.g. +480 for +0800. */
  tz: Int16Array;
  /** Index into `RawDevice[]`. */
  device: Uint16Array;
  /** Index into `SourceInfo[]`. */
  source: Uint16Array;
  flags: Uint8Array;
}

/**
 * Parsed fields of a HealthKit `device` attribute.
 * Apple serialises HKDevice as e.g.
 *   <<HKDevice: 0x…>, name:AirPods Pro, manufacturer:Apple Inc., model:…, localIdentifier:…>
 * Field presence varies by iOS version and accessory; nothing is assumed.
 */
export interface RawDevice {
  /** Stable key used for grouping. Never contains raw hardware identifiers. */
  key: string;
  name?: string;
  manufacturer?: string;
  model?: string;
  hardware?: string;
  software?: string;
  firmware?: string;
  /** Short non-reversible fingerprint of localIdentifier / UDI, if present. */
  idFingerprint?: string;
  /** Masked display of the identifier, e.g. "D8-1C-••-••". */
  idMasked?: string;
  /** Names of every field we saw in the device string (for the transparency center). */
  fieldKeys: string[];
  /** True when the record had no device attribute at all. */
  missing: boolean;
  /** sourceName used when the device attribute is missing. */
  viaSource?: string;
}

export interface SourceInfo {
  name: string;
  versions: string[];
}

export interface ExposureEvent {
  start: number;
  end: number;
  tz: number;
  /** HKCategoryValue… string as written by Apple. */
  value: string;
  source: string;
  device: number;
}

export interface ImportReport {
  fileName: string;
  fileSize: number;
  fileKind: 'zip' | 'xml' | 'csv' | 'backup' | 'demo';
  /** Name of the XML entry inside the zip, if any. */
  entryName?: string;
  /** Uncompressed XML bytes actually scanned. */
  bytesScanned: number;
  exportDate?: string;
  locale?: string;
  totalRecordElements: number;
  headphoneRecords: number;
  ignoredOtherRecords: number;
  exposureEvents: number;
  invalidRecords: number;
  invalidValues: number;
  zeroDuration: number;
  duplicateRecords: number;
  overlapMerged: number;
  unknownDeviceRecords: number;
  metadataKeys: Record<string, number>;
  units: Record<string, number>;
  truncated: boolean;
  durationMs: number;
  warnings: string[];
}

export function emptyReport(fileName: string, fileSize: number, fileKind: ImportReport['fileKind']): ImportReport {
  return {
    fileName,
    fileSize,
    fileKind,
    bytesScanned: 0,
    totalRecordElements: 0,
    headphoneRecords: 0,
    ignoredOtherRecords: 0,
    exposureEvents: 0,
    invalidRecords: 0,
    invalidValues: 0,
    zeroDuration: 0,
    duplicateRecords: 0,
    overlapMerged: 0,
    unknownDeviceRecords: 0,
    metadataKeys: {},
    units: {},
    truncated: false,
    durationMs: 0,
    warnings: [],
  };
}

export interface ParsedImport {
  table: RecordTable;
  devices: RawDevice[];
  sources: SourceInfo[];
  events: ExposureEvent[];
  report: ImportReport;
}

export type ImportStage =
  | 'reading'
  | 'unzipping'
  | 'scanning'
  | 'extracting'
  | 'devices'
  | 'normalizing'
  | 'stats'
  | 'done';

export interface ImportProgress {
  stage: ImportStage;
  /** 0..1, or null for indeterminate. */
  fraction: number | null;
  bytesRead: number;
  bytesTotal: number | null;
  inflatedBytes: number;
  inflatedTotal: number | null;
  recordsSeen: number;
  headphoneRecords: number;
  devicesFound: number;
  message?: string;
}

/** Error codes — messages are mapped to Chinese in the UI. Never contain record content. */
export type ImportErrorCode =
  | 'EMPTY_FILE'
  | 'NOT_ZIP'
  | 'ZIP_CORRUPT'
  | 'ZIP_ENCRYPTED'
  | 'ZIP_UNSUPPORTED_METHOD'
  | 'ZIP_BOMB'
  | 'ZIP_NO_EXPORT'
  | 'XML_NOT_HEALTH'
  | 'XML_MALFORMED'
  | 'XML_TAG_TOO_LARGE'
  | 'TOO_MANY_RECORDS'
  | 'CSV_INVALID'
  | 'BACKUP_INVALID'
  | 'BACKUP_PASSWORD'
  | 'BACKUP_VERSION'
  | 'OUT_OF_MEMORY'
  | 'CANCELLED'
  | 'READ_FAILED'
  | 'UNKNOWN';

export class ImportError extends Error {
  readonly code: ImportErrorCode;
  constructor(code: ImportErrorCode, detail?: string) {
    // detail must never include health-record content — only structural info (offsets, sizes).
    super(detail ? `${code}: ${detail}` : code);
    this.code = code;
    this.name = 'ImportError';
  }
}

export function allocTable(capacity: number): RecordTable {
  return {
    count: 0,
    start: new Float64Array(capacity),
    end: new Float64Array(capacity),
    value: new Float32Array(capacity),
    tz: new Int16Array(capacity),
    device: new Uint16Array(capacity),
    source: new Uint16Array(capacity),
    flags: new Uint8Array(capacity),
  };
}

export function growTable(t: RecordTable, minCapacity: number): RecordTable {
  if (t.start.length >= minCapacity) return t;
  const cap = Math.max(minCapacity, Math.ceil(t.start.length * 1.6) + 1024);
  const n = allocTable(cap);
  n.count = t.count;
  n.start.set(t.start.subarray(0, t.count));
  n.end.set(t.end.subarray(0, t.count));
  n.value.set(t.value.subarray(0, t.count));
  n.tz.set(t.tz.subarray(0, t.count));
  n.device.set(t.device.subarray(0, t.count));
  n.source.set(t.source.subarray(0, t.count));
  n.flags.set(t.flags.subarray(0, t.count));
  return n;
}

/** Returns a table whose arrays are exactly `count` long (so buffers can be transferred / stored compactly). */
export function compactTable(t: RecordTable): RecordTable {
  const c = t.count;
  return {
    count: c,
    start: t.start.slice(0, c),
    end: t.end.slice(0, c),
    value: t.value.slice(0, c),
    tz: t.tz.slice(0, c),
    device: t.device.slice(0, c),
    source: t.source.slice(0, c),
    flags: t.flags.slice(0, c),
  };
}

export function tableBuffers(t: RecordTable): ArrayBuffer[] {
  return [t.start, t.end, t.value, t.tz, t.device, t.source, t.flags].map((a) => a.buffer as ArrayBuffer);
}
