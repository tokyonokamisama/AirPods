import { create } from 'zustand';
import type { Dataset } from '../engine/dedupe';
import { mergeDatasets } from '../engine/dedupe';
import type { ImportErrorCode, ImportProgress, ParsedImport } from '../engine/types';
import { ImportError } from '../engine/types';
import { todayLocalDay } from '../engine/dates';
import { reconcileProfiles, type DeviceProfile } from '../stats/profiles';
import { DEFAULT_PREFS, type UiPrefs } from '../lib/themes';
import { startDemoImport, startFileImport, type ImportHandle } from '../lib/importClient';
import { LS_KEYS, idbDeleteDatabase, idbDel, idbGet, idbSet, lsClear, lsGet, lsSet, requestPersistence } from '../persist/db';
import { decodeBackup, isEncryptedBackup, payloadToDataset } from '../persist/backup';
import { mergeSnippets, sanitizeSnippets, type LyricSnippet } from '../lib/lyrics';

export type RangeKind = 'all' | '365' | '180' | '90' | '30' | '7' | 'custom' | 'year' | 'month';
export interface RangeSpec {
  kind: RangeKind;
  from?: number;
  to?: number;
  year?: number;
  month?: number;
}

export type StorageMode = 'temporary' | 'archive';

export interface ImportUi {
  status: 'idle' | 'running' | 'review' | 'error' | 'password';
  progress: ImportProgress | null;
  error: ImportErrorCode | null;
  fileName: string;
  fileSize: number;
  startedAt: number;
  usingWorker: boolean;
  pending: { dataset: Dataset; profiles?: DeviceProfile[]; prefs?: UiPrefs; lyrics?: LyricSnippet[]; report: ParsedImport['report'] | null } | null;
  backupFile: File | null;
}

const IDLE: ImportUi = { status: 'idle', progress: null, error: null, fileName: '', fileSize: 0, startedAt: 0, usingWorker: true, pending: null, backupFile: null };

export interface Toast {
  id: number;
  text: string;
  tone: 'info' | 'good' | 'warn';
}

interface AppState {
  booted: boolean;
  dataset: Dataset | null;
  profiles: DeviceProfile[];
  /** User-pasted lyric lines for the flowing stage background. Stays on this device. */
  lyrics: LyricSnippet[];
  mode: StorageMode;
  prefs: UiPrefs;
  range: RangeSpec;
  importUi: ImportUi;
  toast: Toast | null;
  lastSavedAt: number | null;
  saveError: string | null;
  /** Bumped on every data change, used by memo hooks. */
  version: number;
  /** Immersive (full-screen) presentation: app chrome hidden. Session only. */
  immersive: boolean;
  setImmersive: (v: boolean) => void;

  boot: () => Promise<void>;
  setPrefs: (p: Partial<UiPrefs>) => void;
  setRange: (r: RangeSpec) => void;
  importFile: (file: File) => Promise<void>;
  importDemo: () => Promise<void>;
  cancelImport: () => void;
  resolvePending: (how: 'replace' | 'merge' | 'discard') => void;
  dismissImport: () => void;
  submitBackupPassword: (password: string) => Promise<void>;
  setProfiles: (fn: (p: DeviceProfile[]) => DeviceProfile[]) => void;
  setLyrics: (fn: (l: LyricSnippet[]) => LyricSnippet[]) => void;
  setMode: (m: StorageMode) => Promise<void>;
  saveNow: () => Promise<void>;
  clearAll: (opts?: { offlineCache?: boolean }) => Promise<void>;
  showToast: (text: string, tone?: Toast['tone']) => void;
}

let handle: ImportHandle | null = null;
let toastSeq = 0;

function loadPrefs(): UiPrefs {
  try {
    const raw = lsGet(LS_KEYS.prefs);
    if (raw) return { ...DEFAULT_PREFS, ...JSON.parse(raw) };
  } catch {
    /* ignore */
  }
  return DEFAULT_PREFS;
}

