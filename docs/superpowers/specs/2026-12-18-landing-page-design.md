# Landing page (growwatch.dk): design

Date: 2026-12-18. Status: approved in brainstorming, awaiting spec review.

## Goal

A fast, honest landing page for GrowWatch on growwatch.dk that works on every screen size, ranks for Danish garden-journal searches and sends visitors into the app at www.growwatch.app. It replaces the "under construction" placeholder in `landing/`.

Source design: "Draft 3 · Desktop" (Claude Design artifact "GrowWatch landing page"), trimmed to what is true and working today.

## Decisions

- Danish is the main version at `growwatch.dk/`; English at `growwatch.dk/en/`. Norwegian and Swedish can be added later at `/nb/` and `/sv/` with the same build.
- Scope is the landing page only. No town frost pages, no guides, no frost lookup box, no "Where do you grow?" cards, no testimonials, no Founding grower signup, no contact form.
- Contact is the visible address support@growwatch.dk (footer and FAQ). In-app feedback already exists.
- Real app screenshots come from a demo garden in a throwaway local database (see Screenshots).
- Pre-launch state now: the main button opens the app in the browser and a grey "Coming to Google Play · Feb–Mar 2027" note sits beside it. One build setting (`playLive`) switches both places to the official Google Play badge linking to `https://play.google.com/store/apps/details?id=app.growwatch`.
- The "Made by a grower" section is built but stays off until the owner provides a photo and a line and agrees to show their name (`showMaker` setting).

## Page structure

Danish headings shown; English mirrors them. Every claim matches the current app (checked against the code on 2026-12-18).

