import { describe, expect, it } from 'vitest';
import { buildCube, leq } from '../../src/stats/cube';
import { comparePeriods, queryRange, rollingDose, bucketize, movingAverage, cumulative } from '../../src/stats/query';
import { reconcileProfiles, deviceToProfileIndex, mergeProfiles, splitProfile, updateProfile } from '../../src/stats/profiles';
import { valueMetrics } from '../../src/stats/value';
import { computeAchievements } from '../../src/stats/achievements';
import { buildReplay } from '../../src/stats/replay';
import { localDay, isoToDay } from '../../src/engine/dates';
import { AIRPODS_MAX, AIRPODS_PRO, parseXmlString, sample, utc, xmlFor } from './helpers';
import type { SynthSample } from '../../src/engine/synthetic';

async function model(samples: SynthSample[], devices = [AIRPODS_PRO, AIRPODS_MAX]) {
  const r = await parseXmlString(xmlFor(samples, devices, 0));
  const profiles = reconcileProfiles(r.devices, []);
  const map = deviceToProfileIndex(r.devices, profiles);
  const cube = buildCube(r.table, map, profiles.length, profiles.map((p) => !!p.excluded));
  return { r, profiles, cube };
}
const D = (y: number, m: number, d: number) => localDay(Date.UTC(y, m - 1, d), 0);

describe('time accounting', () => {
  it('merges overlapping samples of the same device', async () => {
    const { cube } = await model([sample(0, utc(2024, 3, 1, 10), 60), sample(0, utc(2024, 3, 1, 10, 30), 60)]);
    const s = queryRange(cube, 0, cube.dayMin, cube.dayMax);
    expect(s.totalSecs).toBe(90 * 60);
  });

  it('distinguishes union coverage from the sum of devices', async () => {
    const { cube } = await model([sample(0, utc(2024, 3, 1, 10), 60), sample(1, utc(2024, 3, 1, 10, 30), 60)]);
    const a = queryRange(cube, 0, cube.dayMin, cube.dayMax).totalSecs;
    const b = queryRange(cube, 1, cube.dayMin, cube.dayMax).totalSecs;
    const u = queryRange(cube, cube.P, cube.dayMin, cube.dayMax).totalSecs;
    expect(a + b).toBe(120 * 60);
    expect(u).toBe(90 * 60);
    expect(cube.overlapAcrossDevicesSecs).toBe(30 * 60);
  });

  it('splits cross-midnight records into local days and hours', async () => {
    const { cube } = await model([sample(0, utc(2024, 3, 1, 23, 40), 50)]); // 23:40 → 00:30 local (+0800)
    const s = queryRange(cube, 0, D(2024, 3, 1), D(2024, 3, 2));
    expect(s.daily[0]).toBe(20 * 60);
    expect(s.daily[1]).toBe(30 * 60);
    expect(s.hourly[23]).toBe(20 * 60);
    expect(s.hourly[0]).toBe(30 * 60);
  });

  it('uses each record’s own offset (DST / travel)', async () => {
    // Same local wall time 09:00 on two days, with different offsets.
    const a = sample(0, utc(2024, 3, 9, 9), 30, 70, -480);
    const b = sample(0, utc(2024, 3, 10, 9), 30, 70, -420);
    const { cube } = await model([a, b]);
    const s = queryRange(cube, 0, cube.dayMin, cube.dayMax);
    expect(s.hourly[9]).toBe(60 * 60);
    expect(s.activeDays).toBe(2);
  });

  it('clips to the selected date range at day boundaries', async () => {
    const { cube } = await model([sample(0, utc(2024, 3, 1, 23, 30), 60), sample(0, utc(2024, 3, 5, 10), 60)]);
    expect(queryRange(cube, 0, D(2024, 3, 2), D(2024, 3, 4)).totalSecs).toBe(30 * 60);
    expect(queryRange(cube, 0, D(2024, 3, 1), D(2024, 3, 1)).totalSecs).toBe(30 * 60);
  });

  it('separates "no data" days from recorded-zero days', async () => {
    const { cube } = await model([sample(0, utc(2024, 3, 1, 10), 60), sample(0, utc(2024, 3, 4, 10), 60)]);
    const s = queryRange(cube, 0, D(2024, 2, 27), D(2024, 3, 6));
    expect(s.calendarDays).toBe(9);
    expect(s.coverageDays).toBe(4); // Mar 1–4
    expect(s.activeDays).toBe(2);
    expect(s.avgPerDay).toBe((120 * 60) / 4);
    expect(s.avgPerActiveDay).toBe(60 * 60);
  });

  it('finds streaks, longest day and longest session', async () => {
    const xs = [1, 2, 3, 5, 6].map((d) => sample(0, utc(2024, 3, d, 10), d === 5 ? 120 : 30));
    xs.push(sample(0, utc(2024, 3, 5, 12, 3), 30)); // 3-minute gap → same session
    const { cube } = await model(xs);
    const s = queryRange(cube, 0, cube.dayMin, cube.dayMax);
    expect(s.longestStreak?.length).toBe(3);
    expect(s.currentStreak?.length).toBe(2);
    expect(s.longestDay?.day).toBe(D(2024, 3, 5));
    expect(s.longestDay?.secs).toBe(150 * 60);
    expect(s.longestSession && (s.longestSession.end - s.longestSession.start) / 60000).toBe(153);
  });

  it('days with < 60 s are not active days', async () => {
    const tiny = { ...sample(0, utc(2024, 3, 1, 10), 0), end: utc(2024, 3, 1, 10) - 480 * 60000 + 30_000 };
    const { cube } = await model([tiny, sample(0, utc(2024, 3, 2, 10), 10)]);
    expect(queryRange(cube, 0, cube.dayMin, cube.dayMax).activeDays).toBe(1);
  });
});

