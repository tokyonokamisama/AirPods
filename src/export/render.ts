/**
 * Canvas renderers for share cards and PDF report pages. Everything is drawn locally with the
 * Canvas 2D API — no screenshot service, no html-to-image round trip through the network.
 */
import type { Model } from '../store/model';
import { q } from '../store/model';
import { bucketize, rollingDose } from '../stats/query';
import { fmtDay, fmtDuration, fmtHours, fmtInt, fmtPercent, periodTotals } from '../lib/format';
import { resolveColor } from '../lib/palette';
import { CONFIDENCE_LABEL, honestModelName } from '../engine/catalog';
import { A4_PX } from './pdf';

export type Ratio = '9:16' | '3:4' | '1:1' | '16:9';
export const RATIO_SIZE: Record<Ratio, [number, number]> = { '9:16': [1080, 1920], '3:4': [1080, 1440], '1:1': [1080, 1080], '16:9': [1920, 1080] };

const FONT = '-apple-system, BlinkMacSystemFont, "SF Pro Display", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif';

export interface CardTheme {
  bg0: string;
  bg1: string;
  glow: [string, string, string];
  accent: string;
  dark: boolean;
}

export function readCardTheme(): CardTheme {
  const cs = getComputedStyle(document.documentElement);
  const v = (k: string, d: string) => cs.getPropertyValue(k).trim() || d;
  return {
    bg0: v('--bg-0', '#05060a'),
    bg1: v('--bg-1', '#0b0d16'),
    glow: [v('--glow-1', '#1d3a8a'), v('--glow-2', '#3b1d6e'), v('--glow-3', '#0b4d6b')],
    accent: v('--accent', '#4c8dff'),
    dark: document.documentElement.dataset.scheme !== 'light',
  };
}

export interface CardContent {
  kicker: string;
  title: string;
  bigValue: string;
  bigUnit: string;
  stats: { label: string; value: string }[];
  customText?: string;
  art?: HTMLImageElement | null;
  artIsPhoto?: boolean;
  footerNote?: string;
}

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = () => rej(new Error('IMAGE_LOAD_FAILED'));
    i.src = src;
  });
}

