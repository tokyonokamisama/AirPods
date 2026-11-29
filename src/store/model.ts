/**
 * Derived analysis model: rebuilt only when the dataset or profile mapping changes.
 * Range switches never rebuild the cube — they only re-query it.
 */
import { useMemo } from 'react';
import { buildCube, type Cube } from '../stats/cube';
import { deviceToProfileIndex, type DeviceProfile } from '../stats/profiles';
import { cachedSpan, queryRange, type RangeStats } from '../stats/query';
import { availableYears } from '../stats/replay';
import { localDay, monthRange, todayLocalDay, yearRange } from '../engine/dates';
import type { Dataset } from '../engine/dedupe';
import { useApp, type RangeSpec } from './app';
import { fmtDay } from '../lib/format';

export interface Model {
  dataset: Dataset;
  profiles: DeviceProfile[];
  cube: Cube;
  U: number;
  firstDay: number;
  lastDay: number;
  todayDay: number;
  years: number[];
  eventDays: number[];
  /** Non-excluded profiles with at least one record, in profile order. */
  activeProfiles: number[];
}

let cache: { ds: Dataset; key: string; model: Model } | null = null;

function profileKey(ps: DeviceProfile[]) {
  return ps.map((p) => `${p.id}:${p.rawKeys.join(',')}:${p.excluded ? 1 : 0}`).join('|');
}

export function buildModel(dataset: Dataset, profiles: DeviceProfile[]): Model {
  const key = profileKey(profiles);
  if (cache && cache.ds === dataset && cache.key === key) {
    // Cheap fields (names, colors, purchase info) may have changed.
    cache.model = { ...cache.model, profiles };
    return cache.model;
  }
  const map = deviceToProfileIndex(dataset.devices, profiles);
  const cube = buildCube(dataset.table, map, profiles.length, profiles.map((p) => !!p.excluded));
  const span = cachedSpan(cube, cube.P);
  const todayDay = todayLocalDay();
  const model: Model = {
    dataset,
    profiles,
    cube,
    U: cube.P,
    firstDay: span ? span[0] : todayDay,
    lastDay: span ? span[1] : todayDay,
    todayDay,
    years: availableYears(cube),
    eventDays: dataset.events.map((e) => localDay(e.start, e.tz)),
    activeProfiles: profiles.map((_, i) => i).filter((i) => cube.records[i] > 0 && !profiles[i].excluded),
  };
  cache = { ds: dataset, key, model };
  return model;
}

export function useModel(): Model | null {
  const dataset = useApp((s) => s.dataset);
  const profiles = useApp((s) => s.profiles);
  return useMemo(() => (dataset ? buildModel(dataset, profiles) : null), [dataset, profiles]);
}

export interface ResolvedRange {
  from: number;
  to: number;
  label: string;
  /** "截至" anchor note for relative ranges. */
  anchorNote: string | null;
}

/**
 * Relative ranges (最近 N 天) end at the last day that has data, not "today": an export made
 * months ago would otherwise show empty charts. The UI shows "截至 <date>".
 */
export function resolveRange(m: Model, r: RangeSpec): ResolvedRange {
  const anchor = m.lastDay;
  const rel = (n: number, label: string): ResolvedRange => ({ from: anchor - n + 1, to: anchor, label, anchorNote: `截至 ${fmtDay(anchor)}` });
  switch (r.kind) {
    case '365':
      return rel(365, '最近一年');
    case '180':
      return rel(180, '最近 180 天');
    case '90':
      return rel(90, '最近 90 天');
    case '30':
      return rel(30, '最近 30 天');
    case '7':
      return rel(7, '最近 7 天');
    case 'year': {
      const y = r.year ?? new Date().getFullYear();
      const [from, to] = yearRange(y);
      return { from, to, label: `${y} 年`, anchorNote: null };
    }
    case 'month': {
      const y = r.year ?? new Date().getFullYear();
      const mo = r.month ?? 1;
      const [from, to] = monthRange(y, mo);
      return { from, to, label: `${y} 年 ${mo} 月`, anchorNote: null };
    }
    case 'custom': {
      const from = Math.min(r.from ?? m.firstDay, r.to ?? m.lastDay);
      const to = Math.max(r.from ?? m.firstDay, r.to ?? m.lastDay);
      return { from, to, label: `${fmtDay(from, 'short')} – ${fmtDay(to, 'short')}`, anchorNote: null };
    }
    default:
      return { from: m.firstDay, to: m.lastDay, label: '全部时间', anchorNote: null };
  }
}

export function useRange(): ResolvedRange | null {
  const m = useModel();
  const r = useApp((s) => s.range);
  return useMemo(() => (m ? resolveRange(m, r) : null), [m, r]);
}

const qcache = new WeakMap<Cube, Map<string, RangeStats>>();
/** Memoized range query (per cube). */
export function q(m: Model, row: number, from: number, to: number): RangeStats {
  let mm = qcache.get(m.cube);
  if (!mm) qcache.set(m.cube, (mm = new Map()));
  const k = `${row}|${from}|${to}`;
  let v = mm.get(k);
  if (!v) {
    v = queryRange(m.cube, row, from, to);
    if (mm.size > 400) mm.clear();
    mm.set(k, v);
  }
  return v;
}
