/**
 * Parser for the HealthKit `device` attribute.
 *
 * Observed format (HKDevice description):
 *   <<HKDevice: 0x2832d2b20>, name:AirPods Pro, manufacturer:Apple Inc., model:0x200e, localIdentifier:…>
 * We do not assume any particular field is present. All keys are recorded; known keys are
 * interpreted. Hardware identifiers (localIdentifier / UDI) are fingerprinted and masked —
 * the raw value is never stored or displayed.
 */
import type { RawDevice } from './types';

const KEY_SPLIT = /,\s*(?=[A-Za-z][A-Za-z0-9_]{1,40}\s*:)/;

/** FNV-1a based 52-bit fingerprint, hex. Not cryptographic – just a stable opaque key. */
export function fingerprint(s: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193 ^ 0x5bd1e995;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ c, 0x5bd1e995) >>> 0;
  }
  return (h1.toString(16).padStart(8, '0') + (h2 >>> 12).toString(16).padStart(5, '0')).slice(0, 13);
}

function mask(id: string): string {
  const clean = id.replace(/-?(headphone|tacl|audio)$/i, '');
  if (clean.length <= 4) return '••••';
  return `${clean.slice(0, 5)}${'•'.repeat(Math.min(8, clean.length - 5))}`;
}

export function parseDeviceString(raw: string | undefined, sourceName: string | undefined): RawDevice {
  if (!raw || !raw.trim()) {
    const src = (sourceName ?? '').trim();
    return {
      key: `src:${src || '?'}`,
      fieldKeys: [],
      missing: true,
      viaSource: src || undefined,
    };
  }
  let s = raw.trim();
  // Plain name (e.g. from a CSV file): "AirPods Pro".
  if (!/HKDevice/i.test(s) && !/[A-Za-z]\s*:/.test(s)) {
    const name = s.slice(0, 120);
    return { key: `nm:${name.toLowerCase()}|||`, name, fieldKeys: ['name'], missing: false };
  }
  // Strip the "<<HKDevice: 0x…>," prefix and the trailing ">".
  s = s.replace(/^<+\s*HKDevice:\s*[^>]*>\s*,?\s*/i, '');
  s = s.replace(/[,\s]*>\s*$/, '');

  const fields: Record<string, string> = {};
  const keys: string[] = [];
  for (const part of s.split(KEY_SPLIT)) {
    const idx = part.indexOf(':');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim().replace(/,\s*$/, '');
    if (!k) continue;
    keys.push(k);
    if (v) fields[k.toLowerCase()] = v;
  }

  const ident = fields['localidentifier'] || fields['udideviceidentifier'] || fields['fdaudi'] || fields['udi'];
  const name = fields['name'];
  const model = fields['model'];
  const manufacturer = fields['manufacturer'];
  const hardware = fields['hardware'];
  const dev: RawDevice = {
    key: '',
    name,
    manufacturer,
    model,
    hardware,
    software: fields['software'],
    firmware: fields['firmware'],
    fieldKeys: keys,
    missing: false,
  };
  if (ident) {
    dev.idFingerprint = fingerprint(ident);
    dev.idMasked = mask(ident);
    dev.key = `id:${dev.idFingerprint}`;
  } else if (name || model || hardware || manufacturer) {
    dev.key = `nm:${(name ?? '').trim().toLowerCase()}|${(model ?? '').toLowerCase()}|${(hardware ?? '').toLowerCase()}|${(
      manufacturer ?? ''
    ).toLowerCase()}`;
  } else {
    dev.key = `raw:${fingerprint(s)}`;
  }
  return dev;
}
