/**
 * Generates synthetic Apple-Health-format fixtures into tests/fixtures/generated/.
 * No real personal data is used anywhere.
 *
 *   npm run gen:fixtures                 # small scenario fixtures (used by e2e tests)
 *   npm run gen:fixtures -- --large 300  # additionally a ~300 MB (uncompressed XML) export.zip
 */
import { createWriteStream, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Zip, ZipDeflate, strToU8, zipSync } from 'fflate';
import { DOCTYPE, generateSamples, healthXml, healthXmlChunks, type SynthDevice, type SynthSample } from '../src/engine/synthetic';
import { DAY_MS, formatHealthDate } from '../src/engine/dates';

const OUT = join(import.meta.dirname, '..', 'tests', 'fixtures', 'generated');
mkdirSync(OUT, { recursive: true });

const D0 = Math.floor(Date.UTC(2023, 0, 1) / DAY_MS);
const D1 = Math.floor(Date.UTC(2025, 11, 31) / DAY_MS);
const EXPORT_MS = Date.UTC(2026, 0, 2, 12);

const PRO: SynthDevice = { name: 'AirPods Pro', manufacturer: 'Apple Inc.', model: '0x2014', localIdentifier: 'F0-00-00-00-00-01-headphone', fromDay: D0, toDay: D1, weight: 3, meanDb: 68, sdDb: 5 };
const PRO_TWIN: SynthDevice = { ...PRO, localIdentifier: 'F0-00-00-00-00-02-headphone', fromDay: D0 + 400, weight: 1 };
const MAX: SynthDevice = { name: 'AirPods Max', manufacturer: 'Apple Inc.', model: '0x200a', localIdentifier: 'F0-00-00-00-00-03-headphone', fromDay: D0 + 200, toDay: D1, weight: 2, meanDb: 72, sdDb: 6 };
const RENAMED: SynthDevice = { name: '小白', manufacturer: 'Apple Inc.', model: '0x2013', localIdentifier: 'F0-00-00-00-00-04-headphone', fromDay: D0, toDay: D0 + 500, weight: 1, meanDb: 66, sdDb: 5 };
const SONY: SynthDevice = { name: 'WH-1000XM5', manufacturer: 'Sony', fromDay: D0 + 300, toDay: D1, weight: 1, meanDb: 70, sdDb: 6 };
const NODEV: SynthDevice = { rawDevice: null, fromDay: D0, toDay: D1, weight: 0.3, meanDb: 64, sdDb: 6 };

function write(name: string, data: string | Uint8Array) {
  writeFileSync(join(OUT, name), data);
  console.log(`  ${name}  ${(typeof data === 'string' ? Buffer.byteLength(data) : data.byteLength).toLocaleString()} B`);
}

function exportZip(xml: string) {
  return zipSync({
    'apple_health_export/export.xml': [strToU8(xml), { level: 6 }],
    'apple_health_export/export_cda.xml': [strToU8('<?xml version="1.0"?><ClinicalDocument/>'), { level: 6 }],
    'apple_health_export/workout-routes/route_2024-01-01.gpx': [strToU8('<gpx/>'), { level: 6 }],
  });
}

function xmlOf(samples: SynthSample[], devices: SynthDevice[], noise = 3) {
  return healthXml(samples, { devices, exportMs: EXPORT_MS, exportTz: 480, noisePerSample: noise, seed: 11, events: [{ start: Date.UTC(2025, 5, 1, 12), tz: 480 }] });
}

console.log(`Writing fixtures to ${OUT}`);

// 1. Single headphone, 3 years.
const single = generateSamples({ seed: 1, startDay: D0, endDay: D1, devices: [PRO], tz: 480, meanMinutes: 90, skipProb: 0.15, sourceName: 'Synthetic iPhone' });
write('single.zip', exportZip(xmlOf(single, [PRO])));

// 2. Multiple headphones incl. identical twins, renamed device, Sony, records with no device.
const multiDevs = [PRO, PRO_TWIN, MAX, RENAMED, SONY, NODEV];
const multi = generateSamples({ seed: 2, startDay: D0, endDay: D1, devices: multiDevs, tz: 480, meanMinutes: 140, skipProb: 0.1, sourceName: 'Synthetic iPhone' });
write('multi.zip', exportZip(xmlOf(multi, multiDevs)));
write('multi.xml', xmlOf(multi, multiDevs));

