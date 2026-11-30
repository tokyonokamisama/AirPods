import { describe, expect, it } from 'vitest';
import { lyricSegments, rowText } from '../../src/lib/lyrics';

describe('lyric marquee text', () => {
  const lines = [
    { text: '甲一', title: '歌甲', artist: '人甲' },
    { text: '甲二', title: '歌甲', artist: '人甲' },
    { text: '乙一', title: '歌乙' },
  ];
  it('groups lines per song and appends the credit', () => {
    const segs = lyricSegments(lines);
    expect(segs).toHaveLength(2);
    expect(segs[0]).toMatch(/^甲一\s+甲二\s+— 歌甲 · 人甲$/);
    expect(segs[1]).toMatch(/^乙一\s+— 歌乙$/);
  });
  it('rotates rows and repeats short text so it can loop', () => {
    const segs = lyricSegments(lines);
    expect(rowText(segs, 1).startsWith('乙一')).toBe(true);
    expect(rowText(segs, 0).length).toBeGreaterThanOrEqual(140);
    expect(rowText([], 0)).toBe('');
  });
});
