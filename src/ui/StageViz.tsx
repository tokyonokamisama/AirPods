/**
 * Small, glowing SVG visualisations for the dark stage. They draw in the stage's --glow
 * colour, animate in once, and stay static with reduced motion. Exact values always remain
 * available in the charts and tables below the stage.
 */
import { motion, useReducedMotion } from 'motion/react';
import { useId, type ReactNode } from 'react';
import { useApp } from '../store/app';
import type { Model } from '../store/model';
import { deviceGlow } from '../lib/glow';

function useAnimate() {
  const pref = useApp((s) => s.prefs.motion);
  const reduce = useReducedMotion();
  return pref === 'full' && !reduce;
}

/** Spotlight colour for an analysis row: the selected device, or the top device for "all". */
export function rowGlow(m: Model, row: number): string {
  if (row !== m.U) return deviceGlow(m.profiles[row]);
  let best = -1;
  let bestV = -1;
  for (const i of m.activeProfiles) {
    if (m.cube.records[i] > bestV) {
      bestV = m.cube.records[i];
      best = i;
    }
  }
  return deviceGlow(best >= 0 ? m.profiles[best] : null);
}

/** Smooth area line. */
export function GlowSpark({ values, height = 200, label }: { values: number[]; height?: number; label: string }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  const anim = useAnimate();
  const n = values.length;
  const max = Math.max(...values, 1e-9);
  const W = 600;
  const H = 200;
  const pts = values.map((v, i) => [n > 1 ? (i / (n - 1)) * W : W / 2, H - 12 - (v / max) * (H - 30)] as const);
  let d = '';
  pts.forEach(([x, y], i) => {
    if (i === 0) d = `M${x},${y}`;
    else {
      const [px, py] = pts[i - 1];
      const cx = (px + x) / 2;
      d += ` C${cx},${py} ${cx},${y} ${x},${y}`;
    }
  });
  const area = `${d} L${W},${H} L0,${H} Z`;
  const last = pts[pts.length - 1];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="w-full overflow-visible" style={{ height }} role="img" aria-label={label}>
      <defs>
        <linearGradient id={`${id}f`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--glow)" stopOpacity="0.45" />
          <stop offset="1" stopColor="var(--glow)" stopOpacity="0" />
        </linearGradient>
        <filter id={`${id}g`} x="-10%" y="-30%" width="120%" height="160%">
          <feGaussianBlur stdDeviation="6" />
        </filter>
      </defs>
      {n > 1 && (
        <>
          <motion.path d={area} fill={`url(#${id}f)`} initial={anim ? { opacity: 0 } : false} animate={{ opacity: 1 }} transition={{ duration: 1.2, delay: 0.4 }} />
          <motion.path d={d} fill="none" stroke="var(--glow)" strokeWidth="6" opacity="0.6" filter={`url(#${id}g)`} vectorEffect="non-scaling-stroke" initial={anim ? { pathLength: 0 } : false} animate={{ pathLength: 1 }} transition={{ duration: 1.6, ease: 'easeInOut' }} />
          <motion.path d={d} fill="none" stroke="var(--glow)" strokeWidth="2.5" strokeLinecap="round" vectorEffect="non-scaling-stroke" initial={anim ? { pathLength: 0 } : false} animate={{ pathLength: 1 }} transition={{ duration: 1.6, ease: 'easeInOut' }} />
          <circle cx={last[0]} cy={last[1]} r="5" fill="#fff" stroke="var(--glow)" strokeWidth="3" vectorEffect="non-scaling-stroke" />
        </>
      )}
    </svg>
  );
}

