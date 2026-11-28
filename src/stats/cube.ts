/**
 * The statistics cube: precomputed once per (dataset, profile mapping), then every range
 * query (全部时间 / 最近 30 天 / 某年某月 …) is a cheap sum over cells.
 *
 * Layout: row r ∈ [0, P] where r < P is a device profile and r = P is the UNION of all
 * non-excluded profiles ("真实时间覆盖量"). For each row × local day × local hour:
 *   secs   – listening seconds from MERGED intervals (overlaps inside a row never double count)
 *   energy – Σ t · 10^((L−80)/10) over records with a valid dB value (t in seconds)
 *   wsecs  – Σ t over records with a valid dB value
 * Equivalent level of a cell:   Leq = 80 + 10·log10(energy / wsecs)
 * Per row × day: dB histogram (seconds per 5 dB bin).
 *
 * Intervals are split at local hour boundaries, so a record from 23:50 to 00:20 contributes
 * 10 min to day D / 23h and 20 min to day D+1 / 0h. Local time = UTC + the offset written in
 * the record's startDate.
 */
import { DAY_MS, HOUR_MS, localDay } from '../engine/dates';
import { RecordFlag, type RecordTable } from '../engine/types';

export const HIST_BINS = 12; // <50, 50–55, …, 95–100, ≥100
export const histBinLabel = (i: number) => (i === 0 ? '<50' : i === HIST_BINS - 1 ? '≥100' : `${45 + i * 5}–${50 + i * 5}`);
export function histBin(db: number) {
  return Math.max(0, Math.min(HIST_BINS - 1, Math.floor((db - 45) / 5)));
}
/** Sessions: merged intervals with gaps ≤ SESSION_GAP are one "连续聆听片段". */
export const SESSION_GAP_MS = 5 * 60_000;

export interface Cube {
  P: number;
  dayMin: number;
  dayMax: number;
  nDays: number;
  secs: Float32Array;
  energy: Float32Array;
  wsecs: Float32Array;
  hist: Float32Array;
  /** Per row: first / last record ms (NaN if none) and record count. */
  firstMs: Float64Array;
  lastMs: Float64Array;
  records: Uint32Array;
  /** Per row: sorted sessions [start, end, startDay] flattened. */
  sessions: Float64Array[];
  /** Σ of merged per-profile seconds (≠ union when devices overlap in time). */
  overlapAcrossDevicesSecs: number;
  excluded: boolean[];
}

export function cellIndex(c: Cube, row: number, day: number, hour: number) {
  return (row * c.nDays + (day - c.dayMin)) * 24 + hour;
}

export function emptyCube(P: number): Cube {
  return {
    P,
    dayMin: 0,
    dayMax: -1,
    nDays: 0,
    secs: new Float32Array(0),
    energy: new Float32Array(0),
    wsecs: new Float32Array(0),
    hist: new Float32Array(0),
    firstMs: new Float64Array(P + 1).fill(NaN),
    lastMs: new Float64Array(P + 1).fill(NaN),
    records: new Uint32Array(P + 1),
    sessions: Array.from({ length: P + 1 }, () => new Float64Array(0)),
    overlapAcrossDevicesSecs: 0,
    excluded: new Array(P).fill(false),
  };
}

/**
 * @param devToProfile raw device index → profile index (−1 = unassigned → ignored)
 * @param excluded     profiles excluded from the union / totals
 */
