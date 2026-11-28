#!/usr/bin/env node
/**
 * Static network audit of the production build.
 *
 * Fails the build if any file in dist/ references an external origin in a way that could
 * cause a network request (script/style/img/font/fetch/import/url()/link/manifest), or if
 * the CSP meta tag is missing / weakened.
 *
 * Plain-text URLs that cannot trigger a request (XML namespace URIs, licence comments,
 * documentation strings) are allow-listed explicitly below, each with a reason.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const DIST = new URL('../dist/', import.meta.url).pathname;

const ALLOWED = [
  // XML / SVG namespace identifiers — never fetched.
  /^http:\/\/www\.w3\.org\/(2000\/svg|1999\/xlink|XML\/1998\/namespace|2000\/xmlns\/|1999\/xhtml|1998\/Math\/MathML)/,
  // React error-decoder link inside minified React error messages (only text, never fetched).
  /^https:\/\/react\.dev\/errors\//,
  // ECharts / zrender help links in console warnings & licence comments (text only).
  /^https?:\/\/(www\.)?(apache\.org|echarts\.apache\.org|github\.com\/(ecomfe|apache)\/)/,
  // Licence headers (e.g. "/*! tailwindcss v4 | MIT License | https://tailwindcss.com */").
  /^https:\/\/tailwindcss\.com$/,
  /^https?:\/\/(www\.)?(opensource\.org|mozilla\.org\/MPL|apache\.org\/licenses)/,
  // Public reference URLs shown as plain text in the privacy / hearing pages (rendered as text, not links that auto-load).
  /^https:\/\/(www\.)?who\.int\//,
  /^https:\/\/support\.apple\.com\//,
  /^https:\/\/developer\.apple\.com\//,
  /^https:\/\/www\.itu\.int\//,
];

function walk(d) {
  return readdirSync(d).flatMap((n) => {
    const p = join(d, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

let failures = 0;
const findings = new Map();
for (const file of walk(DIST)) {
  if (!/\.(html|js|mjs|css|json|webmanifest|svg)$/.test(file)) continue;
  const text = readFileSync(file, 'utf8');
  for (const m of text.matchAll(/(?:https?:)?\/\/[a-z0-9.-]+\.[a-z]{2,}[^\s"'`)<>\\]*/gi)) {
    let url = m[0];
    if (url.startsWith('//')) {
      // Protocol-relative: only flag when used in a request-capable context.
      const ctx = text.slice(Math.max(0, m.index - 12), m.index);
      if (!/(src=|href=|url\(|import\(|from\s)["']?$/.test(ctx)) continue;
      url = `https:${url}`;
    }
    if (ALLOWED.some((re) => re.test(url))) continue;
    const key = `${relative(DIST, file)} → ${url.slice(0, 120)}`;
    findings.set(key, (findings.get(key) ?? 0) + 1);
  }
}
for (const [k, n] of findings) {
  console.error(`✗ external reference: ${k}${n > 1 ? ` (×${n})` : ''}`);
  failures++;
}

const html = readFileSync(join(DIST, 'index.html'), 'utf8');
const csp = /http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(html)?.[1];
if (!csp) {
  console.error('✗ CSP meta tag missing from dist/index.html');
  failures++;
} else {
  for (const must of ["default-src 'self'", "script-src 'self'", "connect-src 'none'", "object-src 'none'", "form-action 'none'"]) {
    if (!csp.includes(must)) {
      console.error(`✗ CSP missing directive: ${must}`);
      failures++;
    }
  }
  if (/script-src[^;]*('unsafe-inline'|'unsafe-eval'|https?:)/.test(csp)) {
    console.error('✗ CSP script-src is weakened');
    failures++;
  }
}
if (/<script(?![^>]*\bsrc=)[^>]*>[^<]+<\/script>/i.test(html)) {
  console.error('✗ inline <script> found in index.html');
  failures++;
}

if (failures) {
  console.error(`\nNetwork audit FAILED (${failures} problem${failures > 1 ? 's' : ''}).`);
  process.exit(1);
}
const files = walk(DIST).length;
console.log(`✓ Network audit passed: ${files} files, no external origins, strict CSP present.`);
