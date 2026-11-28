/**
 * Range queries over the cube. Every statistic shown in the UI comes from here.
 *
 * Definitions (also in docs/DATA_RULES.md):
 *  - 覆盖天数 coverageDays: calendar days in the range that lie between the row's first and last
 *    recorded day. Days outside are "无数据" (no data), not zero.
 *  - 日均 avgPerDay = total / coverageDays.        活跃日均 avgPerActiveDay = total / activeDays.
 *  - 活跃日 active day: ≥ 60 s recorded that day (filters out stray few-second samples).
 *  - Leq: energy average weighted by duration (never an arithmetic mean of dB values).
 *  - 7-day dose (%): 100 × Σ t·10^((L−80)/10) / (40 h), per the WHO-ITU H.870 reference of
 *    80 dB(A) for 40 h/week. Uses merged time × cell Leq so overlapping samples never inflate it.
 */
import { HIST_BINS, leq, type Cube } from './cube';
import { dayParts } from '../engine/dates';

export const ACTIVE_DAY_MIN_SECS = 60;
export const LOUD_DB = 80;
export const DOSE_REFERENCE_SECS = 40 * 3600;

export interface StreakInfo {
  length: number;
  startDay: number;
  endDay: number;
}

export interface RangeStats {
  row: number;
  from: number;
  to: number;
  calendarDays: number;
  coverageFrom: number;
  coverageTo: number;
  coverageDays: number;
  totalSecs: number;
  activeDays: number;
  avgPerDay: number;
  avgPerActiveDay: number;
  longestDay: { day: number; secs: number } | null;
  longestStreak: StreakInfo | null;
  /** Streak that ends on the last covered day of the range. */
  currentStreak: StreakInfo | null;
  /** Seconds per day, index 0 = `from`. */
  daily: Float64Array;
  /** Equivalent level per day (NaN when none). */
  dailyLeq: Float64Array;
  hourly: Float64Array;
  hourlyWeekday: Float64Array;
  hourlyWeekend: Float64Array;
  weekdayDays: number;
  weekendDays: number;
  /** [dow 0=Sun..6][hour] seconds. */
  dowHour: Float64Array;
  hourlyLeq: Float64Array;
  leq: number;
  validDbSecs: number;
  hist: Float64Array;
  loudSecs: number;
  firstMs: number;
  lastMs: number;
  longestSession: { start: number; end: number; day: number } | null;
  sessionCount: number;
}

function clampRange(c: Cube, from: number, to: number): [number, number] {
  return [Math.max(from, c.dayMin), Math.min(to, c.dayMax)];
}

/** First/last day that has ≥1 s for the row (global, not range limited). */
export function rowSpan(c: Cube, row: number): [number, number] | null {
  if (!c.nDays || !Number.isFinite(c.firstMs[row])) return null;
  let first = -1;
  let last = -1;
  for (let d = 0; d < c.nDays; d++) {
    if (daySecs(c, row, d) > 0) {
      if (first < 0) first = d;
      last = d;
    }
  }
  if (first < 0) return null;
  return [c.dayMin + first, c.dayMin + last];
}

/** Seconds for row at day offset `di` (0-based from dayMin). */
export function daySecs(c: Cube, row: number, di: number): number {
  const base = (row * c.nDays + di) * 24;
  let s = 0;
  for (let h = 0; h < 24; h++) s += c.secs[base + h];
  return s;
}

const spanCache = new WeakMap<Cube, Map<number, [number, number] | null>>();
export function cachedSpan(c: Cube, row: number) {
  let m = spanCache.get(c);
  if (!m) spanCache.set(c, (m = new Map()));
  if (!m.has(row)) m.set(row, rowSpan(c, row));
  return m.get(row)!;
}

