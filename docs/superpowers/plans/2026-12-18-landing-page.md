# Landing page (growwatch.dk) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the "under construction" placeholder in `landing/` with the trimmed Draft 3 landing page in Danish (`/`) and English (`/en/`), fast and responsive on every screen size, with real app screenshots.

**Architecture:** One HTML template plus one stylesheet, filled from `content/da.json` and `content/en.json` by a dependency-free Node build script (`build.mjs`) that writes `landing/public/`. A small mustache-style renderer (`lib/render.mjs`) is unit-tested with `node:test`. A check script (`check.mjs`) verifies the built pages (keys, alt texts, meta lengths, hreflang, leftovers). Screenshots come from a demo garden in a throwaway local MongoDB, captured with headless Chrome over the DevTools protocol.

**Tech Stack:** Node 25 (built-in `node:test`, `fetch`, `WebSocket`), plain HTML/CSS, self-hosted Inter variable font (`@fontsource-variable/inter` from the frontend's node_modules), Chrome headless, MongoDB binary cached by `mongodb-memory-server`.

**Spec:** [docs/superpowers/specs/2026-12-18-landing-page-design.md](../specs/2026-12-18-landing-page-design.md)

**Owner rules that apply:** never `git commit` unless the owner asks (no commit steps below). Never touch Atlas, staging or production data: `backend/.env` points at Atlas, so every local backend run in this plan overrides `MONGODB_URI`. Run `npm test` for the frontend/backend from PowerShell if needed (not needed here: landing tests use `node --test`, which works from Git Bash).

---

## File structure

```
landing/
  site.json                 settings: baseUrl, appUrl, playUrl, playLive, showMaker, noindex
  build.mjs                 renders public/index.html and public/en/index.html, copies assets, writes robots.txt + sitemap.xml
  check.mjs                 validates content keys and the built HTML
  lib/render.mjs            tiny template renderer ({{x}}, {{{x}}}, {{#x}}…{{/x}}, {{^x}}…{{/x}})
  lib/seo.mjs               builds <head> SEO pieces: hreflang, canonical, JSON-LD
  test/render.test.mjs      unit tests for render.mjs
  test/seo.test.mjs         unit tests for seo.mjs
  src/page.html             the one page template
  src/styles.css            all styles, inlined at build time
  src/sticky.js             sticky phone bar (inlined)
  content/da.json           Danish texts
  content/en.json           English texts
  assets/fonts/inter-latin-wght-normal.woff2
  assets/img/*.webp         screenshots (DA and EN) and share images
  assets/favicon.svg, assets/apple-touch-icon.png   (moved from landing/)
  vercel.json               build command, output dir, headers
  public/                   build output (git-ignored)
landing/.gitignore          public/
```

Scripts outside the repo (scratchpad, not shipped): `demo-db.mjs` (start throwaway mongod), `demo-seed.mjs` (create demo garden via GraphQL), `app-shots.mjs` (capture app screens), `page-shots.mjs` (capture the landing page at five widths). Scratchpad: `C:/Users/Sergii/AppData/Local/Temp/claude/2ef4e9c37c73bb1b/d20e6b3c-36ea-4007-b575-c0fca818b7df/scratchpad/` (below: `$SP`).

---

### Task 1: Template renderer

**Files:**
- Create: `landing/lib/render.mjs`
- Test: `landing/test/render.test.mjs`

- [ ] **Step 1: Write the failing tests**

```js
// landing/test/render.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { render } from '../lib/render.mjs';

test('escapes {{x}} and keeps {{{x}}} raw', () => {
  assert.equal(render('<p>{{a}}</p>{{{b}}}', { a: '<b>&"', b: '<i>x</i>' }), '<p>&lt;b&gt;&amp;&quot;</p><i>x</i>');
});

test('reads dotted paths', () => {
  assert.equal(render('{{hero.h1}}', { hero: { h1: 'Hej' } }), 'Hej');
});

test('throws on a missing key so no text silently disappears', () => {
  assert.throws(() => render('{{nope}}', {}), /Missing key "nope"/);
});

test('{{#flag}} shows a block when truthy, {{^flag}} when falsy', () => {
  const t = '{{#on}}yes{{/on}}{{^on}}no{{/on}}';
  assert.equal(render(t, { on: true }), 'yes');
  assert.equal(render(t, { on: false }), 'no');
});

test('{{#list}} repeats for arrays with the item as context, outer keys still visible', () => {
  const t = '{{#faq}}<dt>{{q}}</dt><dd>{{a}} {{site}}</dd>{{/faq}}';
  assert.equal(render(t, { site: 'GW', faq: [{ q: '1', a: 'x' }, { q: '2', a: 'y' }] }),
    '<dt>1</dt><dd>x GW</dd><dt>2</dt><dd>y GW</dd>');
});

test('nested sections of the same name close correctly', () => {
  const t = '{{#a}}[{{#b}}B{{/b}}]{{/a}}';
  assert.equal(render(t, { a: true, b: true }), '[B]');
});

test('{{.}} is the current array item for lists of strings', () => {
  assert.equal(render('{{#ticks}}<li>{{.}}</li>{{/ticks}}', { ticks: ['a', 'b'] }), '<li>a</li><li>b</li>');
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `node --test "landing/test/*.test.mjs"`
Expected: FAIL, `Cannot find module '../lib/render.mjs'`.

- [ ] **Step 3: Implement**

```js
// landing/lib/render.mjs
// Tiny mustache-style renderer: {{x}} escaped, {{{x}}} raw, {{#x}}…{{/x}} (truthy or list),
// {{^x}}…{{/x}} (falsy or empty list), {{.}} current item. Missing keys throw.
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ESC[c]);

