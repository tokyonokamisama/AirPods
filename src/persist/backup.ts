/**
 * .soundarchive backup format (v1).
 *
 * Plain backup:     gzip( JSON(payload) )
 * Encrypted backup: JSON envelope { format, version, encrypted: true, kdf, cipher, data }
 *                   key  = PBKDF2-SHA-256(password, salt 16 B, 600 000 iterations) → AES-256-GCM
 *                   data = base64( AES-GCM( gzip(JSON(payload)) ) ), iv 12 B
 * Payload: version info, headphone records (columnar, base64 little-endian typed arrays),
 * raw devices, device profiles (names, colors, purchase info), import history, UI prefs.
 * No unrelated Health data is ever included.
 *
 * Restoring validates every field: a backup is untrusted input.
 */
import { gunzipSync, gzipSync, strFromU8, strToU8 } from 'fflate';
import type { Dataset } from '../engine/dedupe';
import { ImportError, type ExposureEvent, type ImportReport, type RawDevice, type RecordTable, type SourceInfo } from '../engine/types';
import type { DeviceProfile } from '../stats/profiles';
import { sanitizeSnippets, type LyricSnippet } from '../lib/lyrics';
import type { UiPrefs } from '../lib/themes';

export const BACKUP_VERSION = 1;
export const KDF_ITERATIONS = 600_000;

declare const __APP_VERSION__: string;
const APP_VERSION = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : 'dev';

export interface BackupPayload {
  format: 'soundarchive';
  version: number;
  app: string;
  createdAt: string;
  dataset: {
    count: number;
    start: string;
    end: string;
    value: string;
    tz: string;
    device: string;
    source: string;
    flags: string;
    devices: RawDevice[];
    sources: SourceInfo[];
    events: ExposureEvent[];
    imports: ImportReport[];
    isDemo: boolean;
  };
  profiles: DeviceProfile[];
  prefs?: UiPrefs;
  /** User-pasted lyric lines (optional). */
  lyrics?: LyricSnippet[];
}

// ---------- base64 ----------
export function bytesToB64(b: Uint8Array): string {
  let s = '';
  const CH = 0x8000;
  for (let i = 0; i < b.length; i += CH) s += String.fromCharCode.apply(null, Array.from(b.subarray(i, i + CH)));
  return btoa(s);
}
export function b64ToBytes(s: string): Uint8Array {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
const enc = (a: ArrayBufferView) => bytesToB64(new Uint8Array(a.buffer, a.byteOffset, a.byteLength));
function dec<T extends ArrayBufferView>(s: unknown, ctor: { new (b: ArrayBuffer): T; BYTES_PER_ELEMENT: number }, count: number): T {
  if (typeof s !== 'string') throw new ImportError('BACKUP_INVALID', 'array');
  const bytes = b64ToBytes(s);
  if (bytes.byteLength !== count * ctor.BYTES_PER_ELEMENT) throw new ImportError('BACKUP_INVALID', 'array length');
  const buf = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buf).set(bytes);
  return new ctor(buf);
}

export function makePayload(ds: Dataset, profiles: DeviceProfile[], prefs?: UiPrefs, lyrics?: LyricSnippet[]): BackupPayload {
  const t = ds.table;
  return {
    format: 'soundarchive',
    version: BACKUP_VERSION,
    app: APP_VERSION,
    createdAt: new Date().toISOString(),
    dataset: {
      count: t.count,
      start: enc(t.start.subarray(0, t.count)),
      end: enc(t.end.subarray(0, t.count)),
      value: enc(t.value.subarray(0, t.count)),
      tz: enc(t.tz.subarray(0, t.count)),
      device: enc(t.device.subarray(0, t.count)),
      source: enc(t.source.subarray(0, t.count)),
      flags: enc(t.flags.subarray(0, t.count)),
      devices: ds.devices,
      sources: ds.sources,
      events: ds.events,
      imports: ds.imports,
      isDemo: ds.isDemo,
    },
    profiles,
    prefs,
    ...(lyrics && lyrics.length ? { lyrics } : {}),
  };
}

