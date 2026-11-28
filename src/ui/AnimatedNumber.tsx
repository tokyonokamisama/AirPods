import { animate, useReducedMotion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { useApp } from '../store/app';

/** Counts up to `value`. Proportional figures (no tabular-nums) for hero numbers. */
export function AnimatedNumber({ value, format, className, duration = 1.4 }: { value: number; format: (v: number) => string; className?: string; duration?: number }) {
  const reduce = useReducedMotion();
  const motionPref = useApp((s) => s.prefs.motion);
  const [shown, setShown] = useState(value);
  const prev = useRef(0);
  useEffect(() => {
    if (reduce || motionPref !== 'full') {
      setShown(value);
      prev.current = value;
      return;
    }
    const c = animate(prev.current, value, { duration, ease: [0.16, 1, 0.3, 1], onUpdate: (v) => setShown(v) });
    prev.current = value;
    return () => c.stop();
  }, [value, reduce, motionPref, duration]);
  return (
    <span className={className} aria-label={format(value)}>
      {format(shown)}
    </span>
  );
}
