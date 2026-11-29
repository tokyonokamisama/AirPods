/**
 * Device profiles = the user-facing "headphones".
 *
 * A profile groups one or more RawDevice keys. By default every raw device gets its own
 * profile. Users can rename, recolour, merge (several raw devices → one profile), split
 * (back to one profile per raw device), override the model, or exclude a profile from
 * totals. Splitting finer than raw devices is impossible: if the export cannot tell two
 * identical headphones apart, neither can we — and the UI says so.
 */
import { MODEL_BY_ID, honestModelName, identifyDevice, type Confidence } from '../engine/catalog';
import type { RawDevice } from '../engine/types';

export interface PurchaseInfo {
  date?: string;
  price?: number;
  currency?: string;
  channel?: string;
  color?: string;
  warrantyUntil?: string;
  note?: string;
  inUse?: boolean;
  /** Date the user stopped using it (if not in use). */
  retiredDate?: string;
}

export interface DeviceProfile {
  id: string;
  rawKeys: string[];
  name: string;
  customName: boolean;
  modelId: string;
  autoModelId: string;
  confidence: Confidence;
  evidence: string[];
  color: string;
  maxColor?: string;
  /** User-supplied image as a data: URL (stays local). */
  image?: string;
  purchase?: PurchaseInfo;
  excluded?: boolean;
  /** Profiles the user said are NOT the same headphone (suppresses merge suggestions). */
  notDuplicateOf?: string[];
  /** User confirmed this rarely used device is theirs (suppresses the low-use suggestion). */
  keepLowUse?: boolean;
}

/** Fixed-order categorical slots (see lib/palette.ts). The 9th+ device gets the neutral "other". */
export const PROFILE_COLORS = ['slot:0', 'slot:1', 'slot:2', 'slot:3', 'slot:4', 'slot:5', 'slot:6', 'slot:7'];
const colorFor = (i: number) => (i < PROFILE_COLORS.length ? PROFILE_COLORS[i] : 'slot:other');

function defaultName(d: RawDevice, modelId: string, conf: Confidence): string {
  if (d.missing) return d.viaSource ? '未知设备（无设备字段）' : '未知设备';
  if (d.name) return d.name.slice(0, 60);
  if (d.hardware) return d.hardware.slice(0, 60);
  return honestModelName(modelId, conf);
}

export function profileIdFor(rawKey: string) {
  return `p:${rawKey}`;
}

/**
 * Reconciles profiles with the dataset's raw devices: keeps existing profiles (and their user
 * edits), drops raw keys that no longer exist, creates profiles for new raw devices.
 */
export function reconcileProfiles(devices: RawDevice[], existing: DeviceProfile[]): DeviceProfile[] {
  const byKey = new Map(devices.map((d) => [d.key, d]));
  const assigned = new Set<string>();
  const out: DeviceProfile[] = [];
  for (const p of existing) {
    const keys = p.rawKeys.filter((k) => byKey.has(k) && !assigned.has(k));
    if (!keys.length) continue;
    keys.forEach((k) => assigned.add(k));
    out.push({ ...p, rawKeys: keys });
  }
  for (const d of devices) {
    if (assigned.has(d.key)) continue;
    const ident = identifyDevice(d);
    const color = colorFor(out.length);
    out.push({
      id: profileIdFor(d.key),
      rawKeys: [d.key],
      name: defaultName(d, ident.modelId, ident.confidence),
      customName: false,
      modelId: ident.modelId,
      autoModelId: ident.modelId,
      confidence: ident.confidence,
      evidence: ident.evidence,
      color,
      maxColor: MODEL_BY_ID[ident.modelId]?.family === 'airpods-max' ? 'midnight' : undefined,
    });
    assigned.add(d.key);
  }
  disambiguateNames(out);
  return out;
}

/** Two "AirPods Pro" → "AirPods Pro", "AirPods Pro（2）" (only for names the user didn't set). */
function disambiguateNames(ps: DeviceProfile[]) {
  const seen = new Map<string, number>();
  for (const p of ps) {
    if (p.customName) continue;
    const base = p.name.replace(/（\d+）$/, '');
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    p.name = n === 1 ? base : `${base}（${n}）`;
  }
}

export function mergeProfiles(ps: DeviceProfile[], targetId: string, sourceIds: string[]): DeviceProfile[] {
  const target = ps.find((p) => p.id === targetId);
  if (!target) return ps;
  const sources = ps.filter((p) => sourceIds.includes(p.id) && p.id !== targetId);
  const merged: DeviceProfile = {
    ...target,
    rawKeys: [...target.rawKeys, ...sources.flatMap((s) => s.rawKeys)],
    evidence: [...target.evidence, `已由用户合并 ${sources.length} 个设备档案`],
  };
  return ps.filter((p) => !sourceIds.includes(p.id) || p.id === targetId).map((p) => (p.id === targetId ? merged : p));
}

export function splitProfile(ps: DeviceProfile[], id: string, devices: RawDevice[]): DeviceProfile[] {
  const p = ps.find((x) => x.id === id);
  if (!p || p.rawKeys.length < 2) return ps;
  const [first, ...rest] = p.rawKeys;
  const kept: DeviceProfile = { ...p, rawKeys: [first] };
  const others = ps.filter((x) => x.id !== id);
  // Re-create fresh profiles for the split-off keys.
  const fresh = reconcileProfiles(
    devices.filter((d) => rest.includes(d.key)),
    [],
  ).map((np, i) => ({ ...np, color: colorFor(ps.length + i) }));
  const idx = ps.findIndex((x) => x.id === id);
  const result = [...others];
  result.splice(idx, 0, kept, ...fresh);
  return result;
}

export function updateProfile(ps: DeviceProfile[], id: string, patch: Partial<DeviceProfile>): DeviceProfile[] {
  return ps.map((p) => {
    if (p.id !== id) return p;
    const next = { ...p, ...patch };
    if (patch.modelId && patch.modelId !== p.autoModelId) next.confidence = 'user';
    if (patch.modelId && patch.modelId === p.autoModelId) next.confidence = identifyConfidenceFallback(p);
    if (patch.name !== undefined) next.customName = true;
    return next;
  });
}

function identifyConfidenceFallback(p: DeviceProfile): Confidence {
  return p.confidence === 'user' ? 'low' : p.confidence;
}

/** Maps every raw device index to a profile index (or -1). */
export function deviceToProfileIndex(devices: RawDevice[], profiles: DeviceProfile[]): Int32Array {
  const keyToProfile = new Map<string, number>();
  profiles.forEach((p, i) => p.rawKeys.forEach((k) => keyToProfile.set(k, i)));
  const out = new Int32Array(devices.length).fill(-1);
  devices.forEach((d, i) => (out[i] = keyToProfile.get(d.key) ?? -1));
  return out;
}
