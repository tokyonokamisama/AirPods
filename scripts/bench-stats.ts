/**
 * Statistics benchmark: builds the cube and runs typical range queries for N headphone
 * records (default 1,000,000). Run: npx tsx scripts/bench-stats.ts [N]
 */
import { allocTable } from '../src/engine/types';
import { dedupeAndSort } from '../src/engine/dedupe';
import { buildCube } from '../src/stats/cube';
import { queryRange, rollingDose } from '../src/stats/query';
import { mulberry32 } from '../src/engine/synthetic';

const N = Number(process.argv[2] ?? 1_000_000);
const DEV = 6;
const rnd = mulberry32(42);
const t = allocTable(N);
let ms = Date.UTC(2017, 0, 1);
for (let i = 0; i < N; i++) {
  ms += 60_000 + rnd() * 400_000;
  const dur = 30_000 + rnd() * 600_000;
  t.start[i] = ms;
  t.end[i] = ms + dur;
  t.value[i] = 55 + rnd() * 30;
  t.tz[i] = 480;
  t.device[i] = Math.floor(rnd() * DEV);
  t.source[i] = 0;
  t.flags[i] = 0;
}
t.count = N;
const years = (ms - Date.UTC(2017, 0, 1)) / (365 * 86_400_000);
let t0 = performance.now();
const { table } = dedupeAndSort(t);
const tDedupe = performance.now() - t0;
const map = Int32Array.from({ length: DEV }, (_, i) => i);
t0 = performance.now();
const c = buildCube(table, map, DEV);
const tCube = performance.now() - t0;
t0 = performance.now();
const all = queryRange(c, DEV, c.dayMin, c.dayMax);
for (let p = 0; p < DEV; p++) queryRange(c, p, c.dayMin, c.dayMax);
rollingDose(c, DEV, c.dayMin, c.dayMax);
const tQuery = performance.now() - t0;
const mem = (c.secs.byteLength + c.energy.byteLength + c.wsecs.byteLength + c.hist.byteLength) / 1e6;
console.log(`${N.toLocaleString()} records over ${years.toFixed(1)} years, ${DEV} devices`);
console.log(`dedupe+sort ${tDedupe.toFixed(0)} ms | cube ${tCube.toFixed(0)} ms (${mem.toFixed(1)} MB) | all-time queries for 7 rows + dose ${tQuery.toFixed(0)} ms`);
console.log(`check: total ${(all.totalSecs / 3600).toFixed(0)} h, active days ${all.activeDays}`);
