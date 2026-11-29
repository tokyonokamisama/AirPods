import { useMemo } from 'react';
import { q, useModel, useRange } from '../../store/model';
import { HIST_BINS, histBinLabel } from '../../stats/cube';
import { bucketize, rollingDose, LOUD_DB } from '../../stats/query';
import { ChartCard, LegendItem } from '../../ui/ChartCard';
import { EChart, baseAxis, useChartTheme } from '../../ui/EChart';
import { Note, SectionTitle } from '../../ui/primitives';
import { StageHero } from '../../ui/Stage';
import { GlowRing, rowGlow } from '../../ui/StageViz';
import { Icon } from '../../ui/Icon';
import { fmtDay, fmtDuration, fmtHours } from '../../lib/format';
import { useDeviceTotals, useIsDark } from '../../lib/hooks';
import { STATUS, resolveColor, withAlpha } from '../../lib/palette';
import { localDay } from '../../engine/dates';

export const REFERENCES = [
  { title: 'WHO & ITU：Safe listening devices and systems: a WHO-ITU standard（H.870，2019）', note: '成人参考剂量 80 dB(A) × 每周 40 小时；儿童 75 dB(A)。声级每增加 3 dB，允许时长减半。', url: 'https://www.who.int/publications/i/item/9789241515276' },
  { title: 'Apple 支持：Headphone notifications on your iPhone, iPad, or Apple Watch', note: '当滚动 7 天内的耳机音频暴露达到约 80 dB 下 40 小时的等效剂量时发出提醒；仅统计媒体音频，不含电话。', url: 'https://support.apple.com/108968' },
  { title: 'Apple 开发者文档：HKQuantityTypeIdentifier.headphoneAudioExposure', note: '记录通过耳机播放的音频声压级（单位 dBASPL）。', url: 'https://developer.apple.com/documentation/healthkit/hkquantitytypeidentifier/headphoneaudioexposure' },
];

