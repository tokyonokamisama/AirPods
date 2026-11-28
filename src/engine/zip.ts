/**
 * Minimal, defensive, random-access ZIP reader.
 *
 * Why not unzip the whole archive?  Apple Health exports can be several GB once inflated
 * (workout routes, ECG CSVs, export_cda.xml …). We only need ONE entry (export.xml), so we:
 *   1. read the End-Of-Central-Directory record from the tail of the file (supports ZIP64),
 *   2. read the central directory to list entries (bounded size),
 *   3. stream exactly one entry: File.slice() chunks → fflate streaming Inflate → consumer.
 * Peak memory ≈ one compressed chunk + one inflated chunk, independent of file size.
 *
 * Security:
 *   - entry names are never used as file-system paths (nothing is written to disk); entries
 *     with absolute paths or ".." segments are still flagged `unsafe` and ignored.
 *   - inflated output is capped by an absolute limit, by the declared size (+slack) and by a
 *     compression-ratio limit → ZIP bombs abort early.
 *   - encrypted entries and unknown compression methods are rejected.
 *   - central directory size and entry count are bounded.
 */
import { Inflate } from 'fflate';
import { ImportError } from './types';

export interface ByteSource {
  readonly size: number;
  read(offset: number, length: number): Promise<Uint8Array>;
}

export function fileByteSource(file: Blob): ByteSource {
  return {
    size: file.size,
    async read(offset, length) {
      const end = Math.min(file.size, offset + length);
      try {
        return new Uint8Array(await file.slice(offset, end).arrayBuffer());
      } catch {
        throw new ImportError('READ_FAILED', `offset ${offset}`);
      }
    },
  };
}

export function bufferByteSource(buf: Uint8Array): ByteSource {
  return {
    size: buf.byteLength,
    async read(offset, length) {
      return buf.subarray(offset, Math.min(buf.byteLength, offset + length));
    },
  };
}

export interface ZipEntry {
  name: string;
  method: number;
  flags: number;
  compressedSize: number;
  uncompressedSize: number;
  localHeaderOffset: number;
  unsafe: boolean;
  isDirectory: boolean;
}

export const ZIP_LIMITS = {
  maxCentralDirectoryBytes: 64 * 1024 * 1024,
  maxEntries: 500_000,
  /** Absolute cap of inflated bytes for one entry. */
  maxInflatedBytes: 24 * 1024 * 1024 * 1024,
  /** Health XML typically compresses 10–25×. Anything far beyond is treated as a bomb. */
  maxRatio: 250,
  /** Ratio limit only applies after this many inflated bytes (tiny files can have huge ratios). */
  ratioGraceBytes: 64 * 1024 * 1024,
};

const SIG_EOCD = 0x06054b50;
const SIG_ZIP64_LOCATOR = 0x07064b50;
const SIG_ZIP64_EOCD = 0x06064b50;
const SIG_CDH = 0x02014b50;
const SIG_LFH = 0x04034b50;

