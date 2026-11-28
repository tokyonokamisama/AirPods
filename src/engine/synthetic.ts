/**
 * Deterministic synthetic Apple Health export generator.
 *
 * Used for: the in-app demo (clearly labelled), unit tests, e2e tests and performance tests.
 * Contains NO real personal data. The XML mimics the structure of a real export
 * (DOCTYPE with internal subset, <ExportDate>, <Me>, many unrelated <Record>s with
 * <MetadataEntry> children, <Workout>, <ActivitySummary>) so the parser is exercised
 * against realistic noise.
 */
import { DAY_MS, formatHealthDate } from './dates';
import { HEADPHONE_EVENT_TYPE, HEADPHONE_TYPE } from './types';

export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface SynthDevice {
  /** HKDevice description fields. `null` → record has no device attribute. */
  name?: string;
  manufacturer?: string;
  model?: string;
  hardware?: string;
  localIdentifier?: string;
  /** Raw device attribute override (to test odd formats). */
  rawDevice?: string | null;
  fromDay: number;
  toDay: number;
  /** Relative daily usage weight while active. */
  weight: number;
  meanDb: number;
  sdDb: number;
}

export interface SynthSample {
  start: number;
  end: number;
  tz: number;
  value: number | string;
  device: number;
  source: string;
}

export interface SynthOptions {
  seed: number;
  startDay: number;
  endDay: number;
  devices: SynthDevice[];
  /** Fixed offset in minutes, or a function day→offset (to simulate DST / travel). */
  tz: number | ((day: number) => number);
  /** Mean listening minutes on an active day. */
  meanMinutes: number;
  /** Probability that a given day has no listening at all. */
  skipProb: number;
  sourceName: string;
}

const MIN = 60_000;

export function generateSamples(o: SynthOptions): SynthSample[] {
  const rnd = mulberry32(o.seed);
  const gauss = () => {
    let u = 0;
    let v = 0;
    while (u === 0) u = rnd();
    while (v === 0) v = rnd();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  };
  const out: SynthSample[] = [];
  for (let day = o.startDay; day <= o.endDay; day++) {
    if (rnd() < o.skipProb) continue;
    const tz = typeof o.tz === 'function' ? o.tz(day) : o.tz;
    const active = o.devices.map((d, i) => ({ d, i })).filter(({ d }) => day >= d.fromDay && day <= d.toDay);
    if (!active.length) continue;
    const dow = new Date(day * DAY_MS).getUTCDay();
    const weekend = dow === 0 || dow === 6;
    // Seasonal + weekly rhythm.
    const season = 1 + 0.25 * Math.sin(((day % 365) / 365) * 2 * Math.PI);
    let budget = Math.max(5, o.meanMinutes * season * (weekend ? 1.25 : 1) * (0.45 + rnd() * 1.1));
    // Session anchors (local hours).
    const anchors = weekend ? [10.5, 14, 16.5, 20.5, 22.5] : [7.8, 12.3, 18.2, 21, 23.2];
    const sessions = 1 + Math.floor(rnd() * 3.2);
    for (let s = 0; s < sessions && budget > 3; s++) {
      const totalW = active.reduce((a, x) => a + x.d.weight, 0);
      let pick = rnd() * totalW;
      let chosen = active[0];
      for (const x of active) {
        pick -= x.d.weight;
        if (pick <= 0) {
          chosen = x;
          break;
        }
      }
      const anchor = anchors[Math.floor(rnd() * anchors.length)] + gauss() * 0.6;
      const sessionMin = Math.min(budget, 10 + rnd() * 110);
      budget -= sessionMin;
      let t = day * DAY_MS + Math.max(0, Math.min(23.9, anchor)) * 3_600_000 - tz * MIN;
      const sessionEnd = t + sessionMin * MIN;
      const sessionDb = chosen.d.meanDb + gauss() * chosen.d.sdDb * 0.6;
      while (t < sessionEnd) {
        const len = Math.min(sessionEnd - t, (1 + rnd() * 29) * MIN);
        const db = Math.round((sessionDb + gauss() * chosen.d.sdDb * 0.5) * 1000) / 1000;
        out.push({ start: Math.round(t / 1000) * 1000, end: Math.round((t + len) / 1000) * 1000, tz, value: db, device: chosen.i, source: o.sourceName });
        t += len + rnd() * 20_000;
      }
    }
  }
  out.sort((a, b) => a.start - b.start);
  return out;
}

