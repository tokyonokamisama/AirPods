import { describe, expect, it } from 'vitest';
import { strToU8 } from 'fflate';
import { formatHealthDate, localDay, parseHealthDate } from '../../src/engine/dates';
import { parseDeviceString } from '../../src/engine/deviceString';
import { identifyDevice, productPhoto } from '../../src/engine/catalog';
import { HealthXmlScanner, decodeEntities } from '../../src/engine/healthXml';
import { ImportError, HEADPHONE_TYPE } from '../../src/engine/types';
import { bufferByteSource, listZipEntries } from '../../src/engine/zip';
import { runPipeline } from '../../src/engine/pipeline';
import { mergeDatasets } from '../../src/engine/dedupe';
import { AIRPODS_MAX, AIRPODS_PRO, parseXmlString, parseZip, sample, utc, xmlFor, zipOf } from './helpers';
import { DOCTYPE } from '../../src/engine/synthetic';

describe('dates', () => {
  it('parses Apple export format with offset', () => {
    const d = parseHealthDate('2023-06-01 08:15:42 +0800');
    expect(d.tz).toBe(480);
    expect(d.ms).toBe(Date.UTC(2023, 5, 1, 0, 15, 42));
  });
  it('parses negative offsets and ISO', () => {
    expect(parseHealthDate('2023-03-12 01:59:59 -0800').ms).toBe(Date.UTC(2023, 2, 12, 9, 59, 59));
    expect(parseHealthDate('2023-03-12T01:59:59-07:00').tz).toBe(-420);
    expect(parseHealthDate('2023-03-12T01:59:59.250Z').ms).toBe(Date.UTC(2023, 2, 12, 1, 59, 59, 250));
  });
  it('rejects garbage and impossible dates', () => {
    expect(parseHealthDate('nope').ms).toBeNaN();
    expect(parseHealthDate('2023-02-31 10:00:00 +0000').ms).toBeNaN();
    expect(parseHealthDate('2023-13-01 10:00:00 +0000').ms).toBeNaN();
    expect(parseHealthDate('2023-01-01 10:00:00 +9900').ms).toBeNaN();
    expect(parseHealthDate(undefined).ms).toBeNaN();
  });
  it('round-trips format → parse', () => {
    const ms = Date.UTC(2022, 10, 5, 17, 3, 9);
    for (const tz of [480, -300, 0, 345, -570]) {
      const p = parseHealthDate(formatHealthDate(ms, tz));
      expect(p.ms).toBe(ms);
      expect(p.tz).toBe(tz);
    }
  });
  it('localDay respects the offset (cross-midnight)', () => {
    const ms = Date.UTC(2023, 0, 1, 17, 0); // 01:00 next day in +0800
    expect(localDay(ms, 480)).toBe(localDay(Date.UTC(2023, 0, 2), 0));
    expect(localDay(ms, 0)).toBe(localDay(Date.UTC(2023, 0, 1), 0));
  });
});

describe('device string', () => {
  it('parses HKDevice description and fingerprints identifiers', () => {
    const d = parseDeviceString(
      '<<HKDevice: 0x2832d2b20>, name:AirPods Pro, manufacturer:Apple Inc., model:0x200e, localIdentifier:D8-1C-79-11-22-33-headphone, >',
      'iPhone',
    );
    expect(d.name).toBe('AirPods Pro');
    expect(d.manufacturer).toBe('Apple Inc.');
    expect(d.model).toBe('0x200e');
    expect(d.idFingerprint).toMatch(/^[0-9a-f]{13}$/);
    expect(d.key).toBe(`id:${d.idFingerprint}`);
    expect(JSON.stringify(d)).not.toContain('79-11-22-33');
    expect(d.idMasked).toBe('D8-1C••••••••');
    expect(d.fieldKeys).toEqual(['name', 'manufacturer', 'model', 'localIdentifier']);
  });
  it('handles missing device attribute', () => {
    const d = parseDeviceString(undefined, 'My iPhone');
    expect(d.missing).toBe(true);
    expect(d.key).toBe('src:My iPhone');
  });
  it('handles plain names and odd formats', () => {
    expect(parseDeviceString('Sony WH-1000XM5', undefined).name).toBe('Sony WH-1000XM5');
    const d = parseDeviceString('<<HKDevice: 0x1>, name:Bose QC, Ultra, manufacturer:Bose, >', undefined);
    expect(d.name).toBe('Bose QC, Ultra');
    expect(d.manufacturer).toBe('Bose');
  });
});

