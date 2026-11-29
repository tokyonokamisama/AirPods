import { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { useApp } from '../store/app';
import { q, useModel, useRange } from '../store/model';
import { useDeviceTotals, useIsDark } from '../lib/hooks';
import { navigate } from '../lib/router';
import { Button, Card, EmptyState, Field, Note, Pill, Reveal, SectionTitle, Sheet, Stat, Toggle, cx } from '../ui/primitives';
import { DeviceArt } from '../ui/DeviceArt';
import { Icon } from '../ui/Icon';
import { CONFIDENCE_LABEL, MAX_COLORS, MODELS, MODEL_BY_ID, honestModelName } from '../engine/catalog';
import { mergeProfiles, splitProfile, updateProfile, type DeviceProfile, type PurchaseInfo } from '../stats/profiles';
import { cachedSpan, movingAverage } from '../stats/query';
import { suggestCleanup } from '../stats/cleanup';
import { dayParts } from '../engine/dates';
import { valueMetrics } from '../stats/value';
import { fmt1, fmtDay, fmtDuration, fmtHours, fmtInt, fmtMoney, fmtPercent, dayToISO } from '../lib/format';
import { SLOTS_DARK, SLOTS_LIGHT, SLOT_NAMES, resolveColor } from '../lib/palette';
import { EChart, baseAxis, useChartTheme } from '../ui/EChart';

export default function Devices({ deviceId }: { deviceId?: string }) {
  const m = useModel();
  const r = useRange();
  const totals = useDeviceTotals(m, r?.from ?? 0, r?.to ?? -1);
  const active = totals.filter((d) => !d.profile.excluded);
  const excluded = totals.filter((d) => d.profile.excluded);
  const selectedId = deviceId && m?.profiles.some((p) => p.id === deviceId) ? deviceId : (active[0] ?? totals[0])?.profile.id;
  const selectedExcluded = !!m?.profiles.find((p) => p.id === selectedId)?.excluded;
  const [showExcluded, setShowExcluded] = useState(false);
  const railRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = railRef.current?.querySelector<HTMLElement>(`[data-id="${CSS.escape(selectedId ?? '')}"]`);
    el?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  }, [selectedId]);

  if (!m || !r) return null;
  if (!totals.length) return <EmptyState icon="headphones" title="还没有耳机记录" />;
  const idx = m.profiles.findIndex((p) => p.id === selectedId);
  const rail = showExcluded || selectedExcluded ? [...active, ...excluded] : active;

  return (
    <div className="space-y-6">
      <DeviceCleanup />
      {/* Horizontal selector */}
      <div ref={railRef} className="no-scrollbar snap-x-mandatory -mx-4 flex gap-3 overflow-x-auto px-4 pb-2 sm:-mx-6 sm:px-6" role="tablist" aria-label="选择耳机">
        {rail.map((d) => {
          const isActive = d.profile.id === selectedId;
          return (
            <button
              key={d.profile.id}
              data-id={d.profile.id}
              role="tab"
              aria-selected={isActive}
              onClick={() => navigate(`devices/${encodeURIComponent(d.profile.id)}`, { replace: true })}
              className={cx(
                'snap-center glass flex w-[168px] shrink-0 flex-col items-center rounded-[24px] p-4 text-center transition-all',
                isActive ? 'ring-2 ring-[var(--accent)]' : 'opacity-80 hover:opacity-100',
                d.profile.excluded && !isActive && 'opacity-45 grayscale',
              )}
            >
              <DeviceArt modelId={d.profile.modelId} maxColor={d.profile.maxColor} confidence={d.profile.confidence} size={84} />
              <div className="mt-2 w-full truncate text-[14px] font-semibold">{d.profile.name}</div>
              <div className="mt-0.5 flex items-center gap-1.5 text-[12px] text-fg2 tnum">
                <span className="h-2 w-2 rounded-full" style={{ background: d.color }} />
                {fmtHours(d.stats.totalSecs)} h{d.profile.excluded && ' · 已排除'}
              </div>
            </button>
          );
        })}
        {excluded.length > 0 && !selectedExcluded && (
          <button
            onClick={() => setShowExcluded((v) => !v)}
            className="glass flex w-[120px] shrink-0 flex-col items-center justify-center gap-1 rounded-[24px] p-4 text-center text-[13px] text-fg2 hover:text-fg"
            aria-expanded={showExcluded}
            data-testid="toggle-excluded"
          >
            <Icon name={showExcluded ? 'eyeOff' : 'eye'} size={20} />
            {showExcluded ? '收起已排除' : `已排除 ${excluded.length} 副`}
          </button>
        )}
      </div>
      {idx >= 0 && <DeviceDetail key={selectedId} index={idx} />}
    </div>
  );
}

