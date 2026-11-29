/**
 * Achievements — for remembering, not for pushing.
 *
 * Design rule: no badge rewards longer daily sessions, late-night listening or loudness.
 * Milestones are cumulative (they happen naturally over years); "habit" badges reward
 * gentle listening (moderate levels, staying under the weekly reference dose).
 */
import { dayParts } from '../engine/dates';
import type { Cube } from './cube';
import { daySecs, rollingDose, ACTIVE_DAY_MIN_SECS } from './query';
import { leq } from './cube';

export interface Achievement {
  id: string;
  title: string;
  description: string;
  icon: string;
  unlocked: boolean;
  unlockedDay: number | null;
  progress: number; // 0..1
  detail: string;
}

const HOURS = [
  { id: 'h1', h: 1, title: '初次聆听', icon: 'spark', desc: '档案中的第一段聆听记录。' },
  { id: 'h100', h: 100, title: '百小时旅程', icon: 'path', desc: '累计记录聆听达到 100 小时。' },
  { id: 'h500', h: 500, title: '声音旅人', icon: 'compass', desc: '累计记录聆听达到 500 小时。' },
  { id: 'h1000', h: 1000, title: '千小时陪伴', icon: 'heart', desc: '累计记录聆听达到 1000 小时。' },
  { id: 'h2000', h: 2000, title: '长久陪伴', icon: 'infinity', desc: '累计记录聆听达到 2000 小时。' },
  { id: 'h5000', h: 5000, title: '岁月之声', icon: 'hourglass', desc: '累计记录聆听达到 5000 小时。' },
];

function season(m: number) {
  return m >= 3 && m <= 5 ? 0 : m >= 6 && m <= 8 ? 1 : m >= 9 && m <= 11 ? 2 : 3;
}