function esc(s: string) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function deviceAttr(d: SynthDevice): string | null {
  if (d.rawDevice !== undefined) return d.rawDevice;
  const parts = ['<<HKDevice: 0x2833f2d00>'];
  if (d.name) parts.push(`name:${d.name}`);
  if (d.manufacturer) parts.push(`manufacturer:${d.manufacturer}`);
  if (d.model) parts.push(`model:${d.model}`);
  if (d.hardware) parts.push(`hardware:${d.hardware}`);
  if (d.localIdentifier) parts.push(`localIdentifier:${d.localIdentifier}`);
  return `${parts.join(', ')}, >`;
}

export const DOCTYPE = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE HealthData [
<!-- HealthKit Export Version: 14 -->
<!ELEMENT HealthData (ExportDate,Me,(Record|Correlation|Workout|ActivitySummary|ClinicalRecord|Audiogram|VisionPrescription)*)>
<!ATTLIST HealthData
  locale CDATA #REQUIRED
>
<!ELEMENT ExportDate EMPTY>
<!ATTLIST ExportDate
  value CDATA #REQUIRED
>
<!ELEMENT Me EMPTY>
<!ATTLIST Me
  HKCharacteristicTypeIdentifierDateOfBirth         CDATA #REQUIRED
  HKCharacteristicTypeIdentifierBiologicalSex       CDATA #REQUIRED
>
<!ELEMENT Record ((MetadataEntry|HeartRateVariabilityMetadataList)*)>
<!ATTLIST Record
  type          CDATA #REQUIRED
  unit          CDATA #IMPLIED
  value         CDATA #IMPLIED
  sourceName    CDATA #REQUIRED
  sourceVersion CDATA #IMPLIED
  device        CDATA #IMPLIED
  creationDate  CDATA #IMPLIED
  startDate     CDATA #REQUIRED
  endDate       CDATA #REQUIRED
>
<!ELEMENT MetadataEntry EMPTY>
<!ATTLIST MetadataEntry
  key   CDATA #REQUIRED
  value CDATA #REQUIRED
>
]>
`;

export interface XmlOptions {
  devices: SynthDevice[];
  exportMs: number;
  exportTz: number;
  /** Unrelated records to interleave per headphone record (noise). */
  noisePerSample: number;
  seed: number;
  /** Extra exposure-limit events to include. */
  events?: { start: number; tz: number }[];
}

export function headphoneRecordXml(s: SynthSample, devices: SynthDevice[], withMeta = false): string {
  const dev = deviceAttr(devices[s.device]);
  const v = typeof s.value === 'number' ? String(s.value) : s.value;
  const attrs =
    `type="${HEADPHONE_TYPE}" sourceName="${esc(s.source)}" sourceVersion="17.4" ` +
    (dev ? `device="${esc(dev)}" ` : '') +
    `unit="dBASPL" creationDate="${formatHealthDate(s.end + 2000, s.tz)}" startDate="${formatHealthDate(s.start, s.tz)}" endDate="${formatHealthDate(s.end, s.tz)}" value="${v}"`;
  if (withMeta) return ` <Record ${attrs}>\n  <MetadataEntry key="HKMetadataKeySyncVersion" value="1"/>\n </Record>\n`;
  return ` <Record ${attrs}/>\n`;
}

const NOISE_TYPES = [
  ['HKQuantityTypeIdentifierStepCount', 'count'],
  ['HKQuantityTypeIdentifierHeartRate', 'count/min'],
  ['HKQuantityTypeIdentifierActiveEnergyBurned', 'kcal'],
  ['HKQuantityTypeIdentifierEnvironmentalAudioExposure', 'dBASPL'],
  ['HKQuantityTypeIdentifierDistanceWalkingRunning', 'km'],
  ['HKQuantityTypeIdentifierBasalEnergyBurned', 'kcal'],
] as const;

export function noiseRecordXml(rnd: () => number, ms: number, tz: number): string {
  const [type, unit] = NOISE_TYPES[Math.floor(rnd() * NOISE_TYPES.length)];
  const v = (rnd() * 120).toFixed(3);
  const watch = `&lt;&lt;HKDevice: 0x283a6b2a0&gt;, name:Apple Watch, manufacturer:Apple Inc., model:Watch, hardware:Watch6,2, software:10.4&gt;`;
  const base = `type="${type}" sourceName="Synthetic Watch" sourceVersion="10.4" device="${watch}" unit="${unit}" creationDate="${formatHealthDate(ms, tz)}" startDate="${formatHealthDate(ms, tz)}" endDate="${formatHealthDate(ms + 60_000, tz)}" value="${v}"`;
  if (type === 'HKQuantityTypeIdentifierHeartRate') {
    return ` <Record ${base}>\n  <MetadataEntry key="HKMetadataKeyHeartRateMotionContext" value="0"/>\n </Record>\n`;
  }
  return ` <Record ${base}/>\n`;
}

/** Generator that yields the export.xml in pieces (so huge files can be streamed to disk). */
export function* healthXmlChunks(samples: SynthSample[], o: XmlOptions): Generator<string> {
  const rnd = mulberry32(o.seed ^ 0x9e3779b9);
  yield DOCTYPE;
  yield `<HealthData locale="zh_CN">\n <ExportDate value="${formatHealthDate(o.exportMs, o.exportTz)}"/>\n <Me HKCharacteristicTypeIdentifierDateOfBirth="" HKCharacteristicTypeIdentifierBiologicalSex="HKBiologicalSexNotSet"/>\n`;
  let buf = '';
  const events = [...(o.events ?? [])].sort((a, b) => a.start - b.start);
  let ei = 0;
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    for (let k = 0; k < o.noisePerSample; k++) buf += noiseRecordXml(rnd, s.start - 30_000 * (k + 1), s.tz);
    while (ei < events.length && events[ei].start <= s.start) {
      const e = events[ei++];
      buf += ` <Record type="${HEADPHONE_EVENT_TYPE}" sourceName="${esc(s.source)}" sourceVersion="17.4" creationDate="${formatHealthDate(e.start, e.tz)}" startDate="${formatHealthDate(e.start, e.tz)}" endDate="${formatHealthDate(e.start, e.tz)}" value="HKCategoryValueHeadphoneAudioExposureEventSevenDayLimit">\n  <MetadataEntry key="HKMetadataKeyAudioExposureLevel" value="100"/>\n </Record>\n`;
    }
    buf += headphoneRecordXml(s, o.devices, i % 50 === 0);
    if (buf.length > 1 << 20) {
      yield buf;
      buf = '';
    }
  }
  buf += ` <Workout workoutActivityType="HKWorkoutActivityTypeWalking" duration="30" durationUnit="min" sourceName="Synthetic Watch" startDate="${formatHealthDate(o.exportMs - DAY_MS, o.exportTz)}" endDate="${formatHealthDate(o.exportMs - DAY_MS + 1_800_000, o.exportTz)}">\n  <MetadataEntry key="HKIndoorWorkout" value="0"/>\n </Workout>\n`;
  buf += ` <ActivitySummary dateComponents="2024-01-01" activeEnergyBurned="300" activeEnergyBurnedGoal="400" activeEnergyBurnedUnit="kcal"/>\n`;
  buf += '</HealthData>\n';
  yield buf;
}

export function healthXml(samples: SynthSample[], o: XmlOptions): string {
  let s = '';
  for (const c of healthXmlChunks(samples, o)) s += c;
  return s;
}

/** The demo persona used by "查看模拟演示". Clearly synthetic. */
export function demoScenario(todayDay: number) {
  const start = todayDay - 365 * 3 - 120;
  const devices: SynthDevice[] = [
    { name: 'AirPods Pro', manufacturer: 'Apple Inc.', model: '0x200e', localIdentifier: 'A1-B2-C3-D4-E5-F6-headphone', fromDay: start, toDay: start + 700, weight: 3, meanDb: 68, sdDb: 6 },
    { name: 'AirPods Max', manufacturer: 'Apple Inc.', model: '0x200a', localIdentifier: '11-22-33-44-55-66-headphone', fromDay: start + 420, toDay: todayDay, weight: 2, meanDb: 71, sdDb: 7 },
    { name: 'AirPods Pro', manufacturer: 'Apple Inc.', model: '0x2024', localIdentifier: '77-88-99-AA-BB-CC-headphone', fromDay: start + 690, toDay: todayDay, weight: 3, meanDb: 66, sdDb: 5 },
    { name: 'Beats Studio Buds', manufacturer: 'Apple Inc.', model: '0x2011', localIdentifier: 'DD-EE-FF-00-11-22-headphone', fromDay: start + 200, toDay: start + 520, weight: 0.8, meanDb: 73, sdDb: 6 },
    { rawDevice: null, fromDay: start, toDay: todayDay, weight: 0.25, meanDb: 64, sdDb: 8 },
  ];
  return {
    devices,
    options: {
      seed: 20240601,
      startDay: start,
      endDay: todayDay - 1,
      devices,
      tz: 480,
      meanMinutes: 150,
      skipProb: 0.12,
      sourceName: 'Demo iPhone',
    } satisfies SynthOptions,
  };
}
