/**
 * Date handling.
 *
 * Apple Health export.xml writes dates as  "2023-06-01 08:15:42 +0800"
 * (local wall time + numeric UTC offset). We parse these by hand: it is ~20x faster than
 * `new Date(string)` and does not depend on browser-specific parsing of non-ISO strings
 * (Safari rejects "YYYY-MM-DD HH:MM:SS +ZZZZ").
 *
 * Every timestamp is stored as UTC ms plus the offset that was written next to it.
 * "Local day" / "local hour" are computed in the record's own offset, i.e. the wall clock
 * the export describes. Apple typically formats every date using the exporting device's
 * time-zone rules (DST shifts appear as different offsets), so this matches what the
 * Health app shows.
 */

export interface ParsedDate {
  ms: number;
  tz: number;
}

const DAY_MS = 86_400_000;
export const HOUR_MS = 3_600_000;
export { DAY_MS };

function digits(s: string, i: number, n: number): number {
  let v = 0;
  for (let k = 0; k < n; k++) {
    const c = s.charCodeAt(i + k) - 48;
    if (c < 0 || c > 9) return NaN;
    v = v * 10 + c;
  }
  return v;
}

/**
 * Parses
 *   "YYYY-MM-DD HH:MM:SS +HHMM"  (Apple export)
 *   "YYYY-MM-DDTHH:MM:SS(.sss)?(Z|±HH:MM|±HHMM)?"  (ISO, CSV imports)
 *   "YYYY-MM-DD HH:MM(:SS)?" without offset → treated as `fallbackTz` minutes.
 * Returns ms = NaN when invalid.
 */
export function parseHealthDate(s: string | undefined, fallbackTz = 0): ParsedDate {
  if (!s) return { ms: NaN, tz: 0 };
  s = s.trim();
  if (s.length < 16) return { ms: NaN, tz: 0 };
  const y = digits(s, 0, 4);
  const mo = digits(s, 5, 2);
  const d = digits(s, 8, 2);
  const sep = s.charCodeAt(10);
  if (s[4] !== '-' || s[7] !== '-' || (sep !== 32 && sep !== 84 /* T */)) return { ms: NaN, tz: 0 };
  const h = digits(s, 11, 2);
  const mi = digits(s, 14, 2);
  let i = 16;
  let sec = 0;
  let frac = 0;
  if (s[i] === ':') {
    sec = digits(s, i + 1, 2);
    i += 3;
    if (s[i] === '.' || s[i] === ',') {
      i++;
      let scale = 100;
      while (i < s.length) {
        const c = s.charCodeAt(i) - 48;
        if (c < 0 || c > 9) break;
        frac += c * scale;
        scale /= 10;
        i++;
      }
    }
  }
  if ([y, mo, d, h, mi, sec].some(Number.isNaN)) return { ms: NaN, tz: 0 };
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 24 || mi > 59 || sec > 60) return { ms: NaN, tz: 0 };

  while (s[i] === ' ') i++;
  let tz = fallbackTz;
  if (i < s.length) {
    const c = s[i];
    if (c === 'Z' || c === 'z') {
      tz = 0;
    } else if (c === '+' || c === '-') {
      const sign = c === '-' ? -1 : 1;
      const oh = digits(s, i + 1, 2);
      const om = s[i + 3] === ':' ? digits(s, i + 4, 2) : digits(s, i + 3, 2);
      if (Number.isNaN(oh) || Number.isNaN(om) || oh > 14 || om > 59) return { ms: NaN, tz: 0 };
      tz = sign * (oh * 60 + om);
    } else {
      return { ms: NaN, tz: 0 };
    }
  }
  const local = Date.UTC(y, mo - 1, d, h, mi, sec, Math.round(frac));
  // Reject roll-overs like Feb 31.
  const check = new Date(local);
  if (check.getUTCDate() !== d && h !== 24) return { ms: NaN, tz: 0 };
  return { ms: local - tz * 60_000, tz };
}

/** Local day number (days since 1970-01-01 in the given offset). */
export function localDay(ms: number, tzMin: number): number {
  return Math.floor((ms + tzMin * 60_000) / DAY_MS);
}

/** Day number → "YYYY-MM-DD". */
export function dayToISO(day: number): string {
  const d = new Date(day * DAY_MS);
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth() + 1;
  const dd = d.getUTCDate();
  return `${y}-${m < 10 ? '0' : ''}${m}-${dd < 10 ? '0' : ''}${dd}`;
}

export function isoToDay(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  return Math.floor(Date.UTC(y, (m || 1) - 1, d || 1) / DAY_MS);
}

export function dayParts(day: number): { y: number; m: number; d: number; dow: number } {
  const dt = new Date(day * DAY_MS);
  return { y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate(), dow: dt.getUTCDay() };
}

export function yearRange(year: number): [number, number] {
  return [Math.floor(Date.UTC(year, 0, 1) / DAY_MS), Math.floor(Date.UTC(year, 11, 31) / DAY_MS)];
}

export function monthRange(year: number, month: number): [number, number] {
  return [Math.floor(Date.UTC(year, month - 1, 1) / DAY_MS), Math.floor(Date.UTC(year, month, 0) / DAY_MS)];
}

/** Today's day number in the browser's current time zone. */
export function todayLocalDay(now = Date.now()): number {
  return localDay(now, -new Date(now).getTimezoneOffset());
}

export function formatOffset(tz: number): string {
  const sign = tz < 0 ? '-' : '+';
  const a = Math.abs(tz);
  const h = Math.floor(a / 60);
  const m = a % 60;
  return `UTC${sign}${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/** Formats an Apple-style date string (used by synthetic data and CSV export). */
export function formatHealthDate(ms: number, tz: number): string {
  const d = new Date(ms + tz * 60_000);
  const p = (n: number) => String(n).padStart(2, '0');
  const sign = tz < 0 ? '-' : '+';
  const a = Math.abs(tz);
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(
    d.getUTCMinutes(),
  )}:${p(d.getUTCSeconds())} ${sign}${p(Math.floor(a / 60))}${p(a % 60)}`;
}