export default function Exposure({ row }: { row: number }) {
  const m = useModel()!;
  const r = useRange()!;
  const t = useChartTheme();
  const dark = useIsDark();
  const s = q(m, row, r.from, r.to);
  const color = row === m.U ? t.accent : resolveColor(m.profiles[row].color, dark);
  const base = color.startsWith('#') ? color : '#4c8dff';
  const totals = useDeviceTotals(m, r.from, r.to);
  const dose = useMemo(() => rollingDose(m.cube, row, r.from, r.to), [m.cube, row, r.from, r.to]);
  const last7 = rollingDose(m.cube, row, m.lastDay, m.lastDay)[0] ?? 0;
  const overDays = Array.from(dose).filter((v) => v > 100).length;
  const events = m.dataset.events.filter((e) => {
    const d = localDay(e.start, e.tz);
    return d >= r.from && d <= r.to;
  });
  const weekly = useMemo(() => bucketize(s.daily, s.dailyLeq, r.from, r.to - r.from > 150 ? 'week' : 'day'), [s, r]);
  const hasDb = s.validDbSecs > 0;

  const histOption = useMemo(
    () => ({
      grid: { left: 8, right: 8, top: 16, bottom: 8, containLabel: true },
      tooltip: { ...t.tooltip, trigger: 'axis', axisPointer: { type: 'shadow' }, valueFormatter: (v: number) => `${v} 小时` },
      xAxis: { type: 'category', data: Array.from({ length: HIST_BINS }, (_, i) => histBinLabel(i)), ...baseAxis(t), splitLine: { show: false }, axisLabel: { color: t.text3, fontSize: 10, interval: 0, rotate: 30 } },
      yAxis: { type: 'value', ...baseAxis(t), axisLabel: { color: t.text3, fontSize: 10, formatter: '{value}h' } },
      series: [{ type: 'bar', data: Array.from(s.hist, (v, i) => ({ value: +(v / 3600).toFixed(2), itemStyle: { color: 45 + i * 5 >= LOUD_DB ? STATUS.serious : base, borderRadius: [4, 4, 0, 0] } })), barCategoryGap: '18%' }],
    }),
    [s, t, base],
  );

  const levelOption = useMemo(
    () => ({
      grid: { left: 8, right: 16, top: 16, bottom: 8, containLabel: true },
      tooltip: { ...t.tooltip, trigger: 'axis', valueFormatter: (v: number) => (v === null || v === undefined ? '无数据' : `${v} dB`) },
      xAxis: { type: 'category', data: weekly.map((b) => (r.to - r.from > 150 ? b.label : fmtDay(b.from, 'short'))), ...baseAxis(t), splitLine: { show: false } },
      yAxis: { type: 'value', min: (v: { min: number }) => Math.floor(Math.min(v.min, 60) / 5) * 5, max: (v: { max: number }) => Math.ceil(Math.max(v.max, 85) / 5) * 5, ...baseAxis(t), axisLabel: { color: t.text3, fontSize: 10, formatter: '{value}' } },
      series: [
        {
          type: 'line',
          name: '等效音量',
          data: weekly.map((b) => (Number.isFinite(b.leq) ? +b.leq.toFixed(1) : null)),
          connectNulls: false,
          symbol: 'none',
          lineStyle: { width: 2, color: base },
          markLine: { silent: true, symbol: 'none', lineStyle: { color: STATUS.serious, type: 'solid', width: 1 }, label: { color: t.text2, formatter: '80 dB', position: 'insideEndTop' }, data: [{ yAxis: 80 }] },
        },
      ],
    }),
    [weekly, t, base, r],
  );

  const doseOption = useMemo(
    () => ({
      grid: { left: 8, right: 16, top: 16, bottom: 8, containLabel: true },
      tooltip: { ...t.tooltip, trigger: 'axis', valueFormatter: (v: number) => `${v}%` },
      xAxis: { type: 'category', data: Array.from(dose, (_, i) => fmtDay(r.from + i, 'short')), ...baseAxis(t), splitLine: { show: false } },
      yAxis: { type: 'value', ...baseAxis(t), axisLabel: { color: t.text3, fontSize: 10, formatter: '{value}%' } },
      series: [
        {
          type: 'line',
          name: '滚动 7 日剂量',
          data: Array.from(dose, (v) => +v.toFixed(1)),
          symbol: 'none',
          lineStyle: { width: 2, color: base },
          areaStyle: { color: withAlpha(base, 0.12) },
          markLine: { silent: true, symbol: 'none', lineStyle: { color: STATUS.serious, type: 'solid', width: 1 }, label: { color: t.text2, formatter: '参考剂量 100%', position: 'insideEndTop' }, data: [{ yAxis: 100 }] },
        },
      ],
    }),
    [dose, t, base, r.from],
  );

  const devLeq = totals.filter((d) => Number.isFinite(d.stats.leq));
  const devOption = useMemo(
    () => ({
      grid: { left: 8, right: 40, top: 8, bottom: 8, containLabel: true },
      tooltip: { ...t.tooltip, trigger: 'axis', axisPointer: { type: 'shadow' }, valueFormatter: (v: number) => `${v} dB` },
      xAxis: { type: 'value', min: 40, ...baseAxis(t), axisLabel: { color: t.text3, fontSize: 10 } },
      yAxis: { type: 'category', data: devLeq.map((d) => d.profile.name).reverse(), ...baseAxis(t), splitLine: { show: false }, axisLabel: { color: t.text2, fontSize: 12 } },
      series: [{ type: 'bar', data: devLeq.map((d) => ({ value: +d.stats.leq.toFixed(1), itemStyle: { color: d.color, borderRadius: [0, 4, 4, 0] } })).reverse(), barMaxWidth: 18, label: { show: true, position: 'right', color: t.text2, fontSize: 11, formatter: '{c}' } }],
    }),
    [devLeq, t],
  );

  const hourLeqOption = useMemo(
    () => ({
      grid: { left: 8, right: 8, top: 16, bottom: 8, containLabel: true },
      tooltip: { ...t.tooltip, trigger: 'axis', valueFormatter: (v: number) => (v ? `${v} dB` : '无数据') },
      xAxis: { type: 'category', data: Array.from({ length: 24 }, (_, h) => `${h}时`), ...baseAxis(t), splitLine: { show: false }, axisLabel: { color: t.text3, fontSize: 10, interval: 2 } },
      yAxis: { type: 'value', min: 40, ...baseAxis(t), axisLabel: { color: t.text3, fontSize: 10 } },
      series: [{ type: 'bar', data: Array.from(s.hourlyLeq, (v) => (Number.isFinite(v) ? +v.toFixed(1) : null)), itemStyle: { color: base, borderRadius: [3, 3, 0, 0] } }],
    }),
    [s, t, base],
  );

  return (
    <div className="space-y-12 sm:space-y-16">
      <StageHero
        glow={rowGlow(m, row)}
        data-testid="analysis-stage"
        eyebrow={`等效平均音频暴露 · ${r.label}`}
        value={hasDb ? s.leq.toFixed(1) : '—'}
        unit="dB"
        lead="能量平均、按时长加权。这是耳机播放音量的估算，不是你的听力水平，也不能用于诊断。"
        stats={[
          { v: fmtDuration(s.loudSecs), l: '80 dB 及以上' },
          { v: `${fmtHours(s.validDbSecs)} h`, l: '有效分贝数据' },
          { v: `${events.length} 次`, l: '系统提醒' },
        ]}
        viz={
          <GlowRing value={last7} size={300} label={`最近 7 天音频暴露剂量 ${Math.round(last7)}%`}>
            <div className="display-num text-[64px] sm:text-[76px]">{Math.round(last7)}%</div>
            <div className="mt-2 text-[13px] text-fg2">最近 7 天剂量</div>
            <div className="mt-0.5 text-[11px] text-fg3">参考值 80 dB × 40 小时 = 100%</div>
          </GlowRing>
        }
      />

      <Note>
        这里展示的是健康 App 记录的<b>耳机播放音量（声压级估算）</b>，不是你的听力水平，也不能用于诊断听力损伤。若对听力有任何担忧，请咨询专业医生或听力师。
      </Note>

      {!hasDb ? (
        <section className="border-t border-line pt-6 text-center text-fg2">所选范围内没有有效的分贝数据。</section>
      ) : (
        <>
          <div className="grid gap-12 lg:grid-cols-2">
            <ChartCard
              title="分贝分布"
              subtitle="各音量区间的记录时长"
              legend={
                <>
                  <LegendItem color={base} label="低于 80 dB" />
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: STATUS.serious }} />
                    <Icon name="warn" size={12} /> 80 dB 及以上（较大音量）
                  </span>
                </>
              }
              table={{ columns: ['区间 (dB)', '小时'], rows: Array.from(s.hist, (v, i) => [histBinLabel(i), (v / 3600).toFixed(2)]) }}
            >
              <EChart option={histOption} height={260} ariaLabel="分贝分布柱状图" />
            </ChartCard>
            <ChartCard title="音量变化趋势" subtitle={`每${r.to - r.from > 150 ? '周' : '日'}的等效平均音频暴露`} table={{ columns: ['时间', 'Leq (dB)'], rows: weekly.map((b) => [b.label, Number.isFinite(b.leq) ? b.leq.toFixed(1) : '—']) }}>
              <EChart option={levelOption} height={260} ariaLabel="音量趋势折线图" />
            </ChartCard>
          </div>

          <ChartCard title="滚动 7 日音频暴露剂量" subtitle={`相对 WHO‑ITU 参考值（80 dB × 40 小时/周 = 100%）· ${overDays} 天超过参考值`}>
            <EChart option={doseOption} height={260} ariaLabel="滚动 7 日剂量折线图" />
          </ChartCard>

          <div className="grid gap-12 lg:grid-cols-2">
            <ChartCard title="不同耳机的音量" subtitle={`${r.label} · 等效平均`} table={{ columns: ['耳机', 'Leq (dB)'], rows: devLeq.map((d) => [d.profile.name, d.stats.leq.toFixed(1)]) }}>
              <EChart option={devOption} height={Math.max(160, devLeq.length * 40 + 30)} ariaLabel="各耳机等效音量条形图" />
            </ChartCard>
            <ChartCard title="不同时段的音量" subtitle="每个整点的等效平均音频暴露" table={{ columns: ['时段', 'Leq (dB)'], rows: Array.from(s.hourlyLeq, (v, h) => [`${h}:00`, Number.isFinite(v) ? v.toFixed(1) : '—']) }}>
              <EChart option={hourLeqOption} height={260} ariaLabel="各时段等效音量柱状图" />
            </ChartCard>
          </div>
        </>
      )}

      <section className="border-t border-line pt-6">
        <SectionTitle title={<span className="text-[19px]">系统记录的提醒事件</span>} subtitle="来自健康数据中的 HeadphoneAudioExposureEvent 记录" />
        {events.length === 0 ? (
          <p className="text-[14px] text-fg2">所选范围内没有耳机音频暴露提醒记录。</p>
        ) : (
          <ul className="max-h-64 space-y-1.5 overflow-y-auto text-[14px]">
            {events.slice(-100).reverse().map((e, i) => (
              <li key={i} className="flex justify-between gap-3 border-b border-line py-1.5">
                <span>{fmtDay(localDay(e.start, e.tz))}</span>
                <span className="text-fg2">{/SevenDay/i.test(e.value) ? '7 天音频暴露上限提醒' : e.value.replace(/^HKCategoryValue/, '')}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="border-t border-line pt-6">
        <SectionTitle title={<span className="text-[19px]">计算方法与参考资料</span>} />
        <ul className="space-y-2 text-[13px] leading-relaxed text-fg2">
          <li>· 平均音量使用能量平均：Leq = 10·log10(Σ tᵢ·10^(Lᵢ/10) / Σ tᵢ)，按每条记录的时长加权，而不是对分贝值做算术平均。例如 60 dB 与 80 dB 各 30 分钟，等效平均约为 77 dB，而不是 70 dB。</li>
          <li>· 7 日剂量 = Σ tᵢ·10^((Lᵢ−80)/10) ÷ 40 小时 × 100%，滚动计算。重叠记录先按合并后的时长折算，避免重复计入。</li>
          <li>· 分贝值缺失、非数字或超出 0–150 的记录不参与音量统计，但其时长仍计入聆听时长。</li>
        </ul>
        <ul className="mt-5 space-y-3">
          {REFERENCES.map((ref) => (
            <li key={ref.url} className="rounded-2xl bg-[var(--fill)] p-3.5 text-[13px]">
              <div className="font-medium">{ref.title}</div>
              <div className="mt-1 text-fg2">{ref.note}</div>
              <a href={ref.url} target="_blank" rel="noreferrer noopener" className="mt-1 inline-block break-all text-[12px] text-accent">
                {ref.url}
              </a>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
