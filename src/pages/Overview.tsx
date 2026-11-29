import { useMemo } from 'react';
import { q, useModel, useRange } from '../store/model';
import { useApp } from '../store/app';
import { useDeviceTotals } from '../lib/hooks';
import { Card, EmptyState, Note, Pill, Reveal, SectionTitle, Stat, Button } from '../ui/primitives';
import { AnimatedNumber } from '../ui/AnimatedNumber';
import { DeviceArt } from '../ui/DeviceArt';
import { Icon } from '../ui/Icon';
import { equivalents, fmt1, fmtDay, fmtDuration, fmtHours, fmtInt, fmtPercent } from '../lib/format';
import { navigate } from '../lib/router';
import { bucketize, comparePeriods } from '../stats/query';
import { EChart, baseAxis, useChartTheme } from '../ui/EChart';
import { CONFIDENCE_LABEL } from '../engine/catalog';
import { suggestCleanup } from '../stats/cleanup';

export function Overview() {
  const m = useModel();
  const r = useRange();
  const isDemo = useApp((s) => s.dataset?.isDemo);
  const t = useChartTheme();
  const devices = useDeviceTotals(m, r?.from ?? 0, r?.to ?? -1);

  const s = m && r ? q(m, m.U, r.from, r.to) : null;
  const last30 = m ? q(m, m.U, m.lastDay - 29, m.lastDay) : null;
  const sumDevices = devices.reduce((a, d) => a + (d.profile.excluded ? 0 : d.stats.totalSecs), 0);

  const monthly = useMemo(() => (s && r ? bucketize(s.daily, s.dailyLeq, r.from, r.to - r.from > 120 ? 'month' : 'week') : []), [s, r]);
  const cmp = m && r && r.to - r.from < 400 ? comparePeriods(m.cube, m.U, r.from, r.to) : null;
  const cleanup = useMemo(() => (m ? suggestCleanup(m.cube, m.profiles) : null), [m]);

  const option = useMemo(
    () => ({
      grid: { left: 8, right: 8, top: 16, bottom: 8, containLabel: true },
      tooltip: { ...t.tooltip, trigger: 'axis', axisPointer: { type: 'shadow', shadowStyle: { color: t.dark ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.03)' } }, valueFormatter: (v: number) => `${fmt1(v)} 小时` },
      xAxis: { type: 'category', data: monthly.map((b) => b.label), ...baseAxis(t), splitLine: { show: false } },
      yAxis: { type: 'value', ...baseAxis(t), axisLabel: { color: t.text3, fontSize: 11, formatter: (v: number) => `${v}h` } },
      series: [{ type: 'bar', name: '聆听时长', data: monthly.map((b) => +(b.secs / 3600).toFixed(2)), itemStyle: { color: t.accent, borderRadius: [4, 4, 0, 0] }, barMaxWidth: 22 }],
    }),
    [monthly, t],
  );

  if (!m || !r || !s) return null;
  if (s.totalSecs === 0 && m.dataset.table.count === 0) {
    return (
      <Card className="p-4">
        <EmptyState icon="headphones" title="这份导出中没有耳机音频记录">
          健康数据中没有找到 HeadphoneAudioExposure 记录。可能是这台 iPhone 从未记录过耳机音量，或「健康 → 听觉」中的耳机音频数据被关闭。你可以在「数据与隐私中心」查看本次导入的详细统计。
          <div className="mt-4">
            <Button onClick={() => navigate('privacy')}>查看导入详情</Button>
          </div>
        </EmptyState>
      </Card>
    );
  }

  const eq = equivalents(s.totalSecs);
  const shown = devices.filter((d) => !d.profile.excluded);
  const excludedCount = devices.length - shown.length;
  const top = devices.find((d) => !d.profile.excluded && d.stats.totalSecs > 0);

  return (
    <div className="space-y-6">
      {isDemo && (
        <Note tone="warn">
          你正在查看 <b>合成演示数据</b>：由本地算法随机生成，用于展示功能，不代表任何真实用户。导入自己的健康数据后会替换或与之合并。
        </Note>
      )}

      {cleanup && (cleanup.duplicates.length > 0 || cleanup.lowUse.length > 0) && (
        <button onClick={() => navigate('devices')} className="block w-full text-left" data-testid="cleanup-hint">
          <Note>
            {[cleanup.duplicates.length ? `发现 ${cleanup.duplicates.length} 组可能重复的耳机` : '', cleanup.lowUse.length ? `${cleanup.lowUse.length} 副很少使用的设备` : ''].filter(Boolean).join('，')}
            。<span className="font-medium text-accent">去「耳机档案」整理 →</span>
          </Note>
        </button>
      )}

      {/* HERO */}
      <Reveal>
        <Card className="relative overflow-hidden p-6 sm:p-10" data-testid="hero">
          <div className="pointer-events-none absolute -right-10 -top-10 h-72 w-72 rounded-full bg-[var(--accent-soft)] blur-3xl" />
          <div className="relative grid items-center gap-8 lg:grid-cols-[1.4fr_1fr]">
            <div>
              <div className="flex flex-wrap items-center gap-2 text-[14px] text-fg2">
                全部耳机 · 累计记录聆听时长 <Pill>{r.label}</Pill>
              </div>
              <div className="mt-3 flex items-end gap-3">
                <AnimatedNumber value={s.totalSecs / 3600} format={(v) => (v >= 1000 ? fmtInt(v) : fmt1(v))} className="hero-num gradient-text text-[76px] sm:text-[120px]" />
                <span className="mb-3 text-[22px] font-semibold text-fg2 sm:mb-5 sm:text-[28px]">小时</span>
              </div>
              <div className="mt-2 text-[14px] text-fg3">{fmtDuration(s.totalSecs)} · 基于健康 App 的耳机音频暴露记录估算</div>
              <div className="mt-6 grid grid-cols-3 gap-3 sm:max-w-lg">
                {[
                  { v: fmt1(eq.days), l: '个完整的日夜' },
                  { v: fmtInt(eq.movies), l: '部两小时电影' },
                  { v: fmtInt(eq.workdays), l: '个八小时工作日' },
                ].map((x) => (
                  <div key={x.l} className="rounded-2xl bg-[var(--fill)] p-3">
                    <div className="text-[11px] text-fg3">相当于</div>
                    <div className="text-[22px] font-semibold tracking-tight sm:text-[26px]">{x.v}</div>
                    <div className="text-[12px] leading-tight text-fg2">{x.l}</div>
                  </div>
                ))}
              </div>
              {cmp && (cmp.prevChange !== null || cmp.yoyChange !== null) && (
                <div className="mt-4 flex flex-wrap gap-2 text-[13px]">
                  {cmp.prevChange !== null && <Pill tone={cmp.prevChange >= 0 ? 'accent' : 'neutral'}>环比 {cmp.prevChange >= 0 ? '+' : ''}{fmtPercent(cmp.prevChange)}</Pill>}
                  {cmp.yoyChange !== null && <Pill tone={cmp.yoyChange >= 0 ? 'accent' : 'neutral'}>同比 {cmp.yoyChange >= 0 ? '+' : ''}{fmtPercent(cmp.yoyChange)}</Pill>}
                </div>
              )}
            </div>
            {top && (
              <button onClick={() => navigate(`devices/${encodeURIComponent(top.profile.id)}`)} className="group flex flex-col items-center text-center">
                <DeviceArt modelId={top.profile.modelId} maxColor={top.profile.maxColor} confidence={top.profile.confidence} size={230} float />
                <div className="mt-2 text-[13px] text-fg3">最常使用的耳机</div>
                <div className="text-[20px] font-semibold group-hover:text-accent">{top.profile.name}</div>
                <div className="text-[13px] text-fg2">
                  {fmtHours(top.stats.totalSecs)} 小时 · 占 {fmtPercent(top.share)}
                </div>
              </button>
            )}
          </div>
        </Card>
      </Reveal>

      {/* KPI GRID */}
      <Reveal delay={0.05}>
        <Card className="grid grid-cols-2 gap-x-6 gap-y-7 p-6 sm:grid-cols-3 sm:p-8 lg:grid-cols-5" data-testid="kpis">
          <Stat icon="headphones" label="已识别设备" value={shown.filter((d) => d.stats.totalSecs > 0).length} unit="副" sub={excludedCount ? `另有 ${excludedCount} 副已排除` : `共 ${m.profiles.length} 个设备档案`} />
          <Stat icon="calendar" label="首次记录" value={fmtDay(s.coverageFrom, 'short')} sub={`${fmtDay(s.coverageFrom).slice(0, 5)}`} />
          <Stat icon="clock" label="最近记录" value={fmtDay(s.coverageTo, 'short')} sub={`${fmtDay(s.coverageTo).slice(0, 5)}`} />
          <Stat icon="chart" label="每日平均" value={fmtDuration(s.avgPerDay)} sub={`活跃日平均 ${fmtDuration(s.avgPerActiveDay)}`} />
          <Stat icon="grid" label="有聆听记录的天数" value={fmtInt(s.activeDays)} unit="天" sub={`覆盖 ${fmtInt(s.coverageDays)} 天中的 ${fmtPercent(s.coverageDays ? s.activeDays / s.coverageDays : 0)}`} />
          <Stat icon="heart" label="最常使用" value={<span className="text-[20px] sm:text-[22px]">{top?.profile.name ?? '—'}</span>} sub={top ? `${CONFIDENCE_LABEL[top.profile.confidence]}` : undefined} />
          <Stat icon="sun" label="最长单日" value={s.longestDay ? fmtDuration(s.longestDay.secs) : '—'} sub={s.longestDay ? fmtDay(s.longestDay.day) : undefined} />
          <Stat icon="path" label="最长连续使用" value={s.longestStreak?.length ?? 0} unit="天" sub={s.longestStreak ? `${fmtDay(s.longestStreak.startDay, 'short')} – ${fmtDay(s.longestStreak.endDay, 'short')}` : undefined} />
          <Stat icon="moon" label="最近一个月" value={fmtHours(last30?.totalSecs ?? 0)} unit="小时" sub={`截至 ${fmtDay(m.lastDay, 'short')}`} />
          <Stat icon="wave" label="等效平均音量" value={Number.isFinite(s.leq) ? s.leq.toFixed(1) : '—'} unit="dB" sub="能量平均，按时长加权" />
        </Card>
      </Reveal>

      <div className="grid gap-6 lg:grid-cols-[1.25fr_1fr]">
        <Reveal delay={0.08}>
          <Card className="p-6">
            <SectionTitle title="聆听趋势" subtitle={r.to - r.from > 120 ? '每月累计记录时长' : '每周累计记录时长'} right={<Button size="sm" variant="ghost" onClick={() => navigate('analysis/trends')}>详细分析 <Icon name="chevronRight" size={14} /></Button>} />
            <EChart option={option} height={260} ariaLabel="聆听趋势柱状图" />
          </Card>
        </Reveal>
        <Reveal delay={0.1}>
          <Card className="p-6">
            <SectionTitle title="设备排行" subtitle="按所选时间范围内的记录时长" right={<Button size="sm" variant="ghost" onClick={() => navigate('devices')}>全部 <Icon name="chevronRight" size={14} /></Button>} />
            <ul className="space-y-3" data-testid="device-ranking">
              {shown.slice(0, 6).map((d) => (
                <li key={d.profile.id}>
                  <button onClick={() => navigate(`devices/${encodeURIComponent(d.profile.id)}`)} className="flex w-full items-center gap-3 rounded-2xl p-1.5 text-left hover:bg-[var(--fill)]">
                    <DeviceArt modelId={d.profile.modelId} maxColor={d.profile.maxColor} confidence={d.profile.confidence} size={44} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-[15px] font-medium">
                          {d.profile.name}
                        </span>
                        <span className="shrink-0 text-[13px] text-fg2 tnum">{fmtHours(d.stats.totalSecs)} h</span>
                      </div>
                      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[var(--fill)]">
                        <div className="h-full rounded-full" style={{ width: `${Math.max(1, d.share * 100)}%`, background: d.color }} />
                      </div>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
            {m.cube.overlapAcrossDevicesSecs > 60 && (
              <p className="mt-4 text-[12px] leading-relaxed text-fg3">
                各设备时长之和（{fmtHours(sumDevices)} h）可能大于全部耳机的真实时间覆盖（{fmtHours(s.totalSecs)} h）：不同设备的记录在时间上有重叠时，总计只计算一次。
              </p>
            )}
          </Card>
        </Reveal>
      </div>

      <p className="px-2 text-[12px] leading-relaxed text-fg3">
        所有数值均根据导入的健康数据在本机计算。「累计记录聆听时长」来自耳机音频暴露样本，不等于蓝牙连接或佩戴时长；来自其他手机、电脑的使用不会被记录。
      </p>
    </div>
  );
}