export function buildCube(t: RecordTable, devToProfile: Int32Array, P: number, excluded: boolean[] = []): Cube {
  const n = t.count;
  if (n === 0) return emptyCube(P);
  let dayMin = Infinity;
  let dayMax = -Infinity;
  const recProfile = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    const p = devToProfile[t.device[i]];
    recProfile[i] = p;
    if (p < 0) continue;
    const d0 = localDay(t.start[i], t.tz[i]);
    const d1 = localDay(t.end[i] - 1, t.tz[i]);
    if (d0 < dayMin) dayMin = d0;
    if (d1 > dayMax) dayMax = d1;
  }
  if (!Number.isFinite(dayMin)) return emptyCube(P);
  const nDays = dayMax - dayMin + 1;
  const rows = P + 1;
  const cells = rows * nDays * 24;
  const c: Cube = {
    P,
    dayMin,
    dayMax,
    nDays,
    secs: new Float32Array(cells),
    energy: new Float32Array(cells),
    wsecs: new Float32Array(cells),
    hist: new Float32Array(rows * nDays * HIST_BINS),
    firstMs: new Float64Array(rows).fill(NaN),
    lastMs: new Float64Array(rows).fill(NaN),
    records: new Uint32Array(rows),
    sessions: [],
    overlapAcrossDevicesSecs: 0,
    excluded: Array.from({ length: P }, (_, i) => !!excluded[i]),
  };

  // Group record indices by profile, sorted by start.
  const byProfile: number[][] = Array.from({ length: P }, () => []);
  for (let i = 0; i < n; i++) if (recProfile[i] >= 0) byProfile[recProfile[i]].push(i);

  const unionIntervals: number[] = []; // flattened [s, e, tz]
  let sumProfileSecs = 0;

  for (let p = 0; p < P; p++) {
    const idx = byProfile[p];
    if (!idx.length) {
      c.sessions[p] = new Float64Array(0);
      continue;
    }
    idx.sort((a, b) => t.start[a] - t.start[b] || t.end[a] - t.end[b]);
    c.records[p] = idx.length;
    c.firstMs[p] = t.start[idx[0]];
    let last = -Infinity;
    // Time: merged intervals.
    let cs = t.start[idx[0]];
    let ce = t.end[idx[0]];
    let ctz = t.tz[idx[0]];
    const merged: number[] = [];
    for (let k = 0; k < idx.length; k++) {
      const i = idx[k];
      if (t.end[i] > last) last = t.end[i];
      // Loudness: every valid record, apportioned by hour.
      if (!(t.flags[i] & RecordFlag.InvalidValue)) {
        addEnergy(c, p, t.start[i], t.end[i], t.tz[i], t.value[i], !c.excluded[p]);
      }
      if (k === 0) continue;
      if (t.start[i] <= ce) {
        if (t.end[i] > ce) ce = t.end[i];
      } else {
        merged.push(cs, ce, ctz);
        cs = t.start[i];
        ce = t.end[i];
        ctz = t.tz[i];
      }
    }
    merged.push(cs, ce, ctz);
    c.lastMs[p] = last;
    for (let m = 0; m < merged.length; m += 3) {
      addTime(c, p, merged[m], merged[m + 1], merged[m + 2]);
      if (!c.excluded[p]) {
        unionIntervals.push(merged[m], merged[m + 1], merged[m + 2]);
        sumProfileSecs += (merged[m + 1] - merged[m]) / 1000;
      }
    }
    c.sessions[p] = toSessions(merged);
  }

  // Union row.
  const U = P;
  const order = Array.from({ length: unionIntervals.length / 3 }, (_, i) => i);
  order.sort((a, b) => unionIntervals[a * 3] - unionIntervals[b * 3]);
  const um: number[] = [];
  let unionSecs = 0;
  let total = 0;
  for (const o of order) {
    const s = unionIntervals[o * 3];
    const e = unionIntervals[o * 3 + 1];
    const tz = unionIntervals[o * 3 + 2];
    total++;
    if (um.length && s <= um[um.length - 2]) {
      if (e > um[um.length - 2]) um[um.length - 2] = e;
    } else um.push(s, e, tz);
  }
  for (let m = 0; m < um.length; m += 3) {
    addTime(c, U, um[m], um[m + 1], um[m + 2]);
    unionSecs += (um[m + 1] - um[m]) / 1000;
  }
  if (um.length) {
    c.firstMs[U] = um[0];
    c.lastMs[U] = um[um.length - 2];
  }
  c.records[U] = c.records.slice(0, P).reduce((a, b, i) => a + (c.excluded[i] ? 0 : b), 0);
  c.sessions[U] = toSessions(um);
  c.overlapAcrossDevicesSecs = Math.max(0, sumProfileSecs - unionSecs);
  void total;
  return c;
}

function toSessions(merged: number[]): Float64Array {
  const out: number[] = [];
  for (let m = 0; m < merged.length; m += 3) {
    const s = merged[m];
    const e = merged[m + 1];
    const tz = merged[m + 2];
    if (out.length && s - out[out.length - 2] <= SESSION_GAP_MS) {
      if (e > out[out.length - 2]) out[out.length - 2] = e;
    } else out.push(s, e, localDay(s, tz));
  }
  return Float64Array.from(out);
}

function addTime(c: Cube, row: number, s: number, e: number, tz: number) {
  let local = s + tz * 60_000;
  const localEnd = e + tz * 60_000;
  while (local < localEnd) {
    const h0 = Math.floor(local / HOUR_MS);
    const next = Math.min((h0 + 1) * HOUR_MS, localEnd);
    const day = Math.floor(h0 / 24);
    const hour = h0 - day * 24;
    c.secs[(row * c.nDays + (day - c.dayMin)) * 24 + hour] += (next - local) / 1000;
    local = next;
  }
}

function addEnergy(c: Cube, row: number, s: number, e: number, tz: number, db: number, toUnion: boolean) {
  const rel = Math.pow(10, (db - 80) / 10);
  const bin = histBin(db);
  let local = s + tz * 60_000;
  const localEnd = e + tz * 60_000;
  const U = c.P;
  while (local < localEnd) {
    const h0 = Math.floor(local / HOUR_MS);
    const next = Math.min((h0 + 1) * HOUR_MS, localEnd);
    const day = Math.floor(h0 / 24);
    const hour = h0 - day * 24;
    const dt = (next - local) / 1000;
    const di = day - c.dayMin;
    const ci = (row * c.nDays + di) * 24 + hour;
    c.energy[ci] += dt * rel;
    c.wsecs[ci] += dt;
    c.hist[(row * c.nDays + di) * HIST_BINS + bin] += dt;
    if (toUnion) {
      const ui = (U * c.nDays + di) * 24 + hour;
      c.energy[ui] += dt * rel;
      c.wsecs[ui] += dt;
      c.hist[(U * c.nDays + di) * HIST_BINS + bin] += dt;
    }
    local = next;
  }
}

/** Energy-average of a set of (energy, weight) sums → dB. NaN when no weight. */
export function leq(energy: number, wsecs: number): number {
  return wsecs > 0 && energy > 0 ? 80 + 10 * Math.log10(energy / wsecs) : NaN;
}

export { DAY_MS };