/** Serialises an on-page <svg> (DeviceArt) into an image for canvas drawing. */
export async function svgToImage(svg: SVGSVGElement, size = 900): Promise<HTMLImageElement> {
  const clone = svg.cloneNode(true) as SVGSVGElement;
  clone.setAttribute('width', String(size));
  clone.setAttribute('height', String(size));
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  const xml = new XMLSerializer().serializeToString(clone);
  return loadImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(xml)}`);
}

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxW: number, maxLines: number): string[] {
  const out: string[] = [];
  let line = '';
  for (const ch of Array.from(text)) {
    if (ch === '\n') {
      out.push(line);
      line = '';
      continue;
    }
    if (ctx.measureText(line + ch).width > maxW && line) {
      out.push(line);
      line = ch;
      if (out.length === maxLines) break;
    } else line += ch;
  }
  if (line && out.length < maxLines) out.push(line);
  return out;
}

function fitText(ctx: CanvasRenderingContext2D, text: string, weight: number, maxSize: number, maxW: number) {
  let size = maxSize;
  for (; size > 12; size -= 2) {
    ctx.font = `${weight} ${size}px ${FONT}`;
    if (ctx.measureText(text).width <= maxW) break;
  }
  return size;
}

function background(ctx: CanvasRenderingContext2D, W: number, H: number, th: CardTheme) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, th.bg1);
  g.addColorStop(1, th.bg0);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  const blobs: [number, number, number, string][] = [
    [W * 0.15, H * 0.12, Math.max(W, H) * 0.55, th.glow[0]],
    [W * 0.95, H * 0.45, Math.max(W, H) * 0.5, th.glow[1]],
    [W * 0.35, H * 1.0, Math.max(W, H) * 0.55, th.glow[2]],
  ];
  for (const [x, y, r, c] of blobs) {
    const rg = ctx.createRadialGradient(x, y, 0, x, y, r);
    rg.addColorStop(0, c);
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = th.dark ? 0.75 : 0.65;
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, W, H);
  }
  ctx.globalAlpha = 1;
}

export function drawShareCard(canvas: HTMLCanvasElement, ratio: Ratio, c: CardContent, th: CardTheme) {
  const [W, H] = RATIO_SIZE[ratio];
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  background(ctx, W, H, th);
  const fg = th.dark ? '#f5f5f7' : '#1d1d1f';
  const fg2 = th.dark ? 'rgba(235,235,245,0.7)' : 'rgba(29,29,31,0.68)';
  const fg3 = th.dark ? 'rgba(235,235,245,0.45)' : 'rgba(29,29,31,0.45)';
  const panel = th.dark ? 'rgba(255,255,255,0.07)' : 'rgba(255,255,255,0.55)';
  const landscape = W > H;
  const P = Math.round(Math.min(W, H) * 0.075);
  ctx.textBaseline = 'alphabetic';

  // Header
  ctx.fillStyle = fg3;
  ctx.font = `600 ${Math.round(P * 0.36)}px ${FONT}`;
  ctx.fillText('SOUNDARCHIVE', P, P + P * 0.36);
  ctx.fillStyle = fg2;
  ctx.font = `500 ${Math.round(P * 0.4)}px ${FONT}`;
  ctx.fillText(c.kicker, P, P + P * 1.0);

  const textW = landscape ? W * 0.52 - P : W - 2 * P;
  let y = P * 2.2;

  // Art
  if (c.art) {
    if (landscape) {
      const s = Math.min(H - 2 * P, W * 0.4);
      const x = W - P - s;
      const yy = (H - s) / 2;
      drawArt(ctx, c.art, x, yy, s, !!c.artIsPhoto);
    } else {
      const s = Math.min(W - 2 * P, H * (ratio === '9:16' ? 0.4 : ratio === '3:4' ? 0.3 : 0.26));
      if (ratio === '9:16') y += P * 0.6;
      drawArt(ctx, c.art, (W - s) / 2, y, s, !!c.artIsPhoto);
      y += s + P * 0.6;
    }
  } else if (!landscape) {
    y += P * 0.5;
  }
  if (landscape) y = H * 0.24;

  // Title
  const titleSize = fitText(ctx, c.title, 700, Math.round(P * (landscape ? 0.95 : 0.85)), textW);
  ctx.font = `700 ${titleSize}px ${FONT}`;
  ctx.fillStyle = fg;
  ctx.fillText(c.title, P, y + titleSize);
  y += titleSize + P * 0.5;

  // Big number
  const bigSize = fitText(ctx, c.bigValue, 800, Math.round(P * (ratio === '1:1' ? 2.4 : landscape ? 2.6 : 3.0)), textW * 0.78);
  ctx.font = `800 ${bigSize}px ${FONT}`;
  const grad = ctx.createLinearGradient(P, 0, P + ctx.measureText(c.bigValue).width, 0);
  grad.addColorStop(0, fg);
  grad.addColorStop(1, th.accent);
  ctx.fillStyle = grad;
  ctx.fillText(c.bigValue, P - bigSize * 0.03, y + bigSize * 0.86);
  const bw = ctx.measureText(c.bigValue).width;
  ctx.font = `600 ${Math.round(bigSize * 0.24)}px ${FONT}`;
  ctx.fillStyle = fg2;
  ctx.fillText(c.bigUnit, P + bw + bigSize * 0.08, y + bigSize * 0.86);
  y += bigSize + P * 0.5;

  // Stats grid
  const stats = c.stats.slice(0, landscape ? 4 : ratio === '1:1' ? 4 : 6);
  if (stats.length) {
    const cols = 2;
    const gap = P * 0.3;
    const cw = (textW - gap * (cols - 1)) / cols;
    const ch = P * 1.6;
    stats.forEach((s, i) => {
      const cx = P + (i % cols) * (cw + gap);
      const cy = y + Math.floor(i / cols) * (ch + gap);
      ctx.fillStyle = panel;
      rr(ctx, cx, cy, cw, ch, P * 0.32);
      ctx.fill();
      ctx.fillStyle = fg3;
      ctx.font = `500 ${Math.round(P * 0.34)}px ${FONT}`;
      ctx.fillText(s.label, cx + P * 0.32, cy + P * 0.56);
      const vs = fitText(ctx, s.value, 650, Math.round(P * 0.6), cw - P * 0.64);
      ctx.font = `650 ${vs}px ${FONT}`;
      ctx.fillStyle = fg;
      ctx.fillText(s.value, cx + P * 0.32, cy + P * 1.3);
    });
    y += Math.ceil(stats.length / cols) * (ch + gap) + P * 0.2;
  }

  // Custom text
  if (c.customText?.trim()) {
    ctx.font = `500 ${Math.round(P * 0.42)}px ${FONT}`;
    ctx.fillStyle = fg2;
    const lines = wrap(ctx, c.customText.trim(), textW, 3);
    lines.forEach((l, i) => ctx.fillText(l, P, y + P * 0.5 + i * P * 0.62));
  }

  // Footer
  ctx.font = `500 ${Math.round(P * 0.28)}px ${FONT}`;
  ctx.fillStyle = fg3;
  ctx.fillText(c.footerNote ?? 'Every hour has a sound. · 由 SoundArchive 在本机生成', P, H - P * 0.75);
}

function drawArt(ctx: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, s: number, photo: boolean) {
  if (photo) {
    ctx.save();
    rr(ctx, x, y, s, s, s * 0.12);
    ctx.clip();
    const k = Math.max(s / img.width, s / img.height);
    const w = img.width * k;
    const h = img.height * k;
    ctx.drawImage(img, x + (s - w) / 2, y + (s - h) / 2, w, h);
    ctx.restore();
  } else {
    ctx.drawImage(img, x, y, s, s);
  }
}

// ---------------------------------------------------------------- PDF report pages

export function drawReportPages(m: Model, from: number, to: number, label: string): HTMLCanvasElement[] {
  const pages: HTMLCanvasElement[] = [];
  const W = A4_PX.w;
  const H = A4_PX.h;
  const P = 90;
  const accent = '#2563eb';
  const mk = () => {
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, W, H);
    pages.push(c);
    return ctx;
  };
  const s = q(m, m.U, from, to);
  const devs = m.profiles
    .map((p, i) => ({ p, i, st: q(m, i, from, to) }))
    .filter((d) => d.st.totalSecs > 0)
    .sort((a, b) => b.st.totalSecs - a.st.totalSecs);
  const footer = (ctx: CanvasRenderingContext2D, n: number) => {
    ctx.font = `400 18px ${FONT}`;
    ctx.fillStyle = '#8e8e93';
    ctx.fillText(`SoundArchive · 在本机生成 · ${new Date().toLocaleDateString('zh-CN')} · 第 ${n} 页`, P, H - 50);
  };

  // Page 1 ------------------------------------------------------------
  let ctx = mk();
  ctx.fillStyle = '#86868b';
  ctx.font = `600 22px ${FONT}`;
  ctx.fillText('SOUNDARCHIVE · 私人聆听报告', P, P + 10);
  ctx.fillStyle = '#1d1d1f';
  ctx.font = `700 64px ${FONT}`;
  ctx.fillText('聆听档案报告', P, P + 100);
  ctx.font = `400 26px ${FONT}`;
  ctx.fillStyle = '#6e6e73';
  ctx.fillText(`${label} · ${fmtDay(Math.max(from, s.coverageFrom))} – ${fmtDay(Math.min(to, s.coverageTo))}`, P, P + 150);
  ctx.fillStyle = accent;
  ctx.font = `800 150px ${FONT}`;
  const big = fmtHours(s.totalSecs);
  ctx.fillText(big, P - 4, P + 330);
  const bw = ctx.measureText(big).width;
  ctx.font = `600 40px ${FONT}`;
  ctx.fillStyle = '#6e6e73';
  ctx.fillText('小时 · 累计记录聆听时长', P + bw + 16, P + 330);

  const kpis: [string, string][] = [
    ['有记录的天数', `${fmtInt(s.activeDays)} 天`],
    ['每日平均', fmtDuration(s.avgPerDay)],
    ['活跃日平均', fmtDuration(s.avgPerActiveDay)],
    ['最长单日', s.longestDay ? `${fmtDuration(s.longestDay.secs)}（${fmtDay(s.longestDay.day, 'short')}）` : '—'],
    ['最长连续使用', `${s.longestStreak?.length ?? 0} 天`],
    ['等效平均音量', Number.isFinite(s.leq) ? `${s.leq.toFixed(1)} dB` : '—'],
    ['设备数量', `${devs.length} 副`],
    ['最常使用', devs[0]?.p.name ?? '—'],
  ];
  kpis.forEach(([k, v], i) => {
    const x = P + (i % 2) * ((W - 2 * P) / 2);
    const y = P + 420 + Math.floor(i / 2) * 110;
    ctx.fillStyle = '#f5f5f7';
    rr(ctx, x, y, (W - 2 * P) / 2 - 20, 92, 18);
    ctx.fill();
    ctx.fillStyle = '#86868b';
    ctx.font = `500 20px ${FONT}`;
    ctx.fillText(k, x + 24, y + 34);
    ctx.fillStyle = '#1d1d1f';
    ctx.font = `650 30px ${FONT}`;
    ctx.fillText(v.length > 22 ? `${v.slice(0, 21)}…` : v, x + 24, y + 74);
  });

  // Devices table
  let ty = P + 900;
  ctx.fillStyle = '#1d1d1f';
  ctx.font = `700 34px ${FONT}`;
  ctx.fillText('耳机', P, ty);
  ty += 30;
  const cols = [P, P + 430, P + 620, P + 790, P + 930];
  ctx.font = `500 20px ${FONT}`;
  ctx.fillStyle = '#86868b';
  ['名称 / 型号', '累计时长', '使用天数', '份额', '平均音量'].forEach((h, i) => ctx.fillText(h, cols[i], ty + 30));
  ty += 50;
  const sum = devs.reduce((a, d) => a + (d.p.excluded ? 0 : d.st.totalSecs), 0) || 1;
  for (const d of devs.slice(0, 10)) {
    ctx.strokeStyle = '#e5e5ea';
    ctx.beginPath();
    ctx.moveTo(P, ty);
    ctx.lineTo(W - P, ty);
    ctx.stroke();
    ctx.fillStyle = resolveColor(d.p.color, false);
    ctx.beginPath();
    ctx.arc(P + 8, ty + 34, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1d1d1f';
    ctx.font = `600 24px ${FONT}`;
    ctx.fillText(d.p.name.length > 16 ? `${d.p.name.slice(0, 15)}…` : d.p.name, P + 26, ty + 38);
    ctx.font = `400 17px ${FONT}`;
    ctx.fillStyle = '#86868b';
    ctx.fillText(`${honestModelName(d.p.modelId, d.p.confidence)} · ${CONFIDENCE_LABEL[d.p.confidence]}`.slice(0, 30), P + 26, ty + 64);
    ctx.font = `500 24px ${FONT}`;
    ctx.fillStyle = '#1d1d1f';
    ctx.fillText(`${fmtHours(d.st.totalSecs)} h`, cols[1], ty + 46);
    ctx.fillText(`${d.st.activeDays} 天`, cols[2], ty + 46);
    ctx.fillText(d.p.excluded ? '已排除' : fmtPercent(d.st.totalSecs / sum), cols[3], ty + 46);
    ctx.fillText(Number.isFinite(d.st.leq) ? `${d.st.leq.toFixed(1)} dB` : '—', cols[4], ty + 46);
    ty += 84;
  }
  footer(ctx, 1);

  // Page 2 ------------------------------------------------------------
  ctx = mk();
  ctx.fillStyle = '#1d1d1f';
  ctx.font = `700 40px ${FONT}`;
  ctx.fillText('聆听趋势', P, P + 30);
  const unit = to - from > 400 ? 'month' : to - from > 60 ? 'week' : 'day';
  const buckets = bucketize(s.daily, s.dailyLeq, from, unit).filter((b) => b.to >= s.coverageFrom && b.from <= s.coverageTo);
  const chartY = P + 80;
  const chartH = 360;
  const max = Math.max(...buckets.map((b) => b.secs), 1);
  const bwid = (W - 2 * P) / Math.max(1, buckets.length);
  buckets.forEach((b, i) => {
    const h = (b.secs / max) * chartH;
    ctx.fillStyle = accent;
    rr(ctx, P + i * bwid + bwid * 0.12, chartY + chartH - h, Math.max(2, bwid * 0.76), Math.max(1, h), Math.min(6, bwid * 0.3));
    ctx.fill();
  });
  ctx.fillStyle = '#86868b';
  ctx.font = `400 16px ${FONT}`;
  const step = Math.max(1, Math.ceil(buckets.length / 8));
  buckets.forEach((b, i) => {
    if (i % step === 0) ctx.fillText(b.label, P + i * bwid, chartY + chartH + 28);
  });
  ctx.fillText(`最高 ${fmtHours(max)} 小时 / ${unit === 'month' ? '月' : unit === 'week' ? '周' : '日'}`, P, chartY - 12);

  // Hourly
  let y2 = chartY + chartH + 110;
  ctx.fillStyle = '#1d1d1f';
  ctx.font = `700 40px ${FONT}`;
  ctx.fillText('一天中的聆听时间', P, y2);
  y2 += 40;
  const hmax = Math.max(...Array.from(s.hourly), 1);
  const hw = (W - 2 * P) / 24;
  for (let h = 0; h < 24; h++) {
    const hh = (s.hourly[h] / hmax) * 220;
    ctx.fillStyle = '#5e8ef0';
    rr(ctx, P + h * hw + 4, y2 + 220 - hh, hw - 8, Math.max(1, hh), 4);
    ctx.fill();
    if (h % 3 === 0) {
      ctx.fillStyle = '#86868b';
      ctx.font = `400 16px ${FONT}`;
      ctx.fillText(`${h}时`, P + h * hw, y2 + 248);
    }
  }
  y2 += 300;
  const pt = periodTotals(s.hourly);
  const pSum = pt.reduce((a, p) => a + p.secs, 0) || 1;
  ctx.font = `500 22px ${FONT}`;
  pt.forEach((p, i) => {
    const x = P + (i % 4) * ((W - 2 * P) / 4);
    const yy = y2 + Math.floor(i / 4) * 70;
    ctx.fillStyle = '#86868b';
    ctx.fillText(p.name, x, yy);
    ctx.fillStyle = '#1d1d1f';
    ctx.font = `650 26px ${FONT}`;
    ctx.fillText(fmtPercent(p.secs / pSum), x, yy + 34);
    ctx.font = `500 22px ${FONT}`;
  });

  // Exposure
  y2 += 170;
  ctx.fillStyle = '#1d1d1f';
  ctx.font = `700 40px ${FONT}`;
  ctx.fillText('音频暴露', P, y2);
  const histTotal = s.hist.reduce((a, b) => a + b, 0);
  const dose = rollingDose(m.cube, m.U, from, to);
  const over = Array.from(dose).filter((v) => v > 100).length;
  ctx.font = `400 24px ${FONT}`;
  ctx.fillStyle = '#3a3a3c';
  const ex = [
    `等效平均音频暴露：${Number.isFinite(s.leq) ? `${s.leq.toFixed(1)} dB` : '无有效数据'}（能量平均，按时长加权）`,
    `80 dB 及以上的记录时长：${fmtDuration(s.loudSecs)}${histTotal ? `（${fmtPercent(s.loudSecs / histTotal)}）` : ''}`,
    `滚动 7 日剂量超过 WHO‑ITU 参考值（80 dB × 40 小时/周）的天数：${over} 天`,
  ];
  ex.forEach((l, i) => ctx.fillText(l, P, y2 + 50 + i * 40));

  y2 += 200;
  ctx.fillStyle = '#86868b';
  ctx.font = `400 19px ${FONT}`;
  const notes = [
    '说明：时长为健康 App「耳机音频暴露」样本的累计记录时长，同一设备的重叠记录只计算一次，不等于蓝牙连接或佩戴时长。',
    '音频暴露数据反映播放音量估算，不代表听力水平，不能用于医学诊断。参考：WHO‑ITU H.870 安全聆听标准；Apple 耳机通知说明。',
    '本报告由 SoundArchive 在你的设备上本地生成，没有任何数据被上传。',
  ];
  let ny = y2;
  for (const n of notes) {
    for (const l of wrap(ctx, n, W - 2 * P, 3)) {
      ctx.fillText(l, P, ny);
      ny += 30;
    }
    ny += 10;
  }
  footer(ctx, 2);
  return pages;
}
