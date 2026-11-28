import { dayParts, dayToISO } from '../engine/dates';

const nf0 = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 1, minimumFractionDigits: 1 });
const nf2 = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2, minimumFractionDigits: 2 });

export const fmtInt = (n: number) => nf0.format(Math.round(n));
export const fmt1 = (n: number) => nf1.format(n);
export const fmt2 = (n: number) => nf2.format(n);

export function hours(secs: number) {
  return secs / 3600;
}

/** 12345 s → "3 小时 25 分" ; 50 s → "不到 1 分钟". */
export function fmtDuration(secs: number, opts: { short?: boolean } = {}): string {
  if (!Number.isFinite(secs) || secs <= 0) return opts.short ? '0 分' : '0 分钟';
  const m = Math.round(secs / 60);
  if (m < 1) return '不到 1 分钟';
  // ≥ 100 h: whole hours, rounded the same way as the hero numbers.
  if (secs >= 100 * 3600) return `${fmtInt(secs / 3600)} 小时`;
  const h = Math.floor(m / 60);
  const mm = m % 60;
  if (h === 0) return `${mm} 分钟`;
  return mm ? `${h} 小时 ${mm} 分` : `${h} 小时`;
}

/** Hours with one decimal (for big numbers) — "1,234.5". */
export function fmtHours(secs: number): string {
  const h = secs / 3600;
  if (h >= 1000) return fmtInt(h);
  if (h >= 10) return fmt1(h);
  return fmt1(h);
}

export function fmtDay(day: number, style: 'full' | 'short' | 'month' = 'full'): string {
  const p = dayParts(day);
  if (style === 'short') return `${p.m}月${p.d}日`;
  if (style === 'month') return `${p.y}年${p.m}月`;
  return `${p.y}年${p.m}月${p.d}日`;
}

export const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

export function fmtDayWithWeekday(day: number) {
  return `${fmtDay(day)} ${WEEKDAYS[dayParts(day).dow]}`;
}

export { dayToISO };

export function fmtBytes(n: number): string {
  if (!Number.isFinite(n)) return '—';
  if (n < 1024) return `${n} B`;
  if (n < 1024 ** 2) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 ** 3) return `${(n / 1024 ** 2).toFixed(1)} MB`;
  return `${(n / 1024 ** 3).toFixed(2)} GB`;
}

export function fmtPercent(x: number, digits = 0): string {
  if (!Number.isFinite(x)) return '—';
  return `${(x * 100).toFixed(digits)}%`;
}

export function fmtDb(x: number): string {
  return Number.isFinite(x) ? `${x.toFixed(1)} dB` : '—';
}

export function fmtMoney(x: number | null | undefined, currency = '¥'): string {
  if (x === null || x === undefined || !Number.isFinite(x)) return '—';
  if (x >= 100) return `${currency}${fmtInt(x)}`;
  if (x >= 1) return `${currency}${x.toFixed(2)}`;
  return `${currency}${x.toFixed(3)}`;
}

export function fmtTimeOfDay(ms: number, tz: number) {
  const d = new Date(ms + tz * 60_000);
  return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
}

/** Perceptual equivalents of a duration. */
export function equivalents(secs: number) {
  const h = secs / 3600;
  return {
    days: h / 24,
    movies: h / 2,
    workdays: h / 8,
    // Flight Beijing → New York ≈ 13 h (rough, labelled as approximate).
    flights: h / 13,
  };
}

export const PERIODS = [
  { id: 'dawn', name: '清晨', from: 5, to: 8 },
  { id: 'morning', name: '上午', from: 8, to: 12 },
  { id: 'noon', name: '午间', from: 12, to: 14 },
  { id: 'afternoon', name: '下午', from: 14, to: 18 },
  { id: 'evening', name: '傍晚', from: 18, to: 20 },
  { id: 'night', name: '夜晚', from: 20, to: 23 },
  { id: 'late', name: '深夜', from: 23, to: 29 },
] as const;

export function periodOfHour(h: number) {
  const hh = h < 5 ? h + 24 : h;
  return PERIODS.find((p) => hh >= p.from && hh < p.to) ?? PERIODS[6];
}

export function periodTotals(hourly: ArrayLike<number>) {
  return PERIODS.map((p) => {
    let s = 0;
    for (let h = p.from; h < p.to; h++) s += hourly[h % 24];
    return { ...p, secs: s, hours: p.to - p.from };
  });
}
