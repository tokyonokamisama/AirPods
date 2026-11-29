import { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { useModel } from '../store/model';
import { computeAchievements, type Achievement } from '../stats/achievements';
import { Button, Note, Sheet, cx } from '../ui/primitives';
import { Stage } from '../ui/Stage';
import { rowGlow } from '../ui/StageViz';
import { Icon } from '../ui/Icon';
import { fmtDay } from '../lib/format';
import { navigate } from '../lib/router';

export default function Achievements() {
  const m = useModel();
  const list = useMemo(() => (m ? computeAchievements(m.cube, m.profiles.map((p) => p.name)) : []), [m]);
  const [open, setOpen] = useState<Achievement | null>(null);
  if (!m) return null;
  const unlocked = list.filter((a) => a.unlocked).length;
  const latest = list.filter((a) => a.unlocked && a.unlockedDay !== null).sort((x, y) => (y.unlockedDay ?? 0) - (x.unlockedDay ?? 0))[0] ?? list.find((a) => a.unlocked);
  const next = list.filter((a) => !a.unlocked).sort((x, y) => y.progress - x.progress)[0];
  return (
    <div className="space-y-12 sm:space-y-16">
      <Stage glow={rowGlow(m, m.U)} data-testid="achievements-stage">
        <div className="grid items-center gap-8 px-6 py-10 sm:px-12 sm:py-14 lg:grid-cols-[1fr_1fr] lg:py-16">
          <div className="relative z-10 min-w-0">
            <div className="eyebrow">聆听成就</div>
            <div className="mt-5 flex items-end gap-3">
              <span className="display-num text-[96px] sm:text-[140px]">{unlocked}</span>
              <span className="mb-3 text-[22px] font-semibold text-fg2 sm:mb-5 sm:text-[28px]">/ {list.length} 已解锁</span>
            </div>
            {next && (
              <div className="mt-8 max-w-md">
                <div className="flex items-baseline justify-between text-[14px]">
                  <span className="text-fg2">
                    下一个：<b className="text-fg">{next.title}</b>
                  </span>
                  <span className="text-fg3 tnum">{next.detail || `${Math.round(next.progress * 100)}%`}</span>
                </div>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
                  <motion.div className="h-full rounded-full" style={{ background: 'var(--glow)', boxShadow: '0 0 16px var(--glow)' }} initial={{ width: 0 }} animate={{ width: `${next.progress * 100}%` }} transition={{ duration: 1.2, delay: 0.3 }} />
                </div>
              </div>
            )}
            <p className="mt-8 max-w-md text-[13px] leading-relaxed text-fg3">成就只用于回顾和纪念：里程碑会随着时间自然到来。SoundArchive 不鼓励延长聆听时间、深夜聆听或提高音量，部分徽章奖励的恰恰是温和的聆听习惯。</p>
          </div>
          {latest && (
            <button onClick={() => setOpen(latest)} className="flex flex-col items-center text-center">
              <motion.div initial={{ opacity: 0, scale: 0.8, rotate: -8 }} animate={{ opacity: 1, scale: 1, rotate: 0 }} transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }} style={{ filter: 'drop-shadow(0 0 40px color-mix(in srgb, var(--glow) 70%, transparent))' }}>
                <Badge a={latest} size={240} />
              </motion.div>
              <div className="eyebrow mt-4">最近解锁</div>
              <div className="mt-2 text-[24px] font-semibold tracking-tight">{latest.title}</div>
              <div className="mt-1 text-[13px] text-fg2">{latest.unlockedDay !== null ? fmtDay(latest.unlockedDay) : '已达成'}</div>
            </button>
          )}
        </div>
      </Stage>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4" data-testid="achievements">
        {list.map((a, i) => (
          <motion.button
            key={a.id}
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: i * 0.04 }}
            onClick={() => setOpen(a)}
            className={cx('flex flex-col items-center rounded-[28px] p-5 text-center transition-all hover:-translate-y-0.5 hover:bg-[var(--fill)]', !a.unlocked && 'opacity-55')}
          >
            <Badge a={a} size={84} />
            <div className="mt-3 text-[15px] font-semibold">{a.title}</div>
            <div className="mt-1 text-[12px] text-fg3">{a.unlocked ? (a.unlockedDay !== null ? fmtDay(a.unlockedDay) : '已达成') : a.detail || '未解锁'}</div>
            {!a.unlocked && (
              <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-[var(--fill)]">
                <div className="h-full rounded-full bg-accent" style={{ width: `${a.progress * 100}%` }} />
              </div>
            )}
          </motion.button>
        ))}
      </div>
      <Sheet open={!!open} onClose={() => setOpen(null)} title={open?.title} labelledBy="ach-title">
        {open && (
          <div className="flex flex-col items-center text-center">
            <Badge a={open} size={140} />
            <p className="mt-4 text-[15px] text-fg2">{open.description}</p>
            <p className="mt-2 text-[14px]">{open.unlocked ? (open.unlockedDay !== null ? `于 ${fmtDay(open.unlockedDay)} 解锁` : '已达成') : `进度 ${Math.round(open.progress * 100)}%`}</p>
            {open.detail && <p className="mt-1 text-[13px] text-fg3">{open.detail}</p>}
            {open.unlocked && (
              <Button className="mt-5" icon="share" onClick={() => navigate(`share?badge=${open.id}`)}>
                生成分享卡片
              </Button>
            )}
          </div>
        )}
      </Sheet>
      <Note>解锁日期根据导入的数据推算（例如累计时长首次越过阈值的那一天），不是你查看到成就的日期。</Note>
    </div>
  );
}

export function Badge({ a, size }: { a: Achievement; size: number }) {
  const id = `bg-${a.id}`;
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={a.unlocked ? 'var(--glow-1)' : 'var(--fill-strong)'} />
          <stop offset="1" stopColor={a.unlocked ? 'var(--accent)' : 'var(--fill)'} />
        </linearGradient>
      </defs>
      <path d="M50 4 88 26v48L50 96 12 74V26z" fill={`url(#${id})`} stroke={a.unlocked ? 'rgba(255,255,255,0.35)' : 'var(--hairline)'} strokeWidth="1.5" />
      <path d="M50 14 79 31v38L50 86 21 69V31z" fill="none" stroke={a.unlocked ? 'rgba(255,255,255,0.25)' : 'var(--hairline)'} />
      <g transform="translate(32 32) scale(1.5)" color={a.unlocked ? '#fff' : 'var(--text-3)'}>
        <Icon name={a.icon} size={24} strokeWidth={1.8} />
      </g>
    </svg>
  );
}
