// UI guard (pass 3C-2): fails on fixed px/rem text sizes, raw greys, bright red
// text, images without alt, clicks on non-interactive elements and icon-only
// buttons without an accessible name. Usage: node scripts/check-ui.mjs [files…]
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const RULES = [
  [/\btext-\[[0-9.]+(px|rem)\]/g, 'fixed text size: use text-caption/small/body/lead/title/page'],
  [/\b(?:text|bg|border|border-[trblxy]|divide|ring|placeholder|from|via|to|outline|fill|stroke|shadow)-(?:gray|slate)-\d+/g, 'raw grey: use gw-text/gw-muted/gw-border/gw-border-strong/gw-surface-muted'],
  [/\btext-red-\d+|\btext-gw-red(?![-\w])|\b(?:border|bg|ring|divide)-red-\d+/g, 'raw red: use text-gw-red-dark, bg-gw-red-light, border-gw-red-dark'],
  [/\btext-(?:xs|sm|base|lg|xl|2xl)\b/g, 'Tailwind default text size: use text-caption/small/body/lead/title/page'],
  [/(?<![:\w-])opacity-[1-7]0\b/g, 'opacity on text: use a full-strength colour token (allowed only with aria-hidden="true" on the line, or disabled:)'],
  [/<img\b(?![^>]*(?:\balt=|\[alt\]|\[attr\.alt\]))[^>]*>/g, 'img without alt'],
  [/<(div|span|li|p|img|label|section|td)\b[^>]*\(click\)=/g, '(click) on a non-interactive element: use a button or link'],
  [/<button\b(?![^>]*aria-label)[^>]*>\s*<app-icon\b[^>]*(?:\/>|><\/app-icon>)\s*<\/button>/g, 'icon-only button without aria-label: use app-icon-button'],
];

const files = process.argv.slice(2).length
  ? process.argv.slice(2).map(f => join(process.cwd(), f))
  : (function walk(dir, out = []) {
      for (const name of readdirSync(dir)) {
        const p = join(dir, name);
        if (statSync(p).isDirectory()) walk(p, out);
        else if (/\.(ts|html)$/.test(name) && !name.endsWith('.spec.ts')) out.push(p);
      }
      return out;
    })(join(root, 'src'));

let problems = 0;
for (const file of files) {
  const text = readFileSync(file, 'utf8');
  for (const [re, msg] of RULES) {
    for (const m of text.matchAll(re)) {
      const line = text.slice(0, m.index).split('\n').length;
      if (msg.startsWith('opacity') && /aria-hidden="true"|ariaDisabled/.test(text.split('\n')[line - 1])) continue;
      console.log(`${relative(root, file)}:${line}  ${msg}  [${m[0].slice(0, 60)}]`);
      problems++;
    }
  }
}
console.log(`\n${problems} problem(s)`);
process.exit(problems ? 1 : 0);
