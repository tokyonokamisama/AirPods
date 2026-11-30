/**
 * Flowing lyrics behind a stage, in the spirit of a full-screen lyrics view: big bold lines
 * scroll upward one at a time, the current line lit in the stage's glow colour, neighbours
 * fading out. Only lines the user pasted themselves are shown (the demo uses original
 * sample lines). Purely decorative: aria-hidden, no pointer events, pauses off-screen.
 */
import { AnimatePresence, motion, useInView } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../store/app';
import { SAMPLE_SNIPPETS, pickLines, type LyricLine, type LyricsLevel } from '../lib/lyrics';
import { useMotionOk } from './Stage';
import { navigate } from '../lib/router';

const STEP_MS = 3600;
const LINE_EM = 1.9;
const SPAN = 5;

const mod = (k: number, n: number) => ((k % n) + n) % n;

/** Opacity by distance from the current line: [current, ±1, … ±5]. */
const OPACITY: Record<Exclude<LyricsLevel, 'off'>, number[]> = {
  subtle: [0.5, 0.2, 0.12, 0.07, 0.035, 0.01],
  vivid: [0.78, 0.34, 0.2, 0.12, 0.06, 0.02],
};

export function useStageLyrics(deviceId?: string | null): LyricLine[] {
  const lyrics = useApp((s) => s.lyrics);
  const isDemo = useApp((s) => !!s.dataset?.isDemo);
  return useMemo(() => pickLines(lyrics.length ? lyrics : isDemo ? SAMPLE_SNIPPETS : [], deviceId), [lyrics, isDemo, deviceId]);
}

export function LyricDrift({ deviceId, lines: given, level: forcedLevel }: { deviceId?: string | null; lines?: LyricLine[]; level?: LyricsLevel }) {
  const prefLevel = useApp((s) => s.prefs.lyricsBg ?? 'subtle');
  const level = forcedLevel ?? prefLevel;
  const own = useStageLyrics(deviceId);
  const lines = given ?? own;
  const motionOk = useMotionOk();
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { margin: '120px' });
  const [i, setI] = useState(0);
  const n = lines.length;
  const sig = lines.map((l) => l.text).join('\n');

  // Restart from the first line when the set of lines changes.
  useEffect(() => setI(0), [sig]);
  useEffect(() => {
    if (!motionOk || !inView || n < 2 || level === 'off') return;
    const t = setInterval(() => {
      if (!document.hidden) setI((x) => x + 1);
    }, STEP_MS);
    return () => clearInterval(t);
  }, [motionOk, inView, n, level]);

  if (level === 'off' || n === 0) return null;
  const cur = lines[mod(i, n)];
  const ks: number[] = [];
  for (let k = i - SPAN; k <= i + SPAN + 1; k++) ks.push(k);
  const table = OPACITY[level];

  return (
    <div ref={ref} className="lyric-drift" data-level={level} data-testid="lyric-drift" aria-hidden="true">
      <div className="lyric-track">
        <AnimatePresence initial={false}>
          {ks.map((k) => {
            const d = k - i;
            const line = lines[mod(k, n)];
            const opacity = table[Math.min(SPAN, Math.abs(d))];
            return (
              <motion.div
                key={k}
                className="lyric-line"
                data-active={d === 0 ? 'true' : undefined}
                initial={{ y: `${(d + 1) * LINE_EM}em`, opacity: 0 }}
                animate={{ y: `${d * LINE_EM}em`, opacity, scale: d === 0 ? 1.06 : 1, filter: d === 0 ? 'blur(0px)' : 'blur(0.6px)' }}
                exit={{ opacity: 0, y: `${(d - 1) * LINE_EM}em` }}
                transition={motionOk ? { duration: 1.8, ease: [0.4, 0, 0.2, 1] } : { duration: 0 }}
              >
                {line.text}
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
      <div className="lyric-caption">
        ♪ {cur.title || '未命名'}
        {cur.artist ? ` · ${cur.artist}` : ''}
      </div>
    </div>
  );
}

/** Small link on a stage inviting the user to add lyrics (real data, none added yet). */
export function LyricHint() {
  const has = useApp((s) => s.lyrics.length > 0);
  const show = useApp((s) => !!s.dataset && !s.dataset.isDemo);
  const level = useApp((s) => s.prefs.lyricsBg ?? 'subtle');
  if (has || !show || level === 'off') return null;
  return (
    <button onClick={() => navigate('lyrics')} className="lyric-hint immersive-hide" data-testid="lyric-hint">
      ♪ 添加背景歌词
    </button>
  );
}
