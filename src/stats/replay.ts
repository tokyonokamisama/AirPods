/**
 * SoundArchive Replay — the yearly story.
 *
 * All copy is produced from templates filled with computed numbers. It never invents songs,
 * activities, moods or life events: the data only knows *when*, *how long*, *which headphone*
 * and *how loud*. Sentences that would need more knowledge are simply not generated.
 */
import { dayParts, yearRange } from '../engine/dates';
import { MODEL_BY_ID } from '../engine/catalog';
import type { Cube } from './cube';
import { bucketize, comparePeriods, queryRange, rollingDose, rowSpan, type RangeStats } from './query';
import type { DeviceProfile } from './profiles';
import { valueMetrics } from './value';
import { equivalents, fmtDay, fmtDuration, fmtHours, fmtInt, periodOfHour, periodTotals } from '../lib/format';

export interface ReplayDevice {
  index: number;
  name: string;
  color: string;
  modelId: string;
  secs: number;
  share: number;
  activeDays: number;
}

export interface ReplayData {
  year: number;
  stats: RangeStats;
  hasData: boolean;
  devices: ReplayDevice[];
  top: ReplayDevice | null;
  newDevices: ReplayDevice[];
  months: { m: number; secs: number }[];
  topMonth: { m: number; secs: number } | null;
  peakHour: number;
  peakPeriod: { name: string; secs: number; share: number } | null;
  periodShares: { name: string; secs: number; share: number }[];
  monthlyShare: { m: number; byDevice: number[] }[];
  weeksOverDose: number;
  maxDose: number;
  events: number;
  loudShare: number;
  vsLastYear: number | null;
  costs: { name: string; color: string; costPerHour: number; price: number; hours: number }[];
  lines: Record<string, string[]>;
}

function pick<T>(arr: T[], seed: number): T {
  return arr[Math.abs(seed) % arr.length];
}

export function availableYears(c: Cube): number[] {
  if (!c.nDays) return [];
  const span = rowSpan(c, c.P);
  if (!span) return [];
  const ys: number[] = [];
  for (let y = dayParts(span[0]).y; y <= dayParts(span[1]).y; y++) ys.push(y);
  return ys;
}

