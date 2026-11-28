/**
 * Validates and normalises headphone records into a columnar RecordTable.
 *
 * Rules (see docs/DATA_RULES.md):
 *  - start/end must parse; end must be > start; duration ≤ 12 h; start ≤ exportDate + 1 day.
 *  - zero-length samples are counted but not stored (they contribute no time).
 *  - dB values outside 0–150, non-numeric or non-dB units keep their time but are flagged
 *    InvalidValue and excluded from every loudness statistic.
 *  - Only metadata KEY names are counted (for the transparency center); values are discarded.
 */
import { parseHealthDate } from './dates';
import { parseDeviceString } from './deviceString';
import type { Attrs, ScannerSink } from './healthXml';
import {
  HEADPHONE_EVENT_TYPE,
  HEADPHONE_TYPE,
  ImportError,
  RecordFlag,
  allocTable,
  growTable,
  type ExposureEvent,
  type ImportReport,
  type RawDevice,
  type RecordTable,
  type SourceInfo,
} from './types';

export const MAX_DURATION_MS = 12 * 3_600_000;
export const MAX_DEVICES = 4000;

export interface CollectorOptions {
  maxRecords: number;
}

export class RecordCollector implements ScannerSink {
  table: RecordTable = allocTable(8192);
  devices: RawDevice[] = [];
  sources: SourceInfo[] = [];
  events: ExposureEvent[] = [];
  private devByRaw = new Map<string, number>();
  private devByKey = new Map<string, number>();
  private srcByName = new Map<string, number>();
  private exportMs = NaN;
  readonly report: ImportReport;
  private readonly opts: CollectorOptions;

  constructor(report: ImportReport, opts: CollectorOptions) {
    this.report = report;
    this.opts = opts;
  }

  onRoot(attrs: Attrs) {
    if (attrs.locale) this.report.locale = attrs.locale.slice(0, 20);
  }

  onExportDate(v: string) {
    this.report.exportDate = v.slice(0, 40);
    this.exportMs = parseHealthDate(v).ms;
  }

  onOtherRecord() {
    this.report.totalRecordElements++;
    this.report.ignoredOtherRecords++;
  }

  onTarget(type: string, a: Attrs, meta: [string, string][]) {
    this.report.totalRecordElements++;
    for (const [k] of meta) {
      const key = k.slice(0, 80);
      this.report.metadataKeys[key] = (this.report.metadataKeys[key] ?? 0) + 1;
    }
    if (type === HEADPHONE_TYPE) {
      this.addSample(a.startDate, a.endDate, a.value, a.unit, a.device, a.sourceName, a.sourceVersion, 0);
    } else if (type === HEADPHONE_EVENT_TYPE) {
      this.addEvent(a);
    }
  }

  private deviceIndex(raw: string | undefined, sourceName: string | undefined): number {
    const cacheKey = raw ? `d:${raw}` : `s:${sourceName ?? ''}`;
    let idx = this.devByRaw.get(cacheKey);
    if (idx !== undefined) return idx;
    const dev = parseDeviceString(raw, sourceName);
    idx = this.devByKey.get(dev.key);
    if (idx === undefined) {
      if (this.devices.length >= MAX_DEVICES) {
        idx = this.deviceIndex(undefined, '__overflow__');
      } else {
        idx = this.devices.length;
        this.devices.push(dev);
        this.devByKey.set(dev.key, idx);
      }
    } else {
      // Same physical device seen with a different description (e.g. firmware update).
      const known = this.devices[idx];
      if (dev.software) known.software = dev.software;
      if (!known.name && dev.name) known.name = dev.name;
      for (const k of dev.fieldKeys) if (!known.fieldKeys.includes(k)) known.fieldKeys.push(k);
    }
    this.devByRaw.set(cacheKey, idx);
    return idx;
  }

  private sourceIndex(name: string | undefined, version: string | undefined): number {
    const n = (name ?? '').slice(0, 120);
    let idx = this.srcByName.get(n);
    if (idx === undefined) {
      idx = this.sources.length;
      this.sources.push({ name: n, versions: [] });
      this.srcByName.set(n, idx);
    }
    const s = this.sources[idx];
    if (version && s.versions.length < 50 && !s.versions.includes(version)) s.versions.push(version.slice(0, 40));
    return idx;
  }

  /** Adds one headphone exposure sample. Returns true when stored. */
  addSample(
    startS: string | undefined,
    endS: string | undefined,
    valueS: string | undefined,
    unit: string | undefined,
    device: string | undefined,
    sourceName: string | undefined,
    sourceVersion: string | undefined,
    extraFlags: number,
    fallbackTz = 0,
  ): boolean {
    const r = this.report;
    r.headphoneRecords++;
    const s = parseHealthDate(startS, fallbackTz);
    const e = parseHealthDate(endS, fallbackTz);
    if (!Number.isFinite(s.ms) || !Number.isFinite(e.ms) || e.ms < s.ms || e.ms - s.ms > MAX_DURATION_MS) {
      r.invalidRecords++;
      return false;
    }
    if (Number.isFinite(this.exportMs) && s.ms > this.exportMs + 86_400_000) {
      r.invalidRecords++;
      return false;
    }
    if (e.ms === s.ms) {
      r.zeroDuration++;
      return false;
    }
    const u = (unit ?? '').slice(0, 20);
    r.units[u || '(无)'] = (r.units[u || '(无)'] ?? 0) + 1;
    let flags = extraFlags;
    let v = valueS !== undefined && valueS !== '' ? Number(valueS) : NaN;
    const unitOk = u === '' || /db/i.test(u);
    if (!unitOk || !Number.isFinite(v) || v < 0 || v > 150) {
      v = NaN;
      flags |= RecordFlag.InvalidValue;
      r.invalidValues++;
    }
    const t = this.table;
    if (t.count >= this.opts.maxRecords) throw new ImportError('TOO_MANY_RECORDS', `> ${this.opts.maxRecords}`);
    if (t.count >= t.start.length) this.table = growTable(t, t.count + 1);
    const tt = this.table;
    const i = tt.count++;
    const di = this.deviceIndex(device, sourceName);
    tt.start[i] = s.ms;
    tt.end[i] = e.ms;
    tt.value[i] = v;
    tt.tz[i] = s.tz;
    tt.device[i] = di;
    tt.source[i] = this.sourceIndex(sourceName, sourceVersion);
    tt.flags[i] = flags;
    return true;
  }

  private addEvent(a: Attrs) {
    const s = parseHealthDate(a.startDate);
    const e = parseHealthDate(a.endDate);
    if (!Number.isFinite(s.ms)) return;
    this.report.exposureEvents++;
    if (this.events.length > 100_000) return;
    this.events.push({
      start: s.ms,
      end: Number.isFinite(e.ms) ? e.ms : s.ms,
      tz: s.tz,
      value: (a.value ?? '').slice(0, 120),
      source: (a.sourceName ?? '').slice(0, 120),
      device: a.device ? this.deviceIndex(a.device, a.sourceName) : -1,
    });
  }
}
