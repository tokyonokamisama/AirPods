/**
 * CSV exports (UTF-8 with BOM so Excel opens Chinese text correctly).
 *  - daily statistics (per day: all-device coverage + each device, minutes, Leq)
 *  - device summary
 *  - raw headphone records (explicit opt-in: reveals exact listening times)
 */
import type { Model } from '../store/model';
import { q } from '../store/model';
import { dayToISO, formatHealthDate } from '../engine/dates';
import { RecordFlag } from '../engine/types';
import { cachedSpan } from '../stats/query';
import { valueMetrics } from '../stats/value';

function esc(v: unknown): string {
  const s = v === null || v === undefined ? '' : String(v);
  // Neutralise spreadsheet formula injection.
  const safe = /^[=+\-@\t\r]/.test(s) && !/^-?\d/.test(s) ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function toCsv(rows: unknown[][]): Blob {
  const text = rows.map((r) => r.map(esc).join(',')).join('\r\n');
  return new Blob(['﻿', text], { type: 'text/csv;charset=utf-8' });
}

export function dailyCsv(m: Model, from: number, to: number): Blob {
  const devs = m.activeProfiles;
  const all = q(m, m.U, from, to);
  const per = devs.map((i) => q(m, i, from, to));
  const rows: unknown[][] = [['日期', '全部耳机（分钟，去重覆盖）', '等效音量 dB', ...devs.map((i) => `${m.profiles[i].name}（分钟）`)]];
  for (let k = 0; k < all.daily.length; k++) {
    const day = from + k;
    if (day < all.coverageFrom || day > all.coverageTo) continue;
    rows.push([dayToISO(day), (all.daily[k] / 60).toFixed(1), Number.isFinite(all.dailyLeq[k]) ? all.dailyLeq[k].toFixed(1) : '', ...per.map((s) => (s.daily[k] / 60).toFixed(1))]);
  }
  return toCsv(rows);
}

export function deviceSummaryCsv(m: Model, from: number, to: number): Blob {
  const rows: unknown[][] = [['耳机', '型号', '识别可信度', '累计小时', '使用天数', '活跃日平均（分钟）', '等效音量 dB', '首次记录', '最近记录', '购买价格', '每小时成本', '是否排除']];
  m.profiles.forEach((p, i) => {
    if (!m.cube.records[i]) return;
    const s = q(m, i, from, to);
    const span = cachedSpan(m.cube, i);
    const all = q(m, i, m.cube.dayMin, m.cube.dayMax);
    const v = valueMetrics(p.purchase, all.totalSecs, all.activeDays, m.todayDay, span?.[1] ?? null);
    rows.push([
      p.name,
      p.modelId,
      p.confidence,
      (s.totalSecs / 3600).toFixed(2),
      s.activeDays,
      (s.avgPerActiveDay / 60).toFixed(1),
      Number.isFinite(s.leq) ? s.leq.toFixed(1) : '',
      span ? dayToISO(span[0]) : '',
      span ? dayToISO(span[1]) : '',
      p.purchase?.price ?? '',
      v?.costPerHour?.toFixed(3) ?? '',
      p.excluded ? '是' : '否',
    ]);
  });
  return toCsv(rows);
}

/** Re-importable record-level CSV (columns match the CSV importer). */
export function recordsCsv(m: Model): Blob {
  const t = m.dataset.table;
  const keyToName = new Map<string, string>();
  m.profiles.forEach((p) => p.rawKeys.forEach((k) => keyToName.set(k, p.name)));
  const rows: unknown[][] = [['startDate', 'endDate', 'value', 'unit', 'device']];
  for (let i = 0; i < t.count; i++) {
    const dev = m.dataset.devices[t.device[i]];
    rows.push([formatHealthDate(t.start[i], t.tz[i]), formatHealthDate(t.end[i], t.tz[i]), t.flags[i] & RecordFlag.InvalidValue ? '' : t.value[i].toFixed(2), 'dBASPL', keyToName.get(dev.key) ?? dev.name ?? '']);
  }
  return toCsv(rows);
}
