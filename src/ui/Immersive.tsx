/**
 * Immersive (full-screen) mode: hides the sidebar, top bar and tab bar, lets every stage run
 * edge to edge at full viewport height, and enters browser fullscreen where supported.
 * Shortcuts: F toggles, Esc exits. A floating capsule (auto-hiding) switches pages and exits.
 */
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { useApp } from '../store/app';
import { enterFullscreen, exitFullscreen, isFullscreen, onFullscreenChange } from '../lib/fullscreen';
import { navigate } from '../lib/router';
import { Icon } from './Icon';
import { cx } from './primitives';

// Browser-fullscreen bookkeeping. Events caused by our own enter/exit requests are ignored
// for a short window, so quickly pressing Esc then F can't race and drop out of immersive mode.
let fsActive = false;
let ownChangeAt = 0;

export async function setImmersiveMode(on: boolean) {
  useApp.getState().setImmersive(on);
  ownChangeAt = Date.now();
  if (on) await enterFullscreen();
  else await exitFullscreen();
  ownChangeAt = Date.now();
}

/** Keyboard shortcuts, <html data-immersive>, and syncing with the browser's own fullscreen exit. */
export function useImmersiveEffects() {
  const immersive = useApp((s) => s.immersive);
  const hasData = useApp((s) => !!s.dataset);
  useEffect(() => {
    document.documentElement.dataset.immersive = immersive ? 'true' : 'false';
  }, [immersive]);
  useEffect(() => {
    if (!hasData && immersive) void setImmersiveMode(false);
  }, [hasData, immersive]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (document.querySelector('[role=dialog]')) return;
      const on = useApp.getState().immersive;
      if ((e.key === 'f' || e.key === 'F') && useApp.getState().dataset) {
        e.preventDefault();
        void setImmersiveMode(!on);
      } else if (e.key === 'Escape' && on) {
        void setImmersiveMode(false);
      }
    };
    window.addEventListener('keydown', onKey);
    const off = onFullscreenChange(() => {
      const now = isFullscreen();
      // The user left browser fullscreen themselves (Esc / system gesture): leave immersive too.
      if (fsActive && !now && Date.now() - ownChangeAt > 800 && useApp.getState().immersive) {
        useApp.getState().setImmersive(false);
      }
      fsActive = now;
    });
    return () => {
      window.removeEventListener('keydown', onKey);
      off();
    };
  }, []);
}

export function FullscreenButton({ className }: { className?: string }) {
  return (
    <button
      onClick={() => void setImmersiveMode(true)}
      className={cx('inline-flex h-9 items-center gap-1.5 rounded-full bg-[var(--fill-strong)] px-3.5 text-[13px] font-medium hover:bg-[var(--fill)]', className)}
      title="全屏模式（F）"
      aria-label="进入全屏模式"
      data-testid="enter-immersive"
    >
      <Icon name="expand" size={16} />
      <span className="hidden sm:inline">全屏</span>
    </button>
  );
}

const PAGES = [
  { id: 'overview', icon: 'home', label: '总览' },
  { id: 'devices', icon: 'headphones', label: '耳机' },
  { id: 'analysis', icon: 'chart', label: '分析' },
  { id: 'replay', icon: 'replay', label: '回顾' },
  { id: 'achievements', icon: 'medal', label: '成就' },
  { id: 'share', icon: 'share', label: '分享' },
];

/** Floating, auto-hiding control capsule shown only in immersive mode. */
export function ImmersiveBar({ current }: { current: string }) {
  const immersive = useApp((s) => s.immersive);
  const [visible, setVisible] = useState(true);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (!immersive) return;
    const wake = () => {
      setVisible(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setVisible(false), 2500);
    };
    wake();
    window.addEventListener('mousemove', wake);
    window.addEventListener('touchstart', wake, { passive: true });
    window.addEventListener('keydown', wake);
    window.addEventListener('scroll', wake, { passive: true });
    return () => {
      if (timer.current) clearTimeout(timer.current);
      window.removeEventListener('mousemove', wake);
      window.removeEventListener('touchstart', wake);
      window.removeEventListener('keydown', wake);
      window.removeEventListener('scroll', wake);
    };
  }, [immersive]);
  return (
    <AnimatePresence>
      {immersive && (
        <motion.nav
          aria-label="全屏模式导航"
          data-testid="immersive-bar"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: visible ? 1 : 0, y: visible ? 0 : 12 }}
          exit={{ opacity: 0, y: 20 }}
          transition={{ duration: 0.35 }}
          onFocus={() => setVisible(true)}
          className="stage-chrome fixed left-1/2 z-50 flex -translate-x-1/2 items-center gap-1 rounded-full p-1.5"
          style={{ bottom: 'calc(18px + var(--safe-bottom))', pointerEvents: visible ? 'auto' : 'none' }}
        >
          {PAGES.map((p) => (
            <button
              key={p.id}
              onClick={() => navigate(p.id)}
              aria-current={current === p.id ? 'page' : undefined}
              title={p.label}
              className={cx('flex h-10 shrink-0 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium transition-colors', current === p.id ? 'bg-white/15 text-white' : 'text-white/60 hover:text-white')}
            >
              <Icon name={p.icon} size={18} />
              <span className={cx('whitespace-nowrap', current === p.id ? 'hidden sm:inline' : 'hidden lg:inline')}>{p.label}</span>
            </button>
          ))}
          <span className="mx-1 h-6 w-px bg-white/15" />
          <button onClick={() => void setImmersiveMode(false)} className="flex h-10 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-medium text-white/80 hover:bg-white/10 hover:text-white" data-testid="exit-immersive" title="退出全屏（Esc）">
            <Icon name="collapse" size={18} />
            <span className="hidden whitespace-nowrap sm:inline">退出全屏</span>
          </button>
        </motion.nav>
      )}
    </AnimatePresence>
  );
}