1. **Header**: logo (links to top), "Sådan virker det" (#season), "Spørgsmål" (#faq), DA | EN language links, "Start gratis" button. On phones the nav collapses to logo, language link and button.
2. **Hero**
   - Label: "Havedagbog til drivhus og køkkenhave · Lavet i Danmark".
   - H1: "Den gratis havedagbog, der husker for dig".
   - Lead: log watering and harvests in one tap, a frost warning the evening before, know next spring what worked.
   - Main button "Start gratis i browseren" to the app; pre-launch Google Play note (see Decisions).
   - Line: works on Android, iPhone and in any browser; same garden everywhere.
   - Four ticks: free with no plant limit; 53 crops for a cool climate; frost warnings for your address; Dansk · Norsk · Svenska · English.
   - Visual: Home screenshot plus the "Frost i nat, ned til −2°" notification card (HTML, not an image).
3. **Season** (`#season`), H2 "Fra første frø til næste forår", five steps, each an H3 with text and a screenshot, alternating sides on wide screens and stacked on phones:
   - Mar · Planlæg: "Dine datoer, ikke landsgennemsnittet" (sowing calendar from your own last frost, 20 years of local weather). Screenshot: Calendar, Sow & plant.
   - Apr · Plant ud: "Dit drivhus, bed for bed" (greenhouses and beds; each plant knows its bed). Screenshot: beds on the Plants page.
   - May–Aug · Pleje: "Ét tryk, så er det gjort. Advaret aftenen før." (tap Done, log several plants at once, repeating reminders, evening push for frost, heat and wind). Screenshot: Home with today's tasks; "Watered 6 plants in Bed A · Undo" card in HTML.
   - Sep · Høst: "Tæl det, du dyrker" (harvest in pieces or kg next to every care entry). Screenshot: plant detail with harvests.
   - Winter · Husk: "Næste forår ved du, hvad der virkede" (rate taste and yield, grow again yes/maybe/no; History by month or by bed). Screenshot: History by bed.
4. **Comparison**, H2 "Din notesbog kan ikke advare dig om frost": notebook vs spreadsheet vs GrowWatch on six rows (reminds to water and feed; warns the evening before frost; sow and plant dates for your town; knows which bed each plant is in; remembers what worked; same garden on phone and computer). A real `<table>` with header cells; on phones it shows each row as feature plus three compact marks, without sideways scrolling.
5. **Install** (`#install`), H2 "Installer på 10 sekunder": iPhone steps (Safari, Share, Add to Home Screen, allow reminders) and Android steps (Chrome, Install app; Google Play note follows `playLive`).
6. **Free block**: "0 kr." (DA) / "Free" (EN), H2 "Til alle afgrøder, alle bede, alle sæsoner", with the line that everything shown stays free.
7. **Made by a grower** (off until `showMaker`): photo, one line, name.
8. **FAQ** (`#faq`), H2 "Spørgsmål fra dyrkere", six questions as `<details>` elements: is it free; do I need a sensor; does it work on iPhone; which crops (53, add any by name); where is my data (EU servers, nightly backup, delete any time); which languages. Closing line: questions to support@growwatch.dk.
9. **Final call**: H2 "Din have, husket. Gratis." with the same buttons as the hero.
10. **Footer**: Made in Denmark · Hosted in the EU · © 2026; links to Privacy (`https://www.growwatch.app/privacy`) and Terms (`https://www.growwatch.app/terms`); support@growwatch.dk; DA | EN.

Phones: after the hero buttons scroll out of view, a sticky bottom bar with "Start gratis" appears. It hides again when the final call is on screen.

## Visual system

Taken from Draft 3: Inter 400/600/700/800, background `#F6F9F6`, text `#10241A`, brand green `#2E7D4A`, dark green `#14532D`/`#1F6F3E`, mint `#E7F4EA`, borders `#E1EBE3`, pill buttons, rounded cards. Desktop sizes from Draft 3 scale down fluidly with `clamp()`; content width up to 1280px with side padding on smaller screens. Text contrast meets WCAG AA; every control is at least 44×44 px with a visible focus ring; `prefers-reduced-motion` turns off transitions.

## SEO

- Titles and descriptions:
  - DA title: "GrowWatch – gratis havedagbog med frostvarsel til drivhus og køkkenhave". DA description: "Log vanding og høst med ét tryk, få frostvarsel aftenen før og en såkalender ud fra din egen sidste frost. Gratis, på dansk."
  - EN title: "GrowWatch – free garden journal with frost alerts for greenhouse and vegetable garden". EN description: "Log watering and harvests in one tap, get a frost warning the evening before and a sowing calendar from your own last frost. Free."
- One H1 per page; H2 per section; H3 per season step. Target words in headings and text: havedagbog, drivhus, køkkenhave, såkalender, sidste frost, frostvarsel, påmindelser.
- `<html lang>`, canonical per page, `hreflang` da, en and x-default (Danish), on both pages and in the sitemap.
- Apex domain growwatch.dk is the address; www.growwatch.dk redirects to it (Vercel domain setting at launch).
- JSON-LD: `SoftwareApplication` (name, url, applicationCategory LifestyleApplication, operatingSystem "Android, iOS, Web", offers price 0 DKK, inLanguage), `Organization` (name, url, logo, email support@growwatch.dk), `WebSite`, `FAQPage` matching the visible FAQ.
- Open Graph and Twitter card per language, with a 1200×630 share image per language.
- All text in HTML (no text in images); every screenshot has descriptive alt text.
- App links carry `utm_source=growwatch.dk&utm_medium=landing&utm_content=<place>` (hero, sticky, final, header).
- Until launch the page stays out of search: `noindex` header in `vercel.json` and robots meta. `robots.txt` and `sitemap.xml` are generated now; the launch switch removes `noindex`.

## Performance

- Static HTML and CSS. Content needs no JavaScript; one small inline script runs the sticky phone bar (IntersectionObserver).
- Inter as self-hosted woff2 (latin subset), `font-display: swap`, preload for the main weight. No Google Fonts request.
- Screenshots as WebP at 1x and 2x with `srcset`, fixed `width`/`height`; the hero image uses `fetchpriority="high"`, the rest `loading="lazy"`.
- Targets: LCP under 2 s on simulated 4G, CLS under 0.05, first load under about 400 KB, Lighthouse 95+ in Performance, Accessibility, Best Practices and SEO on mobile.

## Build

In `landing/`:

- `src/page.html`: one template with `{{key}}` placeholders and `{{#flag}}…{{/flag}}` blocks for `playLive` and `showMaker`.
- `src/styles.css`, inlined into the page at build time.
- `content/da.json`, `content/en.json`: all words, meta texts, alt texts and FAQ, with identical keys.
- `site.json`: settings (`playLive`, `showMaker`, `noindex`, base URL `https://growwatch.dk`).
- `build.mjs` (Node, no dependencies): renders `public/index.html` and `public/en/index.html`, copies assets, writes `robots.txt` and `sitemap.xml`.
- `check.mjs`: fails if DA and EN keys differ, an `<img>` lacks alt, a title is over 65 or a description over 160 characters, hreflang or canonical is missing, or a `{{` placeholder is left in the output.
- `assets/`: fonts, screenshots, share images, favicon and apple-touch-icon (existing files reused).
- `vercel.json`: build command `node build.mjs`, output `public`, existing security headers, `noindex` header until launch.

## Screenshots

- Run a throwaway MongoDB from the binary cached by `mongodb-memory-server` on a temporary data folder, and start the backend and frontend locally with `MONGODB_URI` pointing to it. Atlas, staging and production are never used.
- Create a demo user with a greenhouse ("Mit drivhus", beds Venstre/Højre), plants (tomato 'Sungold', cucumber 'Passandra', chili, pak choi, beans), care entries, harvests in pieces and kg, archived plants with ratings, and Horsens as location.
- Capture phone-size screens (390 px wide, 2x) in Danish and English: Home, Calendar Sow & plant, beds, plant detail, History by bed. Crop to the app content (no browser chrome), save as WebP.
- If a screen can't show a needed state with real data (for example a frost warning in December), that state is shown in the HTML overlay card, not edited into the screenshot.

## Testing

- `node landing/check.mjs` passes.
- The page is opened in a real browser at 360, 390, 768, 1024 and 1440 px wide; screenshots are reviewed for overflow, overlap and readable text, in both languages.
- Lighthouse (mobile) meets the targets.
- Links: all internal anchors resolve; app and legal links point to www.growwatch.app.
- Local preview at http://localhost:4310 serving `landing/public`.

## Out of scope

Town frost pages, guides, frost lookup, email signup, testimonials, contact form, Norwegian and Swedish pages, connecting growwatch.dk in Vercel, committing and deploying (separate steps on the owner's approval).
