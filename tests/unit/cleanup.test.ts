import { describe, expect, it } from 'vitest';
import { buildCube } from '../../src/stats/cube';
import { deviceToProfileIndex, reconcileProfiles, updateProfile, mergeProfiles, type DeviceProfile } from '../../src/stats/profiles';
import { normalizeName, suggestCleanup } from '../../src/stats/cleanup';
import { parseXmlString, sample, utc, xmlFor } from './helpers';
import type { SynthDevice, SynthSample } from '../../src/engine/synthetic';

const base: SynthDevice = { manufacturer: 'Apple Inc.', fromDay: 0, toDay: 1e9, weight: 1, meanDb: 70, sdDb: 3 };

async function setup(devices: SynthDevice[], samples: SynthSample[], edit?: (ps: DeviceProfile[]) => DeviceProfile[]) {
  const r = await parseXmlString(xmlFor(samples, devices, 0));
  let profiles = reconcileProfiles(r.devices, []);
  if (edit) profiles = edit(profiles);
  const cube = buildCube(r.table, deviceToProfileIndex(r.devices, profiles), profiles.length, profiles.map((p) => !!p.excluded));
  return { r, profiles, cube, s: suggestCleanup(cube, profiles) };
}

/** n days of 2 h listening starting at `day0` (local 20:00). */
function days(device: number, y: number, m: number, d0: number, n: number, step = 1) {
  return Array.from({ length: n }, (_, k) => sample(device, utc(y, m, d0 + k * step, 20), 120));
}

describe('normalizeName', () => {
  it('ignores owner prefixes, numbering, case and spacing', () => {
    expect(normalizeName('直實的AirPods Max')).toBe(normalizeName('AirPods Max'));
    expect(normalizeName("Tom's AirPods Pro")).toBe('airpodspro');
    expect(normalizeName('Redmi AirDots 3 Pro（2）')).toBe(normalizeName('Redmi AirDots 3 Pro'));
    expect(normalizeName('AirPods Pro')).not.toBe(normalizeName('AirPods Max'));
  });
});

describe('duplicate suggestions', () => {
  it('suggests merging a renamed headphone (sequential use, no identifier)', async () => {
    const devs = [
      { ...base, name: 'AirPods Max', model: '0x200a' },
      { ...base, name: '直實的AirPods Max', model: '0x200a' },
    ];
    const { s, profiles } = await setup(devs, [...days(0, 2024, 1, 1, 5), ...days(1, 2024, 3, 1, 20)]);
    expect(s.duplicates).toHaveLength(1);
    expect(profiles[s.duplicates[0].keep].name).toBe('直實的AirPods Max'); // more time → kept
    expect(s.duplicates[0].reasons.join()).toContain('一个停止使用后另一个才开始出现');
  });

  it('suggests merging true-wireless buds recorded under two addresses (alternating days)', async () => {
    const devs = [
      { ...base, name: 'Redmi AirDots 3 Pro', manufacturer: 'Xiaomi', localIdentifier: 'AA-AA-AA-AA-AA-01' },
      { ...base, name: 'Redmi AirDots 3 Pro', manufacturer: 'Xiaomi', localIdentifier: 'AA-AA-AA-AA-AA-02' },
    ];
    const { s } = await setup(devs, [...days(0, 2024, 5, 1, 10, 2), ...days(1, 2024, 5, 2, 10, 2)]);
    expect(s.duplicates).toHaveLength(1);
  });

  it('does not suggest two headphones used at the same time', async () => {
    const devs = [
      { ...base, name: 'AirPods Pro', model: '0x2014', localIdentifier: 'BB-01' },
      { ...base, name: 'AirPods Pro', model: '0x2014', localIdentifier: 'BB-02' },
    ];
    const { s } = await setup(devs, [...days(0, 2024, 5, 1, 10), ...days(1, 2024, 5, 1, 10)]);
    expect(s.duplicates).toHaveLength(0);
  });

  it('does not suggest two confidently different models with the same name', async () => {
    const devs = [
      { ...base, name: 'AirPods Pro', model: '0x200e', localIdentifier: 'CC-01' },
      { ...base, name: 'AirPods Pro', model: '0x2014', localIdentifier: 'CC-02' },
    ];
    const { s } = await setup(devs, [...days(0, 2022, 1, 1, 10), ...days(1, 2024, 1, 1, 10)]);
    expect(s.duplicates).toHaveLength(0);
  });

  it('remembers "not the same headphone" and merging removes the suggestion', async () => {
    const devs = [
      { ...base, name: 'Redmi AirDots 3', localIdentifier: 'DD-01' },
      { ...base, name: 'Redmi AirDots 3', localIdentifier: 'DD-02' },
    ];
    const samples = [...days(0, 2024, 1, 1, 5), ...days(1, 2024, 3, 1, 5)];
    const dismissed = await setup(devs, samples, (ps) => updateProfile(ps, ps[0].id, { notDuplicateOf: [ps[1].id] }));
    expect(dismissed.s.duplicates).toHaveLength(0);
    const merged = await setup(devs, samples, (ps) => mergeProfiles(ps, ps[0].id, [ps[1].id]));
    expect(merged.profiles).toHaveLength(1);
    expect(merged.s.duplicates).toHaveLength(0);
  });
});

describe('low-use suggestions', () => {
  it('flags devices with < 1 % share and < 10 h; respects keep and exclude', async () => {
    const devs = [
      { ...base, name: 'AirPods Pro', model: '0x2014', localIdentifier: 'EE-01' },
      { ...base, name: 'HP Headset', manufacturer: 'HP', localIdentifier: 'EE-02' },
      { ...base, name: 'AirPods', localIdentifier: 'EE-03' },
    ];
    const samples = [...days(0, 2024, 1, 1, 200), sample(1, utc(2024, 9, 1, 10), 30), sample(2, utc(2024, 9, 2, 10), 60)];
    const { s, profiles } = await setup(devs, samples);
    expect(s.lowUse.map((l) => profiles[l.index].name).sort()).toEqual(['AirPods', 'HP Headset']);
    const kept = await setup(devs, samples, (ps) => updateProfile(ps, ps[2].id, { keepLowUse: true }));
    expect(kept.s.lowUse.map((l) => kept.profiles[l.index].name)).toEqual(['HP Headset']);
    const excl = await setup(devs, samples, (ps) => updateProfile(ps, ps[1].id, { excluded: true }));
    expect(excl.s.lowUse.map((l) => excl.profiles[l.index].name)).toEqual(['AirPods']);
  });
});
