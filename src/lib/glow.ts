/**
 * Spotlight colour for a headphone on the dark "stage": the colour of light that seems to
 * come off the product. AirPods Max use their shell colour (brightened); white AirPods get
 * a cool silver-blue; everything else uses the device's chart colour.
 */
import { MAX_COLORS, MODEL_BY_ID } from '../engine/catalog';
import type { DeviceProfile } from '../stats/profiles';
import { resolveColor } from './palette';

export const DEFAULT_GLOW = '#6f8fff';

export function deviceGlow(p: DeviceProfile | null | undefined): string {
  if (!p) return DEFAULT_GLOW;
  if (p.color.startsWith('#')) return p.color;
  const m = MODEL_BY_ID[p.modelId];
  if (m?.family === 'airpods-max') return MAX_COLORS.find((c) => c.id === (p.maxColor ?? 'midnight'))?.glow ?? DEFAULT_GLOW;
  if (m && m.brand === 'Apple' && p.confidence !== 'unknown') return '#9db8ff';
  if (m?.glow && p.confidence !== 'unknown') return m.glow;
  return resolveColor(p.color, true);
}
