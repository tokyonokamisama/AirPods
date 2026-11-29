import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { motion } from 'motion/react';
import { useModel } from '../store/model';
import { buildReplay, type ReplayData } from '../stats/replay';
import { cellIndex } from '../stats/cube';
import { navigate } from '../lib/router';
import { DeviceArt } from '../ui/DeviceArt';
import { Icon } from '../ui/Icon';
import { Button, cx } from '../ui/primitives';
import { AnimatedNumber } from '../ui/AnimatedNumber';
import { fmt1, fmtDay, fmtDayWithWeekday, fmtDuration, fmtHours, fmtInt, fmtMoney, fmtPercent } from '../lib/format';
import { useIsDark } from '../lib/hooks';
import { resolveColor } from '../lib/palette';
import { equivalents } from '../lib/format';
import { enterFullscreen, exitFullscreen, fullscreenSupported, isFullscreen, onFullscreenChange } from '../lib/fullscreen';

const ACT_BG = [
  'radial-gradient(80% 60% at 30% 20%, var(--glow-1), transparent 70%), radial-gradient(70% 60% at 80% 80%, var(--glow-2), transparent 70%)',
  'radial-gradient(80% 60% at 70% 30%, var(--glow-2), transparent 70%), radial-gradient(60% 60% at 20% 80%, var(--glow-3), transparent 70%)',
  'radial-gradient(70% 60% at 50% 40%, var(--glow-3), transparent 70%)',
  'radial-gradient(80% 70% at 20% 30%, var(--glow-1), transparent 70%)',
  'radial-gradient(80% 70% at 80% 30%, var(--glow-2), transparent 70%)',
  'radial-gradient(80% 70% at 30% 70%, var(--glow-3), transparent 70%)',
  'radial-gradient(80% 70% at 70% 60%, var(--glow-1), transparent 70%)',
  'radial-gradient(80% 70% at 30% 30%, var(--glow-2), transparent 70%)',
  'radial-gradient(80% 70% at 60% 40%, var(--glow-3), transparent 70%)',
  'radial-gradient(90% 70% at 50% 30%, var(--glow-1), transparent 70%), radial-gradient(70% 60% at 50% 90%, var(--glow-2), transparent 70%)',
];