export const useApp = create<AppState>((set, get) => ({
  booted: false,
  dataset: null,
  profiles: [],
  lyrics: [],
  mode: lsGet(LS_KEYS.mode) === 'archive' ? 'archive' : 'temporary',
  prefs: loadPrefs(),
  range: { kind: 'all' },
  importUi: IDLE,
  toast: null,
  lastSavedAt: null,
  saveError: null,
  version: 0,
  immersive: false,
  setImmersive(v) {
    set({ immersive: v });
  },

  async boot() {
    if (get().mode === 'archive') {
      try {
        const saved = await idbGet<{ dataset: Dataset; profiles: DeviceProfile[]; savedAt: number }>('archive');
        if (saved?.dataset) {
          set({ dataset: saved.dataset, profiles: reconcileProfiles(saved.dataset.devices, saved.profiles ?? []), lastSavedAt: saved.savedAt, version: get().version + 1 });
        }
      } catch {
        set({ saveError: '无法读取本地档案（浏览器可能禁用了存储）' });
      }
      try {
        set({ lyrics: sanitizeSnippets(await idbGet<unknown>('lyrics')) });
      } catch {
        /* lyrics are optional */
      }
    }
    set({ booted: true });
  },

  setPrefs(p) {
    const prefs = { ...get().prefs, ...p };
    set({ prefs });
    lsSet(LS_KEYS.prefs, JSON.stringify(prefs));
  },

  setRange(r) {
    set({ range: r });
  },

  async importFile(file) {
    get().cancelImport();
    const base = { ...IDLE, fileName: file.name, fileSize: file.size, startedAt: Date.now() };
    // Backups are handled on the main thread (they may need a password, and are small).
    const head = new Uint8Array(await file.slice(0, 256).arrayBuffer());
    const looksBackup = /\.(soundarchive|json)$/i.test(file.name) || (head[0] === 0x1f && head[1] === 0x8b) || new TextDecoder().decode(head).includes('"soundarchive"');
    if (looksBackup) {
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (isEncryptedBackup(bytes)) {
        set({ importUi: { ...base, status: 'password', backupFile: file } });
        return;
      }
      await restoreBackupBytes(bytes, base, undefined);
      return;
    }
    set({ importUi: { ...base, status: 'running' } });
    handle = startFileImport(file, (progress) => {
      if (get().importUi.status === 'running') set({ importUi: { ...get().importUi, progress } });
    });
    set({ importUi: { ...get().importUi, usingWorker: handle.usingWorker } });
    await finishImport(handle, false);
  },

  async importDemo() {
    get().cancelImport();
    set({ importUi: { ...IDLE, status: 'running', fileName: 'SoundArchive 演示数据（合成）', startedAt: Date.now() } });
    handle = startDemoImport(todayLocalDay(), (progress) => {
      if (get().importUi.status === 'running') set({ importUi: { ...get().importUi, progress } });
    });
    await finishImport(handle, true);
  },

  cancelImport() {
    if (handle) {
      handle.cancel();
      handle = null;
    }
    if (get().importUi.status === 'running') set({ importUi: { ...get().importUi, status: 'error', error: 'CANCELLED' } });
  },

  resolvePending(how) {
    const ui = get().importUi;
    const pend = ui.pending;
    if (!pend) return set({ importUi: IDLE });
    if (how === 'discard') {
      set({ importUi: IDLE });
      return;
    }
    const cur = get().dataset;
    let dataset = pend.dataset;
    let message = '已导入';
    if (how === 'merge' && cur) {
      const m = mergeDatasets(cur, pend.dataset);
      dataset = m.dataset;
      message = `已合并：新增 ${m.addedRecords.toLocaleString()} 条记录，跳过 ${m.duplicates.toLocaleString()} 条重复记录`;
    }
    const baseProfiles = pend.profiles ?? (how === 'merge' ? get().profiles : []);
    const profiles = reconcileProfiles(dataset.devices, how === 'merge' ? [...get().profiles, ...(pend.profiles ?? [])] : baseProfiles);
    set({ dataset, profiles, importUi: IDLE, range: { kind: 'all' }, version: get().version + 1 });
    if (pend.prefs) get().setPrefs(pend.prefs);
    if (pend.lyrics?.length) set({ lyrics: mergeSnippets(get().lyrics, pend.lyrics) });
    get().showToast(message, 'good');
    void autoSave();
  },

  dismissImport() {
    set({ importUi: IDLE });
  },

  async submitBackupPassword(password) {
    const ui = get().importUi;
    if (!ui.backupFile) return;
    const bytes = new Uint8Array(await ui.backupFile.arrayBuffer());
    await restoreBackupBytes(bytes, ui, password);
  },

  setProfiles(fn) {
    set({ profiles: fn(get().profiles), version: get().version + 1 });
    void autoSave();
  },

  setLyrics(fn) {
    set({ lyrics: fn(get().lyrics) });
    void autoSave();
  },

  async setMode(m) {
    set({ mode: m });
    lsSet(LS_KEYS.mode, m);
    if (m === 'archive') {
      await requestPersistence();
      await get().saveNow();
      get().showToast('本地档案模式已开启：耳机分析结果保存在本机浏览器中', 'good');
    } else {
      await idbDel('archive').catch(() => {});
      await idbDel('lyrics').catch(() => {});
      set({ lastSavedAt: null });
      get().showToast('已切换到临时模式，本地档案已删除', 'info');
    }
  },

  async saveNow() {
    const { dataset, profiles, lyrics, mode } = get();
    if (mode !== 'archive') return;
    try {
      if (lyrics.length) await idbSet('lyrics', lyrics);
      else await idbDel('lyrics');
      if (!dataset) await idbDel('archive');
      else {
        const savedAt = Date.now();
        await idbSet('archive', { dataset, profiles, savedAt });
        set({ lastSavedAt: savedAt, saveError: null });
      }
    } catch (e) {
      set({ saveError: e instanceof Error && e.name === 'QuotaExceededError' ? '本地存储空间不足' : '保存到本地档案失败' });
    }
  },

  async clearAll(opts) {
    get().cancelImport();
    await idbDeleteDatabase();
    lsClear();
    if (opts?.offlineCache) {
      try {
        const regs = (await navigator.serviceWorker?.getRegistrations?.()) ?? [];
        await Promise.all(regs.map((r) => r.unregister()));
        const keys = (await caches?.keys?.()) ?? [];
        await Promise.all(keys.map((k) => caches.delete(k)));
      } catch {
        /* ignore */
      }
    }
    set({ dataset: null, profiles: [], lyrics: [], mode: 'temporary', prefs: DEFAULT_PREFS, range: { kind: 'all' }, importUi: IDLE, lastSavedAt: null, saveError: null, version: get().version + 1 });
    get().showToast('全部本地数据已清除', 'good');
  },

  showToast(text, tone = 'info') {
    const id = ++toastSeq;
    set({ toast: { id, text, tone } });
    setTimeout(() => {
      if (get().toast?.id === id) set({ toast: null });
    }, 4200);
  },
}));

