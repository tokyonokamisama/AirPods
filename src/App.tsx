import { lazy, Suspense, useEffect, useMemo, useState, type ReactNode } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { useApp } from './store/app';
import { useModel } from './store/model';
import { applyTheme } from './lib/themes';
import { navigate, useRoute } from './lib/router';
import { Icon } from './ui/Icon';
import { cx } from './ui/primitives';
import { ImportSheet } from './pages/ImportSheet';
import { Landing } from './pages/Landing';
import { RangePicker } from './ui/RangePicker';
import { FullscreenButton, ImmersiveBar, useImmersiveEffects } from './ui/Immersive';
import { applyUpdate, useUpdateReady } from './lib/swUpdate';
import { PageLyrics } from './ui/LyricDrift';

const Overview = lazy(() => import('./pages/Overview').then((m) => ({ default: m.Overview })));
const Devices = lazy(() => import('./pages/Devices'));
const Analysis = lazy(() => import('./pages/Analysis'));
const Replay = lazy(() => import('./pages/Replay'));
const Achievements = lazy(() => import('./pages/Achievements'));
const ShareStudio = lazy(() => import('./pages/ShareStudio'));
const PrivacyCenter = lazy(() => import('./pages/PrivacyCenter'));
const Settings = lazy(() => import('./pages/Settings'));
const Guide = lazy(() => import('./pages/Guide'));
const More = lazy(() => import('./pages/More'));
const Lyrics = lazy(() => import('./pages/Lyrics'));

export const NAV = [
  { id: 'overview', label: '总览', icon: 'home' },
  { id: 'devices', label: '耳机档案', short: '耳机', icon: 'headphones' },
  { id: 'analysis', label: '聆听分析', short: '分析', icon: 'chart' },
  { id: 'replay', label: 'Replay 年度回顾', short: '回顾', icon: 'replay' },
  { id: 'achievements', label: '聆听成就', icon: 'medal' },
  { id: 'share', label: '分享与导出', icon: 'share' },
  { id: 'lyrics', label: '流动歌词', icon: 'music' },
  { id: 'privacy', label: '数据与隐私中心', icon: 'shield' },
  { id: 'settings', label: '设置', icon: 'gear' },
] as const;

const MOBILE_TABS = ['overview', 'devices', 'analysis', 'replay', 'more'];

function useSystemDark() {
  const [dark, setDark] = useState(() => window.matchMedia('(prefers-color-scheme: dark)').matches);
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const on = () => setDark(mq.matches);
    mq.addEventListener?.('change', on);
    return () => mq.removeEventListener?.('change', on);
  }, []);
  return dark;
}

function Background() {
  return (
    <div className="sa-bg" aria-hidden="true">
      <div className="blob b1" />
      <div className="blob b2" />
      <div className="blob b3" />
      <div className="grain" />
    </div>
  );
}

