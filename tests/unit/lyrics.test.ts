import { describe, expect, it } from 'vitest';
import { mergeSnippets, pickLines, sanitizeSnippets, splitLines, type LyricSnippet } from '../../src/lib/lyrics';

const s = (over: Partial<LyricSnippet>): LyricSnippet => ({ id: 'a', title: '测试', text: '第一行\n第二行', createdAt: 1, ...over });

describe('lyrics', () => {
  it('splits pasted text into clean lines', () => {
    expect(splitLines('  第一行  \r\n\r\n[01:23.45]第二行\n[00:01]   \n第  三   行')).toEqual(['第一行', '第二行', '第 三 行']);
    expect(splitLines('x'.repeat(200))[0].length).toBe(91);
    expect(splitLines(Array.from({ length: 100 }, (_, i) => `L${i}`).join('\n'))).toHaveLength(60);
  });

  it('sanitizes untrusted snippets', () => {
    const out = sanitizeSnippets([s({}), s({}), { id: 'b', title: 1, text: 'x' }, { id: 'c', title: 'ok', text: '\n\n' }, null, s({ id: 'd', artist: '', deviceId: '' })]);
    expect(out.map((x) => x.id)).toEqual(['a', 'd']);
    expect(out[1].artist).toBeUndefined();
    expect(out[1].deviceId).toBeUndefined();
    expect(sanitizeSnippets('nope')).toEqual([]);
  });

  it('picks device-bound lines first, then unbound, then all', () => {
    const all = [s({ id: 'g', text: '通用' }), s({ id: 'd1', text: '专属', deviceId: 'dev1' })];
    expect(pickLines(all, 'dev1').map((l) => l.text)).toEqual(['专属']);
    expect(pickLines(all, 'dev2').map((l) => l.text)).toEqual(['通用']);
    expect(pickLines(all).map((l) => l.text)).toEqual(['通用']);
    expect(pickLines([all[1]]).map((l) => l.text)).toEqual(['专属']);
    expect(pickLines([])).toEqual([]);
  });

  it('merges by id', () => {
    const merged = mergeSnippets([s({ id: 'a', title: '旧' }), s({ id: 'b' })], [s({ id: 'a', title: '新' })]);
    expect(merged.map((x) => `${x.id}${x.title}`)).toEqual(['a新', 'b测试']);
  });
});
