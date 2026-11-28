import { zipSync, strToU8 } from 'fflate';
import { bufferByteSource } from '../../src/engine/zip';
import { runPipeline } from '../../src/engine/pipeline';
import { DAY_MS } from '../../src/engine/dates';
import type { SynthDevice, SynthSample } from '../../src/engine/synthetic';
import { healthXml } from '../../src/engine/synthetic';

export const AIRPODS_PRO: SynthDevice = {
  name: 'AirPods Pro',
  manufacturer: 'Apple Inc.',
  model: '0x200e',
  localIdentifier: 'AA-BB-CC-DD-EE-01-headphone',
  fromDay: 0,
  toDay: 1e9,
  weight: 1,
  meanDb: 70,
  sdDb: 3,
};

export const AIRPODS_MAX: SynthDevice = { ...AIRPODS_PRO, name: 'AirPods Max', model: '0x200a', localIdentifier: 'AA-BB-CC-DD-EE-02-headphone' };

export function utc(y: number, m: number, d: number, h = 0, mi = 0, s = 0) {
  return Date.UTC(y, m - 1, d, h, mi, s);
}

/** Build a sample from LOCAL wall time in the given offset. */
export function sample(device: number, localStart: number, minutes: number, value: number | string = 70, tz = 480): SynthSample {
  const start = localStart - tz * 60_000;
  return { start, end: start + minutes * 60_000, tz, value, device, source: 'Test iPhone' };
}

export function xmlFor(samples: SynthSample[], devices: SynthDevice[] = [AIRPODS_PRO, AIRPODS_MAX], noise = 1) {
  return healthXml(samples, { devices, exportMs: utc(2030, 1, 1), exportTz: 480, noisePerSample: noise, seed: 1 });
}

export async function parseXmlString(xml: string, chunkSize = 64 * 1024) {
  return runPipeline(bufferByteSource(strToU8(xml)), { fileName: 'export.xml', chunkSize, maxRecords: 1e7 });
}

export function zipOf(files: Record<string, string | Uint8Array>, level: 0 | 6 = 6) {
  const input: Record<string, [Uint8Array, { level: 0 | 6 }]> = {};
  for (const [k, v] of Object.entries(files)) input[k] = [typeof v === 'string' ? strToU8(v) : v, { level }];
  return zipSync(input);
}

export async function parseZip(buf: Uint8Array, chunkSize = 64 * 1024) {
  return runPipeline(bufferByteSource(buf), { fileName: 'export.zip', chunkSize, maxRecords: 1e7 });
}

export const day = (ms: number) => Math.floor(ms / DAY_MS);