function dotDay(day: number) {
  const p = dayParts(day);
  return `${p.y}.${p.m}.${p.d}`;
}

/** Merge / exclude suggestions (see stats/cleanup.ts). Suggestions only — the user decides. */
export function DeviceCleanup() {
  const m = useModel();
  const setProfiles = useApp((s) => s.setProfiles);
  const showToast = useApp((s) => s.showToast);
  const sug = useMemo(() => (m ? suggestCleanup(m.cube, m.profiles) : null), [m]);
  if (!m || !sug || (!sug.duplicates.length && !sug.lowUse.length)) return null;
  const P = m.profiles;
  const info = (i: number) => {
    const span = cachedSpan(m.cube, i);
    const secs = q(m, i, m.cube.dayMin, m.cube.dayMax).totalSecs;
    return { secs, span };
  };
  const Mini = ({ i }: { i: number }) => {
    const p = P[i];
    const x = info(i);
    return (
      <div className="flex min-w-0 items-center gap-2.5">
        <DeviceArt modelId={p.modelId} maxColor={p.maxColor} confidence={p.confidence} size={44} />
        <div className="min-w-0">
          <div className="truncate text-[14px] font-medium">{p.name}</div>
          <div className="text-[12px] text-fg3 tnum">
            {fmtHours(x.secs)} h{x.span ? ` · ${dotDay(x.span[0])} – ${dotDay(x.span[1])}` : ''}
          </div>
        </div>
      </div>
    );
  };
  return (
    <Card className="p-5 sm:p-6" data-testid="device-cleanup">
      <SectionTitle
        title={<span className="text-[20px]">整理耳机</span>}
        subtitle="根据记录自动发现的建议。确认后才会生效，合并后也可以在「编辑与管理」里拆分恢复。"
      />
      {sug.duplicates.length > 0 && (
        <div className="space-y-3">
          <div className="text-[14px] font-semibold">可能是同一副耳机</div>
          {sug.duplicates.map((d) => (
            <div key={d.key} className="rounded-2xl bg-[var(--fill)] p-4" data-testid="dup-suggestion">
              <div className="grid items-center gap-3 sm:grid-cols-[1fr_auto_1fr]">
                <Mini i={d.keep} />
                <span className="hidden text-fg3 sm:block">
                  <Icon name="merge" size={18} />
                </span>
                <Mini i={d.merge} />
              </div>
              <ul className="mt-3 space-y-0.5 text-[12px] text-fg2">
                {d.reasons.map((r) => (
                  <li key={r}>· {r}</li>
                ))}
              </ul>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="primary"
                  icon="merge"
                  data-testid="dup-merge"
                  onClick={() => {
                    const keep = P[d.keep];
                    const merge = P[d.merge];
                    setProfiles((ps) => mergeProfiles(ps, keep.id, [merge.id]));
                    showToast(`已合并到「${keep.name}」，可在编辑与管理中拆分恢复`, 'good');
                  }}
                >
                  合并为一副
                </Button>
                <Button
                  size="sm"
                  data-testid="dup-dismiss"
                  onClick={() => {
                    const keep = P[d.keep];
                    setProfiles((ps) => updateProfile(ps, keep.id, { notDuplicateOf: [...(keep.notDuplicateOf ?? []), P[d.merge].id] }));
                  }}
                >
                  不是同一副
                </Button>
              </div>
            </div>
          ))}
          <p className="text-[12px] leading-relaxed text-fg3">
            同一副耳机被记成两个设备，常见原因：改过名字；真无线耳机左右两只轮流作为主耳机连接（各有自己的蓝牙地址）；重新配对后标识变化。合并后，两者重叠的时间只计算一次。
          </p>
        </div>
      )}
      {sug.lowUse.length > 0 && (
        <div className={cx('space-y-3', sug.duplicates.length > 0 && 'mt-6')}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-[14px] font-semibold">很少使用的设备</div>
            {sug.lowUse.length > 1 && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  const ids = sug.lowUse.map((l) => P[l.index].id);
                  setProfiles((ps) => ps.map((p) => (ids.includes(p.id) ? { ...p, excluded: true } : p)));
                  showToast(`已排除 ${ids.length} 副设备，可在列表末尾的「已排除」中恢复`, 'good');
                }}
              >
                全部排除
              </Button>
            )}
          </div>
          {sug.lowUse.map((l) => (
            <div key={P[l.index].id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[var(--fill)] p-3.5" data-testid="lowuse-suggestion">
              <Mini i={l.index} />
              <div className="flex gap-2">
                <Button
                  size="sm"
                  data-testid="lowuse-exclude"
                  onClick={() => {
                    setProfiles((ps) => updateProfile(ps, P[l.index].id, { excluded: true }));
                    showToast(`已排除「${P[l.index].name}」`, 'good');
                  }}
                >
                  不是我的，排除
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setProfiles((ps) => updateProfile(ps, P[l.index].id, { keepLowUse: true }))}>
                  是我的
                </Button>
              </div>
            </div>
          ))}
          <p className="text-[12px] leading-relaxed text-fg3">
            这些设备的记录不到总时长的 1%。常见情况：借别人的耳机连过一下、试戴，或者车载音响、音箱的蓝牙「设备类型」被设成了耳机。排除后不计入任何统计，但不会删除数据，随时可以恢复。
          </p>
        </div>
      )}
    </Card>
  );
}