export default function Replay({ year }: { year?: number }) {
  const m = useModel();
  const dark = useIsDark();
  const scroller = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const [fs, setFs] = useState(isFullscreen());
  useEffect(() => onFullscreenChange(() => setFs(isFullscreen())), []);
  const y = m && year && m.years.includes(year) ? year : m?.years[m.years.length - 1];
  const data = useMemo(() => (m && y ? buildReplay(m.cube, m.profiles, y, m.eventDays, m.todayDay) : null), [m, y]);

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) setActive(Number((e.target as HTMLElement).dataset.act));
      },
      { root: el, threshold: 0.55 },
    );
    el.querySelectorAll('[data-act]').forEach((n) => io.observe(n));
    // Navigate by target act index (not scrollBy): rapid key presses during a smooth scroll
    // would otherwise start from an intermediate position and snap back.
    // While keys are pressed in quick succession keep the stored target (smooth scrolling may
    // lag behind, especially on a busy device); after a pause, resync with the real position
    // so manual swipes / wheel scrolling are respected.
    const idx = () => Math.round(el.scrollTop / Math.max(1, el.clientHeight));
    let target = idx();
    let lastKey = 0;
    const total = el.querySelectorAll('[data-act]').length;
    const go = (d: number) => {
      const now = Date.now();
      if (now - lastKey > 1000) target = idx();
      lastKey = now;
      target = Math.max(0, Math.min(total - 1, target + d));
      el.scrollTo({ top: target * el.clientHeight, behavior: 'smooth' });
    };
    const onKey = (e: KeyboardEvent) => {
      if (['ArrowDown', 'PageDown', ' '].includes(e.key)) {
        e.preventDefault();
        go(1);
      } else if (['ArrowUp', 'PageUp'].includes(e.key)) {
        e.preventDefault();
        go(-1);
      } else if (e.key === 'Home') {
        e.preventDefault();
        target = 0;
        go(0);
      } else if (e.key === 'Escape') navigate('overview');
    };
    window.addEventListener('keydown', onKey);
    return () => {
      io.disconnect();
      window.removeEventListener('keydown', onKey);
    };
  }, [data]);

  if (!m || !data || !y) return null;
  const color = (i: number) => resolveColor(m.profiles[i].color, dark);
  const acts = buildActs(data, m, color);

  return (
    <div className="fixed inset-0 z-20" data-testid="replay">
      <div className="pointer-events-none absolute inset-0 transition-[background] duration-1000" style={{ background: ACT_BG[active % ACT_BG.length] }} />
      {/* top bar */}
      <div className="absolute inset-x-0 top-0 z-30 flex items-center justify-between gap-3 px-4 sm:px-8" style={{ paddingTop: 'calc(12px + var(--safe-top))' }}>
        <button onClick={() => navigate('overview')} className="glass-strong grid h-10 w-10 place-items-center rounded-full" aria-label="关闭年度回顾">
          <Icon name="close" size={18} />
        </button>
        <div className="glass-strong no-scrollbar flex max-w-[70vw] gap-1 overflow-x-auto rounded-full p-1">
          {m.years.map((yy) => (
            <button key={yy} onClick={() => navigate(`replay/${yy}`, { replace: true })} className={cx('h-8 shrink-0 rounded-full px-3 text-[13px] font-medium', yy === y ? 'bg-accent text-white' : 'text-fg2')}>
              {yy}
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          {fullscreenSupported() && (
            <button onClick={() => void (fs ? exitFullscreen() : enterFullscreen())} className="glass-strong grid h-10 w-10 place-items-center rounded-full" aria-label={fs ? '退出全屏' : '全屏'} title={fs ? '退出全屏' : '全屏'}>
              <Icon name={fs ? 'collapse' : 'expand'} size={18} />
            </button>
          )}
          <button onClick={() => navigate(`share?replay=${y}`)} className="glass-strong grid h-10 w-10 place-items-center rounded-full" aria-label="分享年度回顾">
            <Icon name="share" size={18} />
          </button>
        </div>
      </div>
      {/* progress dots */}
      <div className="absolute right-3 top-1/2 z-30 hidden -translate-y-1/2 flex-col gap-2 sm:flex" aria-hidden="true">
        {acts.map((_, i) => (
          <button key={i} tabIndex={-1} onClick={() => scroller.current?.scrollTo({ top: i * (scroller.current?.clientHeight ?? 0), behavior: 'smooth' })} className={cx('w-1.5 rounded-full transition-all', i === active ? 'h-6 bg-[var(--text-1)]' : 'h-1.5 bg-[var(--text-3)]')} />
        ))}
      </div>
      <div ref={scroller} key={y} className="no-scrollbar relative h-full snap-y snap-mandatory overflow-y-scroll" tabIndex={0} aria-label={`${y} 年度回顾`}>
        {acts.map((a, i) => (
          <section key={i} data-act={i} className="flex h-dvh snap-start items-center justify-center px-6 sm:px-12" style={{ paddingTop: 'var(--safe-top)', paddingBottom: 'var(--safe-bottom)' }} aria-label={`第 ${i + 1} 幕`}>
            <div className="w-full max-w-4xl">{a}</div>
          </section>
        ))}
      </div>
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-30 flex justify-center pb-4 text-[12px] text-fg3" style={{ paddingBottom: 'calc(14px + var(--safe-bottom))' }}>
        {active < acts.length - 1 ? '向上滑动或按 ↓ 继续' : `${active + 1} / ${acts.length}`}
      </div>
    </div>
  );
}

function Kicker({ n, children }: { n: number; children: ReactNode }) {
  return (
    <motion.div initial={{ opacity: 0, y: 10 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ amount: 0.6 }} transition={{ duration: 0.6 }} className="mb-5 text-[13px] font-semibold uppercase tracking-[0.3em] text-fg3">
      第 {['一', '二', '三', '四', '五', '六', '七', '八', '九', '十'][n - 1]} 幕 · {children}
    </motion.div>
  );
}

function Lines({ lines, delay = 0.3 }: { lines?: string[]; delay?: number }) {
  return (
    <div className="mt-6 space-y-2">
      {(lines ?? []).map((l, i) => (
        <motion.p key={i} initial={{ opacity: 0, y: 14 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ amount: 0.6 }} transition={{ duration: 0.7, delay: delay + i * 0.15 }} className={cx('leading-relaxed', i === 0 ? 'text-[20px] text-fg sm:text-[24px]' : 'text-[16px] text-fg2 sm:text-[18px]')}>
          {l}
        </motion.p>
      ))}
    </div>
  );
}

const Big = ({ children, className }: { children: ReactNode; className?: string }) => (
  <motion.div initial={{ opacity: 0, scale: 0.92 }} whileInView={{ opacity: 1, scale: 1 }} viewport={{ amount: 0.6 }} transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }} className={cx('hero-num gradient-text', className)}>
    {children}
  </motion.div>
);