function lookup(stack, path) {
  if (path === '.') return stack[stack.length - 1];
  for (let i = stack.length - 1; i >= 0; i--) {
    let v = stack[i];
    if (v === null || typeof v !== 'object') continue;
    const parts = path.split('.');
    if (!(parts[0] in v)) continue;
    for (const p of parts) v = v?.[p];
    return v;
  }
  return undefined;
}

function findClose(tpl, name, from) {
  const open = new RegExp(`\\{\\{[#^]${name.replace(/\./g, '\\.')}\\}\\}|\\{\\{/${name.replace(/\./g, '\\.')}\\}\\}`, 'g');
  open.lastIndex = from;
  let depth = 1, m;
  while ((m = open.exec(tpl))) {
    depth += m[0][2] === '/' ? -1 : 1;
    if (depth === 0) return m.index;
  }
  throw new Error(`Unclosed section "${name}"`);
}

function run(tpl, stack) {
  let out = '', i = 0;
  const tag = /\{\{(\{?)([#^/]?)\s*([\w.]+|\.)\s*\}?\}\}/g;
  while (true) {
    tag.lastIndex = i;
    const m = tag.exec(tpl);
    if (!m) return out + tpl.slice(i);
    out += tpl.slice(i, m.index);
    const [whole, raw, kind, name] = m;
    const after = m.index + whole.length;
    if (kind === '#' || kind === '^') {
      const close = findClose(tpl, name, after);
      const inner = tpl.slice(after, close);
      const v = lookup(stack, name);
      const empty = !v || (Array.isArray(v) && v.length === 0);
      if (kind === '^') out += empty ? run(inner, stack) : '';
      else if (Array.isArray(v)) out += v.map((item) => run(inner, [...stack, item])).join('');
      else if (!empty) out += run(inner, typeof v === 'object' ? [...stack, v] : stack);
      i = close + `{{/${name}}}`.length;
      continue;
    }
    const v = lookup(stack, name);
    if (v === undefined || v === null) throw new Error(`Missing key "${name}"`);
    out += raw ? String(v) : escapeHtml(v);
    i = after;
  }
}

export function render(tpl, data) {
  return run(tpl, [data]);
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test "landing/test/*.test.mjs"`
Expected: 7 tests pass.

---

### Task 2: SEO helpers

**Files:**
- Create: `landing/lib/seo.mjs`
- Test: `landing/test/seo.test.mjs`

- [ ] **Step 1: Write the failing tests**

```js
// landing/test/seo.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pageUrl, alternates, jsonLd } from '../lib/seo.mjs';

const site = { baseUrl: 'https://growwatch.dk', appUrl: 'https://www.growwatch.app' };

test('page URLs: Danish at /, English at /en/', () => {
  assert.equal(pageUrl(site, 'da'), 'https://growwatch.dk/');
  assert.equal(pageUrl(site, 'en'), 'https://growwatch.dk/en/');
});

test('alternates list da, en and x-default (Danish)', () => {
  assert.deepEqual(alternates(site, ['da', 'en']), [
    { hreflang: 'da', href: 'https://growwatch.dk/' },
    { hreflang: 'en', href: 'https://growwatch.dk/en/' },
    { hreflang: 'x-default', href: 'https://growwatch.dk/' },
  ]);
});

test('JSON-LD has a free SoftwareApplication, Organization, WebSite and matching FAQPage', () => {
  const faq = [{ q: 'Er det gratis?', a: 'Ja.' }];
  const data = JSON.parse(jsonLd(site, 'da', { name: 'GrowWatch', description: 'D', faq }));
  const types = data['@graph'].map((n) => n['@type']);
  assert.deepEqual(types, ['SoftwareApplication', 'Organization', 'WebSite', 'FAQPage']);
  const app = data['@graph'][0];
  assert.equal(app.offers.price, '0');
  assert.equal(app.offers.priceCurrency, 'DKK');
  assert.equal(app.inLanguage, 'da');
  assert.equal(data['@graph'][3].mainEntity[0].acceptedAnswer.text, 'Ja.');
});

test('JSON-LD cannot break out of its script tag', () => {
  const out = jsonLd(site, 'en', { name: 'x', description: '</script><b>', faq: [] });
  assert.ok(!out.includes('</script>'));
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `node --test "landing/test/*.test.mjs"`
Expected: seo tests FAIL (`Cannot find module '../lib/seo.mjs'`); render tests still pass.

- [ ] **Step 3: Implement**

```js
// landing/lib/seo.mjs
const PATH = { da: '/', en: '/en/' };

export const pageUrl = (site, lang) => site.baseUrl + PATH[lang];

export function alternates(site, langs) {
  return [
    ...langs.map((l) => ({ hreflang: l, href: pageUrl(site, l) })),
    { hreflang: 'x-default', href: pageUrl(site, 'da') },
  ];
}

const strip = (html) => String(html).replace(/<[^>]+>/g, '');

export function jsonLd(site, lang, { name, description, faq }) {
  const url = pageUrl(site, lang);
  const graph = [
    {
      '@type': 'SoftwareApplication',
      name,
      description,
      url,
      applicationCategory: 'LifestyleApplication',
      operatingSystem: 'Android, iOS, Web',
      inLanguage: lang,
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'DKK' },
      publisher: { '@id': site.baseUrl + '/#org' },
    },
    {
      '@type': 'Organization',
      '@id': site.baseUrl + '/#org',
      name: 'GrowWatch',
      url: site.baseUrl + '/',
      logo: site.baseUrl + '/apple-touch-icon.png',
      email: 'support@growwatch.dk',
    },
    { '@type': 'WebSite', name: 'GrowWatch', url, inLanguage: lang },
    {
      '@type': 'FAQPage',
      mainEntity: faq.map((f) => ({
        '@type': 'Question',
        name: strip(f.q),
        acceptedAnswer: { '@type': 'Answer', text: strip(f.a) },
      })),
    },
  ];
  return JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }).replace(/</g, '\\u003c');
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test "landing/test/*.test.mjs"`
Expected: 11 tests pass.

---

### Task 3: Settings, content files and assets

**Files:**
- Create: `landing/site.json`, `landing/content/da.json`, `landing/content/en.json`, `landing/.gitignore`
- Move: `landing/favicon.svg` → `landing/assets/favicon.svg`, `landing/apple-touch-icon.png` → `landing/assets/apple-touch-icon.png`
- Copy: `frontend/node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2` → `landing/assets/fonts/`
- Delete: `landing/index.html` (the placeholder; replaced by the build)

- [ ] **Step 1: Settings**

```json
{
  "baseUrl": "https://growwatch.dk",
  "appUrl": "https://www.growwatch.app",
  "playUrl": "https://play.google.com/store/apps/details?id=app.growwatch",
  "playLive": false,
  "showMaker": false,
  "noindex": true
}
```

- [ ] **Step 2: `landing/.gitignore`**

```
public/
```

- [ ] **Step 3: Content files.** Write `da.json` and `en.json` with exactly these keys (the check script in Task 6 enforces identical key sets). Texts follow the spec's Page structure and the approved Draft 3 copy; every claim must match the app.

```
lang, meta.title (≤65 chars), meta.description (≤160), meta.ogImage, meta.ogImageAlt,
nav.how, nav.faq, nav.start, nav.otherLang, nav.otherLangLabel, nav.skip,
hero.eyebrow, hero.h1, hero.lead, hero.cta, hero.playSoon, hero.playSoonSmall, hero.playBadgeLabel, hero.works,
hero.ticks[4], hero.img{src,alt,w,h}, hero.notif{app,time,title,body},
season.eyebrow, season.h2,
season.steps[5]{month, label, h3, text, img{src,alt,w,h}, card (raw HTML snippet or "")},
compare.eyebrow, compare.h2, compare.text, compare.cols[3], compare.rows[6]{label, notebook, sheet} (booleans as "yes"/"no"),
compare.yes, compare.no,
install.eyebrow, install.h2, install.text, install.iphone.title, install.iphone.steps[3], install.android.title, install.android.steps[3], install.android.playSoon, install.android.playLive,
free.big, free.h2, free.text,
maker.eyebrow, maker.quote, maker.name, maker.img{src,alt,w,h},
faq.h2, faq.items[6]{q,a}, faq.contact (raw, contains the mailto link),
final.h2, final.works,
footer.made, footer.privacy, footer.terms, footer.contact,
sticky.cta
```

Danish copy for the headings (from the spec): hero.h1 "Den gratis havedagbog, der husker for dig"; season.h2 "Fra første frø til næste forår"; steps h3 "Dine datoer, ikke landsgennemsnittet" / "Dit drivhus, bed for bed" / "Ét tryk, så er det gjort. Advaret aftenen før." / "Tæl det, du dyrker" / "Næste forår ved du, hvad der virkede"; compare.h2 "Din notesbog kan ikke advare dig om frost"; install.h2 "Installer på 10 sekunder"; free.big "0 kr."; faq.h2 "Spørgsmål fra dyrkere"; final.h2 "Din have, husket. Gratis."; meta.title "GrowWatch – gratis havedagbog med frostvarsel til drivhus og køkkenhave". English uses the Draft 3 English copy ("The free garden journal that remembers for you", …) with free.big "Free" and meta.title "GrowWatch – free garden journal with frost alerts for greenhouse and vegetable garden".

Image `src` values point at files produced in Task 8: `/img/<lang>-home.webp`, `-sow.webp`, `-beds.webp`, `-plant.webp`, `-history.webp`, share image `/img/<lang>-share.png`. `w`/`h` are the CSS display size (`300`×`650`).

- [ ] **Step 4: Move icons, copy font, remove placeholder**

```bash
cd /c/Users/Sergii/Desktop/growwatch/landing
mkdir -p assets/fonts assets/img content
mv favicon.svg apple-touch-icon.png assets/
cp ../frontend/node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2 assets/fonts/
rm index.html
```

- [ ] **Step 5: Validate JSON**

Run: `node -e "for (const f of ['site','content/da','content/en']) JSON.parse(require('fs').readFileSync('landing/'+f+'.json','utf8')); console.log('ok')"`
Expected: `ok`.

---

### Task 4: Page template, styles and sticky bar

**Files:**
- Create: `landing/src/page.html`, `landing/src/styles.css`, `landing/src/sticky.js`

Requirements the template must meet (checked by Task 6 and by eye in Task 9):

- [ ] **Step 1: `page.html` head**: `<html lang="{{lang}}">`; `{{meta.title}}`, description, `<link rel="canonical" href="{{seo.url}}">`, `{{#seo.alternates}}<link rel="alternate" hreflang="{{hreflang}}" href="{{href}}">{{/seo.alternates}}`, `{{#site.noindex}}<meta name="robots" content="noindex">{{/site.noindex}}`, Open Graph (`og:type website`, `og:url`, `og:title`, `og:description`, `og:image` absolute, `og:image:width 1200`, `og:image:height 630`, `og:image:alt`, `og:locale da_DK`/`en_GB`, `og:locale:alternate`), `twitter:card summary_large_image`, `theme-color #1a4a35`, favicon and apple-touch-icon, `<link rel="preload" href="/fonts/inter-latin-wght-normal.woff2" as="font" type="font/woff2" crossorigin>`, inline `<style>{{{css}}}</style>`, `<script type="application/ld+json">{{{seo.jsonLd}}}</script>`.

- [ ] **Step 2: `page.html` body**: skip link to `#main`; header; `<main id="main">` with sections in this order and ids: hero (`#top`), season (`#season`, five `<article>` steps), compare (real `<table>` with `<caption class="sr-only">`, `<th scope="col">`/`<th scope="row">`, marks as SVG with `aria-label` from `compare.yes`/`compare.no`), install (`#install`), free, maker (`{{#site.showMaker}}…{{/site.showMaker}}`), faq (`#faq`, `<details><summary>`), final; footer; sticky bar `<div class="sticky" hidden>`. App links: `{{site.appUrl}}/?utm_source=growwatch.dk&utm_medium=landing&utm_content=<place>` with place `header|hero|sticky|final`. Play: `{{#site.playLive}}` official badge link to `{{site.playUrl}}` with `aria-label="{{hero.playBadgeLabel}}"`, `{{^site.playLive}}` the grey "coming" note. Hero image `<img … fetchpriority="high" decoding="async">`, all other images `loading="lazy" decoding="async"`, every `<img>` with `width`, `height`, `alt`. The frost notification card and the "Watered 6 plants · Undo" card are HTML. The hero button container has `id="hero-cta"` and the final button container `id="final-cta"` (used by `sticky.js`).

- [ ] **Step 3: `styles.css`**: mobile-first. `@font-face { font-family: Inter; src: url(/fonts/inter-latin-wght-normal.woff2) format('woff2'); font-weight: 100 900; font-display: swap; }`. Draft 3 tokens as custom properties (`--bg #F6F9F6`, `--ink #10241A`, `--green #2E7D4A`, `--green-dark #14532D`, `--link #1F6F3E`, `--mint #E7F4EA`, `--line #E1EBE3`, `--muted #4B5563`, `--body #2B3D33`). Container `max-width: 80rem; padding-inline: clamp(1rem, 4vw, 2.5rem)`. Fluid type with `clamp()`: H1 `clamp(2.25rem, 6vw + 0.5rem, 4.25rem)`, H2 `clamp(1.75rem, 3.5vw + 0.5rem, 3.25rem)`, H3 `clamp(1.5rem, 2.5vw + 0.5rem, 2.75rem)`. Breakpoints: `40rem` (buttons side by side, ticks in 2 columns), `64rem` (hero two columns with phone on the right; season steps two columns alternating with `.step:nth-child(even)` reversed; install two columns), `80rem` (Draft 3 desktop sizes). Buttons and links in controls `min-height: 2.75rem` (44 px); focus ring `outline: 3px solid var(--link); outline-offset: 3px`. Compare table under `40rem`: hide the notebook/sheet text headers' long labels via short labels, keep all four columns at `width: 100%` with `table-layout: fixed`, no horizontal scroll. `.sticky` fixed bottom bar only below `64rem`, with `padding-bottom: env(safe-area-inset-bottom)`. `@media (prefers-reduced-motion: reduce) { * { transition: none !important; scroll-behavior: auto !important; } }`. `html { scroll-behavior: smooth; }`. `.sr-only` utility.

- [ ] **Step 4: `sticky.js`** (inlined at the end of body):

```js
(() => {
  const bar = document.querySelector('.sticky');
  const watch = [document.querySelector('#hero-cta'), document.querySelector('#final-cta')].filter(Boolean);
  if (!bar || !watch.length || !('IntersectionObserver' in window)) return;
  const visible = new Set();
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) e.isIntersecting ? visible.add(e.target) : visible.delete(e.target);
    const pastHero = watch[0].getBoundingClientRect().bottom < 0;
    bar.hidden = visible.size > 0 || !pastHero;
  });
  watch.forEach((el) => io.observe(el));
  addEventListener('scroll', () => {
    if (!visible.size) bar.hidden = watch[0].getBoundingClientRect().bottom >= 0;
  }, { passive: true });
})();
```

---

### Task 5: Build script

**Files:**
- Create: `landing/build.mjs`

- [ ] **Step 1: Implement**

```js
// landing/build.mjs — node landing/build.mjs  →  landing/public/
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { render } from './lib/render.mjs';
import { pageUrl, alternates, jsonLd } from './lib/seo.mjs';

const root = path.dirname(fileURLToPath(import.meta.url));
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const json = (p) => JSON.parse(read(p));

const LANGS = ['da', 'en'];
const site = json('site.json');
const tpl = read('src/page.html');
const css = read('src/styles.css');
const sticky = read('src/sticky.js');
const out = path.join(root, 'public');

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });

for (const lang of LANGS) {
  const t = json(`content/${lang}.json`);
  const other = LANGS.find((l) => l !== lang);
  const html = render(tpl, {
    ...t,
    site,
    css,
    sticky,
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
```

- [ ] **Step 2: Run**

Run: `node landing/build.mjs`
Expected: `Built / /en/ → …landing\public` and files `public/index.html`, `public/en/index.html`, `public/robots.txt`, `public/sitemap.xml`, `public/fonts/…woff2`. Missing keys throw `Missing key "<name>"`: fix the content, not the renderer.

---

### Task 6: Check script

**Files:**
- Create: `landing/check.mjs`

- [ ] **Step 1: Implement**

```js
// landing/check.mjs — node landing/check.mjs (after build). Exit 1 on any problem.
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
  if (!fs.existsSync(p)) { problems.push(`${file} missing: run node landing/build.mjs`); continue; }
  const html = fs.readFileSync(p, 'utf8');
  const title = html.match(/<title>([^<]*)<\/title>/)?.[1] ?? '';
  const desc = html.match(/<meta name="description" content="([^"]*)"/)?.[1] ?? '';
  if (!title || title.length > 65) problems.push(`${lang}: title length ${title.length} (1–65)`);
  if (!desc || desc.length > 160) problems.push(`${lang}: description length ${desc.length} (1–160)`);
  if ((html.match(/<h1[\s>]/g) ?? []).length !== 1) problems.push(`${lang}: needs exactly one <h1>`);
  if (!html.includes('rel="canonical"')) problems.push(`${lang}: no canonical`);
  for (const h of ['da', 'en', 'x-default']) if (!html.includes(`hreflang="${h}"`)) problems.push(`${lang}: no hreflang ${h}`);
  for (const img of html.match(/<img\b[^>]*>/g) ?? []) {
    if (!/\salt="[^"]+"/.test(img)) problems.push(`${lang}: <img> without alt: ${img.slice(0, 80)}`);
    if (!/\swidth="\d+"/.test(img) || !/\sheight="\d+"/.test(img)) problems.push(`${lang}: <img> without width/height: ${img.slice(0, 80)}`);
    const src = img.match(/\ssrc="([^"]+)"/)?.[1];
    if (src?.startsWith('/') && !fs.existsSync(path.join(root, 'public', src))) problems.push(`${lang}: image file missing: ${src}`);
  }
  if (/\{\{|\}\}/.test(html.replace(/<(script|style)\b[\s\S]*?<\/\1>/g, ''))) problems.push(`${lang}: template braces left in output`);
  if (/fonts\.googleapis|fonts\.gstatic/.test(html)) problems.push(`${lang}: Google Fonts request`);
  for (const id of html.match(/href="#([\w-]+)"/g) ?? []) {
    const name = id.slice(7, -1);
    if (!html.includes(`id="${name}"`)) problems.push(`${lang}: link to missing #${name}`);
  }
}

if (problems.length) { console.error(problems.map((p) => '✗ ' + p).join('\n')); process.exit(1); }
console.log('✓ landing check passed');
```

- [ ] **Step 2: Run build and check**

Run: `node landing/build.mjs && node landing/check.mjs`
Expected: `✓ landing check passed`, except "image file missing" lines until Task 8 produces screenshots. Fix every other reported problem now.

---

### Task 7: Local preview server

**Files:** none in the repo. The existing scratchpad server `$SP/landing-serve.mjs` (background task on port 4310) serves the old `landing/` folder.

- [ ] **Step 1:** Stop the old background server (TaskStop on its task id), then start it again in the background pointing at the build output:

Run (background): `node "$SP/landing-serve.mjs" "C:/Users/Sergii/Desktop/growwatch/landing/public"`
Expected: `http://localhost:4310/` serves the Danish page and `/en/` the English page. If the server does not map `/en/` to `en/index.html`, add that mapping to `landing-serve.mjs` (directory → `index.html`).

---

### Task 8: Demo garden and app screenshots

**Files:** scratchpad only (`$SP/demo-db.mjs`, `$SP/demo-seed.mjs`, `$SP/app-shots.mjs`); output `landing/assets/img/*.webp`.

- [ ] **Step 1: Throwaway MongoDB** (background):

```bash
mkdir -p "$SP/demo-db"
"$HOME/.cache/mongodb-binaries/mongod-x64-win32-8.2.6.exe" --dbpath "$SP/demo-db" --port 27099 --bind_ip 127.0.0.1
```

- [ ] **Step 2: Backend against it** (background, from `backend/`): `MONGODB_URI=mongodb://127.0.0.1:27099/growwatch-demo npm run dev`. Confirm the log line shows port 4000 and that `curl -s localhost:4000/health` answers. The env override wins over `.env` (dotenv does not overwrite existing variables). Before seeding, verify with `curl` that the server is not connected to Atlas: the backend log must not show `mongodb+srv`.

- [ ] **Step 3: Frontend** (background, from `frontend/`): `npm start`; wait for `localhost:4200`.

- [ ] **Step 4: Seed** with `node "$SP/demo-seed.mjs" da` (and `en` for a second user). The script calls `http://localhost:4000/graphql`:
  1. `register(email: "demo-<lang>@example.invalid", password: <random>, locale: "<lang>")` → token.
  2. `updateUserSettings(name: "Anna", location: {lat: 55.8607, lng: 9.8503, city: "Horsens"}, timezone: "Europe/Copenhagen")`, `setGrowingSetup(setup: unheated)`.
  3. `addGreenhouse(name: "Mit drivhus" / "My greenhouse")`, `addBed(name: "Venstre"/"Left")`, `addBed(name: "Højre"/"Right")`.
  4. `addPlant` ×5 with `bedId`: Tomat 'Sungold' (TOMATO), Agurk 'Passandra' (CUCUMBER), Chili (CHILI), Pak choi (PAK_CHOI), Stangbønner (BEAN); planted dates in April–May 2026.
  5. `logPlantAction`: water and fertilize entries; harvests `amount` 12 and 9 `count` on the cucumber, 1.2 `kg` on pak choi; a note "Første frugt sat" / "First fruit set".
  6. `setPlantReminder` water every 2 days on tomato and cucumber (so Home shows tasks).
  7. Add two more plants and archive them with `archivePlantWithSummary` (taste 5, fertility 4, recommendation "yes"; taste 2, recommendation "no") so History has entries.
  Prints the token for `app-shots.mjs`.

- [ ] **Step 5: Capture** with `node "$SP/app-shots.mjs" <token> <lang>` (based on `$SP/flow.mjs`): Chrome headless, device metrics 390×844 @2x mobile, set `growwatch-token`, `growwatch-lang`, `growwatch-has-signed-in` in localStorage, then visit `/`, `/calendar` (switch to Sow & plant), `/plants` (beds), `/plants/<cucumber id>`, `/history` (by bed); wait 3 s each; `Page.captureScreenshot` with `format: 'webp', quality: 82` and a clip of the app content (390×844). Save as `landing/assets/img/<lang>-{home,sow,beds,plant,history}.webp`.

- [ ] **Step 6: Share images**: render a 1200×630 HTML card per language (logo, H1, a phone screenshot, green background) in Chrome and capture PNG to `landing/assets/img/<lang>-share.png`.

- [ ] **Step 7: Look at every screenshot** (Read the files). Retake any that show loading states, empty states, English text in the Danish set or vice versa, or personal data. Then stop mongod, backend and frontend, and delete `$SP/demo-db`.

---

### Task 9: Verify on five screen widths and with Lighthouse

- [ ] **Step 1:** `node landing/build.mjs && node landing/check.mjs` → `✓ landing check passed`.
- [ ] **Step 2:** Run unit tests: `node --test "landing/test/*.test.mjs"` → all pass.
- [ ] **Step 3:** Capture full-page screenshots of `http://localhost:4310/` and `/en/` at 360, 390, 768, 1024, 1440 px (script `$SP/page-shots.mjs`, based on `landing-phone.mjs`, using `Page.getLayoutMetrics` for full height and `captureBeyondViewport: true`). Read every image and fix: horizontal overflow, overlapping elements, text under 16 px for body copy, buttons under 44 px, images stretched, sticky bar covering content at the end.
- [ ] **Step 4:** Check horizontal overflow programmatically at each width: evaluate `document.documentElement.scrollWidth > innerWidth` → must be `false`.
- [ ] **Step 5:** Lighthouse mobile: `npx -y lighthouse http://localhost:4310/ --only-categories=performance,accessibility,best-practices,seo --form-factor=mobile --chrome-flags="--headless=new" --output=json --output-path="$SP/lh-da.json" --quiet`, same for `/en/`. Targets: every category ≥ 95 (SEO will report the `noindex` on purpose; accept only that audit failing), LCP < 2 s, CLS < 0.05. Fix and rerun until met.
- [ ] **Step 6:** Report to the owner with the preview link and phone + desktop screenshots. No commit, no deploy.

---

### Task 10: Vercel settings (prepared, not deployed)

**Files:**
- Modify: `landing/vercel.json`

- [ ] **Step 1: Replace with**

```json
{
  "$schema": "https://openapi.vercel.sh/vercel.json",
  "buildCommand": "node build.mjs",
  "outputDirectory": "public",
  "cleanUrls": true,
  "trailingSlash": true,
  "ignoreCommand": "git diff HEAD^ HEAD --quiet -- .",
  "headers": [
    {
      "source": "/(.*)",
      "headers": [
        { "key": "X-Robots-Tag", "value": "noindex" },
        { "key": "X-Content-Type-Options", "value": "nosniff" },
        { "key": "Referrer-Policy", "value": "strict-origin-when-cross-origin" },
        { "key": "X-Frame-Options", "value": "DENY" }
      ]
    },
    {
      "source": "/fonts/(.*)",
      "headers": [{ "key": "Cache-Control", "value": "public, max-age=31536000, immutable" }]
    }
  ]
}
```

At launch (separate, owner-approved step): set `noindex` to `false` in `site.json`, remove the `X-Robots-Tag` header, connect growwatch.dk with www → apex redirect, enable Vercel Web Analytics, submit the sitemap in Google Search Console.