function DeviceDetail({ index }: { index: number }) {
  const m = useModel()!;
  const r = useRange()!;
  const setProfiles = useApp((s) => s.setProfiles);
  const dark = useIsDark();
  const t = useChartTheme();
  const p = m.profiles[index];
  const s = q(m, index, r.from, r.to);
  const all = q(m, m.U, r.from, r.to);
  const span = cachedSpan(m.cube, index);
  const allTime = q(m, index, m.cube.dayMin, m.cube.dayMax);
  const color = resolveColor(p.color, dark);
  const model = MODEL_BY_ID[p.modelId] ?? MODEL_BY_ID.unknown;
  const isMax = model.form === 'over-ear' && model.family === 'airpods-max';
  const [editing, setEditing] = useState(false);
  const [purchaseOpen, setPurchaseOpen] = useState(false);
  const sumDevices = m.profiles.reduce((a, pp, i) => a + (pp.excluded ? 0 : q(m, i, r.from, r.to).totalSecs), 0);
  const share = sumDevices && !p.excluded ? s.totalSecs / sumDevices : 0;
  // Device's own active span within range, for its daily average.
  const spanDays = span ? Math.max(0, Math.min(r.to, span[1]) - Math.max(r.from, span[0]) + 1) : 0;
  const value = valueMetrics(p.purchase, allTime.totalSecs, allTime.activeDays, m.todayDay, span?.[1] ?? null);

  const trendFrom = Math.max(m.cube.dayMin, (span?.[1] ?? m.lastDay) - 179);
  const trendTo = span?.[1] ?? m.lastDay;
  const trend = q(m, index, trendFrom, trendTo);
  const ma = useMemo(() => movingAverage(trend.daily, 7), [trend]);
  const trendOption = useMemo(
    () => ({
      grid: { left: 8, right: 8, top: 12, bottom: 4, containLabel: true },
      tooltip: { ...t.tooltip, trigger: 'axis', valueFormatter: (v: number) => `${v} 分钟` },
      xAxis: { type: 'category', data: Array.from(trend.daily, (_, i) => fmtDay(trendFrom + i, 'short')), ...baseAxis(t), splitLine: { show: false }, axisLabel: { color: t.text3, fontSize: 10, interval: 29 } },
      yAxis: { type: 'value', ...baseAxis(t), axisLabel: { color: t.text3, fontSize: 10, formatter: '{value}m' } },
      series: [
        { type: 'bar', name: '当日', data: Array.from(trend.daily, (v) => Math.round(v / 60)), itemStyle: { color, opacity: 0.35, borderRadius: [2, 2, 0, 0] }, barCategoryGap: '20%' },
        { type: 'line', name: '7 日平均', data: Array.from(ma, (v) => Math.round(v / 60)), smooth: true, symbol: 'none', lineStyle: { width: 2, color } },
      ],
    }),
    [trend, ma, t, color, trendFrom],
  );

  const onImage = async (f: File) => {
    const url = await downscale(f, 900);
    setProfiles((ps) => updateProfile(ps, p.id, { image: url }));
  };

  return (
    <div className="space-y-6">
      {/* Showcase */}
      <Reveal>
        <Card className="relative overflow-hidden p-6 sm:p-10" data-testid="device-showcase">
          <div className="pointer-events-none absolute inset-0 opacity-60" style={{ background: `radial-gradient(60% 70% at 70% 40%, ${color}33, transparent 70%)` }} />
          <div className="relative grid items-center gap-8 lg:grid-cols-2">
            <div className="order-2 lg:order-1">
              <div className="flex flex-wrap items-center gap-2">
                <Pill tone={p.confidence === 'high' || p.confidence === 'user' ? 'good' : p.confidence === 'unknown' ? 'warn' : 'neutral'}>{CONFIDENCE_LABEL[p.confidence]}</Pill>
                {p.excluded && <Pill tone="warn">已从统计中排除</Pill>}
                {p.purchase?.inUse === false && <Pill>已不再使用</Pill>}
              </div>
              <h2 className="mt-3 text-[36px] font-bold tracking-tight sm:text-[52px]">{p.name}</h2>
              <p className="mt-1 text-[16px] text-fg2">{honestModelName(p.modelId, p.confidence)}</p>
              <div className="mt-6 flex items-end gap-2">
                <span className="hero-num text-[64px] sm:text-[88px]" style={{ color }}>
                  {fmtHours(s.totalSecs)}
                </span>
                <span className="mb-2 text-[18px] text-fg2 sm:mb-3">小时 · {r.label}</span>
              </div>
              <p className="mt-2 text-[14px] text-fg2">
                {span ? (
                  <>
                    从 {fmtDay(span[0])} 到 {fmtDay(span[1])}，它陪伴你走过了 {fmtInt(span[1] - span[0] + 1)} 天。
                  </>
                ) : (
                  '暂无记录'
                )}
              </p>
              <div className="mt-6 flex flex-wrap gap-2">
                <Button icon="edit" size="sm" onClick={() => setEditing(true)} data-testid="edit-device">
                  编辑与管理
                </Button>
                <Button icon="coin" size="sm" onClick={() => setPurchaseOpen(true)}>
                  购买信息
                </Button>
                <Button
                  icon={p.excluded ? 'eye' : 'eyeOff'}
                  size="sm"
                  data-testid="toggle-exclude-device"
                  onClick={() => setProfiles((ps) => updateProfile(ps, p.id, { excluded: !p.excluded }))}
                >
                  {p.excluded ? '恢复到统计' : '不是我的耳机'}
                </Button>
                <label className="inline-flex h-8 cursor-pointer items-center gap-2 rounded-full bg-[var(--fill-strong)] px-3.5 text-[13px] font-medium">
                  <Icon name="image" size={15} />
                  {p.image ? '更换照片' : '使用自己的照片'}
                  <input type="file" accept="image/*" className="sr-only" onChange={(e) => e.target.files?.[0] && void onImage(e.target.files[0])} />
                </label>
                {p.image && (
                  <Button size="sm" variant="ghost" onClick={() => setProfiles((ps) => updateProfile(ps, p.id, { image: undefined }))}>
                    移除照片
                  </Button>
                )}
              </div>
            </div>
            <div className="order-1 flex flex-col items-center lg:order-2">
              {p.image ? (
                <motion.img initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} src={p.image} alt={`${p.name} 的照片`} className="aspect-square w-full max-w-[340px] rounded-[32px] object-cover shadow-2xl" />
              ) : (
                <motion.div key={`${p.modelId}-${p.maxColor}`} initial={{ opacity: 0, y: 20, scale: 0.94 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}>
                  <DeviceArt modelId={p.modelId} maxColor={p.maxColor} confidence={p.confidence} tint={p.color.startsWith('#') ? p.color : undefined} size={isMax ? 340 : 300} float />
                </motion.div>
              )}
              {isMax && !p.image && (
                <div className="mt-4 flex flex-wrap justify-center gap-2" role="radiogroup" aria-label="机身配色">
                  {MAX_COLORS.map((c) => (
                    <button
                      key={c.id}
                      role="radio"
                      aria-checked={p.maxColor === c.id}
                      title={c.name}
                      aria-label={c.name}
                      onClick={() => setProfiles((ps) => updateProfile(ps, p.id, { maxColor: c.id }))}
                      className={cx('h-7 w-7 rounded-full border border-black/10 transition-transform hover:scale-110', p.maxColor === c.id && 'ring-2 ring-[var(--accent)] ring-offset-2 ring-offset-[var(--bg-0)]')}
                      style={{ background: `linear-gradient(135deg, ${c.cushion}, ${c.shell})` }}
                    />
                  ))}
                </div>
              )}
              {isMax && !p.image && (
                <div className="mt-2 text-[12px] text-fg3">
                  {MAX_COLORS.find((c) => c.id === p.maxColor)?.name ?? '选择你的机身配色'}
                  {MAX_COLORS.find((c) => c.id === p.maxColor)?.photo === false && ' · 该配色暂无官方产品图，显示示意图'}
                </div>
              )}
            </div>
          </div>
        </Card>
      </Reveal>

      <div className="grid gap-6 lg:grid-cols-2">
        <Reveal>
          <Card className="grid grid-cols-2 gap-x-6 gap-y-7 p-6 sm:p-8" data-testid="device-stats">
            <Stat label="首次使用记录" icon="calendar" accent={color} value={span ? fmtDay(span[0], 'short') : '—'} sub={span ? fmtDay(span[0]).slice(0, 5) : undefined} />
            <Stat label="最近使用记录" icon="clock" accent={color} value={span ? fmtDay(span[1], 'short') : '—'} sub={span ? fmtDay(span[1]).slice(0, 5) : undefined} />
            <Stat label="已记录时间跨度" icon="path" accent={color} value={span ? fmtInt(span[1] - span[0] + 1) : 0} unit="天" />
            <Stat label="使用天数" icon="grid" accent={color} value={fmtInt(s.activeDays)} unit="天" sub={r.label} />
            <Stat label="日均使用" icon="chart" accent={color} value={fmtDuration(spanDays ? s.totalSecs / spanDays : 0)} sub="在其使用跨度内平均" />
            <Stat label="活跃日平均" icon="sun" accent={color} value={fmtDuration(s.avgPerActiveDay)} />
            <Stat label="占全部设备时长" icon="heart" accent={color} value={fmtPercent(share)} sub={`全部耳机覆盖 ${fmtHours(all.totalSecs)} h`} />
            <Stat label="最长单日" icon="moon" accent={color} value={s.longestDay ? fmtDuration(s.longestDay.secs) : '—'} sub={s.longestDay ? fmtDay(s.longestDay.day) : undefined} />
            <Stat label="最长连续活跃" icon="spark" accent={color} value={s.longestStreak?.length ?? 0} unit="天" />
            <Stat label="等效平均音量" icon="wave" accent={color} value={Number.isFinite(s.leq) ? s.leq.toFixed(1) : '—'} unit="dB" />
          </Card>
        </Reveal>
        <Reveal delay={0.05}>
          <ValueCard p={p} value={value} totalSecs={allTime.totalSecs} color={color} onEdit={() => setPurchaseOpen(true)} />
        </Reveal>
      </div>

      <Reveal>
        <Card className="p-6">
          <SectionTitle title="最近使用趋势" subtitle={`${fmtDay(trendFrom)} – ${fmtDay(trendTo)} · 柱为当日，线为 7 日移动平均`} />
          <EChart option={trendOption} height={240} ariaLabel={`${p.name} 最近 180 天使用趋势`} />
        </Card>
      </Reveal>

      <ManageSheet open={editing} onClose={() => setEditing(false)} p={p} />
      <PurchaseSheet open={purchaseOpen} onClose={() => setPurchaseOpen(false)} p={p} />
    </div>
  );
}