describe('identification', () => {
  it('model code + name agree → high', () => {
    const r = identifyDevice({ name: 'AirPods Pro', model: '0x200E', missing: false });
    expect(r.modelId).toBe('airpods-pro-1');
    expect(r.confidence).toBe('high');
  });
  it('bare AirPods name never claims a generation', () => {
    const r = identifyDevice({ name: '小明的AirPods', manufacturer: 'Apple Inc.', missing: false });
    expect(r.confidence).toBe('low');
    expect(r.evidence.join()).toContain('无法确定具体代数');
  });
  it('renamed device with known code → medium via code', () => {
    const r = identifyDevice({ name: '小白', model: '0x200a', missing: false });
    expect(r.modelId).toBe('airpods-max');
    expect(r.confidence).toBe('medium');
  });
  it('unverified codes are at most low', () => {
    expect(identifyDevice({ model: '0x2027', missing: false }).confidence).toBe('low');
  });
  it('unknown and missing', () => {
    expect(identifyDevice({ missing: true }).modelId).toBe('unknown');
    expect(identifyDevice({ manufacturer: 'Apple Inc.', missing: false }).modelId).toBe('unknown');
    expect(identifyDevice({ name: 'JBL Tune', missing: false }).modelId).toBe('bluetooth-generic');
    expect(identifyDevice({ name: 'Redmi AirDots 3 Pro', missing: false }).modelId).toBe('redmi-airdots-3-pro');
    expect(identifyDevice({ name: 'Redmi AirDots 3 Pro 原神版', missing: false }).modelId).toBe('redmi-airdots-3-pro-genshin');
    expect(identifyDevice({ name: 'Redmi Buds 4', missing: false })).toMatchObject({ modelId: 'xiaomi-generic', confidence: 'low' });
    expect(identifyDevice({ name: 'Sony WF-1000XM4', missing: false }).modelId).toBe('sony-generic');
  });
});

describe('official product photos', () => {
  it('shows a photo only when it depicts the identified product', () => {
    expect(productPhoto('airpods-pro-2', 'high')).toBe('airpods-pro-2');
    expect(productPhoto('airpods-pro-3', 'low')).toBe('airpods-pro-3'); // Pro family look is shared
    expect(productPhoto('airpods-3', 'medium')).toBe('airpods-3');
    expect(productPhoto('airpods-5', 'medium')).toBe('airpods-5');
    // Generation unknown → AirPods 2/3/4 look different → no photo.
    expect(productPhoto('airpods-2', 'low')).toBeNull();
    expect(productPhoto('unknown', 'unknown')).toBeNull();
    expect(productPhoto('airpods-pro-2', 'unknown')).toBeNull();
    // Third-party devices never get an Apple photo.
    expect(productPhoto('sony-generic', 'low')).toBeNull();
    expect(productPhoto('beats-studio-buds', 'high')).toBeNull();
    expect(productPhoto('redmi-airdots-3-pro-genshin', 'medium')).toBe('redmi-airdots-3-pro-genshin');
    expect(productPhoto('redmi-airdots-3-pro', 'medium')).toBeNull(); // no official photo bundled for the regular edition
    // AirPods Max: photo per colour, only for colours Apple currently photographs.
    expect(productPhoto('airpods-max', 'high', 'orange')).toBe('airpods-max-orange');
    expect(productPhoto('airpods-max', 'high')).toBe('airpods-max-midnight');
    expect(productPhoto('airpods-max', 'high', 'silver')).toBeNull();
  });
  it('recognises new models by name', () => {
    expect(identifyDevice({ name: 'AirPods Max 2', missing: false }).modelId).toBe('airpods-max-2');
    expect(identifyDevice({ name: 'AirPods 5', missing: false }).modelId).toBe('airpods-5');
  });
});

