/**
 * De-duplication and multi-import merging.
 *
 * A record is a duplicate of another when it belongs to the same device (after device-key
 * unification), has the same start and end (to the millisecond) and the same dB value
 * (±0.05 dB, or both invalid). The source is deliberately NOT part of the key: the same
 * sample synced from two sources must not be counted twice.
 *
 * Overlapping-but-not-identical samples of one device are kept here and merged later at
 * interval level (stats/intervals.ts), so their time is never double counted.
 */
import { allocTable, type ExposureEvent, type ImportReport, type RawDevice, type RecordTable, type SourceInfo } from './types';

export interface Dataset {
  table: RecordTable;
  devices: RawDevice[];
  sources: SourceInfo[];
  events: ExposureEvent[];
  imports: ImportReport[];
  isDemo: boolean;
}

function sameValue(a: number, b: number) {
  if (Number.isNaN(a) && Number.isNaN(b)) return true;
  return Math.abs(a - b) <= 0.05;
}

/** Sorts by (device, start, end) and removes duplicates. Returns new table + stats. */
export function dedupeAndSort(t: RecordTable): { table: RecordTable; duplicates: number; overlaps: number } {
  const n = t.count;
  const idx = new Uint32Array(n);
  for (let i = 0; i < n; i++) idx[i] = i;
  const { device, start, end, value } = t;
  idx.sort((a, b) => device[a] - device[b] || start[a] - start[b] || end[a] - end[b] || (value[a] || 0) - (value[b] || 0));

  const out = allocTable(n);
  let duplicates = 0;
  let overlaps = 0;
  let lastDev = -1;
  let runEnd = -Infinity;
  for (let k = 0; k < n; k++) {
    const i = idx[k];
    if (out.count > 0) {
      const p = out.count - 1;
      if (out.device[p] === device[i] && out.start[p] === start[i] && out.end[p] === end[i] && sameValue(out.value[p], value[i])) {
        duplicates++;
        continue;
      }
    }
    if (device[i] !== lastDev) {
      lastDev = device[i];
      runEnd = -Infinity;
    }
    if (start[i] < runEnd) overlaps++;
    if (end[i] > runEnd) runEnd = end[i];
    const o = out.count++;
    out.start[o] = start[i];
    out.end[o] = end[i];
    out.value[o] = value[i];
    out.tz[o] = t.tz[i];
    out.device[o] = device[i];
    out.source[o] = t.source[i];
    out.flags[o] = t.flags[i];
  }
  const c = out.count;
  return {
    table: {
      count: c,
      start: out.start.slice(0, c),
      end: out.end.slice(0, c),
      value: out.value.slice(0, c),
      tz: out.tz.slice(0, c),
      device: out.device.slice(0, c),
      source: out.source.slice(0, c),
      flags: out.flags.slice(0, c),
    },
    duplicates,
    overlaps,
  };
}

function mergeDevice(into: RawDevice, d: RawDevice) {
  if (!into.name && d.name) into.name = d.name;
  if (!into.model && d.model) into.model = d.model;
  if (!into.hardware && d.hardware) into.hardware = d.hardware;
  if (d.software) into.software = d.software;
  for (const k of d.fieldKeys) if (!into.fieldKeys.includes(k)) into.fieldKeys.push(k);
}

/**
 * Merges `b` into `a` (incremental import). Devices are unified by key, sources by name;
 * records are concatenated and de-duplicated, so re-importing the same export never doubles time.
 */
export function mergeDatasets(a: Dataset, b: Dataset): { dataset: Dataset; addedRecords: number; duplicates: number } {
  const devices = a.devices.map((d) => ({ ...d, fieldKeys: [...d.fieldKeys] }));
  const devKey = new Map(devices.map((d, i) => [d.key, i]));
  const devMap = b.devices.map((d) => {
    const ex = devKey.get(d.key);
    if (ex !== undefined) {
      mergeDevice(devices[ex], d);
      return ex;
    }
    devices.push({ ...d, fieldKeys: [...d.fieldKeys] });
    devKey.set(d.key, devices.length - 1);
    return devices.length - 1;
  });
  const sources = a.sources.map((s) => ({ ...s, versions: [...s.versions] }));
  const srcKey = new Map(sources.map((s, i) => [s.name, i]));
  const srcMap = b.sources.map((s) => {
    const ex = srcKey.get(s.name);
    if (ex !== undefined) {
      for (const v of s.versions) if (!sources[ex].versions.includes(v)) sources[ex].versions.push(v);
      return ex;
    }
    sources.push({ ...s, versions: [...s.versions] });
    srcKey.set(s.name, sources.length - 1);
    return sources.length - 1;
  });

  const ta = a.table;
  const tb = b.table;
  const n = ta.count + tb.count;
  const t = allocTable(n);
  t.count = n;
  t.start.set(ta.start.subarray(0, ta.count));
  t.end.set(ta.end.subarray(0, ta.count));
  t.value.set(ta.value.subarray(0, ta.count));
  t.tz.set(ta.tz.subarray(0, ta.count));
  t.device.set(ta.device.subarray(0, ta.count));
  t.source.set(ta.source.subarray(0, ta.count));
  t.flags.set(ta.flags.subarray(0, ta.count));
  for (let i = 0; i < tb.count; i++) {
    const o = ta.count + i;
    t.start[o] = tb.start[i];
    t.end[o] = tb.end[i];
    t.value[o] = tb.value[i];
    t.tz[o] = tb.tz[i];
    t.device[o] = devMap[tb.device[i]];
    t.source[o] = srcMap[tb.source[i]];
    t.flags[o] = tb.flags[i];
  }
  const { table, duplicates } = dedupeAndSort(t);

  const evKey = new Set(a.events.map((e) => `${e.start}|${e.end}|${e.value}`));
  const events = [...a.events];
  for (const e of b.events) {
    const k = `${e.start}|${e.end}|${e.value}`;
    if (evKey.has(k)) continue;
    evKey.add(k);
    events.push({ ...e, device: e.device >= 0 ? devMap[e.device] : -1 });
  }
  events.sort((x, y) => x.start - y.start);

  return {
    dataset: {
      table,
      devices,
      sources,
      events,
      imports: [...a.imports, ...b.imports],
      isDemo: a.isDemo && b.isDemo,
    },
    addedRecords: table.count - ta.count,
    duplicates,
  };
}