describe('loudness', () => {
  it('energy-averages dB weighted by duration (not arithmetic mean)', async () => {
    const { cube } = await model([sample(0, utc(2024, 3, 1, 10), 30, 60), sample(0, utc(2024, 3, 1, 11), 30, 80)]);
    const s = queryRange(cube, 0, cube.dayMin, cube.dayMax);
    const expected = 10 * Math.log10((Math.pow(10, 6) + Math.pow(10, 8)) / 2);
    expect(s.leq).toBeCloseTo(expected, 3); // ≈ 77.04 dB, not 70
    expect(s.leq).toBeGreaterThan(77);
  });

  it('weights by duration', async () => {
    const { cube } = await model([sample(0, utc(2024, 3, 1, 10), 90, 60), sample(0, utc(2024, 3, 1, 12), 10, 90)]);
    const e = (90 * 1e6 + 10 * 1e9) / 100;
    expect(queryRange(cube, 0, cube.dayMin, cube.dayMax).leq).toBeCloseTo(10 * Math.log10(e), 3);
  });

  it('excludes invalid dB values from loudness but keeps their time', async () => {
    const { cube } = await model([sample(0, utc(2024, 3, 1, 10), 30, 'NaN'), sample(0, utc(2024, 3, 1, 11), 30, 70)]);
    const s = queryRange(cube, 0, cube.dayMin, cube.dayMax);
    expect(s.totalSecs).toBe(60 * 60);
    expect(s.leq).toBeCloseTo(70, 3);
    expect(s.validDbSecs).toBe(30 * 60);
  });

  it('computes the 7-day dose against 80 dB · 40 h', async () => {
    // 40 h at exactly 80 dB within one week = 100 %.
    const xs: SynthSample[] = [];
    for (let d = 1; d <= 5; d++) for (let h = 0; h < 8; h++) xs.push(sample(0, utc(2024, 3, d, 9 + h), 60, 80));
    const { cube } = await model(xs);
    const dose = rollingDose(cube, 0, D(2024, 3, 5), D(2024, 3, 5));
    expect(dose[0]).toBeCloseTo(100, 1);
    // +3 dB doubles the dose.
    const { cube: c2 } = await model(xs.map((s) => ({ ...s, value: 83 })));
    expect(rollingDose(c2, 0, D(2024, 3, 5), D(2024, 3, 5))[0]).toBeCloseTo(199.5, 0);
  });

  it('overlapping samples do not inflate the dose', async () => {
    const one = await model([sample(0, utc(2024, 3, 1, 10), 60, 80)]);
    const dup = await model([sample(0, utc(2024, 3, 1, 10), 60, 80), sample(0, utc(2024, 3, 1, 10, 0), 60, 80.01)]);
    const d1 = rollingDose(one.cube, 0, one.cube.dayMin, one.cube.dayMin)[0];
    const d2 = rollingDose(dup.cube, 0, dup.cube.dayMin, dup.cube.dayMin)[0];
    expect(d2).toBeCloseTo(d1, 2);
  });

  it('leq helper', () => {
    expect(leq(0, 0)).toBeNaN();
    expect(leq(3600, 3600)).toBe(80);
  });
});

