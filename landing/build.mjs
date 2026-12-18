// node build.mjs  →  public/  (Danish at /, English at /en/)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { render, escapeHtml } from './lib/render.mjs';
import { pageUrl, alternates, jsonLd } from './lib/seo.mjs';

const root = path.dirname(fileURLToPath(import.meta.url));
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const json = (p) => JSON.parse(read(p));

const LANGS = ['da', 'en'];
const site = json('site.json');
const tpl = read('src/page.html');
const css = read('src/styles.css').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\n+/g, '\n').trim();
const sticky = read('src/sticky.js').trim();
const out = path.join(root, 'public');

const check = '<svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="10" fill="#2E7D4A"/><path d="M5.8 10.3l2.8 2.8 5.6-6" stroke="#fff" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const playPaths = (c) => `<svg width="24" height="26" viewBox="0 0 26 28" aria-hidden="true"><path d="M2 1.5l14 12.5L2 26.5z" fill="${c[0]}"/><path d="M2 1.5l18 10-4 2.5z" fill="${c[1]}"/><path d="M2 26.5l18-10-4-2.5z" fill="${c[2]}"/><path d="M20 11.5l4 2.5-4 2.5-4-2.5z" fill="${c[3]}"/></svg>`;
const mark = (yes, label) => yes
  ? `<svg width="20" height="20" viewBox="0 0 20 20" role="img" aria-label="${escapeHtml(label)}"><circle cx="10" cy="10" r="10" fill="#2E7D4A"/><path d="M5.8 10.3l2.8 2.8 5.6-6" stroke="#fff" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>`
  : `<svg width="20" height="20" viewBox="0 0 20 20" role="img" aria-label="${escapeHtml(label)}"><circle cx="10" cy="10" r="10" fill="#E5E7EB"/><path d="M7 7l6 6M13 7l-6 6" stroke="#6B7280" stroke-width="2" stroke-linecap="round"/></svg>`;

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });

for (const lang of LANGS) {
  const t = json(`content/${lang}.json`);
  const other = LANGS.find((l) => l !== lang);
  const html = render(tpl, {
    ...t,
    site,
    css,
    stickyJs: sticky,
    check,
    playIcon: playPaths(['#34A853', '#4285F4', '#EA4335', '#FBBC04']),
    playIconGrey: playPaths(['#9CA3AF', '#B6BCC6', '#C7CCD4', '#D1D5DB']),
    yesMark: mark(true, t.compare.yes),
    noMark: mark(false, t.compare.no),
    otherLang: other,
    otherUrl: pageUrl(site, other).replace(site.baseUrl, ''),
    seo: {
      url: pageUrl(site, lang),
      alternates: alternates(site, LANGS),
      jsonLd: jsonLd(site, lang, { name: 'GrowWatch', description: t.meta.description, faq: t.faq.items }),
      ogImage: site.baseUrl + t.meta.ogImage,
    },
  });
  const dir = lang === 'da' ? out : path.join(out, lang);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'index.html'), html);
}

fs.cpSync(path.join(root, 'assets'), out, { recursive: true });

fs.writeFileSync(path.join(out, 'robots.txt'),
  site.noindex ? 'User-agent: *\nDisallow: /\n' : `User-agent: *\nAllow: /\n\nSitemap: ${site.baseUrl}/sitemap.xml\n`);

const alt = alternates(site, LANGS).map((a) => `    <xhtml:link rel="alternate" hreflang="${a.hreflang}" href="${a.href}"/>`).join('\n');
fs.writeFileSync(path.join(out, 'sitemap.xml'),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n` +
  LANGS.map((l) => `  <url>\n    <loc>${pageUrl(site, l)}</loc>\n${alt}\n  </url>`).join('\n') + '\n</urlset>\n');

console.log('Built', LANGS.map((l) => (l === 'da' ? '/' : `/${l}/`)).join(' '), '→', out);
