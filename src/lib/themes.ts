/**
 * Theme system. A theme defines an accent and three glow colors for the living background,
 * each with a light and a dark variant. Appearance (light / dark / system), custom accent,
 * glass opacity and motion intensity are applied on top. Everything is applied through CSS
 * custom properties on <html> (CSSOM, allowed by the CSP).
 */
import { MAX_COLORS, MODEL_BY_ID } from '../engine/catalog';
import { mix } from './palette';
import type { LyricsLevel } from './lyrics';

export type ThemeId = 'midnight' | 'snow' | 'sakura' | 'ocean' | 'forest' | 'lavender' | 'titanium' | 'aurora' | 'adaptive';
export type Appearance = 'system' | 'light' | 'dark';
export type MotionLevel = 'full' | 'reduced' | 'off';

export interface UiPrefs {
  theme: ThemeId;
  appearance: Appearance;
  accent: string | null;
  /** 0.35 … 0.95 — card opacity. */
  glass: number;
  motion: MotionLevel;
  /** Flowing background lyrics on stages (user-supplied lines only). */
  lyricsBg: LyricsLevel;
}

export const DEFAULT_PREFS: UiPrefs = { theme: 'midnight', appearance: 'dark', accent: null, glass: 0.62, motion: 'full', lyricsBg: 'subtle' };

interface Variant {
  bg0: string;
  bg1: string;
  glow: [string, string, string];
  accent: string;
}

export interface ThemeDef {
  id: ThemeId;
  name: string;
  subtitle: string;
  /** Preferred appearance when "system" can't decide (Midnight is dark-first, Snow light-first). */
  light: Variant;
  dark: Variant;
}

export const THEMES: ThemeDef[] = [
  {
    id: 'midnight',
    name: 'Midnight',
    subtitle: '深空黑',
    light: { bg0: '#eef0f6', bg1: '#e3e6ef', glow: ['#9fb6ff', '#c9b8ff', '#9fe3ff'], accent: '#2f6fe4' },
    dark: { bg0: '#05060a', bg1: '#0b0d16', glow: ['#1d3a8a', '#3b1d6e', '#0b4d6b'], accent: '#4c8dff' },
  },
  {
    id: 'snow',
    name: 'Snow',
    subtitle: '苹果纯白',
    light: { bg0: '#fbfbfd', bg1: '#f2f2f6', glow: ['#e8ecf5', '#f3eef1', '#eaf3f3'], accent: '#0071e3' },
    dark: { bg0: '#161618', bg1: '#1d1d20', glow: ['#2a2c33', '#2c2a30', '#262b2c'], accent: '#2997ff' },
  },
  {
    id: 'sakura',
    name: 'Sakura',
    subtitle: '樱花粉',
    light: { bg0: '#fff5f7', bg1: '#fde8ee', glow: ['#ffc2d4', '#ffd9e3', '#f6c9ff'], accent: '#e0457b' },
    dark: { bg0: '#16090e', bg1: '#211017', glow: ['#6b1f3c', '#4a1838', '#5d2a4a'], accent: '#ff6f9d' },
  },
  {
    id: 'ocean',
    name: 'Ocean',
    subtitle: '深海蓝',
    light: { bg0: '#eef6fb', bg1: '#ddeef7', glow: ['#9fd4f2', '#a9c6ff', '#9ff0e6'], accent: '#0a7bc2' },
    dark: { bg0: '#020a14', bg1: '#06162a', glow: ['#073b6b', '#0a2a5c', '#04545c'], accent: '#3fb2ff' },
  },
  {
    id: 'forest',
    name: 'Forest',
    subtitle: '森林绿',
    light: { bg0: '#f2f7f1', bg1: '#e3efe1', glow: ['#b9dfb0', '#d6e8b4', '#a9dccb'], accent: '#2e8b4e' },
    dark: { bg0: '#050c07', bg1: '#0a170e', glow: ['#14492a', '#2a4512', '#0d4a3e'], accent: '#4cc97a' },
  },
  {
    id: 'lavender',
    name: 'Lavender',
    subtitle: '淡紫色',
    light: { bg0: '#f7f4fd', bg1: '#ece6fa', glow: ['#d3c2ff', '#e7c8f5', '#c5d2ff'], accent: '#7a52d6' },
    dark: { bg0: '#0c0814', bg1: '#150f22', glow: ['#3b2470', '#53235f', '#2a2f6e'], accent: '#a68bff' },
  },
  {
    id: 'titanium',
    name: 'Titanium',
    subtitle: '钛金属灰',
    light: { bg0: '#f1f0ee', bg1: '#e4e2de', glow: ['#cfccc6', '#dcd7cf', '#c8ccd0'], accent: '#6e6a64' },
    dark: { bg0: '#0f0f10', bg1: '#19191b', glow: ['#3a3936', '#45423d', '#33373b'], accent: '#c9c2b6' },
  },
  {
    id: 'aurora',
    name: 'Aurora',
    subtitle: '极光渐变',
    light: { bg0: '#f1f7f7', bg1: '#e6eef8', glow: ['#8ff0c8', '#b7a6ff', '#7fd3ff'], accent: '#14a37f' },
    dark: { bg0: '#02060b', bg1: '#060d18', glow: ['#0f6b55', '#4b2a96', '#0b5a8a'], accent: '#3fe0b0' },
  },
  {
    id: 'adaptive',
    name: 'Adaptive',
    subtitle: '随耳机变化',
    light: { bg0: '#f4f4f6', bg1: '#e9e9ee', glow: ['#d0d4dc', '#dcd4d8', '#d2dcdc'], accent: '#0071e3' },
    dark: { bg0: '#0a0a0c', bg1: '#121216', glow: ['#2a2d36', '#36303a', '#2a3536'], accent: '#2997ff' },
  },
];

