import { useMemo } from 'react';
import { q, useModel, useRange } from '../../store/model';
import { ChartCard, LegendItem } from '../../ui/ChartCard';
import { EChart, baseAxis, useChartTheme } from '../../ui/EChart';
import { StageHero } from '../../ui/Stage';
import { GlowClock, rowGlow } from '../../ui/StageViz';
import { WEEKDAYS, fmtDuration, fmtPercent, periodOfHour, periodTotals } from '../../lib/format';
import { useIsDark } from '../../lib/hooks';
import { SLOTS_DARK, SLOTS_LIGHT, resolveColor, withAlpha } from '../../lib/palette';
import { dayParts } from '../../engine/dates';

export default function Habits({ row }: { row: number }) {
  const m = useModel()!;
  const r = useRange()!;
  const t = useChartTheme();
  const dark = useIsDark();
  const s = q(m, row, r.from, r.to);
  const color = row === m.U ? t.accent : resolveColor(m.profiles[row].color, dark);
  const base = color.startsWith('#') ? color : '#4c8dff';
  const days = Math.max(1, s.coverageDays);
  const avgPerHour = Array.from(s.hourly, (v) => v / days);
  const wd = Array.from(s.hourlyWeekday, (v) => v / Math.max(1, s.weekdayDays));
  const we = Array.from(s.hourlyWeekend, (v) => v / Math.max(1, s.weekendDays));
  let peak = 0;
  for (let h = 1; h < 24; h++) if (s.hourly[h] > s.hourly[peak]) peak = h;
  const periods = periodTotals(s.hourly);
  const pSum = periods.reduce((a, p) => a + p.secs, 0);
  const wdTotal = wd.reduce((a, b) => a + b, 0);
  const weTotal = we.reduce((a, b) => a + b, 0);

  // Count covered days per weekday for an honest per-weekday average.
  const dowDays = useMemo(() => {
    const c = new Array(7).fill(0);
    for (let d = s.coverageFrom; d <= s.coverageTo; d++) c[dayParts(d).dow]++;
    return c;
  }, [s.coverageFrom, s.coverageTo]);

  const polar = useMemo(
    () => ({
      tooltip: { ...t.tooltip, trigger: 'item', formatter: (p: { dataIndex: number; value: number }) => `${p.dataIndex}:00–${p.dataIndex + 1}:00<br/>平均每天 ${p.value} 分钟` },
      polar: { radius: ['14%', '82%'] },
      angleAxis: { type: 'category', data: Array.from({ length: 24 }, (_, h) => `${h}`), startAngle: 90, clockwise: true, axisLine: { lineStyle: { color: t.line } }, axisTick: { show: false }, axisLabel: { color: t.text3, fontSize: 10, interval: 2 }, splitLine: { show: false } },
      radiusAxis: { axisLabel: { show: false }, axisLine: { show: false }, axisTick: { show: false }, splitLine: { lineStyle: { color: t.line } } },
      series: [{ type: 'bar', coordinateSystem: 'polar', data: avgPerHour.map((v, h) => ({ value: +(v / 60).toFixed(1), itemStyle: { color: h === peak ? base : withAlpha(base, 0.55), borderRadius: 4 } })), barCategoryGap: '12%' }],
    }),
    [avgPerHour, t, base, peak],
  );

  const wdOption = useMemo(() => {
    const cA = (dark ? SLOTS_DARK : SLOTS_LIGHT)[0];
    const cB = (dark ? SLOTS_DARK : SLOTS_LIGHT)[1];
    return {
      grid: { left: 8, right: 12, top: 16, bottom: 8, containLabel: true },
      tooltip: { ...t.tooltip, trigger: 'axis', valueFormatter: (v: number) => `${v} 分钟/天` },
      xAxis: { type: 'category', data: Array.from({ length: 24 }, (_, h) => `${h}时`), ...baseAxis(t), splitLine: { show: false }, axisLabel: { color: t.text3, fontSize: 10, interval: 2 } },
      yAxis: { type: 'value', ...baseAxis(t), axisLabel: { color: t.text3, fontSize: 10, formatter: '{value}m' } },
      series: [
        { type: 'line', name: '工作日', data: wd.map((v) => +(v / 60).toFixed(1)), smooth: 0.25, symbol: 'circle', symbolSize: 6, showSymbol: false, lineStyle: { width: 2, color: cA }, itemStyle: { color: cA } },
        { type: 'line', name: '周末', data: we.map((v) => +(v / 60).toFixed(1)), smooth: 0.25, symbol: 'circle', symbolSize: 6, showSymbol: false, lineStyle: { width: 2, color: cB }, itemStyle: { color: cB } },
      ],
    };
  }, [wd, we, t, dark]);

  const heat = useMemo(() => {
    const order = [1, 2, 3, 4, 5, 6, 0];
    const data: [number, number, number][] = [];
    let max = 0;
    order.forEach((dow, y) => {
      for (let h = 0; h < 24; h++) {
        const v = s.dowHour[dow * 24 + h] / Math.max(1, dowDays[dow]) / 60;
        max = Math.max(max, v);
        data.push([h, y, +v.toFixed(1)]);
      }
    });
    return {
      grid: { left: 8, right: 8, top: 8, bottom: 40, containLabel: true },
      tooltip: { ...t.tooltip, formatter: (p: { value: [number, number, number] }) => `${WEEKDAYS[order[p.value[1]]]} ${p.value[0]}:00<br/>平均 ${p.value[2]} 分钟` },
      xAxis: { type: 'category', data: Array.from({ length: 24 }, (_, h) => `${h}`), ...baseAxis(t), splitLine: { show: false }, axisLabel: { color: t.text3, fontSize: 10, interval: 2 } },
      yAxis: { type: 'category', data: order.map((d) => WEEKDAYS[d]), ...baseAxis(t), splitLine: { show: false } },
      visualMap: { min: 0, max: Math.max(1, max), calculable: false, orient: 'horizontal', left: 'center', bottom: 0, itemHeight: 140, itemWidth: 10, text: ['多', '少'], textStyle: { color: t.text3, fontSize: 10 }, inRange: { color: [withAlpha(base, 0.04), withAlpha(base, 0.35), base] } },
      series: [{ type: 'heatmap', data, itemStyle: { borderColor: t.surface, borderWidth: 2, borderRadius: 3 }, emphasis: { itemStyle: { borderColor: t.text1, borderWidth: 1 } } }],
    };
  }, [s, dowDays, t, base]);

  return (
    <div className="space-y-12 sm:space-y-16">
      <StageHero
        glow={rowGlow(m, row)}
        data-testid="analysis-stage"
        eyebrow={`最活跃的时段 · ${r.label}`}
        value={`${peak}:00`}
        lead={pSum ? `${periodOfHour(peak).name}是你最常戴上耳机的时候，这个整点平均每天记录 ${fmtDuration(avgPerHour[peak])}。` : '所选范围内没有记录。'}
        stats={[
          { v: pSum ? periods.reduce((a, b) => (b.secs > a.secs ? b : a)).name : '—', l: '最常聆听的时间段' },
          { v: fmtDuration(wdTotal), l: '工作日平均' },
          { v: fmtDuration(weTotal), l: '周末平均' },
        ]}
        viz={
          <div className="flex justify-center">
            <GlowClock hourly={avgPerHour} peak={peak} size={360} label="24 小时聆听分布" />
          </div>
        }
      />

      <div className="grid gap-12 lg:grid-cols-2">
        <ChartCard title="一天中的聆听时间" subtitle="每个整点平均每天的记录时长（跨整点的记录按实际覆盖时间拆分）" table={{ columns: ['时段', '平均每天（分钟）'], rows: avgPerHour.map((v, h) => [`${h}:00–${h + 1}:00`, (v / 60).toFixed(1)]) }}>
          <EChart option={polar} height={340} ariaLabel="24 小时极坐标分布图" />
        </ChartCard>
        <ChartCard title="时间段习惯" subtitle="按本地时间划分">
          <ul className="space-y-3.5">
            {periods.map((p) => (
              <li key={p.id}>
                <div className="mb-1 flex items-baseline justify-between text-[14px]">
                  <span>
                    <span className="font-medium">{p.name}</span>
                    <span className="ml-2 text-[12px] text-fg3">
                      {p.from % 24}:00–{p.to % 24}:00
                    </span>
                  </span>
                  <span className="text-fg2 tnum">
                    平均每天 {fmtDuration(p.secs / days)} · {pSum ? fmtPercent(p.secs / pSum) : '—'}
                  </span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-[var(--fill)]">
                  <div className="h-full rounded-full" style={{ width: `${pSum ? (p.secs / pSum) * 100 : 0}%`, background: base }} />
                </div>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-[12px] leading-relaxed text-fg3">这里只描述记录到的时间分布，并不评价习惯好坏。深夜长时间、大音量聆听可能影响休息与听力，建议适当休息。</p>
        </ChartCard>
      </div>

      <ChartCard
        title="工作日与周末对比"
        subtitle="每个整点平均每天的聆听分钟数"
        legend={
          <>
            <LegendItem color={(dark ? SLOTS_DARK : SLOTS_LIGHT)[0]} label="工作日" line />
            <LegendItem color={(dark ? SLOTS_DARK : SLOTS_LIGHT)[1]} label="周末" line />
          </>
        }
        table={{ columns: ['时段', '工作日（分钟/天）', '周末（分钟/天）'], rows: wd.map((v, h) => [`${h}:00`, (v / 60).toFixed(1), (we[h] / 60).toFixed(1)]) }}
      >
        <EChart option={wdOption} height={260} ariaLabel="工作日与周末对比折线图" />
      </ChartCard>

      <ChartCard title="时间热力图" subtitle="星期 × 小时，平均每天的聆听分钟数">
        <EChart option={heat} height={300} ariaLabel="星期与小时热力图" />
      </ChartCard>
    </div>
  );
}