function UpdateBanner() {
  const ready = useUpdateReady();
  return (
    <AnimatePresence>
      {ready && (
        <motion.div
          initial={{ opacity: 0, y: -16 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -16 }}
          className="glass-strong fixed left-1/2 z-[70] flex -translate-x-1/2 items-center gap-3 whitespace-nowrap rounded-full py-2 pl-5 pr-2 text-[14px]"
          style={{ top: 'calc(12px + var(--safe-top))' }}
          role="status"
          data-testid="update-banner"
        >
          <Icon name="sparkle" size={16} className="text-accent" />
          新版本已就绪
          <button onClick={applyUpdate} className="rounded-full bg-accent px-4 py-1.5 text-[13px] font-semibold text-white">
            更新
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function ToastView() {
  const toast = useApp((s) => s.toast);
  return (
    <div className="pointer-events-none fixed inset-x-0 z-[60] flex justify-center px-4" style={{ bottom: 'calc(96px + var(--safe-bottom))' }} aria-live="polite">
      <AnimatePresence>
        {toast && (
          <motion.div key={toast.id} initial={{ opacity: 0, y: 16, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 10 }} className="glass-strong pointer-events-auto flex max-w-md items-center gap-2.5 rounded-full px-5 py-3 text-[14px]">
            <span className={toast.tone === 'good' ? 'text-[#34c759]' : toast.tone === 'warn' ? 'text-[#ff9f0a]' : 'text-accent'}>
              <Icon name={toast.tone === 'warn' ? 'warn' : 'check'} size={16} />
            </span>
            {toast.text}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function Sidebar({ current }: { current: string }) {
  const isDemo = useApp((s) => s.dataset?.isDemo);
  const mode = useApp((s) => s.mode);
  return (
    <aside className="sticky top-0 hidden h-dvh w-[248px] shrink-0 flex-col gap-1 px-4 pb-6 pt-8 lg:flex" style={{ paddingLeft: 'calc(16px + var(--safe-left))' }}>
      <button onClick={() => navigate('overview')} className="mb-6 flex items-center gap-3 px-3 text-left">
        <img src="./icons/icon.svg" alt="" className="h-9 w-9 rounded-[10px]" />
        <div>
          <div className="text-[17px] font-semibold tracking-tight">SoundArchive</div>
          <div className="text-[12px] text-fg3">声迹 · 私人聆听档案</div>
        </div>
      </button>
      <nav className="flex flex-col gap-0.5" aria-label="主导航">
        {NAV.map((n) => (
          <button
            key={n.id}
            onClick={() => navigate(n.id)}
            aria-current={current === n.id ? 'page' : undefined}
            className={cx('flex h-10 items-center gap-3 rounded-xl px-3 text-[15px] transition-colors', current === n.id ? 'bg-[var(--fill-strong)] font-medium text-fg' : 'text-fg2 hover:bg-[var(--fill)] hover:text-fg')}
          >
            <span className={current === n.id ? 'text-accent' : ''}>
              <Icon name={n.icon} size={19} />
            </span>
            {n.label}
          </button>
        ))}
      </nav>
      <div className="mt-auto space-y-2 px-3 text-[12px] text-fg3">
        {isDemo && <div className="rounded-xl bg-[rgba(251,179,21,0.14)] px-3 py-2 text-[#b07800] dark:text-[#fbb315]">正在查看合成演示数据</div>}
        <div className="flex items-center gap-2">
          <Icon name="lock" size={14} />
          {mode === 'archive' ? '本地档案模式' : '临时模式 · 关闭即清空'}
        </div>
        <div className="flex items-center gap-2">
          <Icon name="wifiOff" size={14} />
          数据不离开本设备
        </div>
      </div>
    </aside>
  );
}

function TabBar({ current }: { current: string }) {
  const tabs = MOBILE_TABS.map((id) => (id === 'more' ? { id: 'more', label: '更多', icon: 'menu' } : NAV.find((n) => n.id === id)!));
  const moreIds = ['achievements', 'share', 'lyrics', 'privacy', 'settings', 'more', 'guide'];
  return (
    <nav className="glass-strong fixed inset-x-0 bottom-0 z-40 flex border-t border-line lg:hidden" style={{ paddingBottom: 'var(--safe-bottom)', paddingLeft: 'var(--safe-left)', paddingRight: 'var(--safe-right)' }} aria-label="主导航">
      {tabs.map((t) => {
        const active = t.id === current || (t.id === 'more' && moreIds.includes(current));
        return (
          <button key={t.id} onClick={() => navigate(t.id)} aria-current={active ? 'page' : undefined} className={cx('flex h-[54px] flex-1 flex-col items-center justify-center gap-0.5 text-[10.5px] font-medium', active ? 'text-accent' : 'text-fg3')}>
            <Icon name={t.icon} size={23} strokeWidth={active ? 1.9 : 1.6} />
            {'short' in t && t.short ? t.short : t.label}
          </button>
        );
      })}
    </nav>
  );
}

function TopBar({ title, showRange }: { title: string; showRange: boolean }) {
  const importFile = useApp((s) => s.importFile);
  const hasData = useApp((s) => !!s.dataset);
  return (
    <header className="sticky top-0 z-30 -mx-4 mb-6 px-4 pb-3 sm:-mx-6 sm:px-6" style={{ paddingTop: 'calc(12px + var(--safe-top))' }}>
      <div className="absolute inset-0 -z-10 border-b border-line bg-[color-mix(in_srgb,var(--bg-0)_72%,transparent)] backdrop-blur-2xl backdrop-saturate-150" />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[28px] font-bold tracking-tight sm:text-[34px]">{title}</h1>
        <div className="flex items-center gap-2">
          {hasData && <FullscreenButton />}
          <label className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full bg-[var(--fill-strong)] px-3.5 text-[13px] font-medium hover:bg-[var(--fill)]">
            <Icon name="upload" size={16} />
            <span className="hidden sm:inline">导入</span>
            <input
              type="file"
              className="sr-only"
              accept=".zip,.xml,.csv,.soundarchive,.json,application/zip,text/xml,application/xml,text/csv,application/json"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f) void importFile(f);
              }}
              aria-label="导入健康数据文件"
            />
          </label>
        </div>
      </div>
      {showRange && <RangePicker className="mt-3" />}
    </header>
  );
}

function Loading() {
  return (
    <div className="space-y-4">
      <div className="shimmer h-48 rounded-[28px]" />
      <div className="shimmer h-72 rounded-[28px]" />
    </div>
  );
}

export function App() {
  const prefs = useApp((s) => s.prefs);
  const booted = useApp((s) => s.booted);
  const boot = useApp((s) => s.boot);
  const dataset = useApp((s) => s.dataset);
  const profiles = useApp((s) => s.profiles);
  const model = useModel();
  const systemDark = useSystemDark();
  const { parts } = useRoute();
  const immersive = useApp((s) => s.immersive);
  useImmersiveEffects();

  useEffect(() => {
    void boot();
  }, [boot]);

  // Adaptive theme follows the most-listened headphone.
  const adaptive = useMemo(() => {
    if (!model || !profiles.length) return { color: null, modelId: null, maxColor: null };
    let best = -1;
    let bestV = -1;
    for (const i of model.activeProfiles) {
      const v = model.cube.records[i];
      if (v > bestV) {
        bestV = v;
        best = i;
      }
    }
    const p = profiles[best];
    if (!p) return { color: null, modelId: null, maxColor: null };
    const c = p.color.startsWith('#') ? p.color : null;
    return { color: c ?? (p.maxColor ? null : '#8e8e93'), modelId: p.modelId, maxColor: p.maxColor ?? null };
  }, [model, profiles]);

  useEffect(() => {
    applyTheme(prefs, systemDark, adaptive);
  }, [prefs, systemDark, adaptive]);

  const page = parts[0] ?? 'overview';
  const hasData = !!dataset;
  // Start every page (and the first view after an import) at the top — e.g. after scrolling
  // down the landing page, or when navigating with the browser's back button.
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, [page, hasData]);
  const reducedMotion = prefs.motion === 'off' ? 'always' : prefs.motion === 'reduced' ? 'always' : 'user';

  let content: ReactNode;
  if (!booted) content = null;
  else if (!dataset && page !== 'guide' && page !== 'privacy' && page !== 'settings') content = <Landing />;
  else if (page === 'replay' && dataset) {
    content = (
      <Suspense fallback={null}>
        <Replay year={parts[1] ? Number(parts[1]) : undefined} />
      </Suspense>
    );
  } else {
    const title = page === 'more' ? '更多' : page === 'guide' ? '使用指南' : NAV.find((n) => n.id === page)?.label ?? '总览';
    const showRange = !!dataset && ['overview', 'devices', 'analysis'].includes(page);
    content = (
      <div className="relative z-10 flex">
        {dataset && !immersive && <Sidebar current={page} />}
        <main className="min-w-0 flex-1 px-4 sm:px-6 lg:px-10" style={{ paddingBottom: immersive ? 'calc(96px + var(--safe-bottom))' : 'calc(110px + var(--safe-bottom))', paddingLeft: 'max(16px, var(--safe-left))', paddingRight: 'max(16px, var(--safe-right))' }}>
          <div className={immersive ? 'mx-auto max-w-[1400px]' : 'mx-auto max-w-[1180px]'}>
            {!immersive && <TopBar title={title} showRange={showRange} />}
            {immersive && <div style={{ height: 'var(--safe-top)' }} />}
            {!dataset && (
              <button onClick={() => navigate('')} className="mb-4 inline-flex items-center gap-1 text-[14px] text-accent">
                <Icon name="chevronLeft" size={16} /> 返回首页
              </button>
            )}
            <Suspense fallback={<Loading />}>
              <AnimatePresence mode="wait">
                <motion.div key={page} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}>
                  {page === 'overview' && <Overview />}
                  {page === 'devices' && <Devices deviceId={parts[1]} />}
                  {page === 'analysis' && <Analysis tab={parts[1]} />}
                  {page === 'achievements' && <Achievements />}
                  {page === 'share' && <ShareStudio />}
                  {page === 'privacy' && <PrivacyCenter />}
                  {page === 'settings' && <Settings />}
                  {page === 'guide' && <Guide />}
                  {page === 'more' && <More />}
                  {page === 'lyrics' && <Lyrics />}
                </motion.div>
              </AnimatePresence>
            </Suspense>
          </div>
        </main>
        {dataset && !immersive && <TabBar current={page} />}
        {dataset && <ImmersiveBar current={page} />}
      </div>
    );
  }

  return (
    <MotionConfig reducedMotion={reducedMotion}>
      <Background />
      <PageLyrics sidebar={!!dataset && !immersive && page !== 'replay'} />
      {content}
      <ImportSheet />
      <ToastView />
      <UpdateBanner />
    </MotionConfig>
  );
}
