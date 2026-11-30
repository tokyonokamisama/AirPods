/**
 * Flowing background lyrics ("流动歌词").
 *
 * The app ships with NO song lyrics. Users paste the lines they love themselves; those lines
 * stay on this device (memory in 临时模式, IndexedDB in 本地档案模式, and inside the user's own
 * .soundarchive backups). They are never put on share cards, PDF or CSV exports.
 *
 * The demo uses a few short lines written for SoundArchive itself (not from any song).
 */

export interface LyricSnippet {
  id: string;
  /** Song title (or any label the user likes). */
  title: string;
  artist?: string;
  /** One line per row, as typed by the user. */
  text: string;
  /** Bind to one headphone profile; undefined = shown on every stage. */
  deviceId?: string;
  createdAt: number;
}

export type LyricsLevel = 'off' | 'subtle' | 'vivid';

export interface LyricLine {
  text: string;
  title: string;
  artist?: string;
}

export const LYRIC_LIMITS = { snippets: 200, title: 120, artist: 120, text: 4000, lines: 60, lineChars: 90 };

/** Split pasted text into display lines: trimmed, whitespace collapsed, blanks and timestamps dropped. */
export function splitLines(text: string): string[] {
  const out: string[] = [];
  for (const raw of text.replace(/\r\n?/g, '\n').split('\n')) {
    // Drop LRC-style timestamps such as [01:23.45] and surrounding whitespace.
    const line = raw.replace(/\[\d{1,2}:\d{2}(?:[.:]\d{1,3})?\]/g, '').replace(/\s+/g, ' ').trim();
    if (!line) continue;
    out.push(line.length > LYRIC_LIMITS.lineChars ? line.slice(0, LYRIC_LIMITS.lineChars) + '…' : line);
    if (out.length >= LYRIC_LIMITS.lines) break;
  }
  return out;
}

const isStr = (v: unknown, max: number): v is string => typeof v === 'string' && v.length <= max;

/** Validate untrusted snippet data (backups, IndexedDB). Returns null when unusable. */
export function sanitizeSnippet(x: unknown): LyricSnippet | null {
  if (!x || typeof x !== 'object') return null;
  const o = x as Record<string, unknown>;
  if (!isStr(o.id, 80) || !o.id) return null;
  if (!isStr(o.title, LYRIC_LIMITS.title)) return null;
  if (!isStr(o.text, LYRIC_LIMITS.text) || splitLines(o.text).length === 0) return null;
  if (o.artist !== undefined && !isStr(o.artist, LYRIC_LIMITS.artist)) return null;
  if (o.deviceId !== undefined && !isStr(o.deviceId, 200)) return null;
  const createdAt = Number.isFinite(o.createdAt) ? (o.createdAt as number) : 0;
  return {
    id: o.id,
    title: o.title,
    artist: (o.artist as string | undefined) || undefined,
    text: o.text,
    deviceId: (o.deviceId as string | undefined) || undefined,
    createdAt,
  };
}

export function sanitizeSnippets(x: unknown): LyricSnippet[] {
  if (!Array.isArray(x)) return [];
  const seen = new Set<string>();
  const out: LyricSnippet[] = [];
  for (const item of x.slice(0, LYRIC_LIMITS.snippets)) {
    const s = sanitizeSnippet(item);
    if (s && !seen.has(s.id)) {
      seen.add(s.id);
      out.push(s);
    }
  }
  return out;
}

/** Merge two snippet lists (backup restore): same id → incoming wins. */
export function mergeSnippets(cur: LyricSnippet[], incoming: LyricSnippet[]): LyricSnippet[] {
  const map = new Map(cur.map((s) => [s.id, s]));
  for (const s of incoming) map.set(s.id, s);
  return [...map.values()].slice(0, LYRIC_LIMITS.snippets);
}

export function newSnippetId() {
  const r = typeof crypto !== 'undefined' && crypto.getRandomValues ? Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => b.toString(16).padStart(2, '0')).join('') : Math.random().toString(16).slice(2, 14);
  return `ly_${Date.now().toString(36)}_${r}`;
}

/** Short lines written for SoundArchive's demo (original text, not song lyrics). */
export const SAMPLE_SNIPPETS: LyricSnippet[] = [
  {
    id: 'sample-1',
    title: '示例句子',
    artist: 'SoundArchive 原创',
    text: ['凌晨两点，耳机里比窗外热闹', '地铁穿过隧道，我穿过一首歌', '有些夏天，只剩下一段旋律', '把音量调小一点，夜就长一点', '雨停之前，再循环一次'].join('\n'),
    createdAt: 0,
  },
  {
    id: 'sample-2',
    title: '示例句子',
    artist: 'SoundArchive 原创',
    text: ['每一个小时，都有它的声音', '左耳是路，右耳是风', '走得很远的那天，耳机一直没摘', '后来记住的，是那时候在听什么'].join('\n'),
    createdAt: 0,
  },
];

/**
 * Lines for a stage. Device stages prefer snippets bound to that device, then unbound ones,
 * then everything. Other stages use unbound snippets, then everything.
 */
export function pickLines(snippets: LyricSnippet[], deviceId?: string | null): LyricLine[] {
  let chosen: LyricSnippet[] = [];
  if (deviceId) chosen = snippets.filter((s) => s.deviceId === deviceId);
  if (!chosen.length) chosen = snippets.filter((s) => !s.deviceId);
  if (!chosen.length) chosen = snippets;
  const out: LyricLine[] = [];
  for (const s of chosen) for (const text of splitLines(s.text)) out.push({ text, title: s.title, artist: s.artist });
  return out;
}

// ---------- Marquee text (horizontal flowing rows) ----------

const GAP = '  ';
const SONG_GAP = '   ♪   ';

/** Group consecutive lines of the same song into one segment ending with its credit. */
export function lyricSegments(lines: LyricLine[]): string[] {
  const out: string[] = [];
  let cur: LyricLine[] = [];
  const flush = () => {
    if (!cur.length) return;
    const { title, artist } = cur[0];
    const credit = title ? `— ${title}${artist ? ` · ${artist}` : ''}` : '';
    out.push([cur.map((l) => l.text).join(GAP), credit].filter(Boolean).join(GAP));
    cur = [];
  };
  for (const l of lines) {
    if (cur.length && (cur[0].title !== l.title || cur[0].artist !== l.artist)) flush();
    cur.push(l);
  }
  flush();
  return out;
}

/** Text for one row: segments rotated by `offset`, repeated until it is long enough to loop seamlessly. */
export function rowText(segments: string[], offset: number, minChars = 140): string {
  if (!segments.length) return '';
  const n = segments.length;
  const rotated = Array.from({ length: n }, (_, i) => segments[(i + offset) % n]);
  let text = rotated.join(SONG_GAP);
  const unit = text;
  while (text.length < minChars) text += SONG_GAP + unit;
  return text;
}
