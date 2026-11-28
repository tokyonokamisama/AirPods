import { useMemo } from 'react';
import { q, type Model } from '../store/model';
import type { RangeStats } from '../stats/query';
import type { DeviceProfile } from '../stats/profiles';
import { resolveColor } from './palette';
import { useApp } from '../store/app';

export interface DeviceTotal {
  i: number;
  profile: DeviceProfile;
  stats: RangeStats;
  share: number;
  color: string;
}

export function useIsDark() {
  const prefs = useApp((s) => s.prefs);
  return useMemo(() => {
    void prefs;
    return typeof document !== 'undefined' && document.documentElement.dataset.scheme !== 'light';
  }, [prefs]);
}

/** Per-device totals in a range, sorted by time desc. Excluded devices listed but share = 0. */
export function deviceTotals(m: Model, from: number, to: number, dark: boolean): DeviceTotal[] {
  const rows = m.profiles.map((p, i) => ({ i, profile: p, stats: q(m, i, from, to), share: 0, color: resolveColor(p.color, dark) }));
  const sum = rows.reduce((a, r) => a + (r.profile.excluded ? 0 : r.stats.totalSecs), 0);
  rows.forEach((r) => (r.share = sum && !r.profile.excluded ? r.stats.totalSecs / sum : 0));
  return rows.filter((r) => m.cube.records[r.i] > 0).sort((a, b) => b.stats.totalSecs - a.stats.totalSecs);
}

export function useDeviceTotals(m: Model | null, from: number, to: number): DeviceTotal[] {
  const dark = useIsDark();
  return useMemo(() => (m ? deviceTotals(m, from, to, dark) : []), [m, from, to, dark]);
}
