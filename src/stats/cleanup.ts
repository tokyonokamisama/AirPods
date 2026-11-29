/**
 * "整理耳机" — suggestions for cleaning up the device list. Suggestions only; nothing is
 * merged or excluded without the user confirming.
 *
 * 1. Likely duplicates: the same physical headphone recorded under two device keys. Common
 *    causes: the headphone was renamed (records without a hardware identifier are grouped by
 *    name), true-wireless buds where the left and right bud each act as primary with their own
 *    Bluetooth address, or a new identifier after re-pairing.
 *    Suggested when ALL hold:
 *      - normalised names are equal (case/spaces ignored, an owner prefix such as
 *        "小明的" / "Tom's" and a "（2）" suffix removed);
 *      - the models don't contradict each other (two confidently identified, different
 *        models are never suggested);
 *      - their listening time barely overlaps (< 10 % of the smaller one): one headphone
 *        cannot produce two simultaneous samples, so heavy overlap means two devices.
 * 2. Rarely used devices: < 1 % of all recorded device time and < 10 h — often a borrowed
 *    headphone, a quick try-on, or a car / speaker whose Bluetooth "device type" is set to
 *    headphones.
 */
import type { Cube } from './cube';
import type { DeviceProfile } from './profiles';
import { cachedSpan, totalIn } from './query';

export const OVERLAP_LIMIT = 0.1;
export const LOW_USE_SHARE = 0.01;
export const LOW_USE_SECS = 10 * 3600;

export function normalizeName(name: string): string {
  let s = name.trim();
  s = s.replace(/\s*[（(]\d+[)）]\s*$/, '');
  // Owner prefix: "小明的AirPods" / "直實的AirPods Max" / "Tom's AirPods".
  s = s.replace(/^.{1,24}?(的|’s|'s)\s*/i, '');
  return s.toLowerCase().replace(/[\s\-_·.,，。'’"]/g, '');
}

/** Seconds during which both rows have listening sessions. */
export function overlapSecs(c: Cube, a: number, b: number): number {
  const A = c.sessions[a] ?? new Float64Array(0);
  const B = c.sessions[b] ?? new Float64Array(0);
  let i = 0;
  let j = 0;
  let sum = 0;
  while (i < A.length && j < B.length) {
    const s = Math.max(A[i], B[j]);
    const e = Math.min(A[i + 1], B[j + 1]);
    if (e > s) sum += e - s;
    if (A[i + 1] < B[j + 1]) i += 3;
    else j += 3;
  }
  return sum / 1000;
}

const CONFIDENT = new Set(['high', 'medium', 'user']);

export interface DuplicateSuggestion {
  key: string;
  /** Profile with more recorded time — keeps its name, colour and purchase info. */
  keep: number;
  merge: number;
  overlapRatio: number;
  reasons: string[];
}

export interface LowUseSuggestion {
  index: number;
  secs: number;
  share: number;
}

export interface CleanupSuggestions {
  duplicates: DuplicateSuggestion[];
  lowUse: LowUseSuggestion[];
}

export function suggestCleanup(c: Cube, profiles: DeviceProfile[]): CleanupSuggestions {
  const total = (i: number) => (c.nDays ? totalIn(c, i, c.dayMin, c.dayMax) : 0);
  const rows = profiles
    .map((p, i) => ({ p, i, secs: total(i), norm: normalizeName(p.name) }))
    .filter((r) => r.secs > 0 && !r.p.excluded);

  const duplicates: DuplicateSuggestion[] = [];
  const used = new Set<number>();
  for (let x = 0; x < rows.length; x++) {
    for (let y = x + 1; y < rows.length; y++) {
      const a = rows[x];
      const b = rows[y];
      if (!a.norm || a.norm !== b.norm) continue;
      if (a.p.notDuplicateOf?.includes(b.p.id) || b.p.notDuplicateOf?.includes(a.p.id)) continue;
      if (CONFIDENT.has(a.p.confidence) && CONFIDENT.has(b.p.confidence) && a.p.modelId !== b.p.modelId) continue;
      const ratio = overlapSecs(c, a.i, b.i) / Math.min(a.secs, b.secs);
      if (ratio >= OVERLAP_LIMIT) continue;
      if (used.has(a.i) || used.has(b.i)) continue;
      const [keep, merge] = a.secs >= b.secs ? [a, b] : [b, a];
      const overlapText = ratio === 0 ? '使用时间完全不重叠' : `使用时间几乎不重叠（仅 ${Math.max(1, Math.round(ratio * 100))}%）`;
      const reasons = ['名称相同（忽略称呼前缀和编号）', `${overlapText}，同一副耳机不会同时产生两条记录`];
      if (a.p.modelId === b.p.modelId && a.p.modelId !== 'unknown' && a.p.modelId !== 'bluetooth-generic') reasons.push('识别为同一型号');
      const sa = cachedSpan(c, a.i);
      const sb = cachedSpan(c, b.i);
      if (sa && sb && (sa[1] < sb[0] || sb[1] < sa[0])) reasons.push('一个停止使用后另一个才开始出现');
      duplicates.push({ key: `${keep.p.id}|${merge.p.id}`, keep: keep.i, merge: merge.i, overlapRatio: ratio, reasons });
      used.add(a.i);
      used.add(b.i);
    }
  }

  const sum = rows.reduce((s, r) => s + r.secs, 0);
  const inDup = new Set(duplicates.flatMap((d) => [d.keep, d.merge]));
  const lowUse = rows
    .filter((r) => !r.p.keepLowUse && !inDup.has(r.i) && rows.length > 1 && r.secs < LOW_USE_SECS && r.secs / sum < LOW_USE_SHARE)
    .map((r) => ({ index: r.i, secs: r.secs, share: r.secs / sum }))
    .sort((a, b) => a.secs - b.secs);

  return { duplicates, lowUse };
}