export function computeAchievements(c: Cube, profileNames: string[]): Achievement[] {
  const U = c.P;
  const out: Achievement[] = [];
  if (!c.nDays) {
    return HOURS.map((h) => ({ id: h.id, title: h.title, description: h.desc, icon: h.icon, unlocked: false, unlockedDay: null, progress: 0, detail: '尚无记录' }));
  }
  // Cumulative milestones.
  const dailyU = new Float64Array(c.nDays);
  for (let d = 0; d < c.nDays; d++) dailyU[d] = daySecs(c, U, d);
  let acc = 0;
  const reach = new Map<number, number>();
  const firstDay = dailyU.findIndex((v) => v > 0);
  for (let d = 0; d < c.nDays; d++) {
    acc += dailyU[d];
    for (const m of HOURS) if (!reach.has(m.h) && acc >= m.h * 3600 && m.h > 1) reach.set(m.h, c.dayMin + d);
  }
  const totalH = acc / 3600;
  for (const m of HOURS) {
    const unlockedDay = m.h === 1 ? (firstDay >= 0 ? c.dayMin + firstDay : null) : reach.get(m.h) ?? null;
    out.push({
      id: m.id,
      title: m.title,
      description: m.desc,
      icon: m.icon,
      unlocked: unlockedDay !== null,
      unlockedDay,
      progress: m.h === 1 ? (firstDay >= 0 ? 1 : 0) : Math.min(1, totalH / m.h),
      detail: m.h === 1 ? '' : `${Math.min(totalH, m.h).toFixed(0)} / ${m.h} 小时`,
    });
  }

  // Four seasons.
  const seen = new Set<number>();
  let seasonsDay: number | null = null;
  for (let d = 0; d < c.nDays && seasonsDay === null; d++) {
    if (dailyU[d] < ACTIVE_DAY_MIN_SECS) continue;
    seen.add(season(dayParts(c.dayMin + d).m));
    if (seen.size === 4) seasonsDay = c.dayMin + d;
  }
  out.push({
    id: 'seasons',
    title: '四季同行',
    description: '春、夏、秋、冬都留下了聆听记录（按北半球气象季节划分）。',
    icon: 'leaf',
    unlocked: seasonsDay !== null,
    unlockedDay: seasonsDay,
    progress: seen.size / 4,
    detail: `${seen.size} / 4 个季节`,
  });

  // Annual partner: the same headphone recorded in two consecutive calendar years.
  let partner: { day: number; name: string } | null = null;
  for (let p = 0; p < c.P; p++) {
    if (c.excluded[p]) continue;
    let prevYear = -1;
    for (let d = 0; d < c.nDays; d++) {
      if (daySecs(c, p, d) < ACTIVE_DAY_MIN_SECS) continue;
      const y = dayParts(c.dayMin + d).y;
      if (prevYear >= 0 && y === prevYear + 1) {
        if (!partner || c.dayMin + d < partner.day) partner = { day: c.dayMin + d, name: profileNames[p] };
        break;
      }
      prevYear = y;
    }
  }
  out.push({
    id: 'partner',
    title: '年度伙伴',
    description: '同一副耳机在相邻两个自然年里都有聆听记录。',
    icon: 'calendar',
    unlocked: !!partner,
    unlockedDay: partner?.day ?? null,
    progress: partner ? 1 : 0,
    detail: partner ? `「${partner.name}」` : '',
  });

  // Collection: 3 different headphones.
  const withData = Array.from({ length: c.P }, (_, p) => p).filter((p) => c.records[p] > 0 && !c.excluded[p]);
  const firstUse = withData.map((p) => {
    for (let d = 0; d < c.nDays; d++) if (daySecs(c, p, d) > 0) return c.dayMin + d;
    return Infinity;
  });
  firstUse.sort((a, b) => a - b);
  out.push({
    id: 'collection',
    title: '耳机收藏家',
    description: '档案中出现过至少 3 副不同的耳机。',
    icon: 'stack',
    unlocked: firstUse.length >= 3,
    unlockedDay: firstUse.length >= 3 ? firstUse[2] : null,
    progress: Math.min(1, firstUse.length / 3),
    detail: `${firstUse.length} 副`,
  });

  // A full year of records: activity in all 12 months of one calendar year.
  const monthsByYear = new Map<number, Set<number>>();
  let fullYear: number | null = null;
  for (let d = 0; d < c.nDays && fullYear === null; d++) {
    if (dailyU[d] < ACTIVE_DAY_MIN_SECS) continue;
    const { y, m } = dayParts(c.dayMin + d);
    if (!monthsByYear.has(y)) monthsByYear.set(y, new Set());
    monthsByYear.get(y)!.add(m);
    if (monthsByYear.get(y)!.size === 12) fullYear = c.dayMin + d;
  }
  const bestMonths = Math.max(0, ...[...monthsByYear.values()].map((s) => s.size));
  out.push({
    id: 'fullyear',
    title: '十二个月',
    description: '同一自然年的每个月都有聆听记录。',
    icon: 'grid',
    unlocked: fullYear !== null,
    unlockedDay: fullYear,
    progress: bestMonths / 12,
    detail: `${bestMonths} / 12 个月`,
  });

  // Gentle listener: overall Leq < 70 dB with ≥ 20 h of valid level data.
  let e = 0;
  let w = 0;
  for (let i = U * c.nDays * 24; i < (U + 1) * c.nDays * 24; i++) {
    e += c.energy[i];
    w += c.wsecs[i];
  }
  const overall = leq(e, w);
  out.push({
    id: 'gentle',
    title: '温柔音量',
    description: '全部记录的等效平均音频暴露低于 70 dB（且至少有 20 小时有效分贝数据）。',
    icon: 'wave',
    unlocked: Number.isFinite(overall) && overall < 70 && w >= 20 * 3600,
    unlockedDay: null,
    progress: w >= 20 * 3600 ? (overall < 70 ? 1 : Math.max(0, 1 - (overall - 70) / 15)) : w / (20 * 3600),
    detail: Number.isFinite(overall) ? `等效平均 ${overall.toFixed(1)} dB` : '暂无有效分贝数据',
  });

  // Ear-friendly month: 30 consecutive covered days whose rolling 7-day dose stayed ≤ 100 %.
  const dose = rollingDose(c, U, c.dayMin, c.dayMax);
  let runLen = 0;
  let friendlyDay: number | null = null;
  let bestRun = 0;
  for (let i = 0; i < dose.length; i++) {
    if (dose[i] <= 100) runLen++;
    else runLen = 0;
    bestRun = Math.max(bestRun, runLen);
    if (runLen >= 30 && friendlyDay === null && i >= 29) friendlyDay = c.dayMin + i;
  }
  out.push({
    id: 'earfriendly',
    title: '耳朵的好朋友',
    description: '连续 30 天，滚动 7 日音频暴露剂量都没有超过 WHO‑ITU 参考值（80 dB·40 小时/周）。',
    icon: 'shield',
    unlocked: friendlyDay !== null,
    unlockedDay: friendlyDay,
    progress: Math.min(1, bestRun / 30),
    detail: `最长 ${bestRun} 天`,
  });

  return out;
}