export function buildReplay(c: Cube, profiles: DeviceProfile[], year: number, eventDays: number[], todayDay: number): ReplayData {
  const [from, to] = yearRange(year);
  const U = c.P;
  const stats = queryRange(c, U, from, to);
  const hasData = stats.totalSecs > 0;
  const devices: ReplayDevice[] = profiles
    .map((p, i) => {
      if (p.excluded) return null;
      const s = queryRange(c, i, from, to);
      return { index: i, name: p.name, color: p.color, modelId: p.modelId, secs: s.totalSecs, share: 0, activeDays: s.activeDays };
    })
    .filter((d): d is ReplayDevice => !!d && d.secs > 0)
    .sort((a, b) => b.secs - a.secs);
  const sumDev = devices.reduce((a, d) => a + d.secs, 0);
  devices.forEach((d) => (d.share = sumDev ? d.secs / sumDev : 0));
  const top = devices[0] ?? null;

  const newDevices = devices.filter((d) => {
    const span = rowSpan(c, d.index);
    return span && span[0] >= from && span[0] <= to;
  });

  const months = bucketize(stats.daily, stats.dailyLeq, from, 'month').map((b) => ({ m: dayParts(b.from).m, secs: b.secs }));
  const topMonth = months.reduce<{ m: number; secs: number } | null>((best, m) => (!best || m.secs > best.secs ? m : best), null);

  let peakHour = 0;
  for (let h = 1; h < 24; h++) if (stats.hourly[h] > stats.hourly[peakHour]) peakHour = h;
  const pts = periodTotals(stats.hourly);
  const ptSum = pts.reduce((a, p) => a + p.secs, 0);
  const periodShares = pts.map((p) => ({ name: p.name, secs: p.secs, share: ptSum ? p.secs / ptSum : 0 }));
  const peakPeriodRaw = periodShares.reduce((a, b) => (b.secs > a.secs ? b : a), periodShares[0]);
  const peakPeriod = ptSum ? peakPeriodRaw : null;

  const monthlyShare = Array.from({ length: 12 }, (_, i) => {
    const [mf, mt] = [Math.floor(Date.UTC(year, i, 1) / 86_400_000), Math.floor(Date.UTC(year, i + 1, 0) / 86_400_000)];
    return { m: i + 1, byDevice: devices.map((d) => queryRange(c, d.index, mf, mt).totalSecs) };
  });

  const dose = rollingDose(c, U, from, to);
  let weeksOverDose = 0;
  let maxDose = 0;
  for (let i = 0; i < dose.length; i += 7) {
    let wmax = 0;
    for (let k = i; k < Math.min(dose.length, i + 7); k++) wmax = Math.max(wmax, dose[k]);
    if (wmax > 100) weeksOverDose++;
    maxDose = Math.max(maxDose, wmax);
  }
  const events = eventDays.filter((d) => d >= from && d <= to).length;
  const histTotal = stats.hist.reduce((a, b) => a + b, 0);
  const loudShare = histTotal ? stats.loudSecs / histTotal : 0;

  // Year-over-year only when both years are fully covered by the data (a partial year would
  // make the percentage meaningless).
  const cmp = comparePeriods(c, U, from, to);
  const spanU = rowSpan(c, U);
  const bothFull = !!spanU && spanU[0] <= yearRange(year - 1)[0] && spanU[1] >= to;
  const vsLastYear = bothFull ? cmp.yoyChange : null;

  const costs = devices
    .map((d) => {
      const p = profiles[d.index];
      const all = queryRange(c, d.index, c.dayMin, c.dayMax);
      const v = valueMetrics(p.purchase, all.totalSecs, all.activeDays, todayDay, rowSpan(c, d.index)?.[1] ?? null);
      return v?.costPerHour ? { name: d.name, color: d.color, costPerHour: v.costPerHour, price: p.purchase!.price!, hours: all.totalSecs / 3600 } : null;
    })
    .filter((x): x is NonNullable<typeof x> => !!x);

  // ---------- Copy ----------
  const seed = year * 31 + Math.round(stats.totalSecs / 3600);
  const eq = equivalents(stats.totalSecs);
  const lines: Record<string, string[]> = {};
  lines.intro = hasData
    ? [
        pick(['属于你的声音世界。', '每一个小时，都有它的声音。', '这一年的声音，被安静地记录了下来。'], seed),
        `${year} 年，你的健康数据里留下了 ${fmtInt(stats.activeDays)} 天的耳机聆听记录${devices.length > 1 ? `，来自 ${devices.length} 副耳机` : ''}。`,
      ]
    : [`${year} 年没有找到耳机聆听记录。`, '可能这一年的数据没有被同步到健康 App，或尚未导入。'];
  lines.total = [
    `这一年，你总共记录了 ${fmtHours(stats.totalSecs)} 小时的聆听。`,
    eq.days >= 1 ? `相当于完整的 ${eq.days.toFixed(1)} 天，或 ${fmtInt(eq.movies)} 部两小时的电影。` : `相当于 ${fmtInt(eq.movies)} 部两小时的电影。`,
    vsLastYear !== null ? `比上一年${vsLastYear >= 0 ? '多' : '少'}了 ${Math.abs(vsLastYear * 100).toFixed(0)}%。` : '',
    pick(['这一年，你戴着耳机度过了许多安静的时刻。', '时间在流逝，但声音留下了痕迹。'], seed + 1),
  ].filter(Boolean);
  if (top) {
    lines.top = [
      `陪伴你最久的，是「${top.name}」。`,
      `${fmtHours(top.secs)} 小时，占这一年全部设备记录时长的 ${(top.share * 100).toFixed(0)}%，出现在 ${top.activeDays} 天里。`,
      top.activeDays >= 200 ? '它陪伴你走过了这一年的大多数日子。' : top.activeDays >= 60 ? '它陪伴你走过了许多个日夜。' : '',
    ].filter(Boolean);
  }
  if (stats.longestDay) {
    const ld = stats.longestDay;
    lines.longest = [
      `${fmtDay(ld.day)}，是你聆听时间最长的一天。`,
      `那天一共记录了 ${fmtDuration(ld.secs)}。`,
      stats.longestSession ? `这一年最长的一段连续聆听约 ${fmtDuration((stats.longestSession.end - stats.longestSession.start) / 1000)}（间隔不超过 5 分钟视为连续）。` : '',
    ].filter(Boolean);
  }
  if (peakPeriod) {
    lines.time = [
      `你最常在「${peakPeriod.name}」戴上耳机。`,
      `${peakPeriod.name}的聆听占全年记录的 ${(peakPeriod.share * 100).toFixed(0)}%，最活跃的整点是 ${peakHour}:00–${peakHour + 1}:00（${periodOfHour(peakHour).name}）。`,
    ];
  }
  if (topMonth && topMonth.secs > 0) {
    lines.month = [`${topMonth.m} 月，是陪伴你最多的月份。`, `这个月记录了 ${fmtHours(topMonth.secs)} 小时。`];
  }
  lines.devices =
    devices.length > 1
      ? [
          `这一年你用过 ${devices.length} 副耳机。`,
          newDevices.length ? `其中「${newDevices.map((d) => d.name).join('」「')}」是这一年第一次出现在档案里。` : '它们都是老朋友了。',
        ]
      : devices.length === 1
        ? [`这一年，你只用了一副耳机：「${devices[0].name}」。`, '专一，也是一种陪伴。']
        : [];
  lines.exposure = Number.isFinite(stats.leq)
    ? [
        `这一年的等效平均音频暴露约为 ${stats.leq.toFixed(1)} dB。`,
        `${(loudShare * 100).toFixed(0)}% 的有效记录时间达到或超过 80 dB。`,
        weeksOverDose ? `有 ${weeksOverDose} 周的滚动 7 日剂量超过了 WHO‑ITU 参考值。` : '每一周的滚动 7 日剂量都在 WHO‑ITU 参考值以内。',
        '这些数字反映的是播放音量，不代表你的听力状况。',
      ]
    : ['这一年的记录中没有有效的分贝数据。'];
  lines.cost = costs.length
    ? costs.map((x) => `「${x.name}」累计每小时购买成本约 ¥${x.costPerHour.toFixed(2)}。`)
    : ['在设备档案中填写购买价格后，这里会显示每小时购买成本。'];
  lines.summary = hasData
    ? [`${year} · 年度聆听档案`, `${fmtHours(stats.totalSecs)} 小时 · ${stats.activeDays} 天 · ${devices.length} 副耳机`, top ? `年度耳机：${top.name}` : '', MODEL_BY_ID[top?.modelId ?? '']?.name ?? ''].filter(Boolean)
    : [];

  return {
    year,
    stats,
    hasData,
    devices,
    top,
    newDevices,
    months,
    topMonth,
    peakHour,
    peakPeriod,
    periodShares,
    monthlyShare,
    weeksOverDose,
    maxDose,
    events,
    loudShare,
    vsLastYear,
    costs,
    lines,
  };
}
