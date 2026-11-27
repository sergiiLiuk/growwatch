# GrowWatch Business Model and MVP — Design

**Date:** 2026-11-26
**Status:** Agreed in brainstorming session, pending owner review
**Builds on:** [Plant Journal Refactor](2026-11-24-plant-journal-refactor-design.md) (implemented on `refactor/plant-journal`, not yet merged)

## Goal

Define a business model for GrowWatch with a free tier and a paid tier (Pro), and the smallest launch that tests it.

The first-year goal is a **validation experiment that can grow into a self-funding side project**. The launch happens in two phases:

- **Phase 1:** launch the free tier only. Pro is hidden from normal users and available to superusers. Measure whether growers use the app, come back, and show interest in Pro.
- **Phase 2:** only if the phase 1 numbers say so, open Pro with pricing and payment.

This document is the umbrella spec. Each sub-project in [Build order](#8-build-order) gets its own spec and implementation plan.

## Decisions

| # | Decision |
|---|----------|
| 1 | Customer: English- and Danish-speaking hobby growers in Europe (vegetables, herbs, fruit; garden, balcony or small greenhouse). |
| 2 | First-year goal: validation experiment first, then a side project that pays for itself. |
| 3 | The free tier is the complete journal with no artificial limits (no plant cap, no history cap). |
| 4 | The paid tier is a plan called **Pro**, a bundle of features. AI is one item in it, not the whole offer, so the model does not depend on AI alone. |
| 5 | Evening-before frost and heat push warnings are in the **free** tier. |
| 6 | Pro contains: AI briefings and smart tips, season comparison, photo journal, season report. |
| 7 | Planned Pro price: about 29 DKK per month or 199 DKK per year. A starting point, to be checked against competitors and measured AI cost before phase 2. |
| 8 | Phase 1 ships no payments, no pricing page and no donations. |
| 9 | Phase 1 includes a "Pro is coming" card that describes Pro (no price shown) and offers a waitlist. |
| 10 | Channels: Google Play listing, public landing page with articles, directory listings. A community post is optional. |
| 11 | Go/no-go: four funnel targets, reviewed three months after launch. |
| 12 | A UX audit with fixes is required before launch. It is more than polish and less than a redesign. The full visual redesign waits until after the decision date. |
| 13 | Data: cloud storage for both tiers (as today), with rules that limit what is held. |
| 14 | Platforms in phase 1: web and Android. Android is published to Google Play as a Trusted Web Activity. Capacitor stays in the repository for a later iPhone release. |
| 15 | Launch target: late February to early March 2027 (sowing season). A goal, not an estimate. |

## 1. Lean Canvas

| Box | Content |
|---|---|
| **Customer** | English- and Danish-speaking hobby growers in Europe who grow vegetables, herbs and fruit in a garden, balcony or small greenhouse. Early adopters already keep notes on paper or in a spreadsheet. |
| **Problem** | 1. They forget what they did and when (watering, feeding, sowing dates). 2. They cannot remember next spring what worked last year. 3. A frost or heat spike catches them unprepared. |
| **Alternatives today** | Paper notebook, spreadsheet, phone notes, houseplant apps that are not built for edible crops or harvests. |
| **Unique value** | "A free journal for what you grow: log care in seconds, get warned before the weather hurts your plants, and see every season you've grown." |
| **Solution** | Care log with reminders and calendar; frost and heat warnings sent the evening before; History with harvest ratings by year. |
| **Channels** | Google Play search, landing page with articles, directory listings, optional community post. |
| **Revenue** | Phase 1: none. Phase 2: Pro subscription. |
| **Costs** | Hosting (Vercel, Railway), domain, email sending, Google Play developer fee. AI cost stays near zero in phase 1. |
| **Key metrics** | Sign-ups, activation, four-week retention, waitlist share. |
| **Unfair advantage** | Weak today. The one that can grow is each user's own multi-season history, which gets harder to leave every year. |

**Known weaknesses**

- The unfair advantage is thin. A larger plant app could add a harvest journal. The defence is focus on edible growers and the accumulated history.
- Problem 2 only shows after a year. Phase 1 retention depends on problems 1 and 3, which means reminders and weather warnings must work reliably.

## 2. Value proposition and the free/Pro fence

| Job the grower is trying to do | Feature | Tier |
|---|---|---|
| Remember to water and feed on time | Reminders with push notifications, calendar | Free |
| Keep a record of what was done | Care log (water, fertilize, prune, notes, harvest) | Free |
| Protect plants from bad weather | Frost, heat and wind warnings on Home; frost and heat push the evening before | Free |
| Know what is worth growing again | History with harvest ratings | Free |
| Decide what to do today | Home with due reminders and warnings | Free |
| Get advice suited to their own plants | AI daily briefing and smart tips | Pro |
| Compare seasons | Season comparison | Pro |
| See growth over time | Photo journal | Pro |
| Share or keep a season summary | Season report | Pro |

**Fence rule:** free covers every job a grower needs to do; Pro covers jobs they would like done better. Every Pro feature builds on data the free journal collects, so Pro becomes more valuable the longer someone uses the free tier.

**Activation gap:** nothing in the free tier helps a new user before they have data. Onboarding must lead them to add a first plant and set a first reminder.

## 3. Pricing and unit economics (phase 2)

- Planned price: about 29 DKK per month or 199 DKK per year. Both plans are offered; which one people choose is itself a result.
- Growing is seasonal. Monthly subscribers are likely to cancel in autumn; the yearly plan is the counter to that.
- Before the price is fixed:
  1. Check what comparable plant apps charge in Denmark and Europe.
  2. Measure the real AI cost per active user per month from superuser usage.
  3. Check whether going commercial requires paid plans for Open-Meteo and Vercel, and add those to the sum.
  4. Add photo storage cost per Pro user.
- Tax and business registration (CVR) must be settled with SKAT or an accountant before any money is taken. This is the reason donations are excluded from phase 1.

## 4. Phase 1 scope (MoSCoW)

### Must have

| Item | Notes |
|---|---|
| Merge the plant-journal refactor | Commit, merge, back up production, run the data migration. Plan exists. |
| UX audit and fixes | See [section 5](#5-ux-audit). |
| Working email | Verification and password-reset emails must reach real inboxes. Confirm the sending domain is verified. |
| Evening-before weather push | Push notification for frost and heat forecast for the next day, for users with a saved location and notifications enabled. Respects the existing `alertsEnabled` setting and thresholds. |
| "Pro is coming" card with waitlist | In Settings. Describes the four Pro features, no price. "Notify me" records consent and asks "Which matters most to you?" with the four features as options. |
| Funnel numbers on Admin | The four metrics in [section 6](#6-metrics-and-decision). |
| Public landing page | English and Danish. Visitors who are not signed in see it instead of the login screen. |
| Google Play listing | Trusted Web Activity build, screenshots, description, data-safety declaration. Includes an early trial build on a real phone to confirm sign-in and notifications. |
| Privacy page update | Waitlist consent, what is stored, retention, export and deletion. |
| Onboarding to first plant and first reminder | Scope set by the UX audit. |
| Automatic database backups | Required once other people's data is stored. |
| Confirm EU hosting | Check the production database region before launch. |

### Should have

- Error monitoring.
- Per-feature plan gate: code asks "does this user's plan include feature X" instead of checking the superuser role. Phase 1 works without it; it shortens phase 2.
- Two or three landing-page articles (for example a sowing calendar).
- Directory listings (Product Hunt, AlternativeTo).
- Inactive-account deletion: accounts with no login for two years are deleted after a warning email. Not urgent in the first two years, but the policy is stated on the privacy page from launch.

### Could have

- German translation.
- Community post in English-language gardening forums.
- Usability test with two to five real growers.

### Won't have in phase 1

- Payments, pricing page, subscriptions.
- Pro features for normal users.
- Donations.
- iPhone App Store release.
- Full visual redesign.
- Device-only (local) data storage.

## 5. UX audit

Done phone-first (small screen, one-handed use, bottom navigation), desktop second.

| Method | What it does |
|---|---|
| Heuristic evaluation | Every screen checked against Nielsen's ten usability heuristics; each finding rated by severity. |
| Cognitive walkthrough | Key tasks stepped through as a first-time user: sign up, add a plant, log care, set a reminder, archive a harvest. |
| User-flow mapping | The path through each task diagrammed to find dead ends and unnecessary steps. |
| Accessibility check | Contrast, text size, touch-target size and screen-reader labels against WCAG. |
| Consistency review | Spacing, colour, type and components compared across screens. |

Output: a findings list ranked by severity. Critical and serious findings are fixed before launch, onboarding first. The rest are carried to the later redesign.

## 6. Metrics and decision

All four are computed from data the app already stores. No third-party tracking.

| Stage | Definition | Target |
|---|---|---|
| Acquisition | Accounts created | 100 within 3 months of launch |
| Activation | Share of sign-ups who add a plant and log one care action within 7 days | 40% |
| Retention | Share of activated users who log at least one action in their fourth week | 25% |
| Interest in Pro | Share of retained users who join the waitlist | 20% |

Targets are starting points chosen in the session, not researched benchmarks. At these targets, 100 sign-ups yields about 40 activated, 10 retained and 2 on the waitlist, so the result indicates a direction rather than proving anything.

**Decision, three months after launch:**

- Retention and waitlist targets met: build Pro (phase 2).
- Activation or retention missed: fix the free app first.
- Only the waitlist missed: rethink what goes in Pro.

## 7. Data and platform

### Data rules

Cloud storage for both tiers. Device-only storage for the free tier was considered and rejected: it would require a rewrite, break server-sent reminders and weather pushes, remove the funnel numbers, and put users' multi-season history at risk of loss.

1. Free accounts hold only an email, plant records and a location. Photos are Pro-only.
2. Data export and account deletion stay available to every user (already built).
3. Inactive accounts are deleted after two years without a login, with a warning email first.
4. Automatic backups.
5. Production data hosted in the EU.
6. The privacy page states what is stored, for how long, and how to export or delete it.

Open question for a lawyer or Datatilsynet: what data-protection law requires of an individual running this service. The measures above are practical steps, not legal confirmation.

### Platform

| Platform | Phase 1 | Later |
|---|---|---|
| Web | Yes | Yes |
| Android (Google Play) | Yes, as a Trusted Web Activity | Same, unless a phone feature needs more |
| iPhone via Safari install | Works, not promoted | Fallback |
| iPhone (App Store) | No | First item after the decision date, using Capacitor |

Reason for the Trusted Web Activity: the current Android shell is a Capacitor web view, which does not support Web Push, the only notification system the app has. A Trusted Web Activity runs in the user's Chrome, where Web Push works, so no backend change is needed.

Capacitor stays in the repository. Its Android half is left in place until the Trusted Web Activity build is confirmed on a real phone.

Known cost of this choice: iPhone users will mostly not discover the app in phase 1.

## 8. Build order

| # | Sub-project | Contents | Depends on |
|---|---|---|---|
| 1 | Ship the refactor | Commit, merge, backup, migration | — |
| 2 | UX audit and fixes | Section 5; onboarding first | 1 |
| 3 | Free-tier launch features | Weather push, Pro card and waitlist, Admin funnel numbers, privacy update, email check, plan gate | 2 |
| 4 | Operations | Backups, EU hosting check, error monitoring | 1 (can run alongside 3) |
| 5 | Launch surface | Landing page, Trusted Web Activity build and Play listing, directories, articles | 2 and 3 (screenshots need the finished app) |

The Trusted Web Activity trial build from sub-project 5 should be done early, alongside sub-project 2, because it is the main technical unknown.

Launch follows sub-project 5. The decision date is three months after launch.

## 9. Phase 2 outline (only if the decision is "go")

1. Settle tax and registration; set up payments.
2. Final pricing from the checks in section 3.
3. Turn on the plan gate for paying users; open AI features.
4. Build season comparison, season report and photo journal in the order the waitlist answers rank them.
5. iPhone App Store release.
6. Full visual redesign, informed by which screens people use.

## Open items to verify

- Current Google Play requirements for new personal developer accounts (fee, closed-testing rule).
- Open-Meteo and Vercel terms for commercial use.
- Production database region.
- Whether the email sending domain is verified.
- Competitor prices in Denmark and Europe.
- Phone market share in the target countries, which affects how soon the App Store release is needed.