describe('xml scanner', () => {
  it('decodes only predefined entities', () => {
    expect(decodeEntities('&lt;a&gt; &amp; &quot;&apos; &#65;&#x42; &custom;')).toBe(`<a> & "' AB &custom;`);
  });

  it('extracts headphone records and ignores the rest', async () => {
    const s = [sample(0, utc(2023, 5, 1, 9), 30, 72.5), sample(1, utc(2023, 5, 1, 20), 10, 65)];
    const r = await parseXmlString(xmlFor(s, [AIRPODS_PRO, AIRPODS_MAX], 3));
    expect(r.table.count).toBe(2);
    expect(r.report.headphoneRecords).toBe(2);
    expect(r.report.ignoredOtherRecords).toBe(6);
    expect(r.devices.map((d) => d.name).sort()).toEqual(['AirPods Max', 'AirPods Pro']);
    expect(r.report.locale).toBe('zh_CN');
    expect(r.report.exportDate).toContain('2030-01-01');
    expect(r.report.truncated).toBe(false);
  });

  it('is independent of chunk boundaries', async () => {
    const s = Array.from({ length: 40 }, (_, i) => sample(i % 2, utc(2023, 5, 1 + (i % 20), 8 + (i % 10)), 7 + i, 60 + i / 3));
    const xml = xmlFor(s);
    const ref = await parseXmlString(xml, 1 << 20);
    for (const cs of [1, 7, 61, 333, 4096]) {
      const r = await parseXmlString(xml, cs);
      expect(r.table.count).toBe(ref.table.count);
      expect(Array.from(r.table.start)).toEqual(Array.from(ref.table.start));
      expect(Array.from(r.table.value)).toEqual(Array.from(ref.table.value));
    }
  });

  it('handles multi-byte UTF-8 split across chunks', async () => {
    const devs = [{ ...AIRPODS_PRO, name: '小明的 AirPods Pro 🎧' }];
    const r = await parseXmlString(xmlFor([sample(0, utc(2023, 1, 1, 10), 5)], devs), 3);
    expect(r.devices[0].name).toBe('小明的 AirPods Pro 🎧');
  });

  it('tolerates attribute order, single quotes and ">" inside values', () => {
    const got: Record<string, string>[] = [];
    const sc = new HealthXmlScanner([HEADPHONE_TYPE], {
      onTarget: (_t, a) => got.push(a),
      onOtherRecord: () => {},
    });
    sc.push(`<HealthData><Record value='70' startDate="2023-01-01 10:00:00 +0000" note="a>b" type='${HEADPHONE_TYPE}' endDate="2023-01-01 10:05:00 +0000"/></HealthData>`);
    sc.end();
    expect(got).toHaveLength(1);
    expect(got[0].note).toBe('a>b');
    expect(got[0].value).toBe('70');
  });

  it('does not expand entities defined in the DOCTYPE (billion laughs / XXE)', async () => {
    const xml = `<?xml version="1.0"?>
<!DOCTYPE HealthData [
 <!ENTITY lol "lol">
 <!ENTITY lol2 "&lol;&lol;&lol;&lol;&lol;&lol;&lol;&lol;&lol;&lol;">
 <!ENTITY lol3 "&lol2;&lol2;&lol2;&lol2;&lol2;&lol2;&lol2;&lol2;&lol2;&lol2;">
 <!ENTITY xxe SYSTEM "file:///etc/passwd">
]>
<HealthData locale="en_US">
 <Record type="${HEADPHONE_TYPE}" sourceName="&xxe;&lol3;" unit="dBASPL" startDate="2023-01-01 10:00:00 +0000" endDate="2023-01-01 10:05:00 +0000" value="70"/>
</HealthData>`;
    const r = await parseXmlString(xml);
    expect(r.table.count).toBe(1);
    expect(r.sources[0].name).toBe('&xxe;&lol3;');
  });

  it('rejects non-Health XML and oversized tags', async () => {
    await expect(parseXmlString('<?xml version="1.0"?><svg></svg>')).rejects.toMatchObject({ code: 'XML_NOT_HEALTH' });
    const huge = `<HealthData><Record type="x" a="${'x'.repeat(5 * 1024 * 1024)}`;
    await expect(parseXmlString(huge, 1 << 20)).rejects.toMatchObject({ code: 'XML_TAG_TOO_LARGE' });
  });

  it('marks truncated files but keeps complete records', async () => {
    const xml = xmlFor([sample(0, utc(2023, 1, 1, 10), 5), sample(0, utc(2023, 1, 2, 10), 5)]);
    const cut = xml.slice(0, xml.lastIndexOf('<Record') + 40);
    const r = await parseXmlString(cut);
    expect(r.report.truncated).toBe(true);
    expect(r.table.count).toBeGreaterThanOrEqual(1);
  });

  it('flags invalid records and values', async () => {
    const s = [
      sample(0, utc(2023, 1, 1, 10), 5, 'abc'),
      sample(0, utc(2023, 1, 1, 11), 5, 999),
      sample(0, utc(2023, 1, 1, 12), 5, -3),
      sample(0, utc(2023, 1, 1, 13), 0, 70),
      { ...sample(0, utc(2023, 1, 1, 14), 5, 70), end: utc(2023, 1, 1, 0) },
      { ...sample(0, utc(2023, 1, 1, 15), 60 * 13, 70) },
      sample(0, utc(2023, 1, 1, 16), 5, 70),
    ];
    const r = await parseXmlString(xmlFor(s));
    expect(r.report.headphoneRecords).toBe(7);
    expect(r.report.invalidValues).toBe(3);
    expect(r.report.zeroDuration).toBe(1);
    expect(r.report.invalidRecords).toBe(2);
    expect(r.table.count).toBe(4);
  });

  it('removes exact duplicates and counts overlaps', async () => {
    const a = sample(0, utc(2023, 1, 1, 10), 30, 70);
    const b = sample(0, utc(2023, 1, 1, 10, 20), 30, 72);
    const r = await parseXmlString(xmlFor([a, a, { ...a, source: 'Other source' }, b]));
    expect(r.report.duplicateRecords).toBe(2);
    expect(r.report.overlapMerged).toBe(1);
    expect(r.table.count).toBe(2);
  });

  it('collects exposure events and metadata keys', async () => {
    const xml = xmlFor([sample(0, utc(2023, 1, 1, 10), 5)]).replace(
      '</HealthData>',
      `<Record type="HKCategoryTypeIdentifierHeadphoneAudioExposureEvent" sourceName="x" startDate="2023-01-05 10:00:00 +0800" endDate="2023-01-05 10:00:00 +0800" value="HKCategoryValueHeadphoneAudioExposureEventSevenDayLimit"><MetadataEntry key="HKMetadataKeyAudioExposureLevel" value="100"/></Record></HealthData>`,
    );
    const r = await parseXmlString(xml);
    expect(r.events).toHaveLength(1);
    expect(r.events[0].value).toContain('SevenDayLimit');
    expect(r.report.metadataKeys.HKMetadataKeyAudioExposureLevel).toBe(1);
    expect(r.report.metadataKeys.HKMetadataKeySyncVersion).toBe(1);
  });
});