/** Row of bars, one highlighted. */
export function GlowBars({ values, labels, highlight, height = 180, label }: { values: number[]; labels: string[]; highlight?: number; height?: number; label: string }) {
  const anim = useAnimate();
  const max = Math.max(...values, 1e-9);
  return (
    <div role="img" aria-label={label}>
      <div className="flex items-end gap-1.5 sm:gap-2.5" style={{ height }}>
        {values.map((v, i) => (
          <div key={i} className="flex h-full flex-1 items-end">
            <motion.div
              className="w-full rounded-t-[6px]"
              initial={anim ? { height: 0 } : false}
              animate={{ height: `${Math.max(v > 0 ? 3 : 1, (v / max) * 100)}%` }}
              transition={{ duration: 0.9, delay: 0.2 + i * 0.04, ease: [0.22, 1, 0.36, 1] }}
              style={{
                background: i === highlight ? 'var(--glow)' : 'color-mix(in srgb, var(--glow) 32%, transparent)',
                boxShadow: i === highlight ? '0 0 30px color-mix(in srgb, var(--glow) 70%, transparent)' : undefined,
              }}
            />
          </div>
        ))}
      </div>
      <div className="mt-2 flex gap-1.5 sm:gap-2.5">
        {labels.map((l, i) => (
          <div key={i} className={`flex-1 text-center text-[10px] sm:text-[11px] ${i === highlight ? 'text-fg' : 'text-fg3'}`}>
            {l}
          </div>
        ))}
      </div>
    </div>
  );
}

/** 24-hour clock face with a ray per hour. */
export function GlowClock({ hourly, peak, size = 320, label }: { hourly: number[]; peak: number; size?: number; label: string }) {
  const anim = useAnimate();
  const max = Math.max(...hourly, 1e-9);
  return (
    <svg viewBox="-120 -120 240 240" style={{ width: '100%', maxWidth: size }} role="img" aria-label={label}>
      <circle r="36" fill="none" stroke="rgba(255,255,255,0.12)" />
      <circle r="104" fill="none" stroke="rgba(255,255,255,0.05)" />
      {hourly.map((v, h) => {
        const a = (h / 24) * Math.PI * 2 - Math.PI / 2;
        const len = 42 + (v / max) * 58;
        return (
          <motion.line
            key={h}
            x1={Math.cos(a) * 42}
            y1={Math.sin(a) * 42}
            x2={Math.cos(a) * len}
            y2={Math.sin(a) * len}
            stroke={h === peak ? 'var(--glow)' : 'color-mix(in srgb, var(--glow) 40%, rgba(255,255,255,0.35))'}
            strokeWidth={h === peak ? 9 : 7}
            strokeLinecap="round"
            style={h === peak ? { filter: 'drop-shadow(0 0 8px var(--glow))' } : undefined}
            initial={anim ? { pathLength: 0, opacity: 0 } : false}
            animate={{ pathLength: 1, opacity: 1 }}
            transition={{ duration: 0.8, delay: 0.2 + h * 0.03 }}
          />
        );
      })}
      {[0, 6, 12, 18].map((h) => {
        const a = (h / 24) * Math.PI * 2 - Math.PI / 2;
        return (
          <text key={h} x={Math.cos(a) * 22} y={Math.sin(a) * 22 + 3.5} textAnchor="middle" fontSize="10" fill="rgba(235,235,245,0.5)">
            {h}
          </text>
        );
      })}
    </svg>
  );
}

/** Ring gauge (0–100 %+), turns to the "serious" status colour above 100 %. */
export function GlowRing({ value, size = 260, label, children }: { value: number; size?: number; label: string; children?: ReactNode }) {
  const anim = useAnimate();
  const over = value > 100;
  const frac = Math.min(1, value / 100);
  const r = 88;
  const c = 2 * Math.PI * r;
  const col = over ? '#f18a59' : 'var(--glow)';
  return (
    <div className="relative mx-auto" style={{ width: '100%', maxWidth: size, aspectRatio: '1 / 1' }} role="img" aria-label={label}>
      <svg viewBox="-110 -110 220 220" className="absolute inset-0 h-full w-full -rotate-90">
        <circle r={r} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="14" />
        <motion.circle
          r={r}
          fill="none"
          stroke={col}
          strokeWidth="14"
          strokeLinecap="round"
          strokeDasharray={c}
          initial={anim ? { strokeDashoffset: c } : false}
          animate={{ strokeDashoffset: c * (1 - Math.max(frac, 0.005)) }}
          transition={{ duration: 1.4, ease: [0.22, 1, 0.36, 1] }}
          style={{ filter: `drop-shadow(0 0 10px ${col})` }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">{children}</div>
    </div>
  );
}
