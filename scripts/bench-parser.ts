/**
 * Parser benchmark: SoundArchive's specialised scanner vs. the generic SAX parser `saxes`.
 * Both process the same synthetic export (≈ realistic ratio: 1 headphone record per ~25
 * unrelated records). Run:  npm run bench  [sizeMB]
 */
import { SaxesParser } from 'saxes';
import { HealthXmlScanner } from '../src/engine/healthXml';
import { HEADPHONE_TYPE, HEADPHONE_EVENT_TYPE } from '../src/engine/types';
import { generateSamples, healthXmlChunks } from '../src/engine/synthetic';
import { AIRPODS } from './fixture-devices';

const targetMB = Number(process.argv[2] ?? 150);
const chunks: string[] = [];
let size = 0;
let days = 400;
// Grow the time span until the XML reaches the target size.
for (;;) {
  chunks.length = 0;
  size = 0;
  const samples = generateSamples({ seed: 7, startDay: 18000, endDay: 18000 + days, devices: AIRPODS, tz: 480, meanMinutes: 160, skipProb: 0.1, sourceName: 'Bench iPhone' });
  for (const c of healthXmlChunks(samples, { devices: AIRPODS, exportMs: Date.UTC(2030, 0, 1), exportTz: 480, noisePerSample: 25, seed: 3 })) {
    chunks.push(c);
    size += c.length;
  }
  if (size >= targetMB * 1e6 || days > 40000) break;
  days = Math.ceil(days * ((targetMB * 1e6) / size) * 1.02);
}
console.log(`XML size: ${(size / 1e6).toFixed(1)} MB (UTF-16 code units), ${chunks.length} chunks`);

function benchCustom() {
  let hp = 0;
  const t = performance.now();
  const sc = new HealthXmlScanner([HEADPHONE_TYPE, HEADPHONE_EVENT_TYPE], { onTarget: () => hp++, onOtherRecord: () => {} });
  for (const c of chunks) sc.push(c);
  sc.end();
  return { ms: performance.now() - t, hp };
}

function benchSaxes() {
  let hp = 0;
  const t = performance.now();
  const p = new SaxesParser();
  p.on('opentag', (tag) => {
    if (tag.name === 'Record' && (tag.attributes as Record<string, string>).type === HEADPHONE_TYPE) hp++;
  });
  for (const c of chunks) p.write(c);
  p.close();
  return { ms: performance.now() - t, hp };
}

for (let round = 0; round < 2; round++) {
  const a = benchCustom();
  const b = benchSaxes();
  console.log(
    `round ${round + 1}: custom ${a.ms.toFixed(0)} ms (${((size / 1e6) / (a.ms / 1000)).toFixed(0)} MB/s, ${a.hp} hp) | ` +
      `saxes ${b.ms.toFixed(0)} ms (${((size / 1e6) / (b.ms / 1000)).toFixed(0)} MB/s, ${b.hp} hp) | speed-up ×${(b.ms / a.ms).toFixed(1)}`,
  );
}