export function queryRange(c: Cube, row: number, from: number, to: number): RangeStats {
  const calendarDays = Math.max(0, to - from + 1);
  const daily = new Float64Array(calendarDays);
  const dailyLeq = new Float64Array(calendarDays).fill(NaN);
  const hourly = new Float64Array(24);
  const hourlyWeekday = new Float64Array(24);
  const hourlyWeekend = new Float64Array(24);
  const dowHour = new Float64Array(7 * 24);
  const hEnergy = new Float64Array(24);
  const hW = new Float64Array(24);
  const hist = new Float64Array(HIST_BINS);
  let totalE = 0;
  let totalW = 0;
  let loudSecs = 0;

  const span = cachedSpan(c, row);
  const coverageFrom = span ? Math.max(from, span[0]) : from;
  const coverageTo = span ? Math.min(to, span[1]) : from - 1;
  const coverageDays = Math.max(0, coverageTo - coverageFrom + 1);

  let total = 0;
  let activeDays = 0;
  let longestDay: RangeStats['longestDay'] = null;
  let weekdayDays = 0;
  let weekendDays = 0;
  let best: StreakInfo | null = null;
  let run: StreakInfo | null = null;

  const [a, b] = clampRange(c, from, to);
  for (let day = coverageFrom; day <= coverageTo; day++) {
    const { dow } = dayParts(day);
    const weekend = dow === 0 || dow === 6;
    if (weekend) weekendDays++;
    else weekdayDays++;
  }
  for (let day = a; day <= b; day++) {
    const di = day - c.dayMin;
    const base = (row * c.nDays + di) * 24;
    const { dow } = dayParts(day);
    const weekend = dow === 0 || dow === 6;
    let ds = 0;
    let de = 0;
    let dw = 0;
    for (let h = 0; h < 24; h++) {
      const s = c.secs[base + h];
      if (s) {
        ds += s;
        hourly[h] += s;
        dowHour[dow * 24 + h] += s;
        if (weekend) hourlyWeekend[h] += s;
        else hourlyWeekday[h] += s;
      }
      const w = c.wsecs[base + h];
      if (w) {
        const e = c.energy[base + h];
        // Scale by merged time so overlapping samples don't inflate dose / weight.
        const k = s > 0 ? Math.min(1, s / w) : 1;
        hEnergy[h] += e * k;
        hW[h] += w * k;
        de += e * k;
        dw += w * k;
      }
    }
    const hb = (row * c.nDays + di) * HIST_BINS;
    const dayW = sumW(c, base);
    const kDay = dayW > 0 ? Math.min(1, ds / dayW) : 1;
    for (let k = 0; k < HIST_BINS; k++) {
      const v = c.hist[hb + k] * kDay;
      hist[k] += v;
      if (k >= histBinIndexFor(LOUD_DB)) loudSecs += v;
    }
    totalE += de;
    totalW += dw;
    daily[day - from] = ds;
    dailyLeq[day - from] = leq(de, dw);
    total += ds;
    if (ds >= ACTIVE_DAY_MIN_SECS) {
      activeDays++;
      if (!longestDay || ds > longestDay.secs) longestDay = { day, secs: ds };
      if (run && run.endDay === day - 1) {
        run.endDay = day;
        run.length++;
      } else run = { length: 1, startDay: day, endDay: day };
      if (!best || run.length > best.length) best = { ...run };
    }
  }
  const currentStreak = run && run.endDay === coverageTo ? { ...run } : null;

  // Sessions in range.
  const ses = c.sessions[row] ?? new Float64Array(0);
  let longestSession: RangeStats['longestSession'] = null;
  let sessionCount = 0;
  for (let i = 0; i < ses.length; i += 3) {
    const d = ses[i + 2];
    if (d < from || d > to) continue;
    sessionCount++;
    if (!longestSession || ses[i + 1] - ses[i] > longestSession.end - longestSession.start) {
      longestSession = { start: ses[i], end: ses[i + 1], day: d };
    }
  }

  const hourlyLeq = new Float64Array(24);
  for (let h = 0; h < 24; h++) hourlyLeq[h] = leq(hEnergy[h], hW[h]);

  return {
    row,
    from,
    to,
    calendarDays,
    coverageFrom,
    coverageTo,
    coverageDays,
    totalSecs: total,
    activeDays,
    avgPerDay: coverageDays ? total / coverageDays : 0,
    avgPerActiveDay: activeDays ? total / activeDays : 0,
    longestDay,
    longestStreak: best,
    currentStreak,
    daily,
    dailyLeq,
    hourly,
    hourlyWeekday,
    hourlyWeekend,
    weekdayDays,
    weekendDays,
    dowHour,
    hourlyLeq,
    leq: leq(totalE, totalW),
    validDbSecs: totalW,
    hist,
    loudSecs,
    firstMs: c.firstMs[row],
    lastMs: c.lastMs[row],
    longestSession,
    sessionCount,
  };
}

function sumW(c: Cube, base: number) {
  let w = 0;
  for (let h = 0; h < 24; h++) w += c.wsecs[base + h];
  return w;
}

function histBinIndexFor(db: number) {
  return Math.max(0, Math.min(HIST_BINS - 1, Math.floor((db - 45) / 5)));
}

