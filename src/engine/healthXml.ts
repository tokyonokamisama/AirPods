/**
 * Streaming SAX-style scanner specialised for Apple Health export.xml.
 *
 * Design choices (see docs/ARCHITECTURE.md → "为什么没有直接使用通用 SAX 库"):
 *  - A generic SAX parser tokenises and decodes every attribute of every element. A multi-year
 *    export contains millions of <Record> elements of which <1% are headphone samples. We only
 *    need a cheap `type="…"` probe for each Record and full attribute parsing for target records.
 *  - No DOM is ever built. Memory = current chunk + one partial tag.
 *  - The DOCTYPE (including its internal subset) is skipped as an opaque block. No custom
 *    entity is ever expanded; only the 5 predefined XML entities and numeric character
 *    references are decoded. External entities / external DTDs are never fetched — XXE and
 *    "billion laughs" are impossible by construction.
 *  - A single tag (or DOCTYPE / comment) larger than MAX_TAG aborts the scan.
 */
import { ImportError } from './types';

export type Attrs = Record<string, string>;

export interface ScannerSink {
  onTarget(type: string, attrs: Attrs, metadata: [string, string][]): void;
  onOtherRecord(): void;
  onExportDate?(value: string): void;
  onRoot?(attrs: Attrs): void;
}

export const XML_LIMITS = {
  maxTagChars: 4 * 1024 * 1024,
  maxMetadataPerRecord: 256,
};

const ENTITY_RE = /&(#x[0-9a-fA-F]{1,6}|#[0-9]{1,7}|lt|gt|amp|quot|apos);/g;

export function decodeEntities(s: string): string {
  if (s.indexOf('&') === -1) return s;
  return s.replace(ENTITY_RE, (m, e: string) => {
    switch (e) {
      case 'lt':
        return '<';
      case 'gt':
        return '>';
      case 'amp':
        return '&';
      case 'quot':
        return '"';
      case 'apos':
        return "'";
    }
    const cp = e[1] === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    if (!Number.isFinite(cp) || cp <= 0 || cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff)) return m;
    return String.fromCodePoint(cp);
  });
}

const enum C {
  LT = 60,
  GT = 62,
  SLASH = 47,
  BANG = 33,
  QM = 63,
  DQ = 34,
  SQ = 39,
  LB = 91,
  RB = 93,
}

function isWs(c: number) {
  return c === 32 || c === 9 || c === 10 || c === 13;
}

export class HealthXmlScanner {
  private buf = '';
  private pos = 0;
  private rootSeen = false;
  private rootClosed = false;
  private open: 'target' | 'other' | null = null;
  private current: { type: string; attrs: Attrs; meta: [string, string][] } | null = null;
  private readonly targets: string[];
  private readonly sink: ScannerSink;
  /** Number of UTF-16 code units consumed (progress / diagnostics). */
  consumed = 0;
  elements = 0;

  constructor(targets: string[], sink: ScannerSink) {
    this.targets = targets;
    this.sink = sink;
  }

  push(chunk: string): void {
    if (this.pos > 0) {
      this.consumed += this.pos;
      this.buf = this.buf.slice(this.pos) + chunk;
    } else {
      this.buf += chunk;
    }
    this.pos = 0;
    this.run(false);
  }

  /** Call at end of input. Returns true if the document ended cleanly. */
  end(): { truncated: boolean } {
    this.run(true);
    if (!this.rootSeen) throw new ImportError('XML_NOT_HEALTH', 'no root element');
    if (this.current) {
      // Document cut mid-record: still keep the record (attributes were complete).
      this.sink.onTarget(this.current.type, this.current.attrs, this.current.meta);
      this.current = null;
    }
    return { truncated: !this.rootClosed };
  }

  private run(final: boolean): void {
    const b = this.buf;
    const len = b.length;
    let pos = this.pos;
    for (;;) {
      const lt = b.indexOf('<', pos);
      if (lt === -1) {
        pos = len;
        break;
      }
      pos = lt;
      if (len - pos < 12 && !final) break;
      const c1 = b.charCodeAt(pos + 1);
      let end: number;
      if (c1 === C.BANG) {
        if (b.startsWith('<!--', pos)) {
          end = b.indexOf('-->', pos + 4);
          if (end === -1) break;
          pos = end + 3;
        } else if (b.startsWith('<![CDATA[', pos)) {
          end = b.indexOf(']]>', pos + 9);
          if (end === -1) break;
          pos = end + 3;
        } else {
          // <!DOCTYPE …[ internal subset ]> or other declaration — skipped opaquely.
          end = this.findDeclEnd(b, pos + 2);
          if (end === -1) break;
          pos = end + 1;
        }
        continue;
      }
      if (c1 === C.QM) {
        end = b.indexOf('?>', pos + 2);
        if (end === -1) break;
        pos = end + 2;
        continue;
      }
      if (c1 === C.SLASH) {
        end = b.indexOf('>', pos + 2);
        if (end === -1) break;
        if (b.startsWith('HealthData', pos + 2)) this.rootClosed = true;
        if (this.open !== null && b.startsWith('Record', pos + 2)) {
          const after = b.charCodeAt(pos + 8);
          if (after === C.GT || isWs(after)) this.closeRecord();
        }
        pos = end + 1;
        continue;
      }
      end = this.findTagEnd(b, pos + 1);
      if (end === -1) break;
      this.startTag(b, pos, end);
      pos = end + 1;
    }
    this.pos = pos;
    if (!final && len - pos > XML_LIMITS.maxTagChars) {
      throw new ImportError('XML_TAG_TOO_LARGE', `> ${XML_LIMITS.maxTagChars} chars without tag end`);
    }
  }