function u16(b: Uint8Array, o: number) {
  return b[o] | (b[o + 1] << 8);
}
function u32(b: Uint8Array, o: number) {
  return (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
}
function u64(b: Uint8Array, o: number) {
  const lo = u32(b, o);
  const hi = u32(b, o + 4);
  if (hi > 0x1fffff) throw new ImportError('ZIP_CORRUPT', 'u64 overflow');
  return hi * 0x1_0000_0000 + lo;
}

export async function isZip(src: ByteSource): Promise<boolean> {
  if (src.size < 22) return false;
  const head = await src.read(0, 4);
  return u32(head, 0) === SIG_LFH || u32(head, 0) === SIG_EOCD;
}

const utf8 = new TextDecoder('utf-8', { fatal: false });

function sanitizeName(raw: string): { name: string; unsafe: boolean } {
  const name = raw.replace(/\\/g, '/');
  const unsafe =
    name.startsWith('/') ||
    /^[a-zA-Z]:/.test(name) ||
    name.split('/').some((seg) => seg === '..') ||
    name.includes('\0');
  return { name, unsafe };
}

export async function listZipEntries(src: ByteSource): Promise<ZipEntry[]> {
  if (src.size < 22) throw new ImportError('NOT_ZIP', 'too small');
  const tailLen = Math.min(src.size, 22 + 0xffff + 20);
  const tailStart = src.size - tailLen;
  const tail = await src.read(tailStart, tailLen);
  let eocd = -1;
  for (let i = tail.length - 22; i >= 0; i--) {
    if (u32(tail, i) === SIG_EOCD) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new ImportError('NOT_ZIP', 'no EOCD');

  let entries = u16(tail, eocd + 10);
  let cdSize = u32(tail, eocd + 12);
  let cdOffset = u32(tail, eocd + 16);

  // ZIP64?
  if (entries === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) {
    const loc = eocd - 20;
    if (loc < 0 || u32(tail, loc) !== SIG_ZIP64_LOCATOR) throw new ImportError('ZIP_CORRUPT', 'zip64 locator');
    const z64Offset = u64(tail, loc + 8);
    const z64 = await src.read(z64Offset, 56);
    if (u32(z64, 0) !== SIG_ZIP64_EOCD) throw new ImportError('ZIP_CORRUPT', 'zip64 eocd');
    entries = u64(z64, 32);
    cdSize = u64(z64, 40);
    cdOffset = u64(z64, 48);
  }

  if (entries > ZIP_LIMITS.maxEntries) throw new ImportError('ZIP_CORRUPT', 'too many entries');
  if (cdSize > ZIP_LIMITS.maxCentralDirectoryBytes) throw new ImportError('ZIP_CORRUPT', 'central directory too large');
  if (cdOffset + cdSize > src.size) throw new ImportError('ZIP_CORRUPT', 'central directory out of range');

  const cd = await src.read(cdOffset, cdSize);
  const out: ZipEntry[] = [];
  let p = 0;
  for (let n = 0; n < entries; n++) {
    if (p + 46 > cd.length || u32(cd, p) !== SIG_CDH) throw new ImportError('ZIP_CORRUPT', `cdh #${n}`);
    const flags = u16(cd, p + 8);
    const method = u16(cd, p + 10);
    let compressedSize = u32(cd, p + 20);
    let uncompressedSize = u32(cd, p + 24);
    const nameLen = u16(cd, p + 28);
    const extraLen = u16(cd, p + 30);
    const commentLen = u16(cd, p + 32);
    let localHeaderOffset = u32(cd, p + 42);
    if (p + 46 + nameLen + extraLen + commentLen > cd.length) throw new ImportError('ZIP_CORRUPT', 'cdh bounds');
    const rawName = utf8.decode(cd.subarray(p + 46, p + 46 + nameLen));

    // ZIP64 extended information extra field.
    let e = p + 46 + nameLen;
    const eEnd = e + extraLen;
    while (e + 4 <= eEnd) {
      const id = u16(cd, e);
      const sz = u16(cd, e + 2);
      if (id === 0x0001) {
        let q = e + 4;
        if (uncompressedSize === 0xffffffff && q + 8 <= e + 4 + sz) {
          uncompressedSize = u64(cd, q);
          q += 8;
        }
        if (compressedSize === 0xffffffff && q + 8 <= e + 4 + sz) {
          compressedSize = u64(cd, q);
          q += 8;
        }
        if (localHeaderOffset === 0xffffffff && q + 8 <= e + 4 + sz) {
          localHeaderOffset = u64(cd, q);
          q += 8;
        }
      }
      e += 4 + sz;
    }

    const { name, unsafe } = sanitizeName(rawName);
    out.push({
      name,
      method,
      flags,
      compressedSize,
      uncompressedSize,
      localHeaderOffset,
      unsafe,
      isDirectory: name.endsWith('/'),
    });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}

export interface StreamEntryOptions {
  chunkSize: number;
  onChunk: (data: Uint8Array) => void | Promise<void>;
  onProgress?: (compressedRead: number, inflated: number) => void;
  shouldCancel?: () => boolean;
  /** Stop after this many inflated bytes (used for sniffing). */
  stopAfter?: number;
}

/** Streams the inflated bytes of one entry to `onChunk`. Returns total inflated bytes. */
export async function streamZipEntry(src: ByteSource, entry: ZipEntry, opts: StreamEntryOptions): Promise<number> {
  if (entry.flags & 0x1) throw new ImportError('ZIP_ENCRYPTED');
  if (entry.method !== 0 && entry.method !== 8) throw new ImportError('ZIP_UNSUPPORTED_METHOD', `method ${entry.method}`);
  const lfh = await src.read(entry.localHeaderOffset, 30);
  if (lfh.length < 30 || u32(lfh, 0) !== SIG_LFH) throw new ImportError('ZIP_CORRUPT', 'local header');
  const dataStart = entry.localHeaderOffset + 30 + u16(lfh, 26) + u16(lfh, 28);
  const dataEnd = dataStart + entry.compressedSize;
  if (dataEnd > src.size) throw new ImportError('ZIP_CORRUPT', 'entry exceeds file');

  const declared = entry.uncompressedSize;
  const hardCap = Math.min(
    ZIP_LIMITS.maxInflatedBytes,
    declared > 0 ? declared + Math.max(1 << 20, declared * 0.01) : ZIP_LIMITS.maxInflatedBytes,
  );

  let inflated = 0;
  let compressedRead = 0;
  let stopped = false;
  const pending: Uint8Array[] = [];

  const checkLimits = (n: number) => {
    inflated += n;
    if (inflated > hardCap) throw new ImportError('ZIP_BOMB', 'inflated size exceeds limit');
    if (inflated > ZIP_LIMITS.ratioGraceBytes && compressedRead > 0 && inflated / compressedRead > ZIP_LIMITS.maxRatio) {
      throw new ImportError('ZIP_BOMB', 'compression ratio exceeds limit');
    }
  };

  const inflater =
    entry.method === 8
      ? new Inflate((chunk) => {
          if (chunk.length) {
            checkLimits(chunk.length);
            pending.push(chunk);
          }
        })
      : null;

  for (let off = dataStart; off < dataEnd && !stopped; off += opts.chunkSize) {
    if (opts.shouldCancel?.()) throw new ImportError('CANCELLED');
    const len = Math.min(opts.chunkSize, dataEnd - off);
    const buf = await src.read(off, len);
    compressedRead += buf.length;
    const final = off + len >= dataEnd;
    if (inflater) {
      try {
        inflater.push(buf, final);
      } catch (e) {
        if (e instanceof ImportError) throw e;
        throw new ImportError('ZIP_CORRUPT', 'inflate failed');
      }
    } else {
      checkLimits(buf.length);
      pending.push(buf);
    }
    while (pending.length) {
      const c = pending.shift()!;
      await opts.onChunk(c);
    }
    opts.onProgress?.(compressedRead, inflated);
    if (opts.stopAfter !== undefined && inflated >= opts.stopAfter) stopped = true;
  }
  return inflated;
}

/** Reads the first `n` inflated bytes of an entry (for content sniffing). */
export async function peekZipEntry(src: ByteSource, entry: ZipEntry, n = 4096): Promise<Uint8Array> {
  const parts: Uint8Array[] = [];
  let have = 0;
  await streamZipEntry(src, entry, {
    chunkSize: 64 * 1024,
    stopAfter: n,
    onChunk(c) {
      if (have < n) {
        parts.push(c.subarray(0, n - have));
        have += Math.min(c.length, n - have);
      }
    },
  }).catch((e) => {
    if (e instanceof ImportError && e.code === 'ZIP_CORRUPT' && have > 0) return 0;
    throw e;
  });
  const out = new Uint8Array(have);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

/**
 * Picks the main Health export XML. Apple names it `export.xml` (some localized builds use
 * localized names), next to `export_cda.xml`. We don't rely on the name alone: candidates are
 * sniffed for a <HealthData> root element.
 */
export async function findHealthExportEntry(src: ByteSource, entries: ZipEntry[]): Promise<ZipEntry | null> {
  const candidates = entries
    .filter((e) => !e.unsafe && !e.isDirectory && /\.xml$/i.test(e.name))
    .filter((e) => !/_cda\.xml$/i.test(e.name) && !/(^|\/)(workout-routes|electrocardiograms|clinical-records)\//i.test(e.name))
    .filter((e) => !e.name.split('/').some((s) => s.startsWith('__MACOSX') || s.startsWith('._')));
  // Most likely first: exact export.xml, then larger files.
  candidates.sort((a, b) => {
    const an = /(^|\/)export\.xml$/i.test(a.name) ? 0 : 1;
    const bn = /(^|\/)export\.xml$/i.test(b.name) ? 0 : 1;
    return an - bn || b.uncompressedSize - a.uncompressedSize;
  });
  for (const c of candidates.slice(0, 8)) {
    try {
      const head = await peekZipEntry(src, c, 8192);
      const text = utf8.decode(head);
      if (/<HealthData[\s>]/.test(text)) return c;
    } catch (e) {
      if (e instanceof ImportError && (e.code === 'ZIP_ENCRYPTED' || e.code === 'ZIP_UNSUPPORTED_METHOD' || e.code === 'ZIP_BOMB')) throw e;
    }
  }
  return null;
}
