import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { strFromU8, strToU8, gzipSync } from 'fflate';
import { decodeBackup, encodeBackup, isEncryptedBackup, makePayload, payloadToDataset, KDF_ITERATIONS } from '../../src/persist/backup';
import { idbDeleteDatabase, idbGet, idbSet } from '../../src/persist/db';
import { reconcileProfiles, updateProfile } from '../../src/stats/profiles';
import { buildModel } from '../../src/store/model';
import { dailyCsv, deviceSummaryCsv, recordsCsv, toCsv } from '../../src/export/csv';
import { buildPdf } from '../../src/export/pdf';
import { runPipeline } from '../../src/engine/pipeline';
import { bufferByteSource } from '../../src/engine/zip';
import { ImportError } from '../../src/engine/types';
import { sanitizeForLog } from '../../src/lib/privacy';
import { AIRPODS_MAX, AIRPODS_PRO, parseXmlString, sample, utc, xmlFor } from './helpers';
import type { Dataset } from '../../src/engine/dedupe';

async function dataset(): Promise<Dataset> {
  const r = await parseXmlString(
    xmlFor([sample(0, utc(2024, 3, 1, 10), 60, 72.25), sample(1, utc(2024, 3, 2, 21), 30, 65), sample(0, utc(2024, 3, 3, 8), 15, 'bad')], [AIRPODS_PRO, AIRPODS_MAX]),
  );
  return { table: r.table, devices: r.devices, sources: r.sources, events: r.events, imports: [r.report], isDemo: false };
}

describe('backup format', () => {
  it('round-trips a plain .soundarchive backup exactly', async () => {
    const ds = await dataset();
    const profiles = updateProfile(reconcileProfiles(ds.devices, []), 'p:' + ds.devices[0].key, { name: '通勤耳机', purchase: { price: 1899, date: '2023-10-01' } });
    const bytes = await encodeBackup(makePayload(ds, profiles));
    expect(bytes[0]).toBe(0x1f); // gzip
    expect(isEncryptedBackup(bytes)).toBe(false);
    const back = payloadToDataset(await decodeBackup(bytes));
    expect(back.dataset.table.count).toBe(ds.table.count);
    expect(Array.from(back.dataset.table.start)).toEqual(Array.from(ds.table.start));
    expect(Array.from(back.dataset.table.value)).toEqual(Array.from(ds.table.value));
    expect(back.profiles.find((p) => p.name === '通勤耳机')?.purchase?.price).toBe(1899);
    expect(back.lyrics).toEqual([]);
  });

  it('carries user lyric lines in the backup and drops malformed ones', async () => {
    const ds = await dataset();
    const lyrics = [{ id: 'ly1', title: '测试歌曲', text: '测试第一句\n测试第二句', deviceId: 'p:x', createdAt: 5 }];
    const payload = makePayload(ds, reconcileProfiles(ds.devices, []), undefined, lyrics);
    const back = payloadToDataset(await decodeBackup(await encodeBackup(payload)));
    expect(back.lyrics).toEqual([{ id: 'ly1', title: '测试歌曲', artist: undefined, text: '测试第一句\n测试第二句', deviceId: 'p:x', createdAt: 5 }]);
    const bad = payloadToDataset({ ...payload, lyrics: [{ id: 'z', title: 7 }] as never });
    expect(bad.lyrics).toEqual([]);
  });

  it('encrypts with a password (AES-GCM) and rejects a wrong one', async () => {
    const ds = await dataset();
    const bytes = await encodeBackup(makePayload(ds, reconcileProfiles(ds.devices, [])), 'correct horse battery');
    expect(isEncryptedBackup(bytes)).toBe(true);
    const env = JSON.parse(strFromU8(bytes));
    expect(env.kdf.iterations).toBe(KDF_ITERATIONS);
    expect(strFromU8(bytes)).not.toContain('AirPods'); // nothing readable leaks
    await expect(decodeBackup(bytes)).rejects.toMatchObject({ code: 'BACKUP_PASSWORD' });
    await expect(decodeBackup(bytes, 'wrong password')).rejects.toMatchObject({ code: 'BACKUP_PASSWORD' });
    const ok = payloadToDataset(await decodeBackup(bytes, 'correct horse battery'));
    expect(ok.dataset.table.count).toBe(ds.table.count);
    // Tampering is detected by GCM authentication.
    env.data = env.data.slice(0, 40) + (env.data[40] === 'A' ? 'B' : 'A') + env.data.slice(41);
    await expect(decodeBackup(strToU8(JSON.stringify(env)), 'correct horse battery')).rejects.toMatchObject({ code: 'BACKUP_PASSWORD' });
  }, 30_000);

  it('accepts the plain JSON backup variant', async () => {
    const ds = await dataset();
    const json = strToU8(JSON.stringify(makePayload(ds, [])));
    expect((await decodeBackup(json)).dataset.count).toBe(ds.table.count);
  });

  it('rejects malformed or hostile payloads', async () => {
    const ds = await dataset();
    const good = makePayload(ds, reconcileProfiles(ds.devices, []));
    const bad = (mut: (p: Record<string, any>) => void) => {
      const p = JSON.parse(JSON.stringify(good));
      mut(p);
      return gzipSync(strToU8(JSON.stringify(p)));
    };
    await expect(decodeBackup(strToU8('not a backup'))).rejects.toBeInstanceOf(ImportError);
    await expect(decodeBackup(bad((p) => (p.format = 'other')))).rejects.toMatchObject({ code: 'BACKUP_INVALID' });
    await expect(decodeBackup(bad((p) => (p.version = 99)))).rejects.toMatchObject({ code: 'BACKUP_VERSION' });
    await expect(decodeBackup(bad((p) => (p.dataset.count = 5)))).resolves.toBeTruthy(); // count checked when decoding arrays:
    expect(() => payloadToDataset(JSON.parse(JSON.stringify({ ...good, dataset: { ...good.dataset, count: 5 } })))).toThrow(ImportError);
    await expect(decodeBackup(bad((p) => (p.profiles[0].image = 'javascript:alert(1)')))).rejects.toMatchObject({ code: 'BACKUP_INVALID' });
    await expect(decodeBackup(bad((p) => (p.profiles[0].purchase = { price: -5 })))).rejects.toMatchObject({ code: 'BACKUP_INVALID' });
    await expect(decodeBackup(bad((p) => (p.dataset.devices = 'x')))).rejects.toMatchObject({ code: 'BACKUP_INVALID' });
  });

  it('backup files are detected by the import pipeline and not parsed as Health data', async () => {
    const ds = await dataset();
    const bytes = await encodeBackup(makePayload(ds, []));
    await expect(runPipeline(bufferByteSource(bytes), { fileName: 'x.soundarchive', chunkSize: 1024, maxRecords: 10 })).rejects.toMatchObject({ code: 'BACKUP_INVALID' });
  });
});