describe('zip', () => {
  const xml = xmlFor([sample(0, utc(2023, 5, 1, 9), 30), sample(1, utc(2023, 5, 2, 9), 30)]);

  it('finds export.xml inside apple_health_export/ and ignores export_cda.xml', async () => {
    const z = zipOf({
      'apple_health_export/export_cda.xml': '<ClinicalDocument/>',
      'apple_health_export/workout-routes/route_1.gpx': '<gpx/>',
      'apple_health_export/export.xml': xml,
    });
    const r = await parseZip(z, 1024);
    expect(r.table.count).toBe(2);
    expect(r.report.entryName).toBe('apple_health_export/export.xml');
  });

  it('finds a localized export file name by sniffing', async () => {
    const z = zipOf({ 'apple_health_export/导出.xml': xml, 'apple_health_export/导出_cda.xml': '<x/>' });
    const r = await parseZip(z);
    expect(r.table.count).toBe(2);
  });

  it('works with stored (uncompressed) entries', async () => {
    const r = await parseZip(zipOf({ 'export.xml': xml }, 0), 333);
    expect(r.table.count).toBe(2);
  });

  it('ignores path-traversal entries', async () => {
    const z = zipOf({ '../../evil/export.xml': xml });
    const entries = await listZipEntries(bufferByteSource(z));
    expect(entries[0].unsafe).toBe(true);
    await expect(parseZip(z)).rejects.toMatchObject({ code: 'ZIP_NO_EXPORT' });
  });

  it('rejects corrupt archives', async () => {
    const z = zipOf({ 'export.xml': xml });
    const broken = z.slice();
    // Corrupt the deflate stream.
    for (let i = 60; i < 200; i++) broken[i] ^= 0x5a;
    await expect(parseZip(broken)).rejects.toBeInstanceOf(ImportError);
    await expect(parseZip(z.slice(0, z.length - 30))).rejects.toMatchObject({ code: 'NOT_ZIP' });
    await expect(runPipeline(bufferByteSource(new Uint8Array(0)), { fileName: 'x.zip', chunkSize: 1024, maxRecords: 10 })).rejects.toMatchObject({ code: 'EMPTY_FILE' });
  });

  it('aborts zip bombs (inflated size beyond declared size)', async () => {
    const bombXml = `${DOCTYPE}<HealthData locale="en">${' '.repeat(3 * 1024 * 1024)}</HealthData>`;
    const z = zipOf({ 'export.xml': bombXml });
    // Lie about the uncompressed size in the central directory: claim 1000 bytes.
    const view = new DataView(z.buffer, z.byteOffset, z.byteLength);
    for (let i = z.length - 22; i >= 0; i--) {
      if (view.getUint32(i, true) === 0x02014b50) {
        view.setUint32(i + 24, 1000, true);
        break;
      }
    }
    await expect(parseZip(z)).rejects.toMatchObject({ code: 'ZIP_BOMB' });
  });

  it('reads ZIP64 archives', async () => {
    const r = await parseZip(buildZip64Stored('apple_health_export/export.xml', strToU8(xml)));
    expect(r.table.count).toBe(2);
  });

  it('cancels', async () => {
    const z = zipOf({ 'export.xml': xml });
    await expect(
      runPipeline(bufferByteSource(z), { fileName: 'export.zip', chunkSize: 16, maxRecords: 1e6, shouldCancel: () => true }),
    ).rejects.toMatchObject({ code: 'CANCELLED' });
  });
});

