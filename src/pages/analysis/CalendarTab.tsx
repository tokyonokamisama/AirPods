import { useMemo, useRef, useState } from 'react';
import { q, useModel, useRange } from '../../store/model';
import { cachedSpan } from '../../stats/query';
import { cellIndex, leq } from '../../stats/cube';
import { dayParts, yearRange } from '../../engine/dates';
import { SectionTitle, Segmented, Sheet, cx } from '../../ui/primitives';
import { StageHero } from '../../ui/Stage';
import { GlowBars, rowGlow } from '../../ui/StageViz';
import { bucketize } from '../../stats/query';
import { fmtDay, fmtDayWithWeekday, fmtDuration, fmtInt, fmtPercent, WEEKDAYS } from '../../lib/format';
import { useIsDark } from '../../lib/hooks';
import { resolveColor, withAlpha } from '../../lib/palette';
import { useChartTheme } from '../../ui/EChart';
import { useApp } from '../../store/app';

const LEVELS = [
  { max: 30 * 60, label: '≤30 分钟' },
  { max: 3600, label: '≤1 小时' },
  { max: 2 * 3600, label: '≤2 小时' },
  { max: 4 * 3600, label: '≤4 小时' },
  { max: Infinity, label: '>4 小时' },
];
const level = (secs: number) => (secs <= 0 ? -1 : LEVELS.findIndex((l) => secs <= l.max));
const ALPHAS = [0.22, 0.4, 0.6, 0.8, 1];

export default function CalendarTab({ row }: { row: number }) {
  const m = useModel()!;
  const r = useRange()!;
  const dark = useIsDark();
  const t = useChartTheme();
  const setRange = useApp((s) => s.setRange);
  const color = row === m.U ? t.accent : resolveColor(m.profiles[row].color, dark);
  const base = color.startsWith('#') ? color : '#4c8dff';
  const years = m.years;
  const [year, setYear] = useState(() => dayParts(r.to).y);
  const y = years.includes(year) ? year : years[years.length - 1];
  const [from, to] = yearRange(y);
  const s = q(m, row, from, to);
  const span = cachedSpan(m.cube, row);
  const [openDay, setOpenDay] = useState<number | null>(null);
  const scroller = useRef<HTMLDivElement>(null);

  // Grid: columns = weeks starting Monday.
  const startDow = (dayParts(from).dow + 6) % 7; // 0 = Monday
  const gridStart = from - startDow;
  const weeks = Math.ceil((to - gridStart + 1) / 7);
  const monthCols = useMemo(() => {
    const cols: { m: number; col: number }[] = [];
    for (let mo = 1; mo <= 12; mo++) {
      const d = Math.floor(Date.UTC(y, mo - 1, 1) / 86_400_000);
      cols.push({ m: mo, col: Math.floor((d - gridStart) / 7) });
    }
    return cols;
  }, [y, gridStart]);

  const cell = 13;
  const gap = 3;

  const monthTotals = bucketize(s.daily, s.dailyLeq, from, 'month').map((b) => b.secs);
  const topMonth = monthTotals.reduce((bi, v, i, a) => (v > a[bi] ? i : bi), 0);
  return (
    <div className="space-y-12 sm:space-y-16">
      <StageHero
        glow={rowGlow(m, row)}
        data-testid="analysis-stage"
        eyebrow={`${y} 年 · 聆听日历`}
        value={fmtInt(s.activeDays)}
        unit="个有声的日子"
        lead={s.totalSecs > 0 ? `这一年共记录 ${fmtDuration(s.totalSecs)}，${topMonth + 1} 月最多。` : '这一年没有聆听记录。'}
        stats={[
          { v: `${s.longestStreak?.length ?? 0} 天`, l: '最长连续' },
          { v: s.longestDay ? fmtDuration(s.longestDay.secs) : '—', l: '最长单日' },
          { v: s.coverageDays ? fmtPercent(s.activeDays / s.coverageDays) : '—', l: '覆盖日中有记录' },
        ]}
        viz={<GlowBars values={monthTotals} labels={monthTotals.map((_, i) => `${i + 1}月`)} highlight={monthTotals[topMonth] > 0 ? topMonth : undefined} height={200} label={`${y} 年每月聆听时长`} />}
      />
      <section className="border-t border-line pt-6">
        <SectionTitle
          title={<span className="text-[21px]">{y} 年聆听日历</span>}
          subtitle={`${s.activeDays} 个活跃日 · ${fmtDuration(s.totalSecs)}`}
          right={
            <div className="no-scrollbar max-w-[60vw] overflow-x-auto">
              <Segmented size="sm" label="年份" value={String(y)} onChange={(v) => setYear(Number(v))} options={years.map((yy) => ({ value: String(yy), label: String(yy) }))} />
            </div>
          }
        />
        <div className="mb-3 flex flex-wrap gap-1.5">
          {monthCols.map((mc) => (
            <button
              key={mc.m}
              className="h-7 rounded-full bg-[var(--fill)] px-2.5 text-[12px] text-fg2 hover:text-fg"
              onClick={() => scroller.current?.scrollTo({ left: Math.max(0, mc.col * (cell + gap) - 40), behavior: 'smooth' })}
              onDoubleClick={() => setRange({ kind: 'month', year: y, month: mc.m })}
              title="单击定位，双击将全局范围设为该月"
            >
              {mc.m}月
            </button>
          ))}
        </div>
        <div ref={scroller} className="no-scrollbar overflow-x-auto pb-2" data-testid="calendar-grid">
          <div className="relative" style={{ width: 28 + weeks * (cell + gap), height: 20 + 7 * (cell + gap) }}>
            {monthCols.map((mc) => (
              <span key={mc.m} className="absolute text-[10px] text-fg3" style={{ left: 28 + mc.col * (cell + gap), top: 0 }}>
                {mc.m}月
              </span>
            ))}
            {[0, 2, 4, 6].map((d) => (
              <span key={d} className="absolute text-[10px] text-fg3" style={{ left: 0, top: 20 + d * (cell + gap) }}>
                {WEEKDAYS[(d + 1) % 7]}
              </span>
            ))}
            {Array.from({ length: weeks * 7 }, (_, k) => {
              const day = gridStart + k;
              if (day < from || day > to) return null;
              const col = Math.floor(k / 7);
              const rowi = k % 7;
              const secs = s.daily[day - from];
              const covered = !!span && day >= span[0] && day <= span[1];
              const lv = level(secs);
              const bg = !covered ? 'transparent' : lv < 0 ? (dark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)') : withAlpha(base, ALPHAS[lv]);
              return (
                <button
                  key={day}
                  aria-label={`${fmtDay(day)}：${covered ? fmtDuration(secs) : '无数据'}`}
                  title={`${fmtDayWithWeekday(day)} · ${covered ? (secs > 0 ? fmtDuration(secs) : '未记录到聆听') : '无数据（不在记录覆盖范围内）'}`}
                  onClick={() => covered && setOpenDay(day)}
                  className={cx('absolute rounded-[3px] transition-transform hover:scale-125', !covered && 'border border-dashed border-[var(--hairline)]')}
                  style={{ left: 28 + col * (cell + gap), top: 20 + rowi * (cell + gap), width: cell, height: cell, background: bg }}
                />
              );
            })}
          </div>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-[12px] text-fg2">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-[3px] border border-dashed border-[var(--hairline)]" /> 无数据
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-[3px]" style={{ background: dark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)' }} /> 未记录到聆听
          </span>
          {LEVELS.map((l, i) => (
            <span key={l.label} className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded-[3px]" style={{ background: withAlpha(base, ALPHAS[i]) }} /> {l.label}
            </span>
          ))}
        </div>
        <p className="mt-3 text-[12px] leading-relaxed text-fg3">
          「无数据」表示该日期不在你的耳机记录覆盖范围内（早于第一条或晚于最后一条记录）；「未记录到聆听」表示在覆盖范围内但健康数据中没有耳机记录——可能确实没有使用，也可能使用的是没有同步到健康 App 的设备。
        </p>
      </section>
      <DaySheet day={openDay} row={row} onClose={() => setOpenDay(null)} />
    </div>
  );
}