describe('IndexedDB archive', () => {
  it('saves, loads and fully deletes the local archive', async () => {
    const ds = await dataset();
    await idbSet('archive', { dataset: ds, profiles: [], savedAt: 1 });
    const back = await idbGet<{ dataset: Dataset }>('archive');
    expect(back?.dataset.table.count).toBe(ds.table.count);
    expect(back?.dataset.table.start).toBeInstanceOf(Float64Array);
    await idbDeleteDatabase();
    expect(await idbGet('archive')).toBeUndefined();
  });

  it('stores only headphone records — nothing from unrelated Health records', async () => {
    const ds = await dataset();
    const serialized = JSON.stringify({ devices: ds.devices, sources: ds.sources, events: ds.events, imports: ds.imports });
    expect(serialized).not.toContain('StepCount');
    expect(serialized).not.toContain('HeartRate');
    expect(serialized).not.toContain('Apple Watch');
    expect(serialized).not.toContain('DateOfBirth');
  });
});

describe('exports', () => {
  it('CSV is UTF-8 with BOM and neutralises formula injection', async () => {
    const blob = toCsv([['a', '=HYPERLINK("x")', '-12.5', '@cmd', 'x,y']]);
    const head = new Uint8Array(await blob.arrayBuffer()).slice(0, 3);
    expect(Array.from(head)).toEqual([0xef, 0xbb, 0xbf]); // UTF-8 BOM (Blob.text() strips it when decoding)
    const text = await blob.text();
    expect(text).toContain(`'=HYPERLINK`);
    expect(text).toContain(`'@cmd`);
    expect(text).toContain(',-12.5,');
    expect(text).toContain('"x,y"');
  });

  it('daily / device / record CSVs contain correct numbers and round-trip through the importer', async () => {
    const ds = await dataset();
    const profiles = reconcileProfiles(ds.devices, []);
    const m = buildModel(ds, profiles);
    const daily = await dailyCsv(m, m.firstDay, m.lastDay).text();
    expect(daily).toContain('2024-03-01,60.0');
    const dev = await deviceSummaryCsv(m, m.firstDay, m.lastDay).text();
    expect(dev).toContain('AirPods Pro');
    const raw = await recordsCsv(m).text();
    const re = await runPipeline(bufferByteSource(strToU8(raw)), { fileName: 'r.csv', chunkSize: 1 << 20, maxRecords: 100 });
    expect(re.table.count).toBe(ds.table.count);
    expect(Array.from(re.table.start)).toEqual(Array.from(ds.table.start));
    expect(re.report.invalidValues).toBe(1);
  });

  it('PDF writer produces a structurally valid PDF', async () => {
    // Minimal JPEG-like payload: the writer embeds bytes verbatim.
    const fakeJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 0xff, 0xd9]);
    const blob = buildPdf([
      { jpeg: fakeJpeg, width: 10, height: 14 },
      { jpeg: fakeJpeg, width: 10, height: 14 },
    ]);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const text = new TextDecoder('latin1').decode(bytes);
    expect(text.startsWith('%PDF-1.4')).toBe(true);
    expect(text).toContain('/Count 2');
    expect(text.trimEnd().endsWith('%%EOF')).toBe(true);
    // xref offsets point at "N 0 obj".
    const xrefPos = Number(/startxref\n(\d+)/.exec(text)![1]);
    expect(text.slice(xrefPos, xrefPos + 4)).toBe('xref');
    const offsets = [...text.slice(xrefPos).matchAll(/(\d{10}) 00000 n/g)].map((m) => Number(m[1]));
    offsets.forEach((o, i) => expect(text.slice(o, o + `${i + 1} 0 obj`.length)).toBe(`${i + 1} 0 obj`));
  });
});

describe('privacy of diagnostics', () => {
  it('error messages and log sanitising never include record content', async () => {
    const xml = xmlFor([sample(0, utc(2024, 3, 1, 10), 60, 72.5)]).replace('<HealthData', '<NotHealth').replace('</HealthData>', '</NotHealth>');
    try {
      await parseXmlString(xml);
      expect.unreachable();
    } catch (e) {
      const msg = String((e as Error).message);
      expect(msg).not.toContain('AirPods');
      expect(msg).not.toContain('2024-03');
      expect(msg).not.toContain('72.5');
    }
    const err = new ImportError('XML_MALFORMED', 'offset 12');
    expect(sanitizeForLog(err)).toBe('ImportError(XML_MALFORMED)');
    expect(sanitizeForLog({ start: 1, device: 'AirPods' })).toBe('[Object]');
    expect(sanitizeForLog('x'.repeat(500)).length).toBeLessThan(130);
  });
});
