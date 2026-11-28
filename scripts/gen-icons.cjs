/**
 * Rasterises public/icons/icon.svg into the PNG sizes the PWA manifest / iOS need.
 * Uses the locally installed Playwright Chromium (no network). Run: node scripts/gen-icons.cjs
 */
const { chromium } = require('playwright');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
(async () => {
  const dir = join(__dirname, '..', 'public', 'icons');
  const svg = readFileSync(join(dir, 'icon.svg'), 'utf8');
  const b = await chromium.launch();
  const p = await b.newPage();
  const shots = [
    ['icon-192.png', 192, 1, 112],
    ['icon-512.png', 512, 1, 112],
    ['apple-touch-icon.png', 180, 1, 0],
    ['icon-maskable-512.png', 512, 0.78, 0],
  ];
  for (const [name, size, scale, radius] of shots) {
    const inner = Math.round(size * scale);
    await p.setViewportSize({ width: size, height: size });
    await p.setContent(`<html><body style="margin:0;background:${scale < 1 ? '#22195a' : 'transparent'};display:grid;place-items:center;width:${size}px;height:${size}px">
      <div style="width:${inner}px;height:${inner}px;border-radius:${(radius / 512) * inner}px;overflow:hidden">${svg.replace('<svg ', `<svg width="${inner}" height="${inner}" `).replace('rx="112"', radius ? 'rx="112"' : 'rx="0"')}</div></body></html>`);
    await p.screenshot({ path: join(dir, name), omitBackground: scale === 1 && radius > 0 });
    console.log('wrote', name);
  }
  await b.close();
})();