describe('aggregation helpers', () => {
  it('bucketizes by month and year', () => {
    const from = D(2024, 1, 30);
    const daily = Float64Array.from([3600, 3600, 7200, 0]);
    const l = Float64Array.from([70, 70, 70, NaN]);
    const m = bucketize(daily, l, from, 'month');
    expect(m.map((b) => b.secs)).toEqual([7200, 7200]);
    expect(bucketize(daily, l, from, 'year')[0].secs).toBe(14400);
    expect(movingAverage(Float64Array.from([2, 4, 6]), 2)[2]).toBe(5);
    expect(cumulative(Float64Array.from([1, 2, 3]))[2]).toBe(6);
  });

  it('compares with previous period and last year', async () => {
    const { cube } = await model([sample(0, utc(2023, 3, 1, 10), 60), sample(0, utc(2024, 2, 1, 10), 30), sample(0, utc(2024, 3, 1, 10), 90)]);
    const r = comparePeriods(cube, 0, D(2024, 3, 1), D(2024, 3, 31));
    expect(r.cur).toBe(90 * 60);
    expect(r.yoyChange).toBeCloseTo(0.5, 5);
  });
});

describe('profiles', () => {
  it('merges, splits, renames and excludes', async () => {
    const { r, profiles } = await model([sample(0, utc(2024, 3, 1, 10), 60), sample(1, utc(2024, 3, 1, 12), 60)]);
    expect(profiles).toHaveLength(2);
    const merged = mergeProfiles(profiles, profiles[0].id, [profiles[1].id]);
    expect(merged).toHaveLength(1);
    expect(merged[0].rawKeys).toHaveLength(2);
    const cube = buildCube(r.table, deviceToProfileIndex(r.devices, merged), 1);
    expect(queryRange(cube, 0, cube.dayMin, cube.dayMax).totalSecs).toBe(120 * 60);
    const split = splitProfile(merged, merged[0].id, r.devices);
    expect(split).toHaveLength(2);
    const renamed = updateProfile(split, split[0].id, { name: '我的耳机' });
    expect(renamed[0].customName).toBe(true);
    // Exclusion removes from union.
    const excl = updateProfile(renamed, renamed[1].id, { excluded: true });
    const c2 = buildCube(r.table, deviceToProfileIndex(r.devices, excl), 2, excl.map((p) => !!p.excluded));
    expect(queryRange(c2, c2.P, c2.dayMin, c2.dayMax).totalSecs).toBe(60 * 60);
  });

  it('keeps user edits across re-imports and numbers identical names', async () => {
    const twin = { ...AIRPODS_PRO, localIdentifier: 'FF-FF-FF-FF-FF-FF-headphone' };
    const { r, profiles } = await model([sample(0, utc(2024, 3, 1, 10), 60), sample(1, utc(2024, 3, 1, 12), 60)], [AIRPODS_PRO, twin]);
    expect(profiles.map((p) => p.name)).toEqual(['AirPods Pro', 'AirPods Pro（2）']);
    const edited = updateProfile(profiles, profiles[1].id, { name: '备用耳机', purchase: { price: 1999 } });
    const again = reconcileProfiles(r.devices, edited);
    expect(again[1].name).toBe('备用耳机');
    expect(again[1].purchase?.price).toBe(1999);
  });

  it('two identical headphones without an identifier collapse into one (and cannot be split)', async () => {
    const a = { ...AIRPODS_PRO, localIdentifier: undefined };
    const { profiles } = await model([sample(0, utc(2024, 3, 1, 10), 60), sample(1, utc(2024, 3, 1, 12), 60)], [a, { ...a }]);
    expect(profiles).toHaveLength(1);
    expect(profiles[0].rawKeys).toHaveLength(1);
  });
});

