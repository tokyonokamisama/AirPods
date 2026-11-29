import { useMemo, useState } from 'react';
import { q, useModel, useRange } from '../../store/model';
import { bucketize } from '../../stats/query';
import { ChartCard, LegendItem } from '../../ui/ChartCard';
import { EChart, baseAxis, useChartTheme } from '../../ui/EChart';
import { SectionTitle, cx } from '../../ui/primitives';
import { StageHero } from '../../ui/Stage';
import { rowGlow } from '../../ui/StageViz';
import { DeviceArt } from '../../ui/DeviceArt';
import { deviceGlow } from '../../lib/glow';
import { motion } from 'motion/react';
import { fmtDuration, fmtHours, fmtInt, fmtPercent, periodTotals } from '../../lib/format';
import { useDeviceTotals, useIsDark } from '../../lib/hooks';
import { OTHER_DARK, OTHER_LIGHT } from '../../lib/palette';
import { cachedSpan } from '../../stats/query';

export default function Compare() {
  const m = useModel()!;
  const r = useRange()!;
  const t = useChartTheme();
  const dark = useIsDark();
  const totals = useDeviceTotals(m, r.from, r.to);
  const withData = totals.filter((d) => d.stats.totalSecs > 0 && !d.profile.excluded);
  const [picked, setPicked] = useState<string[] | null>(null);
  const sel = (picked ?? withData.slice(0, 4).map((d) => d.profile.id)).filter((id) => withData.some((d) => d.profile.id === id));
  const chosen = withData.filter((d) => sel.includes(d.profile.id));
  const unit = r.to - r.from > 120 ? 'month' : 'week';

  const series = useMemo(
    () =>
      chosen.map((d) => ({
        d,
        buckets: bucketize(d.stats.daily, d.stats.dailyLeq, r.from, unit),
      })),
    [chosen, r.from, unit],
  );
  const labels = series[0]?.buckets.map((b) => b.label) ?? [];

  const donut = useMemo(() => {
    const top = withData.slice(0, 6);
    const rest = withData.slice(6);
    const data = top.map((d) => ({ name: d.profile.name, value: +(d.stats.totalSecs / 3600).toFixed(1), itemStyle: { color: d.color } }));
    if (rest.length) data.push({ name: `其他 ${rest.length} 副`, value: +(rest.reduce((a, d) => a + d.stats.totalSecs, 0) / 3600).toFixed(1), itemStyle: { color: dark ? OTHER_DARK : OTHER_LIGHT } });
    return {
      tooltip: { ...t.tooltip, trigger: 'item', valueFormatter: (v: number) => `${v} 小时` },
      series: [{ type: 'pie', radius: ['58%', '84%'], padAngle: 1.5, itemStyle: { borderRadius: 6, borderColor: t.surface, borderWidth: 2 }, label: { show: false }, data }],
    };
  }, [withData, t, dark]);

  const shareOption = useMemo(() => {
    const sums = labels.map((_, i) => series.reduce((a, s) => a + s.buckets[i].secs, 0));
    return {
      grid: { left: 8, right: 12, top: 16, bottom: 8, containLabel: true },
      tooltip: { ...t.tooltip, trigger: 'axis', valueFormatter: (v: number) => `${v}%` },
      xAxis: { type: 'category', data: labels, boundaryGap: false, ...baseAxis(t), splitLine: { show: false } },
      yAxis: { type: 'value', max: 100, ...baseAxis(t), axisLabel: { color: t.text3, fontSize: 10, formatter: '{value}%' } },
      series: series.map((s) => ({
        type: 'line',
        name: s.d.profile.name,
        stack: 'share',
        symbol: 'none',
        smooth: 0.3,
        lineStyle: { width: 0 },
        areaStyle: { color: s.d.color, opacity: 0.9 },
        emphasis: { focus: 'series' },
        data: s.buckets.map((b, i) => (sums[i] ? +((b.secs / sums[i]) * 100).toFixed(1) : 0)),
      })),
    };
  }, [series, labels, t]);

  const trendOption = useMemo(
    () => ({
      grid: { left: 8, right: 12, top: 16, bottom: 8, containLabel: true },
      tooltip: { ...t.tooltip, trigger: 'axis', valueFormatter: (v: number) => `${v} 小时` },
      xAxis: { type: 'category', data: labels, ...baseAxis(t), splitLine: { show: false } },
      yAxis: { type: 'value', ...baseAxis(t), axisLabel: { color: t.text3, fontSize: 10, formatter: '{value}h' } },
      series: series.map((s) => ({ type: 'line', name: s.d.profile.name, symbol: 'none', smooth: true, lineStyle: { width: 2, color: s.d.color }, itemStyle: { color: s.d.color }, data: s.buckets.map((b) => +(b.secs / 3600).toFixed(1)) })),
    }),
    [series, labels, t],
  );

  const hourOption = useMemo(
    () => ({
      grid: { left: 8, right: 12, top: 16, bottom: 8, containLabel: true },
      tooltip: { ...t.tooltip, trigger: 'axis', valueFormatter: (v: number) => `${v}%` },
      xAxis: { type: 'category', data: Array.from({ length: 24 }, (_, h) => `${h}时`), ...baseAxis(t), splitLine: { show: false }, axisLabel: { color: t.text3, fontSize: 10, interval: 2 } },
      yAxis: { type: 'value', ...baseAxis(t), axisLabel: { color: t.text3, fontSize: 10, formatter: '{value}%' } },
      series: chosen.map((d) => {
        const sum = d.stats.hourly.reduce((a, b) => a + b, 0) || 1;
        return { type: 'line', name: d.profile.name, symbol: 'none', smooth: true, lineStyle: { width: 2, color: d.color }, itemStyle: { color: d.color }, data: Array.from(d.stats.hourly, (v) => +((v / sum) * 100).toFixed(1)) };
      }),
    }),
    [chosen, t],
  );

  const recentFrom = Math.max(r.from, r.to - 29);
  const rows = withData.map((d) => {
    const span = cachedSpan(m.cube, d.i);
    const spanDays = span ? Math.max(0, Math.min(r.to, span[1]) - Math.max(r.from, span[0]) + 1) : 0;
    const recent = q(m, d.i, recentFrom, r.to);
    const pt = periodTotals(d.stats.hourly);
    const fav = pt.reduce((a, b) => (b.secs > a.secs ? b : a));
    return { d, spanDays, recent, fav };
  });

  const legend = chosen.map((d) => <LegendItem key={d.profile.id} color={d.color} label={d.profile.name} />);

  const lineupDevices = chosen.slice(0, 4);
  const chosenSum = chosen.reduce((acc, d) => acc + d.stats.totalSecs, 0);
  return (
    <div className="space-y-12 sm:space-y-16">
      <StageHero
        glow={chosen[0] ? deviceGlow(chosen[0].profile) : rowGlow(m, m.U)}
        data-testid="analysis-stage"
        eyebrow={`设备对比 · ${r.label}`}
        value={String(chosen.length)}
        unit={`副耳机 · ${fmtHours(chosenSum)} 小时`}
        lead={chosen[0] ? `「${chosen[0].profile.name}」占所选设备时长的 ${fmtPercent(chosenSum ? chosen[0].stats.totalSecs / chosenSum : 0)}。` : '在下方选择要比较的耳机。'}
        viz={
          <div className="grid items-end gap-4" style={{ gridTemplateColumns: `repeat(${Math.max(1, lineupDevices.length)}, minmax(0, 1fr))` }}>
            {lineupDevices.map((d, i) => (
              <motion.div key={d.profile.id} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 + i * 0.1, duration: 0.6 }} className="flex min-w-0 flex-col items-center text-center">
                <div className="relative w-full" style={{ maxWidth: 190 }}>
                  <div className="absolute inset-[20%] rounded-full blur-2xl" style={{ background: deviceGlow(d.profile), opacity: 0.45 }} />
                  <DeviceArt modelId={d.profile.modelId} maxColor={d.profile.maxColor} confidence={d.profile.confidence} size="100%" className="relative" style={{ width: '100%', height: 'auto', aspectRatio: '1 / 1', display: 'block' }} />
                </div>
                <div className="mt-3 w-full truncate text-[14px] font-semibold">{d.profile.name}</div>
                <div className="text-[22px] font-semibold tracking-tight sm:text-[28px]">{fmtHours(d.stats.totalSecs)}<span className="ml-1 text-[13px] font-normal text-fg3">h</span></div>
                <div className="mt-1.5 h-[3px] w-16 overflow-hidden rounded-full bg-white/10">
                  <div className="h-full rounded-full" style={{ width: `${chosenSum ? (d.stats.totalSecs / chosenSum) * 100 : 0}%`, background: deviceGlow(d.profile) }} />
                </div>
              </motion.div>
            ))}
          </div>
        }
      />

      <section>
        <div className="mb-3 text-[13px] text-fg2">选择要比较的耳机（颜色跟随设备，不随排名变化）</div>
        <div className="flex flex-wrap gap-2">
          {withData.map((d) => {
            const on = sel.includes(d.profile.id);
            return (
              <button
                key={d.profile.id}
                aria-pressed={on}
                onClick={() => setPicked(on ? sel.filter((x) => x !== d.profile.id) : [...sel, d.profile.id])}
                className={cx('flex h-9 items-center gap-2 rounded-full px-3.5 text-[13px] font-medium transition-colors', on ? 'bg-[var(--card-strong)] text-fg ring-1 ring-[var(--hairline)]' : 'bg-[var(--fill)] text-fg3')}
              >
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: on ? d.color : 'var(--fill-strong)' }} />
                {d.profile.name}
              </button>
            );
          })}
        </div>
      </section>

      <div className="grid gap-12 lg:grid-cols-[1fr_1.4fr]">
        <ChartCard title="累计时长份额" subtitle={r.label} legend={withData.slice(0, 6).map((d) => <LegendItem key={d.profile.id} color={d.color} label={`${d.profile.name} ${fmtPercent(d.share)}`} />)} table={{ columns: ['耳机', '小时', '份额'], rows: withData.map((d) => [d.profile.name, fmtHours(d.stats.totalSecs), fmtPercent(d.share, 1)]) }}>
          <EChart option={donut} height={260} ariaLabel="设备份额环形图" />
        </ChartCard>
        <ChartCard title="设备使用份额变化" subtitle={`每${unit === 'month' ? '月' : '周'}各设备占所选设备总时长的比例`} legend={legend}>
          {chosen.length ? <EChart option={shareOption} height={260} ariaLabel="设备份额堆叠面积图" /> : <p className="py-10 text-center text-fg3">请选择至少一副耳机</p>}
        </ChartCard>
      </div>

      <ChartCard title="使用趋势" subtitle={`每${unit === 'month' ? '月' : '周'}记录时长`} legend={legend} table={{ columns: ['时间', ...chosen.map((d) => d.profile.name)], rows: labels.map((l, i) => [l, ...series.map((s) => fmtHours(s.buckets[i].secs))]) }}>
        {chosen.length ? <EChart option={trendOption} height={280} ariaLabel="设备使用趋势折线图" /> : <p className="py-10 text-center text-fg3">请选择至少一副耳机</p>}
      </ChartCard>

      <ChartCard title="不同时间段的使用偏好" subtitle="每副耳机在 24 小时中的时长分布（各自总和为 100%）" legend={legend}>
        <EChart option={hourOption} height={260} ariaLabel="设备时段偏好折线图" />
      </ChartCard>

      <section className="border-t border-line pt-6">
        <SectionTitle title={<span className="text-[21px]">对比一览</span>} subtitle={r.label} />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-[13px] tnum" data-testid="compare-table">
            <thead className="text-fg2">
              <tr>
                {['耳机', '累计时长', '使用天数', '日均（使用跨度内）', '最近 30 天活跃', '等效平均音量', '偏好时段'].map((h) => (
                  <th key={h} className="pb-2 pr-4 font-medium">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map(({ d, spanDays, recent, fav }) => (
                <tr key={d.profile.id} className="border-t border-line">
                  <td className="py-2.5 pr-4">
                    <span className="flex items-center gap-2 font-medium">
                      <span className="h-2.5 w-2.5 rounded-full" style={{ background: d.color }} />
                      {d.profile.name}
                    </span>
                  </td>
                  <td className="pr-4">{fmtHours(d.stats.totalSecs)} h</td>
                  <td className="pr-4">{fmtInt(d.stats.activeDays)} 天</td>
                  <td className="pr-4">{fmtDuration(spanDays ? d.stats.totalSecs / spanDays : 0)}</td>
                  <td className="pr-4">{recent.activeDays} / {r.to - recentFrom + 1} 天</td>
                  <td className="pr-4">{Number.isFinite(d.stats.leq) ? `${d.stats.leq.toFixed(1)} dB` : '—'}</td>
                  <td className="pr-4">{fav.secs > 0 ? fav.name : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