function buildActs(d: ReplayData, m: NonNullable<ReturnType<typeof useModel>>, color: (i: number) => string): ReactNode[] {
  const acts: ReactNode[] = [];
  const s = d.stats;
  acts.push(
    <div className="text-center" key="intro">
      <Kicker n={1}>开场</Kicker>
      <Big className="text-[88px] sm:text-[160px]">{d.year}</Big>
      <motion.div initial={{ opacity: 0 }} whileInView={{ opacity: 1 }} transition={{ delay: 0.3, duration: 1 }} className="mt-2 text-[15px] uppercase tracking-[0.4em] text-fg3">
        SoundArchive Replay
      </motion.div>
      <Lines lines={d.lines.intro} delay={0.5} />
    </div>,
  );
  if (!d.hasData) return acts;
  const eq = equivalents(s.totalSecs);
  acts.push(
    <div key="total">
      <Kicker n={2}>这一年</Kicker>
      <div className="flex items-end gap-3">
        <AnimatedNumber value={s.totalSecs / 3600} format={(v) => (v >= 1000 ? fmtInt(v) : fmt1(v))} className="hero-num gradient-text text-[96px] sm:text-[180px]" duration={2} />
        <span className="mb-4 text-[24px] text-fg2 sm:mb-8 sm:text-[34px]">小时</span>
      </div>
      <div className="mt-4 grid max-w-xl grid-cols-3 gap-3">
        {[
          [fmt1(eq.days), '个完整的日夜'],
          [fmtInt(eq.movies), '部电影'],
          [fmtInt(s.activeDays), '个有声的日子'],
        ].map(([v, l]) => (
          <div key={l} className="glass rounded-2xl p-3">
            <div className="text-[26px] font-semibold">{v}</div>
            <div className="text-[12px] text-fg2">{l}</div>
          </div>
        ))}
      </div>
      <Lines lines={d.lines.total} />
    </div>,
  );
  if (d.top) {
    const p = m.profiles[d.top.index];
    acts.push(
      <div key="top" className="grid items-center gap-8 sm:grid-cols-2">
        <div>
          <Kicker n={3}>年度耳机</Kicker>
          <h2 className="text-[44px] font-bold leading-tight tracking-tight sm:text-[64px]">{p.name}</h2>
          <Lines lines={d.lines.top} />
        </div>
        <motion.div initial={{ opacity: 0, y: 40, rotate: -4 }} whileInView={{ opacity: 1, y: 0, rotate: 0 }} viewport={{ amount: 0.5 }} transition={{ duration: 1.1, ease: [0.16, 1, 0.3, 1] }} className="flex justify-center">
          {p.image ? <img src={p.image} alt="" className="aspect-square w-72 rounded-[40px] object-cover shadow-2xl" /> : <DeviceArt modelId={p.modelId} maxColor={p.maxColor} confidence={p.confidence} size={320} float />}
        </motion.div>
      </div>,
    );
  }
  if (s.longestDay) {
    const day = s.longestDay.day;
    const hours = Array.from({ length: 24 }, (_, h) => m.cube.secs[cellIndex(m.cube, m.U, day, h)]);
    const max = Math.max(...hours, 1);
    acts.push(
      <div key="longest">
        <Kicker n={4}>最长的一天</Kicker>
        <Big className="text-[56px] sm:text-[104px]">{fmtDay(day, 'short')}</Big>
        <div className="mt-1 text-[16px] text-fg2">{fmtDayWithWeekday(day)}</div>
        <div className="mt-8 flex h-32 items-end gap-1 sm:gap-1.5">
          {hours.map((v, h) => (
            <motion.div key={h} initial={{ height: 0 }} whileInView={{ height: `${Math.max(v > 0 ? 4 : 1, (v / max) * 100)}%` }} viewport={{ amount: 0.6 }} transition={{ duration: 0.8, delay: h * 0.025 }} className="flex-1 rounded-t-md" style={{ background: v > 0 ? 'var(--accent)' : 'var(--fill-strong)' }} />
          ))}
        </div>
        <div className="mt-1 flex justify-between text-[11px] text-fg3">
          <span>0 时</span>
          <span>12 时</span>
          <span>24 时</span>
        </div>
        <Lines lines={d.lines.longest} />
      </div>,
    );
  }
  if (d.peakPeriod) {
    const max = Math.max(...Array.from(s.hourly), 1);
    acts.push(
      <div key="time" className="grid items-center gap-8 sm:grid-cols-2">
        <div>
          <Kicker n={5}>最喜欢的时间</Kicker>
          <Big className="text-[80px] sm:text-[128px]">{d.peakPeriod.name}</Big>
          <Lines lines={d.lines.time} />
        </div>
        <motion.svg viewBox="-110 -110 220 220" className="mx-auto w-full max-w-[320px]" initial={{ opacity: 0, rotate: -30 }} whileInView={{ opacity: 1, rotate: 0 }} viewport={{ amount: 0.5 }} transition={{ duration: 1.2 }}>
          <circle r="34" fill="none" stroke="var(--hairline)" />
          {Array.from(s.hourly).map((v, h) => {
            const a = (h / 24) * Math.PI * 2 - Math.PI / 2;
            const len = 38 + (v / max) * 62;
            return <line key={h} x1={Math.cos(a) * 38} y1={Math.sin(a) * 38} x2={Math.cos(a) * len} y2={Math.sin(a) * len} stroke={h === d.peakHour ? 'var(--accent)' : 'var(--text-3)'} strokeWidth="7" strokeLinecap="round" />;
          })}
          {[0, 6, 12, 18].map((h) => {
            const a = (h / 24) * Math.PI * 2 - Math.PI / 2;
            return (
              <text key={h} x={Math.cos(a) * 20} y={Math.sin(a) * 20 + 3} textAnchor="middle" fontSize="8" fill="var(--text-3)">
                {h}
              </text>
            );
          })}
        </motion.svg>
      </div>,
    );
  }
  if (d.topMonth && d.topMonth.secs > 0) {
    const max = Math.max(...d.months.map((x) => x.secs), 1);
    acts.push(
      <div key="month">
        <Kicker n={6}>陪伴最多的月份</Kicker>
        <Big className="text-[96px] sm:text-[160px]">{d.topMonth.m} 月</Big>
        <div className="mt-6 flex h-36 items-end gap-2">
          {d.months.map((mo) => (
            <div key={mo.m} className="flex flex-1 flex-col items-center gap-1">
              <motion.div initial={{ height: 0 }} whileInView={{ height: `${(mo.secs / max) * 100}%` }} viewport={{ amount: 0.6 }} transition={{ duration: 0.8, delay: mo.m * 0.04 }} className="w-full rounded-t-lg" style={{ background: mo.m === d.topMonth!.m ? 'var(--accent)' : 'var(--fill-strong)', minHeight: 2 }} />
              <span className="text-[10px] text-fg3">{mo.m}</span>
            </div>
          ))}
        </div>
        <Lines lines={d.lines.month} />
      </div>,
    );
  }
  if (d.devices.length) {
    acts.push(
      <div key="devices">
        <Kicker n={7}>设备的变化</Kicker>
        <h2 className="text-[36px] font-bold tracking-tight sm:text-[56px]">{d.devices.length > 1 ? `${d.devices.length} 副耳机，轮流登场。` : '一副耳机，从一而终。'}</h2>
        <div className="mt-8 flex h-40 items-end gap-1.5">
          {d.monthlyShare.map((mo) => {
            const sum = mo.byDevice.reduce((a, b) => a + b, 0);
            return (
              <div key={mo.m} className="flex h-full flex-1 flex-col justify-end gap-[2px]" title={`${mo.m} 月`}>
                {sum > 0 ? (
                  mo.byDevice.map((v, k) => (v > 0 ? <motion.div key={k} initial={{ flexGrow: 0 }} whileInView={{ flexGrow: v / sum }} viewport={{ amount: 0.6 }} transition={{ duration: 0.8, delay: mo.m * 0.04 }} className="min-h-[2px] rounded-sm" style={{ background: color(d.devices[k].index), flexBasis: 0 }} /> : null))
                ) : (
                  <div className="h-[2px] rounded-sm bg-[var(--fill-strong)]" />
                )}
              </div>
            );
          })}
        </div>
        <div className="mt-2 flex justify-between text-[10px] text-fg3">
          <span>1 月</span>
          <span>12 月</span>
        </div>
        <div className="mt-4 flex flex-wrap gap-x-4 gap-y-2 text-[13px] text-fg2">
          {d.devices.map((dv) => (
            <span key={dv.index} className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: color(dv.index) }} />
              {dv.name} · {fmtPercent(dv.share)}
            </span>
          ))}
        </div>
        <Lines lines={d.lines.devices} />
      </div>,
    );
  }
  acts.push(
    <div key="exposure">
      <Kicker n={8}>音量</Kicker>
      {Number.isFinite(s.leq) ? (
        <div className="flex items-end gap-3">
          <Big className="text-[96px] sm:text-[160px]">{s.leq.toFixed(1)}</Big>
          <span className="mb-4 text-[28px] text-fg2 sm:mb-8">dB</span>
        </div>
      ) : (
        <Big className="text-[56px]">—</Big>
      )}
      <Lines lines={d.lines.exposure} />
    </div>,
  );
  acts.push(
    <div key="cost">
      <Kicker n={9}>每小时的价值</Kicker>
      {d.costs.length ? (
        <div className="grid gap-4 sm:grid-cols-2">
          {d.costs.map((c) => (
            <motion.div key={c.name} initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ amount: 0.6 }} className="glass rounded-[28px] p-6">
              <div className="text-[15px] text-fg2">{c.name}</div>
              <div className="hero-num mt-2 text-[56px]">{fmtMoney(c.costPerHour)}</div>
              <div className="text-[13px] text-fg3">
                每小时 · 购买价 {fmtMoney(c.price)} / {fmtHours(c.hours * 3600)} 小时
              </div>
            </motion.div>
          ))}
        </div>
      ) : (
        <Big className="text-[48px] sm:text-[72px]">还没有价格</Big>
      )}
      <Lines lines={d.lines.cost} />
      {!d.costs.length && (
        <div className="mt-6">
          <Button onClick={() => navigate('devices')}>去填写购买信息</Button>
        </div>
      )}
      <p className="mt-6 text-[12px] text-fg3">仅为购买价格与累计记录时长的比值，不代表折旧或投资回报。</p>
    </div>,
  );
  acts.push(
    <div key="summary" className="flex flex-col items-center text-center">
      <Kicker n={10}>年度聆听档案</Kicker>
      <motion.div initial={{ opacity: 0, y: 30, scale: 0.96 }} whileInView={{ opacity: 1, y: 0, scale: 1 }} viewport={{ amount: 0.5 }} transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }} className="glass-strong w-full max-w-md rounded-[36px] p-8" data-testid="replay-summary">
        <div className="text-[13px] uppercase tracking-[0.3em] text-fg3">SoundArchive Replay</div>
        <div className="hero-num gradient-text mt-2 text-[72px]">{d.year}</div>
        {d.top && <DeviceArt modelId={m.profiles[d.top.index].modelId} maxColor={m.profiles[d.top.index].maxColor} confidence={m.profiles[d.top.index].confidence} size={150} />}
        <div className="mt-4 grid grid-cols-3 gap-2 text-left">
          {[
            ['小时', fmtHours(s.totalSecs)],
            ['天', fmtInt(s.activeDays)],
            ['副耳机', String(d.devices.length)],
          ].map(([l, v]) => (
            <div key={l} className="rounded-2xl bg-[var(--fill)] p-3">
              <div className="text-[22px] font-semibold">{v}</div>
              <div className="text-[11px] text-fg2">{l}</div>
            </div>
          ))}
        </div>
        <div className="mt-4 space-y-1 text-[14px] text-fg2">
          {d.top && <div>年度耳机 · {d.top.name}</div>}
          {s.longestDay && <div>最长一天 · {fmtDay(s.longestDay.day, 'short')} · {fmtDuration(s.longestDay.secs)}</div>}
          {d.peakPeriod && <div>最爱时段 · {d.peakPeriod.name}</div>}
          {d.topMonth && <div>最多月份 · {d.topMonth.m} 月</div>}
        </div>
        <p className="mt-5 text-[13px] text-fg3">时间在流逝，但声音留下了痕迹。</p>
      </motion.div>
      <div className="mt-6 flex gap-2">
        <Button variant="primary" icon="share" onClick={() => navigate(`share?replay=${d.year}`)}>
          生成分享卡片
        </Button>
        <Button onClick={() => navigate('overview')}>返回总览</Button>
      </div>
    </div>,
  );
  return acts;
}