  /** Finds the '>' closing a declaration, honouring quotes and one level of [ ] internal subset. */
  private findDeclEnd(b: string, i: number): number {
    let depth = 0;
    let q = 0;
    const len = b.length;
    for (; i < len; i++) {
      const c = b.charCodeAt(i);
      if (q) {
        if (c === q) q = 0;
      } else if (c === C.DQ || c === C.SQ) q = c;
      else if (c === C.LB) depth++;
      else if (c === C.RB) depth--;
      else if (c === C.GT && depth <= 0) return i;
    }
    return -1;
  }

  /** Finds the '>' ending a start tag, honouring quoted attribute values. */
  private findTagEnd(b: string, i: number): number {
    // Single forward pass. (An earlier version used indexOf("'") per tag; because exports
    // contain almost no single quotes that scanned to the end of the buffer for every tag —
    // O(n²) and 10× slower than saxes. See scripts/bench-parser.ts.)
    const len = b.length;
    for (; i < len; i++) {
      const c = b.charCodeAt(i);
      if (c === C.GT) return i;
      if (c === C.DQ || c === C.SQ) {
        const close = b.indexOf(c === C.DQ ? '"' : "'", i + 1);
        if (close === -1) return -1;
        i = close;
      }
    }
    return -1;
  }

  private startTag(b: string, lt: number, gt: number): void {
    this.elements++;
    let ne = lt + 1;
    while (ne < gt) {
      const c = b.charCodeAt(ne);
      if (isWs(c) || c === C.SLASH || c === C.GT) break;
      ne++;
    }
    const selfClosing = b.charCodeAt(gt - 1) === C.SLASH;
    const nameLen = ne - lt - 1;

    if (!this.rootSeen) {
      const name = b.slice(lt + 1, ne);
      this.rootSeen = true;
      if (name !== 'HealthData') throw new ImportError('XML_NOT_HEALTH', 'unexpected root element');
      this.sink.onRoot?.(parseAttrs(b, ne, selfClosing ? gt - 1 : gt));
      return;
    }

    if (nameLen === 6 && b.startsWith('Record', lt + 1)) {
      if (this.open !== null) this.closeRecord(); // tolerate missing </Record>
      const type = this.matchType(b, ne, gt);
      if (type !== null) {
        const attrs = parseAttrs(b, ne, selfClosing ? gt - 1 : gt);
        if (selfClosing) this.sink.onTarget(type, attrs, []);
        else {
          this.current = { type, attrs, meta: [] };
          this.open = 'target';
        }
      } else {
        this.sink.onOtherRecord();
        this.open = selfClosing ? null : 'other';
      }
      return;
    }
    if (this.open === 'target' && nameLen === 13 && b.startsWith('MetadataEntry', lt + 1)) {
      const cur = this.current!;
      if (cur.meta.length < XML_LIMITS.maxMetadataPerRecord) {
        const a = parseAttrs(b, ne, selfClosing ? gt - 1 : gt);
        if (a.key !== undefined) cur.meta.push([a.key, a.value ?? '']);
      }
      return;
    }
    if (nameLen === 10 && b.startsWith('ExportDate', lt + 1)) {
      const a = parseAttrs(b, ne, selfClosing ? gt - 1 : gt);
      if (a.value) this.sink.onExportDate?.(a.value);
    }
  }

  private matchType(b: string, from: number, to: number): string | null {
    let idx = b.indexOf('type=', from);
    while (idx !== -1 && idx < to) {
      const prev = b.charCodeAt(idx - 1);
      if (isWs(prev)) {
        const q = b.charCodeAt(idx + 5);
        if (q !== C.DQ && q !== C.SQ) return null;
        for (const t of this.targets) {
          if (b.startsWith(t, idx + 6) && b.charCodeAt(idx + 6 + t.length) === q) return t;
        }
        return null;
      }
      idx = b.indexOf('type=', idx + 5);
    }
    return null;
  }

  private closeRecord(): void {
    if (this.open === 'target' && this.current) {
      this.sink.onTarget(this.current.type, this.current.attrs, this.current.meta);
    }
    this.current = null;
    this.open = null;
  }
}

/** Parses attributes in b[from, to). */
export function parseAttrs(b: string, from: number, to: number): Attrs {
  const out: Attrs = {};
  let i = from;
  while (i < to) {
    while (i < to && isWs(b.charCodeAt(i))) i++;
    if (i >= to) break;
    const ns = i;
    while (i < to) {
      const c = b.charCodeAt(i);
      if (c === 61 /* = */ || isWs(c)) break;
      i++;
    }
    const name = b.slice(ns, i);
    while (i < to && isWs(b.charCodeAt(i))) i++;
    if (b.charCodeAt(i) !== 61) {
      i++;
      continue;
    }
    i++;
    while (i < to && isWs(b.charCodeAt(i))) i++;
    const q = b.charCodeAt(i);
    if (q !== C.DQ && q !== C.SQ) break;
    const close = b.indexOf(q === C.DQ ? '"' : "'", i + 1);
    if (close === -1 || close > to) break;
    if (name && !(name in out)) out[name] = decodeEntities(b.slice(i + 1, close));
    i = close + 1;
  }
  return out;
}