// ---------- crypto ----------
export function cryptoAvailable() {
  return typeof crypto !== 'undefined' && !!crypto.subtle && (typeof isSecureContext === 'undefined' || isSecureContext);
}

async function deriveKey(password: string, salt: Uint8Array, iterations: number) {
  const base = await crypto.subtle.importKey('raw', strToU8(password) as BufferSource, 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function encodeBackup(payload: BackupPayload, password?: string): Promise<Uint8Array> {
  const gz = gzipSync(strToU8(JSON.stringify(payload)), { level: 6 });
  if (!password) return gz;
  if (!cryptoAvailable()) throw new Error('CRYPTO_UNAVAILABLE');
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(password, salt, KDF_ITERATIONS);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv as BufferSource }, key, gz as BufferSource));
  const env = {
    format: 'soundarchive',
    version: BACKUP_VERSION,
    encrypted: true,
    kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations: KDF_ITERATIONS, salt: bytesToB64(salt) },
    cipher: { name: 'AES-GCM', iv: bytesToB64(iv) },
    data: bytesToB64(ct),
  };
  return strToU8(JSON.stringify(env));
}

export function isEncryptedBackup(bytes: Uint8Array): boolean {
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) return false;
  const head = strFromU8(bytes.subarray(0, 200));
  return /"encrypted"\s*:\s*true/.test(head) || (/"format"\s*:\s*"soundarchive"/.test(head) && /"kdf"/.test(head));
}

export async function decodeBackup(bytes: Uint8Array, password?: string): Promise<BackupPayload> {
  let json: string;
  try {
    if (bytes[0] === 0x1f && bytes[1] === 0x8b) {
      json = strFromU8(gunzipSync(bytes));
    } else {
      const text = strFromU8(bytes);
      const obj = JSON.parse(text) as Record<string, unknown>;
      if (obj.encrypted === true) {
        if (!password) throw new ImportError('BACKUP_PASSWORD', 'required');
        if (!cryptoAvailable()) throw new ImportError('BACKUP_PASSWORD', 'crypto unavailable');
        const kdf = obj.kdf as { iterations: number; salt: string };
        const cipher = obj.cipher as { iv: string };
        const iterations = Number(kdf?.iterations);
        if (!Number.isInteger(iterations) || iterations < 10_000 || iterations > 10_000_000) throw new ImportError('BACKUP_INVALID', 'kdf');
        const key = await deriveKey(password, b64ToBytes(kdf.salt), iterations);
        let plain: ArrayBuffer;
        try {
          plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64ToBytes(cipher.iv) as BufferSource }, key, b64ToBytes(obj.data as string) as BufferSource);
        } catch {
          throw new ImportError('BACKUP_PASSWORD', 'wrong password');
        }
        json = strFromU8(gunzipSync(new Uint8Array(plain)));
      } else {
        json = text;
      }
    }
  } catch (e) {
    if (e instanceof ImportError) throw e;
    throw new ImportError('BACKUP_INVALID', 'decode');
  }
  let p: BackupPayload;
  try {
    p = JSON.parse(json);
  } catch {
    throw new ImportError('BACKUP_INVALID', 'json');
  }
  validatePayload(p);
  return p;
}

const isStr = (x: unknown, max = 500) => typeof x === 'string' && x.length <= max;
const optStr = (x: unknown, max = 500) => x === undefined || x === null || isStr(x, max);

