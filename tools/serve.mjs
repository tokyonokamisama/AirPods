#!/usr/bin/env node
/**
 * Zero-dependency static file server for SoundArchive (Windows / macOS / Linux).
 *
 *   node tools/serve.mjs [dir=dist] [port=4173] [--lan]
 *
 * - Binds to 127.0.0.1 by default (only this computer). Pass --lan to listen on all
 *   interfaces so an iPad / iPhone on the same Wi-Fi can open it.
 * - Serves files only; it has no upload endpoint and never logs request bodies.
 * - Sends the same strict Content-Security-Policy as the HTML meta tag, plus security headers.
 */
import { createServer } from 'node:http';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { networkInterfaces } from 'node:os';

const args = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const lan = process.argv.includes('--lan');
const root = resolve(args[0] ?? 'dist');
const port = Number(args[1] ?? process.env.PORT ?? 4173);

if (!existsSync(join(root, 'index.html'))) {
  console.error(`找不到 ${join(root, 'index.html')}。请先运行 npm run build，或使用发布包中的 dist 目录。`);
  process.exit(1);
}

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
};

const CSP =
  "default-src 'self'; script-src 'self'; worker-src 'self'; child-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; media-src 'none'; object-src 'none'; frame-src 'none'; form-action 'none'; base-uri 'self'; manifest-src 'self'; frame-ancestors 'none'";

const server = createServer((req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD' }).end();
    return;
  }
  let path = decodeURIComponent((req.url ?? '/').split('?')[0]);
  if (path.endsWith('/')) path += 'index.html';
  const file = normalize(join(root, path));
  if (!file.startsWith(root + sep) && file !== root) {
    res.writeHead(403).end();
    return;
  }
  if (!existsSync(file) || !statSync(file).isFile()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Not found');
    return;
  }
  const ext = extname(file).toLowerCase();
  res.writeHead(200, {
    'Content-Type': TYPES[ext] ?? 'application/octet-stream',
    'Cache-Control': ext === '.html' || file.endsWith('sw.js') ? 'no-cache' : 'public, max-age=31536000, immutable',
    'Content-Security-Policy': CSP,
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), interest-cohort=()',
  });
  if (req.method === 'HEAD') res.end();
  else createReadStream(file).pipe(res);
});

server.listen(port, lan ? '0.0.0.0' : '127.0.0.1', () => {
  console.log('');
  console.log('  SoundArchive 已启动 · 所有数据只在你的浏览器中处理');
  console.log(`  本机访问:   http://localhost:${port}/`);
  if (lan) {
    for (const list of Object.values(networkInterfaces())) {
      for (const n of list ?? []) {
        if (n.family === 'IPv4' && !n.internal) console.log(`  局域网访问: http://${n.address}:${port}/  （非 HTTPS：不支持离线缓存与加密备份）`);
      }
    }
  }
  console.log('  按 Ctrl+C 停止');
  console.log('');
});
