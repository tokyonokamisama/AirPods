/**
 * The "stage": an always-dark, product-launch style section with a spotlight in the
 * headphone's own colour. It redefines the colour tokens for its subtree, so every component
 * inside (buttons, pills, stats) automatically renders in its dark variant, whatever the
 * page's theme. Used once per page for the single focal moment.
 */
import { AnimatePresence, motion, useReducedMotion, useScroll, useTransform } from 'motion/react';
import { useRef, type CSSProperties, type ReactNode } from 'react';
import { useApp } from '../store/app';
import type { DeviceProfile } from '../stats/profiles';
import { DeviceArt } from './DeviceArt';
import { cx } from './primitives';
import { LyricDrift, LyricHint } from './LyricDrift';

/**
 * `lyricsFor`: device whose lyric lines flow behind this stage (undefined = lines for every
 * stage); `lyrics={false}` turns the flowing lyrics off for this stage.
 */
export function Stage({ glow, children, className, lyricsFor, lyrics = true, lyricsHint = false, ...rest }: { glow: string; children: ReactNode; className?: string; lyricsFor?: string | null; lyrics?: boolean; lyricsHint?: boolean } & Record<string, unknown>) {
  return (
    <section className={cx('stage -mx-4 sm:mx-0 sm:rounded-[40px]', className)} style={{ '--glow': glow } as CSSProperties} {...rest}>
      {lyrics && <LyricDrift deviceId={lyricsFor} />}
      {children}
      {lyrics && lyricsHint && <LyricHint />}
    </section>
  );
}

export function useMotionOk() {
  const pref = useApp((s) => s.prefs.motion);
  const reduce = useReducedMotion();
  return pref === 'full' && !reduce;
}

/** Large product image with scroll parallax, a floor reflection and a cross-fade on change. */
export function ProductHero({ profile, size = 440, className }: { profile: DeviceProfile; size?: number; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const ok = useMotionOk();
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'end start'] });
  const scale = useTransform(scrollYProgress, [0, 0.5, 1], [0.94, 1.02, 1.1]);
  const y = useTransform(scrollYProgress, [0, 1], [36, -36]);
  const key = `${profile.id}|${profile.modelId}|${profile.maxColor ?? ''}|${profile.image ? 'img' : ''}`;
  return (
    <motion.div ref={ref} style={ok ? { scale, y } : undefined} className={cx('relative flex items-center justify-center', className)}>
      <div className="floor-glow" aria-hidden="true" />
      <AnimatePresence mode="wait">
        <motion.div
          key={key}
          initial={ok ? { opacity: 0, scale: 0.9, y: 16 } : false}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={ok ? { opacity: 0, scale: 1.05 } : undefined}
          transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
          className="relative w-full"
          style={{ maxWidth: size }}
        >
          {/* Gentle float lives here (not inside DeviceArt) so the image can size to 100 % of this box. */}
          <motion.div animate={ok ? { y: [0, -10, 0] } : undefined} transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut' }}>
            {profile.image ? (
              <img src={profile.image} alt={`${profile.name} 的照片`} className="mx-auto aspect-square w-full max-w-[380px] rounded-[36px] object-cover shadow-2xl" />
            ) : (
              <DeviceArt
                modelId={profile.modelId}
                maxColor={profile.maxColor}
                confidence={profile.confidence}
                tint={profile.color.startsWith('#') ? profile.color : undefined}
                size="100%"
                style={{ width: '100%', height: 'auto', aspectRatio: '1 / 1', display: 'block' }}
              />
            )}
          </motion.div>
        </motion.div>
      </AnimatePresence>
    </motion.div>
  );
}

export interface SpecRow {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
}

/** Quiet two-column "tech specs" list — replaces walls of identical stat cards. */
export function SpecTable({ rows, className, cols = 2, ...rest }: { rows: SpecRow[]; className?: string; cols?: 1 | 2 } & Record<string, unknown>) {
  return (
    <dl className={cx('grid gap-x-14', cols === 2 && 'sm:grid-cols-2', className)} {...rest}>
      {rows.map((r) => (
        <div key={r.label} className="flex items-baseline justify-between gap-6 border-b border-line py-4">
          <dt className="shrink-0 text-[14px] text-fg2">{r.label}</dt>
          <dd className="min-w-0 text-right">
            <div className="text-[17px] font-semibold tracking-tight">{r.value}</div>
            {r.sub && <div className="mt-0.5 text-[12px] text-fg3">{r.sub}</div>}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** Section heading on the page background (no card): large, tight, with an optional action. */
export function Heading({ title, kicker, right }: { title: ReactNode; kicker?: ReactNode; right?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
      <div className="min-w-0">
        {kicker && <div className="eyebrow mb-2">{kicker}</div>}
        <h2 className="text-[28px] font-bold leading-tight tracking-[-0.03em] sm:text-[40px]">{title}</h2>
      </div>
      {right}
    </div>
  );
}

export interface StageStat {
  v: ReactNode;
  l: string;
}

/** Standard stage layout for analysis-style pages: eyebrow, huge value, lead, stats, visual. */
export function StageHero({ glow, eyebrow, value, unit, lead, stats, viz, ...rest }: { glow: string; eyebrow: ReactNode; value: ReactNode; unit?: string; lead?: ReactNode; stats?: StageStat[]; viz?: ReactNode } & Record<string, unknown>) {
  return (
    <Stage glow={glow} {...rest}>
      <div className="grid items-center gap-10 px-6 py-10 sm:px-12 sm:py-14 lg:grid-cols-[1fr_1.1fr] lg:gap-12 lg:py-16">
        <div className="relative z-10 min-w-0">
          <div className="eyebrow">{eyebrow}</div>
          <div className="mt-5 flex flex-wrap items-end gap-x-3">
            <span className="display-num text-[72px] sm:text-[120px] lg:text-[136px]">{value}</span>
            {unit && <span className="mb-2 text-[20px] font-semibold text-fg2 sm:mb-4 sm:text-[26px]">{unit}</span>}
          </div>
          {lead && <p className="mt-5 max-w-md text-[15px] leading-relaxed text-fg2 sm:text-[17px]">{lead}</p>}
          {stats && stats.length > 0 && (
            <div className="mt-9 grid max-w-xl divide-x divide-[var(--hairline)]" style={{ gridTemplateColumns: `repeat(${stats.length}, minmax(0, 1fr))` }}>
              {stats.map((s, i) => (
                <div key={s.l} className={i === 0 ? 'pr-3 sm:pr-6' : 'px-3 sm:px-6'}>
                  <div className="text-[16px] font-semibold leading-tight tracking-tight sm:text-[21px]">{s.v}</div>
                  <div className="mt-1 text-[12px] text-fg3">{s.l}</div>
                </div>
              ))}
            </div>
          )}
        </div>
        {viz && <div className="relative min-w-0">{viz}</div>}
      </div>
    </Stage>
  );
}