function ValueCard({ p, value, totalSecs, color, onEdit }: { p: DeviceProfile; value: ReturnType<typeof valueMetrics>; totalSecs: number; color: string; onEdit: () => void }) {
  const cur = p.purchase?.currency || '¥';
  return (
    <Card className="flex h-full flex-col p-6 sm:p-8" data-testid="value-card">
      <div className="flex items-center gap-2 text-[13px] text-fg2">
        <Icon name="coin" size={16} /> 趣味分析
      </div>
      <h3 className="mt-1 text-[24px] font-bold tracking-tight">耳机回本了吗？</h3>
      {!value ? (
        <div className="flex flex-1 flex-col items-start justify-center gap-3 py-6">
          <p className="text-[14px] text-fg2">填写购买价格后，这里会计算每小时、每分钟的购买成本，以及距离不同「回本」目标还需要多少聆听时间。</p>
          <Button variant="primary" size="sm" icon="plus" onClick={onEdit}>
            填写购买信息
          </Button>
        </div>
      ) : (
        <>
          <div className="mt-5 flex items-end gap-2">
            <span className="hero-num text-[56px]" style={{ color }}>
              {value.costPerHour !== null ? fmtMoney(value.costPerHour, cur) : '—'}
            </span>
            <span className="mb-2 text-[15px] text-fg2">/ 小时</span>
          </div>
          <p className="mt-1 text-[13px] text-fg3">
            购买价 {fmtMoney(p.purchase!.price!, cur)} ÷ 累计记录 {fmt1(totalSecs / 3600)} 小时
          </p>
          <div className="mt-5 grid grid-cols-2 gap-3 text-[13px]">
            <MiniKV k="每分钟" v={fmtMoney(value.costPerMinute, cur)} />
            <MiniKV k="每个活跃日" v={fmtMoney(value.costPerActiveDay, cur)} />
            <MiniKV k="持有天数" v={value.ownedDays ? `${fmtInt(value.ownedDays)} 天` : '填写购买日期后显示'} />
            <MiniKV k="每日持有成本" v={fmtMoney(value.costPerOwnedDay, cur)} />
          </div>
          <div className="mt-5 space-y-2">
            {value.targets.map((tg) => (
              <div key={tg.costPerHour} className="flex items-center gap-3 text-[13px]">
                <span className="w-24 shrink-0 text-fg2">{fmtMoney(tg.costPerHour, cur)}/小时</span>
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--fill)]">
                  <div className="h-full rounded-full" style={{ width: `${Math.min(100, ((totalSecs / 3600) / tg.hoursNeeded) * 100)}%`, background: color }} />
                </div>
                <span className={cx('w-28 shrink-0 text-right tnum', tg.reached ? 'text-[#34c759]' : 'text-fg2')}>{tg.reached ? '✓ 已达成' : `还需 ${fmtInt(tg.remainingHours)} h`}</span>
              </div>
            ))}
          </div>
          <p className="mt-auto pt-5 text-[11px] leading-relaxed text-fg3">仅展示购买价格与记录聆听时长的关系，不代表资产折旧、二手残值或投资回报。</p>
        </>
      )}
    </Card>
  );
}