let saveTimer: ReturnType<typeof setTimeout> | null = null;
function autoSave() {
  if (useApp.getState().mode !== 'archive') return;
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => void useApp.getState().saveNow(), 600);
}

async function finishImport(h: ImportHandle, isDemo: boolean) {
  const st = useApp.getState;
  try {
    const r = await h.promise;
    if (handle !== h) return; // superseded / cancelled
    handle = null;
    const dataset: Dataset = { table: r.table, devices: r.devices, sources: r.sources, events: r.events, imports: [r.report], isDemo };
    useApp.setState({ importUi: { ...st().importUi, status: 'review', progress: st().importUi.progress && { ...st().importUi.progress!, stage: 'done', fraction: 1 }, pending: { dataset, report: r.report } } });
    // Fresh start: apply directly. Existing data: the import sheet asks replace / merge.
    if (!st().dataset) st().resolvePending('replace');
  } catch (e) {
    if (handle !== h && !(e instanceof ImportError && e.code === 'CANCELLED')) return;
    handle = null;
    const code = e instanceof ImportError ? e.code : 'UNKNOWN';
    useApp.setState({ importUi: { ...st().importUi, status: 'error', error: code } });
  }
}

async function restoreBackupBytes(bytes: Uint8Array, base: ImportUi, password: string | undefined) {
  try {
    const payload = await decodeBackup(bytes, password);
    const { dataset, profiles, prefs, lyrics } = payloadToDataset(payload);
    const report = dataset.imports[dataset.imports.length - 1] ?? null;
    useApp.setState({ importUi: { ...base, status: 'review', pending: { dataset, profiles, prefs, lyrics, report } } });
    if (!useApp.getState().dataset) useApp.getState().resolvePending('replace');
  } catch (e) {
    const code = e instanceof ImportError ? e.code : 'BACKUP_INVALID';
    const needsPw = code === 'BACKUP_PASSWORD';
    useApp.setState({ importUi: { ...base, status: needsPw ? 'password' : 'error', error: needsPw && password === undefined ? null : code } });
  }
}