// 2b. Device clean-up scenario: the same buds under two addresses, a renamed headphone without an
//     identifier, and two barely used devices that are probably not the user's.
const cleanupDevs: SynthDevice[] = [
  { ...PRO, fromDay: D0, toDay: D1, weight: 3 },
  { name: 'Redmi AirDots 3 Pro', manufacturer: 'Xiaomi', localIdentifier: 'C0-00-00-00-00-01', fromDay: D0, toDay: D0 + 300, weight: 2, meanDb: 70, sdDb: 5 },
  { name: 'Redmi AirDots 3 Pro', manufacturer: 'Xiaomi', localIdentifier: 'C0-00-00-00-00-02', fromDay: D0 + 301, toDay: D0 + 600, weight: 2, meanDb: 70, sdDb: 5 },
  { name: 'AirPods Max', manufacturer: 'Apple Inc.', model: '0x200a', fromDay: D0 + 100, toDay: D0 + 160, weight: 1, meanDb: 72, sdDb: 5 },
  { name: '直實的AirPods Max', manufacturer: 'Apple Inc.', model: '0x200a', fromDay: D0 + 161, toDay: D1, weight: 1, meanDb: 72, sdDb: 5 },
  { name: 'HP Wireless Headset', manufacturer: 'HP', localIdentifier: 'C0-00-00-00-00-05', fromDay: D0 + 400, toDay: D0 + 401, weight: 0.3, meanDb: 68, sdDb: 5 },
  { name: 'AirPods', manufacturer: 'Apple Inc.', localIdentifier: 'C0-00-00-00-00-06', fromDay: D0 + 500, toDay: D0 + 501, weight: 0.3, meanDb: 66, sdDb: 5 },
];
const cleanupSamples = generateSamples({ seed: 21, startDay: D0, endDay: D1, devices: cleanupDevs, tz: 480, meanMinutes: 140, skipProb: 0.1, sourceName: 'Synthetic iPhone' });
// Deterministic short sessions for the two rarely used devices (random selection may skip them).
for (const [dev, day, mins] of [[5, 400, 40], [5, 401, 25], [6, 500, 60], [6, 501, 70]] as const) {
  const start = (D0 + day) * DAY_MS + 15 * 3_600_000 - 480 * 60_000;
  cleanupSamples.push({ start, end: start + mins * 60_000, tz: 480, value: 67, device: dev, source: 'Synthetic iPhone' });
}
cleanupSamples.sort((a, b) => a.start - b.start);
write('cleanup.zip', exportZip(xmlOf(cleanupSamples, cleanupDevs)));

// 3. Edge cases: duplicates, overlaps, cross-midnight, DST/time-zone changes, invalid dB, missing device.
const L = (y: number, m: number, d: number, h: number, mi: number, tz: number) => Date.UTC(y, m - 1, d, h, mi) - tz * 60_000;
const edge: SynthSample[] = [
  { start: L(2024, 3, 1, 23, 40, 480), end: L(2024, 3, 2, 0, 30, 480), tz: 480, value: 70, device: 0, source: 'Synthetic iPhone' }, // cross midnight
  { start: L(2024, 3, 3, 10, 0, 480), end: L(2024, 3, 3, 11, 0, 480), tz: 480, value: 71, device: 0, source: 'Synthetic iPhone' },
  { start: L(2024, 3, 3, 10, 0, 480), end: L(2024, 3, 3, 11, 0, 480), tz: 480, value: 71, device: 0, source: 'Synthetic Watch' }, // duplicate (other source)
  { start: L(2024, 3, 3, 10, 30, 480), end: L(2024, 3, 3, 11, 30, 480), tz: 480, value: 74, device: 0, source: 'Synthetic iPhone' }, // overlap
  { start: L(2024, 3, 3, 10, 15, 480), end: L(2024, 3, 3, 10, 45, 480), tz: 480, value: 69, device: 1, source: 'Synthetic iPhone' }, // other device concurrently
  { start: L(2024, 3, 9, 9, 0, -480), end: L(2024, 3, 9, 9, 30, -480), tz: -480, value: 66, device: 0, source: 'Synthetic iPhone' }, // PST
  { start: L(2024, 3, 10, 9, 0, -420), end: L(2024, 3, 10, 9, 30, -420), tz: -420, value: 66, device: 0, source: 'Synthetic iPhone' }, // PDT after DST
  { start: L(2024, 4, 1, 12, 0, 480), end: L(2024, 4, 1, 12, 20, 480), tz: 480, value: 'NaN', device: 0, source: 'Synthetic iPhone' }, // invalid dB
  { start: L(2024, 4, 2, 12, 0, 480), end: L(2024, 4, 2, 12, 20, 480), tz: 480, value: 400, device: 0, source: 'Synthetic iPhone' }, // out of range
  { start: L(2024, 4, 3, 12, 0, 480), end: L(2024, 4, 3, 12, 20, 480), tz: 480, value: 65, device: 2, source: 'Synthetic iPhone' }, // missing device
];
write('edge-cases.xml', xmlOf(edge, [PRO, MAX, NODEV], 2));

