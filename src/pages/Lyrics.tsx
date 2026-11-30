/**
 * 流动歌词: the user pastes the lines they love; they drift behind every stage.
 * Nothing is bundled: the app ships no lyrics, and these lines never leave this device.
 */
import { useMemo, useState } from 'react';
import { useApp } from '../store/app';
import { LYRIC_LIMITS, SAMPLE_SNIPPETS, newSnippetId, pickLines, splitLines, type LyricSnippet, type LyricsLevel } from '../lib/lyrics';
import { useModel } from '../store/model';
import { rowGlow } from '../ui/StageViz';
import { DEFAULT_GLOW } from '../lib/glow';
import { Heading, Stage } from '../ui/Stage';
import { LyricDrift } from '../ui/LyricDrift';
import { Button, Field, Note, Segmented } from '../ui/primitives';
import { Icon } from '../ui/Icon';

interface Draft {
  id: string | null;
  title: string;
  artist: string;
  text: string;
  deviceId: string;
}
const EMPTY: Draft = { id: null, title: '', artist: '', text: '', deviceId: '' };

export default function Lyrics() {
  const m = useModel();
  const lyrics = useApp((s) => s.lyrics);
  const setLyrics = useApp((s) => s.setLyrics);
  const profiles = useApp((s) => s.profiles);
  const prefs = useApp((s) => s.prefs);
  const setPrefs = useApp((s) => s.setPrefs);
  const mode = useApp((s) => s.mode);
  const setMode = useApp((s) => s.setMode);
  const showToast = useApp((s) => s.showToast);
  const [draft, setDraft] = useState<Draft>(EMPTY);

  const level = prefs.lyricsBg ?? 'subtle';
  const preview = useMemo(() => pickLines(lyrics.length ? lyrics : SAMPLE_SNIPPETS), [lyrics]);
  const devices = profiles.filter((p) => !p.excluded);
  const nameOf = (id?: string) => (id ? profiles.find((p) => p.id === id)?.name ?? '已移除的耳机' : '所有页面');
  const draftLines = splitLines(draft.text);
  const canSave = draft.title.trim().length > 0 && draftLines.length > 0;

  const save = () => {
    if (!canSave) return;
    const snippet: LyricSnippet = {
      id: draft.id ?? newSnippetId(),
      title: draft.title.trim().slice(0, LYRIC_LIMITS.title),
      artist: draft.artist.trim().slice(0, LYRIC_LIMITS.artist) || undefined,
      text: draft.text.slice(0, LYRIC_LIMITS.text),
      deviceId: draft.deviceId || undefined,
      createdAt: draft.id ? lyrics.find((l) => l.id === draft.id)?.createdAt ?? Date.now() : Date.now(),
    };
    if (!draft.id && lyrics.length >= LYRIC_LIMITS.snippets) {
      showToast(`最多保存 ${LYRIC_LIMITS.snippets} 段`, 'warn');
      return;
    }
    setLyrics((ls) => (draft.id ? ls.map((l) => (l.id === draft.id ? snippet : l)) : [snippet, ...ls]));
    if (level === 'off') setPrefs({ lyricsBg: 'subtle' });
    setDraft(EMPTY);
    showToast(draft.id ? '已更新' : '已添加，它会出现在舞台背景里', 'good');
  };

  const edit = (s: LyricSnippet) => {
    setDraft({ id: s.id, title: s.title, artist: s.artist ?? '', text: s.text, deviceId: s.deviceId ?? '' });
    document.getElementById('lyric-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="space-y-12 sm:space-y-16">
      <Stage glow={m ? rowGlow(m, m.U) : DEFAULT_GLOW} lyrics={false} data-testid="lyrics-stage">
        <LyricDrift lines={preview} level={level === 'off' ? 'subtle' : level} />
        <div className="relative z-10 px-6 py-14 sm:px-12 sm:py-20 lg:py-24">
          <div className="eyebrow">流动歌词</div>
          <h2 className="display-title mt-5 max-w-2xl text-[38px] sm:text-[60px]">
            把喜欢的那几句，
            <br />
            放进背景里。
          </h2>
          <p className="mt-6 max-w-lg text-[15px] leading-relaxed text-fg2 sm:text-[17px]">
            粘贴你喜欢的歌词，它们会在每一页的舞台背后缓缓流过，当前这一句会被耳机的光照亮。只保存在这台设备上，不会出现在分享卡片或报告里。
          </p>
          <div className="mt-9 flex flex-wrap items-center gap-4">
            <Segmented
              label="背景歌词"
              value={level}
              onChange={(v: LyricsLevel) => setPrefs({ lyricsBg: v })}
              options={[
                { value: 'off', label: '关闭' },
                { value: 'subtle', label: '淡淡的' },
                { value: 'vivid', label: '明显' },
              ]}
            />
            <span className="text-[13px] text-fg3">{lyrics.length ? `${lyrics.length} 段 · ${pickLines(lyrics).length} 句` : '还没有添加，背景里是示例句子'}</span>
          </div>
        </div>
      </Stage>

      <section id="lyric-form" className="scroll-mt-24">
        <Heading title={draft.id ? '编辑这一段' : '添加歌词'} kicker="只需要几句" />
        <div className="grid gap-8 lg:grid-cols-[1fr_1fr]">
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="歌名">
                <input className="field" value={draft.title} maxLength={LYRIC_LIMITS.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} data-testid="lyric-title" />
              </Field>
              <Field label="歌手（可选）">
                <input className="field" value={draft.artist} maxLength={LYRIC_LIMITS.artist} onChange={(e) => setDraft({ ...draft, artist: e.target.value })} data-testid="lyric-artist" />
              </Field>
            </div>
            <Field label="出现在" hint="选择一副耳机后，这段歌词会优先出现在那副耳机的档案舞台上。">
              <select className="field" value={draft.deviceId} onChange={(e) => setDraft({ ...draft, deviceId: e.target.value })} data-testid="lyric-device">
                <option value="">所有页面</option>
                {devices.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="歌词" hint={`每行一句，空行会被忽略，LRC 时间标签会自动去掉。${draftLines.length ? `当前 ${draftLines.length} 句。` : ''}`}>
              <textarea
                className="field min-h-[180px] resize-y py-3 leading-relaxed"
                value={draft.text}
                maxLength={LYRIC_LIMITS.text}
                placeholder="每行一句，粘贴你最喜欢的那几句"
                onChange={(e) => setDraft({ ...draft, text: e.target.value })}
                data-testid="lyric-text"
              />
            </Field>
            <div className="flex flex-wrap gap-2">
              <Button variant="primary" icon={draft.id ? 'check' : 'plus'} onClick={save} disabled={!canSave} data-testid="lyric-save">
                {draft.id ? '保存修改' : '添加到背景'}
              </Button>
              {draft.id && <Button onClick={() => setDraft(EMPTY)}>取消</Button>}
            </div>
          </div>
          <div className="space-y-3">
            {mode === 'temporary' ? (
              <Note tone="warn">
                当前是临时模式：关闭页面后，你添加的歌词会和聆听数据一起消失。
                <button className="ml-1 font-medium text-accent" onClick={() => void setMode('archive')}>
                  开启本地档案模式
                </button>
                ，就能一直保存在这台设备上。
              </Note>
            ) : (
              <Note>歌词保存在本机浏览器（IndexedDB）中，下次打开依然在。清除全部本地数据时会一起删除。</Note>
            )}
            <Note>
              SoundArchive 不内置任何歌词，也不会联网查找。背景里出现的只有你自己粘贴的内容；导出的 .soundarchive 备份会包含它们，分享卡片、PDF 和 CSV 不会。
            </Note>
            <Note>建议每首歌只放几句最喜欢的副歌：太长的段落在背景里反而看不出重点。每行最多显示 {LYRIC_LIMITS.lineChars} 个字。</Note>
          </div>
        </div>
      </section>

      <section>
        <Heading title="你的歌词" kicker={lyrics.length ? `${lyrics.length} 段` : undefined} />
        {lyrics.length === 0 ? (
          <p className="border-t border-line pt-6 text-[15px] text-fg3">还没有添加。上面填好歌名和几句歌词，点「添加到背景」即可。</p>
        ) : (
          <ul className="divide-y divide-[var(--hairline)] border-y border-line" data-testid="lyric-list">
            {lyrics.map((s) => {
              const ls = splitLines(s.text);
              return (
                <li key={s.id} className="flex items-start gap-4 py-5">
                  <span className="mt-0.5 grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[var(--accent-soft)] text-accent">
                    <Icon name="music" size={19} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[17px] font-semibold tracking-tight">
                      {s.title}
                      {s.artist && <span className="font-normal text-fg3"> · {s.artist}</span>}
                    </div>
                    <div className="mt-1 line-clamp-2 text-[14px] leading-relaxed text-fg2">{ls.slice(0, 2).join(' / ')}</div>
                    <div className="mt-1 text-[12px] text-fg3">
                      {ls.length} 句 · {nameOf(s.deviceId)}
                    </div>
                  </div>
                  <div className="flex shrink-0 gap-1">
                    <Button size="sm" icon="edit" onClick={() => edit(s)} aria-label={`编辑 ${s.title}`}>
                      <span className="hidden sm:inline">编辑</span>
                    </Button>
                    <Button
                      size="sm"
                      icon="trash"
                      onClick={() => {
                        setLyrics((xs) => xs.filter((x) => x.id !== s.id));
                        if (draft.id === s.id) setDraft(EMPTY);
                      }}
                      aria-label={`删除 ${s.title}`}
                      data-testid="lyric-delete"
                    >
                      <span className="hidden sm:inline">删除</span>
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