function MiniKV({ k, v }: { k: string; v: string }) {
  return (
    <div className="rounded-2xl bg-[var(--fill)] p-3">
      <div className="text-fg3">{k}</div>
      <div className="mt-0.5 text-[16px] font-semibold tnum">{v}</div>
    </div>
  );
}

function ManageSheet({ open, onClose, p }: { open: boolean; onClose: () => void; p: DeviceProfile }) {
  const m = useModel()!;
  const setProfiles = useApp((s) => s.setProfiles);
  const showToast = useApp((s) => s.showToast);
  const dark = useIsDark();
  const [name, setName] = useState(p.name);
  const [mergeIds, setMergeIds] = useState<string[]>([]);
  const raws = m.dataset.devices.filter((d) => p.rawKeys.includes(d.key));
  const others = m.profiles.filter((x) => x.id !== p.id);

  return (
    <Sheet open={open} onClose={onClose} title="编辑与管理" wide labelledBy="manage-title">
      <div className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="耳机名称">
            <div className="flex gap-2">
              <input className="field" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} data-testid="rename-input" />
              <Button
                size="md"
                variant="primary"
                onClick={() => {
                  setProfiles((ps) => updateProfile(ps, p.id, { name: name.trim() || p.name }));
                  showToast('名称已更新', 'good');
                }}
                data-testid="rename-save"
              >
                保存
              </Button>
            </div>
          </Field>
          <Field label="型号" hint={`自动识别：${honestModelName(p.autoModelId, p.confidence === 'user' ? 'low' : p.confidence)}。手动修改后显示为「用户指定」。`}>
            <select className="field" value={p.modelId} onChange={(e) => setProfiles((ps) => updateProfile(ps, p.id, { modelId: e.target.value }))}>
              {MODELS.map((mm) => (
                <option key={mm.id} value={mm.id}>
                  {mm.name}
                </option>
              ))}
            </select>
          </Field>
        </div>

        <div>
          <div className="mb-2 text-[13px] text-fg2">图表颜色（固定顺序的色盲友好配色，颜色跟随设备，不随排名变化）</div>
          <div className="flex flex-wrap gap-2">
            {SLOTS_LIGHT.map((_, i) => (
              <button
                key={i}
                aria-label={`颜色 ${SLOT_NAMES[i]}`}
                onClick={() => setProfiles((ps) => updateProfile(ps, p.id, { color: `slot:${i}` }))}
                className={cx('h-8 w-8 rounded-full', p.color === `slot:${i}` && 'ring-2 ring-[var(--text-1)] ring-offset-2 ring-offset-[var(--bg-0)]')}
                style={{ background: (dark ? SLOTS_DARK : SLOTS_LIGHT)[i] }}
              />
            ))}
            <label className="relative h-8 w-8 cursor-pointer overflow-hidden rounded-full border border-line" title="自定义颜色">
              <input type="color" className="absolute inset-0 h-full w-full cursor-pointer opacity-0" value={p.color.startsWith('#') ? p.color : '#888888'} onChange={(e) => setProfiles((ps) => updateProfile(ps, p.id, { color: e.target.value }))} aria-label="自定义颜色" />
              <span className="grid h-full w-full place-items-center bg-[conic-gradient(red,yellow,lime,cyan,blue,magenta,red)] text-white">
                <Icon name="plus" size={14} />
              </span>
            </label>
          </div>
        </div>

        <Toggle checked={!!p.excluded} onChange={(v) => setProfiles((ps) => updateProfile(ps, p.id, { excluded: v }))} label="从全部耳机统计中排除" description="排除后，该设备不计入总时长、趋势和年度回顾，但仍可单独查看。" />

        <div>
          <div className="mb-2 text-[15px] font-semibold">合并设备</div>
          <p className="mb-3 text-[13px] text-fg2">如果同一副耳机因改名、系统版本差异被识别为多个设备，可以合并到当前档案。重叠的记录在合并后只计算一次。</p>
          <div className="max-h-48 space-y-1 overflow-y-auto">
            {others.map((o) => (
              <label key={o.id} className="flex items-center gap-3 rounded-xl px-2 py-1.5 hover:bg-[var(--fill)]">
                <input type="checkbox" checked={mergeIds.includes(o.id)} onChange={(e) => setMergeIds((ids) => (e.target.checked ? [...ids, o.id] : ids.filter((x) => x !== o.id)))} />
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: resolveColor(o.color, dark) }} />
                <span className="text-[14px]">{o.name}</span>
              </label>
            ))}
          </div>
          <Button
            className="mt-3"
            size="sm"
            icon="merge"
            disabled={!mergeIds.length}
            onClick={() => {
              setProfiles((ps) => mergeProfiles(ps, p.id, mergeIds));
              setMergeIds([]);
              showToast('已合并设备', 'good');
            }}
          >
            合并到「{p.name}」
          </Button>
        </div>

        <div>
          <div className="mb-2 text-[15px] font-semibold">拆分设备</div>
          {p.rawKeys.length > 1 ? (
            <Button
              size="sm"
              icon="split"
              onClick={() => {
                setProfiles((ps) => splitProfile(ps, p.id, m.dataset.devices));
                showToast('已拆分为原始设备', 'good');
                onClose();
              }}
            >
              拆分为 {p.rawKeys.length} 个原始设备
            </Button>
          ) : (
            <p className="text-[13px] text-fg2">该档案只对应一个原始设备，无法继续拆分。如果你有两副同型号耳机但导出数据中没有可以区分它们的标识，SoundArchive 无法把它们分开。</p>
          )}
        </div>

        <div>
          <div className="mb-2 text-[15px] font-semibold">识别依据</div>
          <ul className="space-y-1 text-[13px] text-fg2">
            {p.evidence.map((e, i) => (
              <li key={i}>· {e}</li>
            ))}
          </ul>
          <div className="mt-3 space-y-2">
            {raws.map((d) => (
              <div key={d.key} className="rounded-xl bg-[var(--fill)] p-3 font-mono text-[11px] leading-relaxed text-fg2">
                {d.missing ? (
                  <div>无 device 字段（来源：{d.viaSource ? maskSource(d.viaSource) : '未知'}）</div>
                ) : (
                  <>
                    <div>字段：{d.fieldKeys.join(', ') || '—'}</div>
                    {d.name && <div>name: {d.name}</div>}
                    {d.manufacturer && <div>manufacturer: {d.manufacturer}</div>}
                    {d.model && <div>model: {d.model}</div>}
                    {d.hardware && <div>hardware: {d.hardware}</div>}
                    {d.software && <div>software: {d.software}</div>}
                    {d.idMasked && <div>identifier: {d.idMasked}（已脱敏）</div>}
                  </>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </Sheet>
  );
}

export function maskSource(s: string) {
  // "张三的iPhone" → "张•的iPhone": the owner's name is personal data.
  return s.replace(/^(.)(.*?)(的|’s|'s)/u, (_, a, b, c) => `${a}${'•'.repeat(Math.min(3, b.length))}${c}`);
}

function PurchaseSheet({ open, onClose, p }: { open: boolean; onClose: () => void; p: DeviceProfile }) {
  const setProfiles = useApp((s) => s.setProfiles);
  const [f, setF] = useState<PurchaseInfo>(p.purchase ?? { currency: '¥', inUse: true });
  useEffect(() => setF(p.purchase ?? { currency: '¥', inUse: true }), [p.purchase, open]);
  const set = (k: keyof PurchaseInfo, v: unknown) => setF((x) => ({ ...x, [k]: v }));
  return (
    <Sheet open={open} onClose={onClose} title={`购买信息 · ${p.name}`} labelledBy="purchase-title">
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          setProfiles((ps) => updateProfile(ps, p.id, { purchase: { ...f, price: f.price !== undefined && Number.isFinite(f.price) ? f.price : undefined } }));
          onClose();
        }}
      >
        <div className="grid grid-cols-[1fr_88px] gap-3">
          <Field label="购买价格">
            <input className="field" type="number" min={0} step="0.01" inputMode="decimal" value={f.price ?? ''} onChange={(e) => set('price', e.target.value === '' ? undefined : Number(e.target.value))} data-testid="price-input" />
          </Field>
          <Field label="货币符号">
            <input className="field" value={f.currency ?? '¥'} maxLength={4} onChange={(e) => set('currency', e.target.value)} />
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="购买日期">
            <input className="field" type="date" value={f.date ?? ''} max={dayToISO(Math.floor(Date.now() / 86_400_000))} onChange={(e) => set('date', e.target.value || undefined)} />
          </Field>
          <Field label="保修到期">
            <input className="field" type="date" value={f.warrantyUntil ?? ''} onChange={(e) => set('warrantyUntil', e.target.value || undefined)} />
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="购买渠道">
            <input className="field" value={f.channel ?? ''} maxLength={60} onChange={(e) => set('channel', e.target.value)} />
          </Field>
          <Field label="产品颜色">
            <input className="field" value={f.color ?? ''} maxLength={30} onChange={(e) => set('color', e.target.value)} />
          </Field>
        </div>
        <Field label="个人备注">
          <textarea className="field min-h-[72px]" value={f.note ?? ''} maxLength={500} onChange={(e) => set('note', e.target.value)} />
        </Field>
        <Toggle checked={f.inUse !== false} onChange={(v) => set('inUse', v)} label="仍在使用" description="关闭后，持有天数计算到最后一次使用记录（或下方填写的停用日期）。" />
        {f.inUse === false && (
          <Field label="停止使用日期（可选）">
            <input className="field" type="date" value={f.retiredDate ?? ''} onChange={(e) => set('retiredDate', e.target.value || undefined)} />
          </Field>
        )}
        {f.warrantyUntil && <WarrantyNote until={f.warrantyUntil} />}
        <Note>购买信息只保存在本机{useApp.getState().mode === 'archive' ? '本地档案' : '内存（临时模式下关闭页面即清除，可开启本地档案或导出备份保存）'}中，可随时删除。</Note>
        <div className="flex flex-wrap justify-between gap-2">
          <Button
            variant="ghost"
            icon="trash"
            onClick={() => {
              setProfiles((ps) => updateProfile(ps, p.id, { purchase: undefined }));
              onClose();
            }}
          >
            删除购买信息
          </Button>
          <Button variant="primary" type="submit" data-testid="purchase-save">
            保存
          </Button>
        </div>
      </form>
    </Sheet>
  );
}

function WarrantyNote({ until }: { until: string }) {
  const d = Math.floor(Date.parse(until) / 86_400_000) - Math.floor(Date.now() / 86_400_000);
  if (!Number.isFinite(d)) return null;
  return <p className="text-[13px] text-fg2">{d >= 0 ? `保修还剩 ${d} 天` : `保修已于 ${-d} 天前到期`}</p>;
}

async function downscale(file: File, max: number): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = rej;
      i.src = url;
    });
    const k = Math.min(1, max / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = Math.round(img.width * k);
    c.height = Math.round(img.height * k);
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.86);
  } finally {
    URL.revokeObjectURL(url);
  }
}
