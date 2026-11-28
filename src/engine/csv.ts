/**
 * Optional CSV import of headphone samples.
 *
 * Accepted columns (header names are case-insensitive, several aliases each):
 *   start  : startDate | start | 开始时间 | 开始 | Date | Start
 *   end    : endDate | end | 结束时间 | 结束 | End
 *   value  : value | dB | dBASPL | 分贝 | Headphone Audio Exposure (dBASPL) | level
 *   device : device | 设备 | headphones | 耳机
 *   source : sourceName | source | 来源
 *   unit   : unit | 单位
 *   duration (seconds or minutes) can replace `end`: duration_s | duration_min | 时长(秒) | 时长(分钟)
 * Dates: "YYYY-MM-DD HH:MM:SS +ZZZZ" or ISO 8601. Dates without an offset use the browser's
 * current offset (shown as a warning in the report).
 */
import { RecordCollector } from './collector';
import { ImportError, RecordFlag, emptyReport, type ParsedImport } from './types';
import { dedupeAndSort } from './dedupe';
import { formatHealthDate, parseHealthDate } from './dates';

export function parseCsvRows(text: string, maxRows = 5_000_000): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let q = false;
  let i = 0;
  if (text.charCodeAt(0) === 0xfeff) i = 1;
  // Detect delimiter from the first line.
  const firstLine = text.slice(i, text.indexOf('\n', i) === -1 ? undefined : text.indexOf('\n', i));
  const delim = (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ';' : firstLine.includes('\t') && !firstLine.includes(',') ? '\t' : ',';
  for (; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else q = false;
      } else field += c;
    } else if (c === '"') q = true;
    else if (c === delim) {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      field = '';
      if (row.length > 1 || row[0] !== '') rows.push(row);
      row = [];
      if (rows.length > maxRows) throw new ImportError('TOO_MANY_RECORDS', 'csv rows');
    } else field += c;
  }
  if (field !== '' || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

const ALIASES: Record<string, string[]> = {
  start: ['startdate', 'start', '开始时间', '开始', 'date', 'start date', 'starttime'],
  end: ['enddate', 'end', '结束时间', '结束', 'end date', 'endtime'],
  value: ['value', 'db', 'dbaspl', '分贝', 'headphone audio exposure (dbaspl)', 'headphone audio exposure', 'level', 'db(a)'],
  device: ['device', '设备', 'headphones', '耳机', 'device name'],
  source: ['sourcename', 'source', '来源'],
  unit: ['unit', '单位'],
  durS: ['duration_s', 'duration (s)', 'duration', '时长(秒)', 'seconds'],
  durMin: ['duration_min', 'duration (min)', '时长(分钟)', 'minutes'],
};

export function importCsv(text: string, fileName: string, fileSize: number, maxRecords: number): ParsedImport {
  const t0 = Date.now();
  const report = emptyReport(fileName, fileSize, 'csv');
  const rows = parseCsvRows(text);
  if (rows.length < 2) throw new ImportError('CSV_INVALID', 'no data rows');
  const header = rows[0].map((h) => h.trim().toLowerCase());
  const col = (k: string) => header.findIndex((h) => ALIASES[k].includes(h));
  const cStart = col('start');
  const cEnd = col('end');
  const cVal = col('value');
  const cDev = col('device');
  const cSrc = col('source');
  const cUnit = col('unit');
  const cDurS = col('durS');
  const cDurM = col('durMin');
  if (cStart < 0 || (cEnd < 0 && cDurS < 0 && cDurM < 0)) throw new ImportError('CSV_INVALID', 'missing start/end columns');

  const fallbackTz = -new Date().getTimezoneOffset();
  const collector = new RecordCollector(report, { maxRecords });
  let noOffset = 0;
  for (let r = 1; r < rows.length; r++) {
    const row = rows[r];
    const startS = row[cStart]?.trim();
    let endStr = cEnd >= 0 ? row[cEnd]?.trim() || undefined : undefined;
    if (startS && !/([+-]\d{2}:?\d{2}|Z)\s*$/i.test(startS)) noOffset++;
    if (!endStr && startS && (cDurS >= 0 || cDurM >= 0)) {
      // Duration column instead of an end date: end = start + duration, same offset.
      const dur = cDurS >= 0 ? Number(row[cDurS]) : Number(row[cDurM]) * 60;
      const st = parseHealthDate(startS, fallbackTz);
      if (Number.isFinite(dur) && Number.isFinite(st.ms)) endStr = formatHealthDate(st.ms + dur * 1000, st.tz);
    }
    collector.addSample(
      startS,
      endStr,
      cVal >= 0 ? row[cVal]?.trim() : undefined,
      cUnit >= 0 ? row[cUnit]?.trim() : 'dBASPL',
      cDev >= 0 ? row[cDev]?.trim() || undefined : undefined,
      cSrc >= 0 ? row[cSrc]?.trim() || 'CSV' : 'CSV',
      undefined,
      RecordFlag.FromCsv,
      fallbackTz,
    );
  }
  report.totalRecordElements = rows.length - 1;
  if (noOffset > 0) report.warnings.push(`CSV_NO_OFFSET:${noOffset}`);
  const { table, duplicates, overlaps } = dedupeAndSort(collector.table);
  report.duplicateRecords = duplicates;
  report.overlapMerged = overlaps;
  report.unknownDeviceRecords = countUnknown(table.device, collector.devices.map((d) => d.missing));
  report.bytesScanned = text.length;
  report.durationMs = Date.now() - t0;
  return { table, devices: collector.devices, sources: collector.sources, events: collector.events, report };
}

export function countUnknown(device: Uint16Array, missing: boolean[]): number {
  let n = 0;
  for (let i = 0; i < device.length; i++) if (missing[device[i]]) n++;
  return n;
}