function DaySheet({ day, row, onClose }: { day: number | null; row: number; onClose: () => void }) {
  const m = useModel()!;
  const dark = useIsDark();
  const t = useChartTheme();
  if (day === null) return <Sheet open={false} onClose={onClose} />;
  const c = m.cube;
  const hours = Array.from({ length: 24 }, (_, h) => (day >= c.dayMin && day <= c.dayMax ? c.secs[cellIndex(c, row, day, h)] : 0));
  const maxH = Math.max(...hours, 1);
  let e = 0;
  let w = 0;
  for (let h = 0; h < 24; h++) {
    if (day < c.dayMin || day > c.dayMax) break;
    e += c.energy[cellIndex(c, row, day, h)];
    w += c.wsecs[cellIndex(c, row, day, h)];
  }
  const total = hours.reduce((a, b) => a + b, 0);
  const devices = m.activeProfiles
    .map((i) => ({ p: m.profiles[i], secs: Array.from({ length: 24 }, (_, h) => c.secs[cellIndex(c, i, day, h)]).reduce((a, b) => a + b, 0) }))
    .filter((d) => d.secs > 0)
    .sort((a, b) => b.secs - a.secs);
  return (
    <Sheet open onClose={onClose} title={fmtDayWithWeekday(day)} labelledBy="day-title">
      <div className="space-y-5" data-testid="day-sheet">
        <div className="flex items-end gap-3">
          <span className="hero-num text-[48px]">{fmtDuration(total)}</span>
        </div>
        <div className="text-[13px] text-fg2">等效平均音量 {Number.isFinite(leq(e, w)) ? `${leq(e, w).toFixed(1)} dB` : '—'}</div>
        <div>
          <div className="mb-2 text-[13px] text-fg2">24 小时分布（本地时间）</div>
          <div className="flex h-24 items-end gap-[3px]">
            {hours.map((v, h) => (
              <div key={h} className="flex-1 rounded-t-[3px]" title={`${h}:00 · ${fmtDuration(v)}`} style={{ height: `${Math.max(v > 0 ? 4 : 1, (v / maxH) * 100)}%`, background: v > 0 ? t.accent : 'var(--fill)' }} />
            ))}
          </div>
          <div className="mt-1 flex justify-between text-[10px] text-fg3">
            <span>0时</span>
            <span>6时</span>
            <span>12时</span>
            <span>18时</span>
            <span>24时</span>
          </div>
        </div>
        {row === m.U && devices.length > 0 && (
          <ul className="space-y-2">
            {devices.map((d) => (
              <li key={d.p.id} className="flex items-center justify-between text-[14px]">
                <span className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: resolveColor(d.p.color, dark) }} />
                  {d.p.name}
                </span>
                <span className="text-fg2 tnum">{fmtDuration(d.secs)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Sheet>
  );
}
