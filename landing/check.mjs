// node check.mjs (after node build.mjs). Exit 1 on any problem.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const problems = [];
const keys = (o, p = '') => Object.entries(o).flatMap(([k, v]) =>
  v && typeof v === 'object' && !Array.isArray(v) ? keys(v, p + k + '.')
  : Array.isArray(v) ? [p + k + `[${v.length}]`, ...v.flatMap((x, i) => (x && typeof x === 'object' ? keys(x, `${p}${k}[${i}].`) : []))]
  : [p + k]);

const da = JSON.parse(fs.readFileSync(path.join(root, 'content/da.json'), 'utf8'));
const en = JSON.parse(fs.readFileSync(path.join(root, 'content/en.json'), 'utf8'));
const [kd, ke] = [new Set(keys(da)), new Set(keys(en))];
for (const k of kd) if (!ke.has(k)) problems.push(`only in da.json: ${k}`);
for (const k of ke) if (!kd.has(k)) problems.push(`only in en.json: ${k}`);

for (const [lang, file] of [['da', 'public/index.html'], ['en', 'public/en/index.html']]) {
  const p = path.join(root, file);
  if (!fs.existsSync(p)) { problems.push(`${file} missing: run node build.mjs`); continue; }
  const html = fs.readFileSync(p, 'utf8');
  const title = html.match(/<title>([^<]*)<\/title>/)?.[1] ?? '';
  const desc = html.match(/<meta name="description" content="([^"]*)"/)?.[1] ?? '';
  const len = (s) => s.replace(/&[a-z#0-9]+;/g, 'x').length;
  if (!title || len(title) > 65) problems.push(`${lang}: title length ${len(title)} (1–65)`);
  if (!desc || len(desc) > 160) problems.push(`${lang}: description length ${len(desc)} (1–160)`);
  if ((html.match(/<h1[\s>]/g) ?? []).length !== 1) problems.push(`${lang}: needs exactly one <h1>`);
  if (!html.includes('rel="canonical"')) problems.push(`${lang}: no canonical`);
  for (const h of ['da', 'en', 'x-default']) if (!html.includes(`hreflang="${h}"`)) problems.push(`${lang}: no hreflang ${h}`);
  for (const img of html.match(/<img\b[^>]*>/g) ?? []) {
    if (!/\salt="[^"]+"/.test(img)) problems.push(`${lang}: <img> without alt: ${img.slice(0, 80)}`);
    if (!/\swidth="\d+"/.test(img) || !/\sheight="\d+"/.test(img)) problems.push(`${lang}: <img> without width/height: ${img.slice(0, 80)}`);
    const src = img.match(/\ssrc="([^"]+)"/)?.[1];
    if (src?.startsWith('/') && !fs.existsSync(path.join(root, 'public', src))) problems.push(`${lang}: image file missing: ${src}`);
  }
  const og = html.match(/property="og:image" content="https:\/\/[^/]+([^"]+)"/)?.[1];
  if (og && !fs.existsSync(path.join(root, 'public', og))) problems.push(`${lang}: share image missing: ${og}`);
  if (/\{\{|\}\}/.test(html.replace(/<(script|style)\b[\s\S]*?<\/\1>/g, ''))) problems.push(`${lang}: template braces left in output`);
  if (/fonts\.googleapis|fonts\.gstatic/.test(html)) problems.push(`${lang}: Google Fonts request`);
  for (const m of html.match(/href="#([\w-]+)"/g) ?? []) {
    const name = m.slice(7, -1);
    if (!html.includes(`id="${name}"`)) problems.push(`${lang}: link to missing #${name}`);
  }
}

if (problems.length) { console.error(problems.map((p) => '✗ ' + p).join('\n')); process.exit(1); }
console.log('✓ landing check passed');
