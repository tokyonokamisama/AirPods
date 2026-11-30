import { useMemo } from 'react';
import { motion } from 'motion/react';
import { q, useModel, useRange } from '../store/model';
import { useApp } from '../store/app';
import { useDeviceTotals } from '../lib/hooks';
import { Card, EmptyState, Note, Button } from '../ui/primitives';
import { AnimatedNumber } from '../ui/AnimatedNumber';
import { DeviceArt } from '../ui/DeviceArt';
import { Icon } from '../ui/Icon';
import { Heading, ProductHero, SpecTable, Stage } from '../ui/Stage';
import { equivalents, fmt1, fmtDay, fmtDuration, fmtHours, fmtInt, fmtPercent } from '../lib/format';
import { navigate } from '../lib/router';
import { bucketize, comparePeriods } from '../stats/query';
import { EChart, baseAxis, useChartTheme } from '../ui/EChart';
import { CONFIDENCE_LABEL } from '../engine/catalog';
import { suggestCleanup } from '../stats/cleanup';
import { deviceGlow } from '../lib/glow';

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
      grid: { left: 4, right: 4, top: 16, bottom: 4, containLabel: true },
      tooltip: { ...t.tooltip, trigger: 'axis', axisPointer: { type: 'shadow', shadowStyle: { color: t.dark ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.03)' } }, valueFormatter: (v: number) => `${fmt1(v)} 小时` },
      xAxis: { type: 'category', data: monthly.map((b) => b.label), ...baseAxis(t), axisLine: { show: false }, splitLine: { show: false } },
      yAxis: { type: 'value', ...baseAxis(t), axisLabel: { color: t.text3, fontSize: 11, formatter: (v: number) => `${v}h` } },
      series: [{ type: 'bar', name: '聆听时长', data: monthly.map((b) => +(b.secs / 3600).toFixed(2)), itemStyle: { color: t.accent, borderRadius: [5, 5, 0, 0] }, barMaxWidth: 20 }],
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
  const top = shown.find((d) => d.stats.totalSecs > 0);
  const glow = deviceGlow(top?.profile);
  const deviceCount = shown.filter((d) => d.stats.totalSecs > 0).length;

  return (
    <div className="space-y-16 sm:space-y-24">
      <div className="space-y-4">
      {(isDemo || (cleanup && (cleanup.duplicates.length > 0 || cleanup.lowUse.length > 0))) && (
        <div className="immersive-hide space-y-3">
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
        </div>
      )}

      {/* STAGE */}
      <Stage glow={glow} lyricsHint data-testid="hero">
        <div className="grid items-center gap-4 px-6 pb-10 pt-8 sm:px-12 sm:pb-14 sm:pt-16 lg:grid-cols-[1.15fr_1fr] lg:gap-0 lg:py-20">
          <div className="relative z-10 min-w-0">
            <div className="eyebrow">全部耳机 · 累计记录聆听时长 · {r.label}</div>
            <div className="mt-5 flex items-end gap-3">
              <AnimatedNumber value={s.totalSecs / 3600} format={(v) => (v >= 1000 ? fmtInt(v) : fmt1(v))} className="hero-num display-num text-[88px] sm:text-[150px] lg:text-[176px]" duration={1.8} />
              <span className="mb-2 text-[22px] font-semibold text-fg2 sm:mb-5 sm:text-[30px]">小时</span>
            </div>
            <p className="mt-6 max-w-md text-[17px] leading-relaxed text-fg2 sm:text-[19px]">
              相当于 <b className="text-fg">{fmt1(eq.days)}</b> 个完整的日夜，<b className="text-fg">{fmtInt(eq.movies)}</b> 部两小时的电影。
            </p>
            <div className="mt-10 grid max-w-xl grid-cols-3 divide-x divide-[var(--hairline)]">
              {[
                { v: fmtDuration(s.avgPerDay), l: '每日平均' },
                { v: `${fmtInt(s.activeDays)} 天`, l: '有聆听记录' },
                { v: `${s.longestStreak?.length ?? 0} 天`, l: '最长连续使用' },
              ].map((x, i) => (
                <motion.div key={x.l} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.5 + i * 0.1, duration: 0.6 }} className={i > 0 ? 'pl-4 sm:pl-8' : 'pr-4 sm:pr-8'}>
                  <div className="text-[19px] font-semibold tracking-tight sm:text-[30px]">{x.v}</div>
                  <div className="mt-1 text-[13px] text-fg3">{x.l}</div>
                </motion.div>
              ))}
            </div>
            {cmp && (cmp.prevChange !== null || cmp.yoyChange !== null) && (
              <div className="mt-8 flex flex-wrap gap-4 text-[13px] text-fg2">
                {cmp.prevChange !== null && (
                  <span>
                    环比 <b className="text-fg">{cmp.prevChange >= 0 ? '+' : ''}{fmtPercent(cmp.prevChange)}</b>
                  </span>
                )}
                {cmp.yoyChange !== null && (
                  <span>
                    同比 <b className="text-fg">{cmp.yoyChange >= 0 ? '+' : ''}{fmtPercent(cmp.yoyChange)}</b>
                  </span>
                )}
              </div>
            )}
          </div>
          {top && (
            <button onClick={() => navigate(`devices/${encodeURIComponent(top.profile.id)}`)} className="group relative order-first flex flex-col items-center text-center lg:order-none">
              <ProductHero profile={top.profile} size={420} className="w-full max-w-[210px] sm:max-w-[460px]" />
              <div className="eyebrow mt-2">最常陪伴你的耳机</div>
              <div className="mt-2 text-[22px] font-semibold tracking-tight transition-colors group-hover:text-[color:var(--glow)]">{top.profile.name}</div>
              <div className="mt-1 text-[13px] text-fg2 tnum">
                {fmtHours(top.stats.totalSecs)} 小时 · 占 {fmtPercent(top.share)}
              </div>
            </button>
          )}
        </div>
      </Stage>
      </div>

      {/* DEVICES — a product line-up, no cards */}
      <section>
        <Heading
          kicker="Your collection"
          title="陪伴你的耳机"
          right={
            <Button size="sm" variant="ghost" onClick={() => navigate('devices')}>
              全部档案 <Icon name="chevronRight" size={14} />
            </Button>
          }
        />
        <ul className="grid grid-cols-2 gap-x-6 gap-y-10 sm:grid-cols-3 lg:grid-cols-6" data-testid="device-ranking">
          {shown.slice(0, 6).map((d, i) => (
            <motion.li key={d.profile.id} initial={{ opacity: 0, y: 16 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ delay: i * 0.06, duration: 0.6 }}>
              <button onClick={() => navigate(`devices/${encodeURIComponent(d.profile.id)}`)} className="group flex w-full flex-col items-center text-center">
                <div className="relative grid aspect-square w-full max-w-[150px] place-items-center transition-transform duration-500 group-hover:-translate-y-1 group-hover:scale-[1.04]">
                  <div className="absolute inset-[18%] rounded-full opacity-0 blur-2xl transition-opacity duration-500 group-hover:opacity-60" style={{ background: deviceGlow(d.profile) }} />
                  <DeviceArt modelId={d.profile.modelId} maxColor={d.profile.maxColor} confidence={d.profile.confidence} size={128} className="relative" />
                </div>
                <div className="mt-3 w-full truncate text-[15px] font-semibold">{d.profile.name}</div>
                <div className="mt-0.5 text-[13px] text-fg2 tnum">{fmtHours(d.stats.totalSecs)} 小时</div>
                <div className="mt-2.5 h-[3px] w-20 overflow-hidden rounded-full bg-[var(--fill-strong)]">
                  <div className="h-full rounded-full" style={{ width: `${Math.max(3, d.share * 100)}%`, background: d.color }} />
                </div>
              </button>
            </motion.li>
          ))}
        </ul>
        {m.cube.overlapAcrossDevicesSecs > 60 && (
          <p className="mt-8 max-w-3xl text-[12px] leading-relaxed text-fg3">
            各设备时长之和（{fmtHours(sumDevices)} 小时）可能大于全部耳机的真实时间覆盖（{fmtHours(s.totalSecs)} 小时）：不同设备的记录在时间上重叠时，总计只计算一次。
          </p>
        )}
      </section>

      {/* TREND */}
      <section>
        <Heading
          kicker="Over time"
          title="聆听趋势"
          right={
            <Button size="sm" variant="ghost" onClick={() => navigate('analysis/trends')}>
              详细分析 <Icon name="chevronRight" size={14} />
            </Button>
          }
        />
        <p className="-mt-3 mb-4 text-[14px] text-fg3">{r.to - r.from > 120 ? '每月' : '每周'}累计记录时长</p>
        <EChart option={option} height={300} ariaLabel="聆听趋势柱状图" />
      </section>

      {/* SPECS */}
      <section>
        <Heading kicker="In detail" title="聆听档案" />
        <SpecTable
          data-testid="kpis"
          rows={[
            { label: '已识别设备', value: `${deviceCount} 副`, sub: excludedCount ? `另有 ${excludedCount} 副已排除` : `共 ${m.profiles.length} 个设备档案` },
            { label: '最常使用', value: top?.profile.name ?? '—', sub: top ? CONFIDENCE_LABEL[top.profile.confidence] : undefined },
            { label: '首次记录', value: fmtDay(s.coverageFrom) },
            { label: '最近记录', value: fmtDay(s.coverageTo) },
            { label: '每日平均', value: fmtDuration(s.avgPerDay), sub: `活跃日平均 ${fmtDuration(s.avgPerActiveDay)}` },
            { label: '有聆听记录的天数', value: `${fmtInt(s.activeDays)} 天`, sub: `覆盖 ${fmtInt(s.coverageDays)} 天中的 ${fmtPercent(s.coverageDays ? s.activeDays / s.coverageDays : 0)}` },
            { label: '最长单日', value: s.longestDay ? fmtDuration(s.longestDay.secs) : '—', sub: s.longestDay ? fmtDay(s.longestDay.day) : undefined },
            { label: '最长连续使用', value: `${s.longestStreak?.length ?? 0} 天`, sub: s.longestStreak ? `${fmtDay(s.longestStreak.startDay, 'short')} – ${fmtDay(s.longestStreak.endDay, 'short')}` : undefined },
            { label: '最近一个月', value: `${fmtHours(last30?.totalSecs ?? 0)} 小时`, sub: `截至 ${fmtDay(m.lastDay, 'short')}` },
            { label: '等效平均音量', value: Number.isFinite(s.leq) ? `${s.leq.toFixed(1)} dB` : '—', sub: '能量平均，按时长加权' },
          ]}
        />
        <p className="mt-8 max-w-3xl text-[12px] leading-relaxed text-fg3">
          所有数值均根据导入的健康数据在本机计算。「累计记录聆听时长」来自耳机音频暴露样本，不等于蓝牙连接或佩戴时长；来自其他手机、电脑的使用不会被记录。
        </p>
      </section>
    </div>
  );
}