/** Rolling 7-day dose (%) ending on each day of the range. */
export function rollingDose(c: Cube, row: number, from: number, to: number): Float64Array {
  const n = Math.max(0, to - from + 1);
  const dayDose = new Float64Array(n + 6);
  for (let k = 0; k < n + 6; k++) {
    const day = from - 6 + k;
    if (day < c.dayMin || day > c.dayMax) continue;
    const base = (row * c.nDays + (day - c.dayMin)) * 24;
    let e = 0;
    for (let h = 0; h < 24; h++) {
      const w = c.wsecs[base + h];
      if (!w) continue;
      const s = c.secs[base + h];
      e += c.energy[base + h] * (s > 0 ? Math.min(1, s / w) : 1);
    }
    dayDose[k] = e;
  }
  const out = new Float64Array(n);
  let acc = 0;
  for (let k = 0; k < n + 6; k++) {
    acc += dayDose[k];
    if (k >= 7) acc -= dayDose[k - 7];
    if (k >= 6) out[k - 6] = (100 * acc) / DOSE_REFERENCE_SECS;
  }
  return out;
}

export interface Bucket {
  key: string;
  label: string;
  from: number;
  to: number;
  secs: number;
  leq: number;
}

/** Aggregate a daily series into weeks (Mon-start), months or years. */
export function bucketize(daily: Float64Array, dailyLeq: Float64Array, from: number, unit: 'day' | 'week' | 'month' | 'year'): Bucket[] {
  const out: Bucket[] = [];
  let cur: (Bucket & { e: number; w: number }) | null = null;
  for (let i = 0; i < daily.length; i++) {
    const day = from + i;
    const p = dayParts(day);
    let key: string;
    let label: string;
    if (unit === 'day') {
      key = String(day);
      label = `${p.m}/${p.d}`;
    } else if (unit === 'week') {
      const monday = day - ((p.dow + 6) % 7);
      const mp = dayParts(monday);
      key = String(monday);
      label = `${mp.y}/${mp.m}/${mp.d}`;
    } else if (unit === 'month') {
      key = `${p.y}-${p.m}`;
      label = `${p.y}年${p.m}月`;
    } else {
      key = String(p.y);
      label = `${p.y}`;
    }
    if (!cur || cur.key !== key) {
      if (cur) out.push(finish(cur));
      cur = { key, label, from: day, to: day, secs: 0, leq: NaN, e: 0, w: 0 };
    }
    cur.to = day;
    cur.secs += daily[i];
    const l = dailyLeq[i];
    if (Number.isFinite(l) && daily[i] > 0) {
      cur.e += daily[i] * Math.pow(10, (l - 80) / 10);
      cur.w += daily[i];
    }
  }
  if (cur) out.push(finish(cur));
  return out;
}

function finish(b: Bucket & { e: number; w: number }): Bucket {
  return { key: b.key, label: b.label, from: b.from, to: b.to, secs: b.secs, leq: leq(b.e, b.w) };
}

export function movingAverage(a: Float64Array, window: number): Float64Array {
  const out = new Float64Array(a.length);
  let acc = 0;
  for (let i = 0; i < a.length; i++) {
    acc += a[i];
    if (i >= window) acc -= a[i - window];
    out[i] = acc / Math.min(i + 1, window);
  }
  return out;
}

export function cumulative(a: Float64Array): Float64Array {
  const out = new Float64Array(a.length);
  let acc = 0;
  for (let i = 0; i < a.length; i++) out[i] = acc += a[i];
  return out;
}

/** Total seconds of `row` in [from, to] — fast path used for comparisons. */
export function totalIn(c: Cube, row: number, from: number, to: number): number {
  const [a, b] = clampRange(c, from, to);
  let s = 0;
  for (let d = a; d <= b; d++) s += daySecs(c, row, d - c.dayMin);
  return s;
}

/** Previous-period and same-period-last-year comparison. */
export function comparePeriods(c: Cube, row: number, from: number, to: number) {
  const len = to - from + 1;
  const cur = totalIn(c, row, from, to);
  const prev = totalIn(c, row, from - len, from - 1);
  const fp = dayParts(from);
  const tp = dayParts(to);
  const yFrom = Math.floor(Date.UTC(fp.y - 1, fp.m - 1, fp.d) / 86_400_000);
  const yTo = Math.floor(Date.UTC(tp.y - 1, tp.m - 1, tp.d) / 86_400_000);
  const yoy = totalIn(c, row, yFrom, yTo);
  const prevCovered = from - len >= c.dayMin;
  const yoyCovered = yFrom >= c.dayMin;
  return {
    cur,
    prev,
    yoy,
    prevChange: prevCovered && prev > 0 ? (cur - prev) / prev : null,
    yoyChange: yoyCovered && yoy > 0 ? (cur - yoy) / yoy : null,
  };
}
