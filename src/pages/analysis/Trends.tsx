import { useMemo, useState } from 'react';
import { q, useModel, useRange } from '../../store/model';
import { bucketize, comparePeriods, cumulative, movingAverage } from '../../stats/query';
import { ChartCard, LegendItem } from '../../ui/ChartCard';
import { EChart, baseAxis, useChartTheme } from '../../ui/EChart';
import { Segmented } from '../../ui/primitives';
import { StageHero } from '../../ui/Stage';
import { GlowSpark, rowGlow } from '../../ui/StageViz';
import { fmt1, fmtDay, fmtDuration, fmtHours, fmtPercent } from '../../lib/format';
import { useIsDark } from '../../lib/hooks';
import { resolveColor, withAlpha } from '../../lib/palette';

type Unit = 'day' | 'week' | 'month' | 'year';

export default function Trends({ row }: { row: number }) {
  const m = useModel()!;
  const r = useRange()!;
  const t = useChartTheme();
  const dark = useIsDark();
  const len = r.to - r.from + 1;
  const [unit, setUnit] = useState<Unit>(len > 400 ? 'month' : len > 60 ? 'week' : 'day');
  const [ma, setMa] = useState<'7' | '30' | 'none'>('7');
  const s = q(m, row, r.from, r.to);
  const color = row === m.U ? t.accent : resolveColor(m.profiles[row].color, dark);

  const buckets = useMemo(() => bucketize(s.daily, s.dailyLeq, r.from, unit), [s, r.from, unit]);
  const maSeries = useMemo(() => (unit === 'day' && ma !== 'none' ? movingAverage(s.daily, Number(ma)) : null), [s, unit, ma]);
  const cum = useMemo(() => cumulative(s.daily), [s]);
  const cmp = comparePeriods(m.cube, row, r.from, r.to);
  const unitLabel = unit === 'day' ? '分钟' : '小时';
  const conv = (secs: number) => (unit === 'day' ? Math.round(secs / 60) : +(secs / 3600).toFixed(2));

  const option = useMemo(
    () => ({
      grid: { left: 8, right: 12, top: 16, bottom: buckets.length > 40 ? 48 : 8, containLabel: true },
      tooltip: {
        ...t.tooltip,
        trigger: 'axis',
        axisPointer: { type: unit === 'day' ? 'line' : 'shadow', lineStyle: { color: t.text3 }, shadowStyle: { color: t.dark ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.03)' } },
        valueFormatter: (v: number) => `${v} ${unitLabel}`,
      },
      xAxis: { type: 'category', data: buckets.map((b) => (unit === 'day' ? fmtDay(b.from, 'short') : b.label)), ...baseAxis(t), splitLine: { show: false } },
      yAxis: { type: 'value', ...baseAxis(t), axisLabel: { color: t.text3, fontSize: 11, formatter: `{value}${unit === 'day' ? 'm' : 'h'}` } },
      dataZoom: buckets.length > 40 ? [{ type: 'inside', start: Math.max(0, 100 - (60 / buckets.length) * 100), end: 100 }, { type: 'slider', height: 18, bottom: 6, borderColor: 'transparent', backgroundColor: t.dark ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.03)', fillerColor: withAlpha(color.startsWith('#') ? color : '#4c8dff', 0.18), handleStyle: { color: t.text3 }, textStyle: { color: t.text3 }, brushSelect: false }] : [],
      series: [
        { type: 'bar', name: '聆听时长', data: buckets.map((b) => conv(b.secs)), itemStyle: { color: unit === 'day' && maSeries ? withAlpha(color.startsWith('#') ? color : '#4c8dff', 0.4) : color, borderRadius: [3, 3, 0, 0] }, barMaxWidth: 26 },
        ...(maSeries ? [{ type: 'line', name: `${ma} 日移动平均`, data: Array.from(maSeries, (v) => Math.round(v / 60)), smooth: true, symbol: 'none', lineStyle: { width: 2, color } }] : []),
      ],
    }),
    [buckets, maSeries, t, unit, color, ma],
  );

  const cumOption = useMemo(
    () => ({
      grid: { left: 8, right: 12, top: 16, bottom: 8, containLabel: true },
      tooltip: { ...t.tooltip, trigger: 'axis', valueFormatter: (v: number) => `${v} 小时` },
      xAxis: { type: 'category', data: Array.from(cum, (_, i) => fmtDay(r.from + i)), ...baseAxis(t), splitLine: { show: false }, axisLabel: { color: t.text3, fontSize: 11, interval: Math.max(0, Math.floor(cum.length / 6)), formatter: (v: string) => v.replace(/日$/, '').replace(/^(\d+)年/, '$1/').replace('月', '/') } },
      yAxis: { type: 'value', ...baseAxis(t), axisLabel: { color: t.text3, fontSize: 11, formatter: '{value}h' } },
      series: [{ type: 'line', name: '累计', data: Array.from(cum, (v) => +(v / 3600).toFixed(1)), symbol: 'none', smooth: true, lineStyle: { width: 2, color }, areaStyle: { color: { type: 'linear', x: 0, y: 0, x2: 0, y2: 1, colorStops: [{ offset: 0, color: withAlpha(color.startsWith('#') ? color : '#4c8dff', 0.3) }, { offset: 1, color: withAlpha(color.startsWith('#') ? color : '#4c8dff', 0) }] } } }],
    }),
    [cum, t, color, r.from],
  );

  const yearly = bucketize(s.daily, s.dailyLeq, r.from, 'year');
  const sparkBuckets = bucketize(s.daily, s.dailyLeq, r.from, len > 400 ? 'month' : len > 60 ? 'week' : 'day');

  return (
    <div className="space-y-12 sm:space-y-16">
      <StageHero
        glow={rowGlow(m, row)}
        data-testid="analysis-stage"
        eyebrow={`${r.label} · 聆听时长`}
        value={fmtHours(s.totalSecs)}
        unit="小时"
        lead={
          <>
            {cmp.prevChange === null ? '上一个等长时段没有数据覆盖' : `比上一个等长时段${cmp.prevChange >= 0 ? '多' : '少'} ${fmtPercent(Math.abs(cmp.prevChange))}（${fmtHours(cmp.prev)} 小时）`}
            {cmp.yoyChange !== null && `，比去年同期${cmp.yoyChange >= 0 ? '多' : '少'} ${fmtPercent(Math.abs(cmp.yoyChange))}`}。
          </>
        }
        stats={[
          { v: fmtDuration(s.avgPerDay), l: '每日平均' },
          { v: fmtDuration(s.avgPerActiveDay), l: '活跃日平均' },
          { v: cmp.yoyChange === null ? '—' : `${cmp.yoyChange >= 0 ? '+' : ''}${fmtPercent(cmp.yoyChange)}`, l: '同比' },
        ]}
        viz={<GlowSpark values={sparkBuckets.map((b) => b.secs)} label="聆听时长走势" height={220} />}
      />

      <ChartCard
        title="聆听时长"
        subtitle={`按${{ day: '日', week: '周', month: '月', year: '年' }[unit]}汇总 · 可拖动下方滑块或用手势缩放时间区间`}
        controls={
          <>
            <Segmented size="sm" label="时间粒度" value={unit} onChange={setUnit} options={[{ value: 'day', label: '日' }, { value: 'week', label: '周' }, { value: 'month', label: '月' }, { value: 'year', label: '年' }]} />
            {unit === 'day' && <Segmented size="sm" label="移动平均" value={ma} onChange={setMa} options={[{ value: '7', label: '7日均线' }, { value: '30', label: '30日均线' }, { value: 'none', label: '无均线' }]} />}
          </>
        }
        legend={
          <>
            <LegendItem color={maSeries ? withAlpha(color.startsWith('#') ? color : '#4c8dff', 0.4) : color} label="聆听时长" />
            {maSeries && <LegendItem color={color} label={`${ma} 日移动平均`} line />}
          </>
        }
        table={{ columns: ['时间', `时长（${unitLabel}）`, '等效音量 dB'], rows: buckets.map((b) => [unit === 'day' ? fmtDay(b.from) : b.label, conv(b.secs), Number.isFinite(b.leq) ? b.leq.toFixed(1) : '—']) }}
      >
        <EChart option={option} height={320} ariaLabel="聆听时长柱状图" />
      </ChartCard>

      <div className="grid gap-12 lg:grid-cols-[1.4fr_1fr]">
        <ChartCard title="累计使用时长增长" subtitle="所选范围内逐日累计" table={{ columns: ['日期', '累计（小时）'], rows: Array.from(cum).filter((_, i) => i % 7 === 0 || i === cum.length - 1).map((v, k) => [fmtDay(r.from + Math.min(k * 7, cum.length - 1)), fmt1(v / 3600)]) }}>
          <EChart option={cumOption} height={260} ariaLabel="累计时长增长曲线" />
        </ChartCard>
        <ChartCard title="每年聆听时长" subtitle="自然年汇总（仅所选范围内）">
          <ul className="space-y-3">
            {yearly.map((y, i) => {
              const max = Math.max(...yearly.map((x) => x.secs), 1);
              const prev = yearly[i - 1];
              // Only compare complete years: a partial first/last year would make the change meaningless.
              const full = (b: typeof y) => Math.min(b.to, s.coverageTo) - Math.max(b.from, s.coverageFrom) + 1 >= 360;
              const partial = !full(y);
              const ch = prev && prev.secs > 0 && !partial && full(prev) ? (y.secs - prev.secs) / prev.secs : null;
              return (
                <li key={y.key} className="text-[14px]">
                  <div className="mb-1 flex justify-between">
                    <span className="font-medium">
                      {y.label}
                      {partial && <span className="ml-1.5 text-[11px] font-normal text-fg3">不完整年份</span>}
                    </span>
                    <span className="text-fg2 tnum">
                      {fmtHours(y.secs)} h{ch !== null && <span className="ml-2 text-[12px] text-fg3">{ch >= 0 ? '↑' : '↓'} {fmtPercent(Math.abs(ch))}</span>}
                    </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-[var(--fill)]">
                    <div className="h-full rounded-full" style={{ width: `${(y.secs / max) * 100}%`, background: color }} />
                  </div>
                </li>
              );
            })}
          </ul>
        </ChartCard>
      </div>
    </div>
  );
}