// 4. Incremental imports: B is a superset of A (re-export a few months later).
const all = generateSamples({ seed: 4, startDay: D0, endDay: D0 + 365, devices: [PRO, MAX], tz: 480, meanMinutes: 120, skipProb: 0.1, sourceName: 'Synthetic iPhone' });
const cut = Math.floor(all.length * 0.6);
write('incremental-a.zip', exportZip(xmlOf(all.slice(0, cut), [PRO, MAX])));
write('incremental-b.zip', exportZip(xmlOf(all, [PRO, MAX])));

// 5. CSV.
const csvRows = ['startDate,endDate,value,device', ...single.slice(0, 200).map((s) => `${formatHealthDate(s.start, s.tz)},${formatHealthDate(s.end, s.tz)},${s.value},AirPods Pro`)];
write('headphones.csv', csvRows.join('\n'));

// 6. Broken inputs.
write('empty.zip', new Uint8Array(0));
write('empty.xml', '');
const good = exportZip(xmlOf(single.slice(0, 500), [PRO]));
const corrupt = good.slice();
for (let i = 200; i < 900; i++) corrupt[i] ^= 0x33;
write('corrupt.zip', corrupt);
write('truncated.zip', good.slice(0, Math.floor(good.length / 2)));
write('corrupt.xml', `${DOCTYPE}<HealthData locale="en"><Record type="HKQuantityTypeIdentifierHeadphoneAudioExposure" startDate="2024-01-01 10:00:00 +0000" endDate="2024-01-01 10:10:00 +0000" value="70" unit="dBASPL" sourceName="x"/><Record type="${'x'.repeat(5_000_000)}`);
write('not-health.xml', '<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg"/>');
write('no-headphones.zip', exportZip(healthXml([], { devices: [PRO], exportMs: EXPORT_MS, exportTz: 480, noisePerSample: 0, seed: 1 })));
write('random.bin', crypto.getRandomValues(new Uint8Array(4096)));

// 7. Large export (optional): streamed straight into a ZIP on disk.
const li = process.argv.indexOf('--large');
if (li > 0) {
  const targetMB = Number(process.argv[li + 1] ?? 300);
  const days = 3650;
  const devs = [PRO, MAX, SONY].map((d) => ({ ...d, fromDay: D1 - days, toDay: D1 }));
  const samples = generateSamples({ seed: 9, startDay: D1 - days, endDay: D1, devices: devs, tz: 480, meanMinutes: 200, skipProb: 0.05, sourceName: 'Synthetic iPhone' });
  // Noise records per sample chosen so the XML reaches ~targetMB.
  const perSampleBytes = 400;
  const noise = Math.max(1, Math.round((targetMB * 1e6) / samples.length / perSampleBytes) - 1);
  const file = join(OUT, `large-${targetMB}MB.zip`);
  const out = createWriteStream(file);
  let written = 0;
  let xmlBytes = 0;
  const zip = new Zip((err, chunk, final) => {
    if (err) throw err;
    out.write(chunk);
    written += chunk.length;
    if (final) out.end(() => console.log(`  large-${targetMB}MB.zip  ${(written / 1e6).toFixed(1)} MB zip, ${(xmlBytes / 1e6).toFixed(1)} MB xml, ${samples.length.toLocaleString()} headphone records`));
  });
  const entry = new ZipDeflate('apple_health_export/export.xml', { level: 6 });
  zip.add(entry);
  for (const c of healthXmlChunks(samples, { devices: devs, exportMs: EXPORT_MS, exportTz: 480, noisePerSample: noise, seed: 3 })) {
    const u = strToU8(c);
    xmlBytes += u.length;
    entry.push(u);
  }
  entry.push(new Uint8Array(0), true);
  zip.end();
}
