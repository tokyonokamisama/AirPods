#!/usr/bin/env node
/**
 * Packages the offline release: dist/ + launchers + zero-dependency servers + quick guide.
 *   npm run build && node scripts/package-release.mjs
 * Output: release/SoundArchive-v<version>-offline.zip
 * Unix execute bits are preserved for start-macos.command / start-linux.sh.
 */
import { readFileSync, readdirSync, statSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { zipSync, strToU8 } from 'fflate';

const ROOT = new URL('..', import.meta.url).pathname;
const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
const NAME = `SoundArchive-v${pkg.version}`;
const files = {};
const add = (rel, data, exec = false) => {
  files[`${NAME}/${rel}`] = [data, { level: 9, os: 3, attrs: ((exec ? 0o100755 : 0o100644) << 16) >>> 0 }];
};
const walk = (d) => readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? walk(join(d, n)) : [join(d, n)]));
for (const f of walk(join(ROOT, 'dist'))) add(`dist/${relative(join(ROOT, 'dist'), f).split('\\').join('/')}`, readFileSync(f));
add('tools/serve.mjs', readFileSync(join(ROOT, 'tools/serve.mjs')), true);
add('tools/serve.ps1', readFileSync(join(ROOT, 'tools/serve.ps1')));
add('start-windows.bat', readFileSync(join(ROOT, 'start-windows.bat')));
add('start-macos.command', readFileSync(join(ROOT, 'start-macos.command')), true);
add('start-linux.sh', readFileSync(join(ROOT, 'start-linux.sh')), true);
add('LICENSE.txt', readFileSync(join(ROOT, 'LICENSE')));
add(
  '使用说明.txt',
  strToU8(
    [
      `SoundArchive ${pkg.version} · 声迹 · 私人聆听档案（离线发布包）`,
      '',
      'Windows：双击 start-windows.bat（无需安装任何软件；有 Node.js 时使用 Node，否则使用系统自带 PowerShell）。',
      'macOS：  右键 start-macos.command → 打开（首次需要确认）。需要 Node.js 或 Python 3。',
      'Linux：  在终端运行 ./start-linux.sh',
      '',
      '浏览器会自动打开 http://localhost:4173/ 。所有数据只在你的浏览器中处理，不会上传。',
      '局域网访问（例如在 iPad 上使用）：start-windows.bat lan / ./start-macos.command lan（需要 Node.js）。',
      '注意：局域网 http 地址不是安全上下文，离线缓存与加密备份不可用；解析与统计功能正常。',
      '',
      '不要直接双击 dist/index.html：浏览器会以 file:// 打开，模块脚本与 Web Worker 将无法运行。',
    ].join('\r\n'),
  ),
);
mkdirSync(join(ROOT, 'release'), { recursive: true });
const out = join(ROOT, 'release', `${NAME}-offline.zip`);
writeFileSync(out, zipSync(files));
console.log(`✓ ${relative(ROOT, out)}  (${(statSync(out).size / 1024).toFixed(0)} KB, ${Object.keys(files).length} files)`);