describe('value analysis', () => {
  it('4000 元 / 2000 小时 = 2 元每小时', () => {
    const v = valueMetrics({ price: 4000, date: '2023-01-01' }, 2000 * 3600, 500, isoToDay('2023-12-31'), null)!;
    expect(v.costPerHour).toBe(2);
    expect(v.costPerMinute).toBeCloseTo(2 / 60, 10);
    expect(v.ownedDays).toBe(365);
    expect(v.costPerOwnedDay).toBeCloseTo(4000 / 365, 10);
    expect(v.costPerActiveDay).toBe(8);
    const t1 = v.targets.find((t) => t.costPerHour === 1)!;
    expect(t1.hoursNeeded).toBe(4000);
    expect(t1.remainingHours).toBe(2000);
    expect(v.targets.find((t) => t.costPerHour === 2)!.reached).toBe(true);
  });
  it('returns null without a price and handles zero listening', () => {
    expect(valueMetrics(undefined, 100, 1, 0, null)).toBeNull();
    expect(valueMetrics({ price: 100 }, 0, 0, 0, null)!.costPerHour).toBeNull();
  });
});

describe('achievements & replay', () => {
  it('computes milestones and seasons from real data only', async () => {
    const xs: SynthSample[] = [];
    for (const m of [1, 4, 7, 10]) xs.push(sample(0, utc(2024, m, 10, 10), 60));
    xs.push(sample(0, utc(2025, 1, 2, 10), 60));
    const { cube, profiles } = await model(xs);
    const a = computeAchievements(cube, profiles.map((p) => p.name));
    expect(a.find((x) => x.id === 'h1')!.unlocked).toBe(true);
    expect(a.find((x) => x.id === 'h100')!.unlocked).toBe(false);
    expect(a.find((x) => x.id === 'seasons')!.unlocked).toBe(true);
    expect(a.find((x) => x.id === 'partner')!.unlocked).toBe(true);
    // No achievement encourages loudness or late-night listening.
    expect(a.map((x) => x.title).join()).not.toMatch(/深夜|熬夜|大声|音量最高/);
  });

  it('replay copy is generated from numbers and never invents content', async () => {
    const xs = [sample(0, utc(2024, 5, 1, 21), 120, 72), sample(1, utc(2024, 6, 1, 21), 30, 65)];
    const { cube, profiles } = await model(xs);
    const r = buildReplay(cube, profiles, 2024, [], D(2024, 12, 31));
    expect(r.hasData).toBe(true);
    expect(r.top?.name).toBe('AirPods Pro');
    expect(r.topMonth?.m).toBe(5);
    expect(r.peakPeriod?.name).toBe('夜晚');
    const text = Object.values(r.lines).flat().join('');
    expect(text).toContain('2.5');
    expect(text).not.toMatch(/歌|歌曲|专辑|心情|跑步|通勤/);
    expect(buildReplay(cube, profiles, 2019, [], 0).hasData).toBe(false);
  });
});