function validatePayload(p: BackupPayload) {
  if (!p || p.format !== 'soundarchive') throw new ImportError('BACKUP_INVALID', 'format');
  if (typeof p.version !== 'number' || p.version > BACKUP_VERSION) throw new ImportError('BACKUP_VERSION', String(p.version));
  const d = p.dataset;
  if (!d || !Number.isInteger(d.count) || d.count < 0 || d.count > 20_000_000) throw new ImportError('BACKUP_INVALID', 'count');
  if (!Array.isArray(d.devices) || d.devices.length > 4100) throw new ImportError('BACKUP_INVALID', 'devices');
  for (const dv of d.devices) {
    if (!dv || !isStr(dv.key) || !Array.isArray(dv.fieldKeys) || typeof dv.missing !== 'boolean') throw new ImportError('BACKUP_INVALID', 'device');
    for (const k of ['name', 'manufacturer', 'model', 'hardware', 'software', 'firmware', 'idFingerprint', 'idMasked', 'viaSource'] as const) {
      if (!optStr(dv[k], 200)) throw new ImportError('BACKUP_INVALID', 'device field');
    }
  }
  if (!Array.isArray(d.sources) || d.sources.some((s) => !s || !isStr(s.name, 200) || !Array.isArray(s.versions))) throw new ImportError('BACKUP_INVALID', 'sources');
  if (!Array.isArray(d.events) || d.events.length > 200_000) throw new ImportError('BACKUP_INVALID', 'events');
  for (const e of d.events) {
    if (!Number.isFinite(e.start) || !Number.isFinite(e.end) || !Number.isInteger(e.tz) || !isStr(e.value, 200) || !Number.isInteger(e.device)) {
      throw new ImportError('BACKUP_INVALID', 'event');
    }
  }
  if (!Array.isArray(d.imports)) throw new ImportError('BACKUP_INVALID', 'imports');
  if (p.lyrics !== undefined && (!Array.isArray(p.lyrics) || p.lyrics.length > 1000)) throw new ImportError('BACKUP_INVALID', 'lyrics');
  if (!Array.isArray(p.profiles) || p.profiles.length > 4100) throw new ImportError('BACKUP_INVALID', 'profiles');
  for (const pr of p.profiles) {
    if (!pr || !isStr(pr.id) || !isStr(pr.name, 200) || !Array.isArray(pr.rawKeys) || !isStr(pr.modelId, 60) || !isStr(pr.color, 40)) {
      throw new ImportError('BACKUP_INVALID', 'profile');
    }
    if (pr.image !== undefined && !(isStr(pr.image, 3_000_000) && /^data:image\/(png|jpeg|webp|gif);base64,/.test(pr.image))) {
      throw new ImportError('BACKUP_INVALID', 'profile image');
    }
    if (pr.purchase && pr.purchase.price !== undefined && !(Number.isFinite(pr.purchase.price) && pr.purchase.price >= 0 && pr.purchase.price < 1e9)) {
      throw new ImportError('BACKUP_INVALID', 'price');
    }
  }
}

export function payloadToDataset(p: BackupPayload): { dataset: Dataset; profiles: DeviceProfile[]; prefs?: UiPrefs; lyrics: LyricSnippet[] } {
  const d = p.dataset;
  const n = d.count;
  const table: RecordTable = {
    count: n,
    start: dec(d.start, Float64Array, n),
    end: dec(d.end, Float64Array, n),
    value: dec(d.value, Float32Array, n),
    tz: dec(d.tz, Int16Array, n),
    device: dec(d.device, Uint16Array, n),
    source: dec(d.source, Uint16Array, n),
    flags: dec(d.flags, Uint8Array, n),
  };
  for (let i = 0; i < n; i++) {
    if (!Number.isFinite(table.start[i]) || !(table.end[i] > table.start[i]) || table.device[i] >= d.devices.length || table.source[i] >= Math.max(1, d.sources.length)) {
      throw new ImportError('BACKUP_INVALID', 'record');
    }
  }
  return {
    dataset: { table, devices: d.devices, sources: d.sources, events: d.events, imports: d.imports, isDemo: !!d.isDemo },
    profiles: p.profiles,
    prefs: p.prefs,
    lyrics: sanitizeSnippets(p.lyrics),
  };
}
