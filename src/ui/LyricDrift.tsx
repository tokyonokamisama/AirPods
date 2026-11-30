/**
 * Flowing lyrics as a background texture: several rows of small text scroll sideways across
 * the whole stage (and, more faintly, across the page background), each row at its own
 * speed, alternating direction, starting from a different line — like a wall of sound.
 * Each song's lines end with "— title · artist".
 *
 * Only lines the user pasted themselves are shown (the demo uses original sample lines).
 * Purely decorative: aria-hidden, no pointer events. The motion is a CSS transform
 * animation (compositor only); it stands still when motion is reduced.
 */
import { useMemo, type CSSProperties } from 'react';
import { useApp } from '../store/app';
import { SAMPLE_SNIPPETS, lyricSegments, pickLines, rowText, type LyricLine, type LyricsLevel } from '../lib/lyrics';
import { useMotionOk } from './Stage';
import { navigate } from '../lib/router';

export function useStageLyrics(deviceId?: string | null): LyricLine[] {
  const lyrics = useApp((s) => s.lyrics);
  const isDemo = useApp((s) => !!s.dataset?.isDemo);
  return useMemo(() => pickLines(lyrics.length ? lyrics : isDemo ? SAMPLE_SNIPPETS : [], deviceId), [lyrics, isDemo, deviceId]);
}

type Variant = 'stage' | 'page';

const ROWS: Record<Variant, number> = { stage: 6, page: 8 };
/** Row opacity (alternating) per level and variant. */
const OPACITY: Record<Variant, Record<Exclude<LyricsLevel, 'off'>, [number, number]>> = {
  stage: { subtle: [0.13, 0.07], vivid: [0.26, 0.15] },
  page: { subtle: [0.06, 0.035], vivid: [0.12, 0.07] },
};

function Marquee({ lines, level, variant, sidebar }: { lines: LyricLine[]; level: Exclude<LyricsLevel, 'off'>; variant: Variant; sidebar?: boolean }) {
  const motionOk = useMotionOk();
  const segments = useMemo(() => lyricSegments(lines), [lines]);
  const rows = ROWS[variant];
  const [a, b] = OPACITY[variant][level];
  const glowRow = Math.floor(rows / 2) - 1;
  return (
    <div className={variant === 'stage' ? 'lyric-drift' : 'page-lyrics'} data-level={level} data-sidebar={sidebar ? 'true' : undefined} data-motion={motionOk ? 'on' : 'off'} data-testid={variant === 'stage' ? 'lyric-drift' : 'page-lyrics'} aria-hidden="true">
      {Array.from({ length: rows }, (_, r) => {
        const text = rowText(segments, r);
        // Speed ~ length: roughly 0.6–0.8 s per character (≈ 30–40 px/s), varied per row so rows drift apart.
        const dur = Math.max(40, text.length * (0.6 + ((r * 37) % 23) / 100));
        const style = {
          top: `${((r + 0.5) / rows) * 100}%`,
          opacity: r === glowRow && variant === 'stage' ? Math.min(1, a * 1.9) : r % 2 ? b : a,
          '--dur': `${dur.toFixed(1)}s`,
          '--delay': `${-((r * 7.3) % dur).toFixed(1)}s`,
        } as CSSProperties;
        return (
          <div key={r} className="lyric-row" data-dir={r % 2 ? 'right' : 'left'} data-glow={r === glowRow && variant === 'stage' ? 'true' : undefined} style={style}>
            <div className="lyric-row-inner">
              <span>{text}</span>
              <span>{text}</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** Lyrics flowing across a stage. `lines` / `level` override the user's own (used for previews). */
export function LyricDrift({ deviceId, lines: given, level: forcedLevel }: { deviceId?: string | null; lines?: LyricLine[]; level?: LyricsLevel }) {
  const prefLevel = useApp((s) => s.prefs.lyricsBg ?? 'subtle');
  const level = forcedLevel ?? prefLevel;
  const own = useStageLyrics(deviceId);
  const lines = given ?? own;
  if (level === 'off' || lines.length === 0) return null;
  return <Marquee lines={lines} level={level} variant="stage" />;
}

/** Very faint lyrics flowing across the whole page background (behind every section). */
/** `sidebar`: the desktop sidebar is on screen, so the layer starts to the right of it. */
export function PageLyrics({ sidebar = false }: { sidebar?: boolean }) {
  const level = useApp((s) => s.prefs.lyricsBg ?? 'subtle');
  const hasData = useApp((s) => !!s.dataset);
  const lines = useStageLyrics();
  if (!hasData || level === 'off' || lines.length === 0) return null;
  return <Marquee lines={lines} level={level} variant="page" sidebar={sidebar} />;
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