export const THEME_BY_ID = Object.fromEntries(THEMES.map((t) => [t.id, t])) as Record<ThemeId, ThemeDef>;

/** Adaptive: build a variant from the main headphone's colour (or the Max shell colour). */
export function adaptiveVariant(base: Variant, deviceColor: string | null, modelId: string | null, maxColor: string | null, dark: boolean): Variant {
  let c = deviceColor;
  if (modelId && MODEL_BY_ID[modelId]?.family === 'airpods-max' && maxColor) {
    c = MAX_COLORS.find((m) => m.id === maxColor)?.shell ?? c;
  }
  if (!c || !/^#[0-9a-f]{6}$/i.test(c)) return base;
  return {
    bg0: dark ? mix('#050507', c, 0.06) : mix('#fbfbfd', c, 0.06),
    bg1: dark ? mix('#0c0c10', c, 0.12) : mix('#f2f2f6', c, 0.14),
    glow: dark ? [mix('#000000', c, 0.55), mix('#1a1030', c, 0.4), mix('#00202a', c, 0.45)] : [mix('#ffffff', c, 0.55), mix('#f5e9ff', c, 0.35), mix('#e9fbff', c, 0.4)],
    accent: dark ? mix(c, '#ffffff', 0.15) : mix(c, '#000000', 0.12),
  };
}

export interface AppliedTheme {
  dark: boolean;
  accent: string;
  bg0: string;
}

export function applyTheme(prefs: UiPrefs, systemDark: boolean, adaptive: { color: string | null; modelId: string | null; maxColor: string | null }): AppliedTheme {
  const dark = prefs.appearance === 'system' ? systemDark : prefs.appearance === 'dark';
  const def = THEME_BY_ID[prefs.theme] ?? THEMES[0];
  let v = dark ? def.dark : def.light;
  if (prefs.theme === 'adaptive') v = adaptiveVariant(v, adaptive.color, adaptive.modelId, adaptive.maxColor, dark);
  const accent = prefs.accent ?? v.accent;
  const r = document.documentElement;
  const set = (k: string, val: string) => r.style.setProperty(k, val);
  const glass = Math.max(0.3, Math.min(0.97, prefs.glass));
  set('--bg-0', v.bg0);
  set('--bg-1', v.bg1);
  set('--glow-1', v.glow[0]);
  set('--glow-2', v.glow[1]);
  set('--glow-3', v.glow[2]);
  set('--accent', accent);
  set('--accent-soft', `color-mix(in srgb, ${accent} 16%, transparent)`);
  set('--text-1', dark ? '#f5f5f7' : '#1d1d1f');
  set('--text-2', dark ? 'rgba(235,235,245,0.68)' : 'rgba(29,29,31,0.66)');
  set('--text-3', dark ? 'rgba(235,235,245,0.42)' : 'rgba(29,29,31,0.44)');
  set('--card', dark ? `rgba(28,28,32,${glass})` : `rgba(255,255,255,${glass})`);
  set('--card-strong', dark ? `rgba(36,36,42,${Math.min(0.98, glass + 0.18)})` : `rgba(255,255,255,${Math.min(0.98, glass + 0.2)})`);
  set('--card-border', dark ? 'rgba(255,255,255,0.09)' : 'rgba(0,0,0,0.06)');
  set('--hairline', dark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.07)');
  set('--fill', dark ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.045)');
  set('--fill-strong', dark ? 'rgba(255,255,255,0.13)' : 'rgba(0,0,0,0.08)');
  set('--surface', dark ? '#121216' : '#f5f5f7');
  set('--shadow', dark ? '0 1px 0 rgba(255,255,255,0.04) inset, 0 20px 50px -20px rgba(0,0,0,0.6)' : '0 1px 0 rgba(255,255,255,0.7) inset, 0 20px 50px -24px rgba(0,0,0,0.18)');
  r.dataset.scheme = dark ? 'dark' : 'light';
  r.dataset.motion = prefs.motion;
  r.style.colorScheme = dark ? 'dark' : 'light';
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', v.bg0);
  return { dark, accent, bg0: v.bg0 };
}
