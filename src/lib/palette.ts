/**
 * Chart color system.
 *
 * Categorical slots: validated with the dataviz validator against SoundArchive's surfaces
 * (light #f5f5f7, dark #121216): lightness band, chroma floor, adjacent CVD ΔE ≥ 10.1,
 * normal-vision ΔE ≥ 20.5 — all PASS. Light-mode contrast is < 3:1 for 4 slots, so every
 * multi-series chart ships a named legend + a table view (never color-only identity).
 *
 * Colors follow the ENTITY: a device keeps its slot forever (stored in its profile), so
 * filtering never repaints the remaining devices.
 */
export const SLOTS_LIGHT = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'];
export const SLOTS_DARK = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'];
export const SLOT_NAMES = ['蓝', '橙', '青', '黄', '粉', '绿', '紫', '红'];

/** Neutral used for "其他" / the 9th+ device. */
export const OTHER_LIGHT = '#8e8e93';
export const OTHER_DARK = '#8e8e93';

export const STATUS = {
  good: '#0aac23',
  warning: '#fbb315',
  serious: '#f18a59',
  critical: '#dc3c3d',
};

/** Resolve a profile color: "slot:N" → mode-specific step, "#hex" → as chosen by the user. */
export function resolveColor(color: string, dark: boolean): string {
  if (color.startsWith('slot:')) {
    const n = Number(color.slice(5));
    if (n >= 0 && n < 8) return (dark ? SLOTS_DARK : SLOTS_LIGHT)[n];
    return dark ? OTHER_DARK : OTHER_LIGHT;
  }
  return color;
}

export function slotToken(i: number) {
  return i < 8 ? `slot:${i}` : 'slot:other';
}

/** Single-hue sequential ramp from an accent: returns n colors from faint → full. */
export function sequentialRamp(accent: string, n: number, dark: boolean): string[] {
  const out: string[] = [];
  for (let i = 1; i <= n; i++) {
    const a = 0.18 + (0.82 * i) / n;
    out.push(withAlpha(accent, dark ? a : a));
  }
  return out;
}

export function withAlpha(hex: string, a: number): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a.toFixed(3)})`;
}

export function hexToRgb(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  const n = m ? parseInt(m[1], 16) : 0x888888;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function mix(a: string, b: string, t: number): string {
  const x = hexToRgb(a);
  const y = hexToRgb(b);
  const c = x.map((v, i) => Math.round(v + (y[i] - v) * t));
  return `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}