describe('multi-import merge', () => {
  it('re-importing the same export does not double anything', async () => {
    const s = [sample(0, utc(2023, 5, 1, 9), 30), sample(1, utc(2023, 5, 2, 9), 30)];
    const a = await parseXmlString(xmlFor(s));
    const b = await parseXmlString(xmlFor(s));
    const ds = (p: typeof a) => ({ table: p.table, devices: p.devices, sources: p.sources, events: p.events, imports: [p.report], isDemo: false });
    const m = mergeDatasets(ds(a), ds(b));
    expect(m.dataset.table.count).toBe(2);
    expect(m.duplicates).toBe(2);
    expect(m.addedRecords).toBe(0);
    expect(m.dataset.devices).toHaveLength(2);
  });
  it('incremental import adds only new records', async () => {
    const s1 = [sample(0, utc(2023, 5, 1, 9), 30)];
    const s2 = [sample(0, utc(2023, 5, 1, 9), 30), sample(0, utc(2023, 6, 1, 9), 30), sample(1, utc(2023, 6, 2, 9), 30)];
    const a = await parseXmlString(xmlFor(s1, [AIRPODS_PRO]));
    const b = await parseXmlString(xmlFor(s2, [AIRPODS_PRO, AIRPODS_MAX]));
    const ds = (p: typeof a) => ({ table: p.table, devices: p.devices, sources: p.sources, events: p.events, imports: [p.report], isDemo: false });
    const m = mergeDatasets(ds(a), ds(b));
    expect(m.dataset.table.count).toBe(3);
    expect(m.addedRecords).toBe(2);
  });
});

