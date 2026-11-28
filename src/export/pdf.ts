/**
 * Minimal PDF 1.4 writer: one JPEG image per A4 page (DCTDecode).
 * Written in-house so report generation needs no third-party library or service, and so the
 * output is fully auditable. Text is rendered into the page images by canvas (system fonts),
 * which keeps Chinese typography correct without embedding font files.
 */
export interface PdfPage {
  jpeg: Uint8Array;
  width: number;
  height: number;
}

const A4 = { w: 595.28, h: 841.89 };

export function buildPdf(pages: PdfPage[], title = 'SoundArchive Report'): Blob {
  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [];
  let pos = 0;
  const push = (b: Uint8Array | string) => {
    const u = typeof b === 'string' ? enc.encode(b) : b;
    chunks.push(u);
    pos += u.length;
  };
  const obj = (n: number, body: () => void) => {
    offsets[n] = pos;
    push(`${n} 0 obj\n`);
    body();
    push('\nendobj\n');
  };

  push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  const n = pages.length;
  // 1 catalog, 2 pages, 3 info, then per page: page, content, image
  const pageObj = (i: number) => 4 + i * 3;
  obj(1, () => push('<< /Type /Catalog /Pages 2 0 R >>'));
  obj(2, () => push(`<< /Type /Pages /Count ${n} /Kids [${pages.map((_, i) => `${pageObj(i)} 0 R`).join(' ')}] >>`));
  const t = title.replace(/[()\\]/g, '');
  const ascii = /^[\x20-\x7e]*$/.test(t) ? t : 'SoundArchive Report';
  obj(3, () => push(`<< /Title (${ascii}) /Producer (SoundArchive - generated locally) >>`));
  pages.forEach((p, i) => {
    const po = pageObj(i);
    const content = `q ${A4.w.toFixed(2)} 0 0 ${A4.h.toFixed(2)} 0 0 cm /Im0 Do Q`;
    obj(po, () => push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${A4.w} ${A4.h}] /Resources << /XObject << /Im0 ${po + 2} 0 R >> >> /Contents ${po + 1} 0 R >>`));
    obj(po + 1, () => {
      push(`<< /Length ${content.length} >>\nstream\n`);
      push(content);
      push('\nendstream');
    });
    obj(po + 2, () => {
      push(`<< /Type /XObject /Subtype /Image /Width ${p.width} /Height ${p.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>\nstream\n`);
      push(p.jpeg);
      push('\nendstream');
    });
  });
  const total = 4 + n * 3;
  const xref = pos;
  push(`xref\n0 ${total}\n0000000000 65535 f \n`);
  for (let i = 1; i < total; i++) push(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  push(`trailer\n<< /Size ${total} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(chunks as BlobPart[], { type: 'application/pdf' });
}

export const A4_PX = { w: 1240, h: 1754 };