describe('csv import', () => {
  it('imports aliases, durations and flags missing offsets', async () => {
    const csv = `开始时间,时长(分钟),分贝,设备\n2023-05-01 09:00:00 +0800,30,70.5,AirPods Pro\n2023-05-01 10:00:00,15,abc,Sony WH-1000XM5\n`;
    const r = await runPipeline(bufferByteSource(strToU8(csv)), { fileName: 'h.csv', chunkSize: 1024, maxRecords: 100 });
    expect(r.table.count).toBe(2);
    expect(r.report.invalidValues).toBe(1);
    expect(r.report.warnings.some((w) => w.startsWith('CSV_NO_OFFSET'))).toBe(true);
    expect(r.table.end[0] - r.table.start[0]).toBe(30 * 60_000);
  });
  it('rejects CSV without required columns', async () => {
    await expect(runPipeline(bufferByteSource(strToU8('a,b\n1,2\n')), { fileName: 'h.csv', chunkSize: 1024, maxRecords: 100 })).rejects.toMatchObject({
      code: 'CSV_INVALID',
    });
  });
});

/** Builds a ZIP64-format archive with one stored entry (all 32-bit fields = 0xFFFFFFFF). */
function buildZip64Stored(name: string, data: Uint8Array): Uint8Array {
  const nameB = strToU8(name);
  const parts: Uint8Array[] = [];
  const le = (n: number, bytes: number) => {
    const b = new Uint8Array(bytes);
    let v = BigInt(n);
    for (let i = 0; i < bytes; i++) {
      b[i] = Number(v & 0xffn);
      v >>= 8n;
    }
    return b;
  };
  const cat = (...a: Uint8Array[]) => {
    const n = a.reduce((s, x) => s + x.length, 0);
    const o = new Uint8Array(n);
    let p = 0;
    for (const x of a) {
      o.set(x, p);
      p += x.length;
    }
    return o;
  };
  const extraLocal = cat(le(1, 2), le(16, 2), le(data.length, 8), le(data.length, 8));
  const lfh = cat(le(0x04034b50, 4), le(45, 2), le(0x800, 2), le(0, 2), le(0, 4), le(0, 4), le(0xffffffff, 4), le(0xffffffff, 4), le(nameB.length, 2), le(extraLocal.length, 2), nameB, extraLocal);
  parts.push(lfh, data);
  const cdOffset = lfh.length + data.length;
  const extraCd = cat(le(1, 2), le(24, 2), le(data.length, 8), le(data.length, 8), le(0, 8));
  const cdh = cat(
    le(0x02014b50, 4), le(45, 2), le(45, 2), le(0x800, 2), le(0, 2), le(0, 4), le(0, 4),
    le(0xffffffff, 4), le(0xffffffff, 4), le(nameB.length, 2), le(extraCd.length, 2), le(0, 2), le(0, 2), le(0, 2), le(0, 4),
    le(0xffffffff, 4), nameB, extraCd,
  );
  parts.push(cdh);
  const z64Offset = cdOffset + cdh.length;
  const z64 = cat(le(0x06064b50, 4), le(44, 8), le(45, 2), le(45, 2), le(0, 4), le(0, 4), le(1, 8), le(1, 8), le(cdh.length, 8), le(cdOffset, 8));
  const loc = cat(le(0x07064b50, 4), le(0, 4), le(z64Offset, 8), le(1, 4));
  const eocd = cat(le(0x06054b50, 4), le(0, 2), le(0, 2), le(0xffff, 2), le(0xffff, 2), le(0xffffffff, 4), le(0xffffffff, 4), le(0, 2));
  parts.push(z64, loc, eocd);
  return cat(...parts);
}
