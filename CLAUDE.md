# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

GrowWatch is a plant journal. Users add plants, log care actions (water, fertilize, prune, notes, harvest), set reminders (delivered as Web Push), plan with a calendar, and browse a History of archived plants (grouped by year and month of archival). Weather warnings (frost, heat, wind) come from Open-Meteo for the user's saved location. There are no sensors or live data. AI briefings and smart tips (Anthropic Claude) exist but are visible to superusers only. The Angular frontend talks to the backend over GraphQL via HTTP only (no WebSockets).

Spec for the plant-journal refactor: [docs/superpowers/specs/2026-11-24-plant-journal-refactor-design.md](docs/superpowers/specs/2026-11-24-plant-journal-refactor-design.md).

## Commands

### Backend (`cd backend`)
```
npm run dev       # Run with ts-node (development)
npm run build     # Compile TypeScript -> dist/
npm start         # Run compiled output (requires npm run build first)
npm test          # vitest run
```
Requires MongoDB. Connection URI defaults to `mongodb://localhost:27017/smart-greenhouse` or `MONGODB_URI` (via `.env`, loaded with dotenv).

One-off scripts (run with `npx ts-node scripts/<name>.ts`): `create-superuser`, `migrate-plant-journal`, `clear-db`, `reattribute-plants`. Against staging or production, run the compiled `node dist/cli/migratePlantJournal.js [--dry-run]` as in [docs/operations.md](docs/operations.md) section 4 (production MongoDB has no public address).

## Environments and releases

- A push to `master` deploys production (Railway `production` + Vercel www.growwatch.app). Work on a branch; merge to `master` only after the owner approves the release on staging.
- Staging: Railway environment `staging` (backend tracks the branch under test) + Vercel previews of any branch. Its database is a copy of production with real users' emails and push subscriptions, so staging runs without `VAPID_*`, `RESEND_API_KEY` and `ANTHROPIC_API_KEY`.
- Staging, backups and restore, migrations, hosting regions: [docs/operations.md](docs/operations.md).

### Frontend (`cd frontend`)
```
npm start                            # ng serve, dev server at localhost:4200
npm run build                        # Production build
npm test                             # vitest via the Angular builder (run from PowerShell; plain `npx vitest` lacks the Angular setup and fails)
node scripts/find-unused-i18n.mjs    # Report unused translation keys and en/da key mismatches
node scripts/check-ui.mjs            # UI guard: fixed px sizes, raw colours, faded text, unnamed icon buttons (must be 0)
```
HTTP goes through the `/api` proxy in dev (see `proxy.conf.json`). Production URLs are generated at build time by `scripts/set-env.js` from the `BACKEND_URL` env var; the same script reads `EARLY_ACCESS` (Vercel; `false` turns off the early-access strip, Home feedback card and Welcome line). The Apollo client lives in [frontend/src/app/core/services/graphql-client.service.ts](frontend/src/app/core/services/graphql-client.service.ts) (HTTP link only).

## Environment variables (backend)

- `MONGODB_URI` - MongoDB connection string (production: Railway `MongoDB` service, database `test`)
- `JWT_SECRET` - signing secret; **required in production** (boot fails without it)
- `CORS_ORIGINS` - comma-separated browser origins allowed to call the API directly (native app and localhost always allowed)
- `PROXY_SECRET` - shared with the Vercel proxy (same value on both sides) so the rate limiter trusts the forwarded real client IP; without it, Vercel traffic is keyed on the proxy's IP
- `ANTHROPIC_API_KEY` - enables Claude-generated briefings/tips (otherwise a stub provider is used)
- `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` - Web Push
- `RESEND_API_KEY` (and `FROM_EMAIL`) - transactional email; without the key, links are logged to the console
- `FEEDBACK_EMAIL` - owner address that gets one email per feedback report; off when unset
- `FRONTEND_URL` - used to build absolute links in emails
- `CRON_SECRET` - protects `GET /api/cron/tick` (an optional extra trigger; the backend's own timer checks reminders every minute)
- `REMINDER_HEARTBEAT_URL` - Healthchecks.io ping URL; the reminder check pings it so the owner gets an email when reminders stop (production only). Admin → Reminders shows reminder delivery
- `GOOGLE_CLIENT_ID` - enables Google sign-in
- `FUNNEL_START` - ISO date; start of the launch funnel on Admin (defaults to the first counted account)
- `SENTRY_DSN` - Sentry error reports (EU region); off when unset. The frontend reads its own `SENTRY_DSN` at build time (Vercel).

See [backend/.env.example](backend/.env.example).

## Architecture

### Backend structure
- [backend/src/index.ts](backend/src/index.ts) - Express + Apollo Server (HTTP only). Also hosts `POST /auth/google`, `GET /api/cron/tick` (external cron drives the reminder scheduler), and `GET /health`
- `backend/src/graphql/{schema,context,dates}.ts` - schema assembly from modules, request context (auth), date helpers
- `backend/src/modules/<domain>/{typeDefs,resolvers}.ts` - domains: `auth`, `account`, `plants`, `reminders`, `settings`, `admin`, `ai`
- `backend/src/security/{rateLimit,cors,clientIp}.ts` - rate limiting, CORS policy, real-client-IP resolution (uses `PROXY_SECRET`)
- `backend/src/services/*` - weather fetch, reminder scheduler, push and email senders, Claude provider, smart tips
- `backend/src/models.ts` - Mongoose schemas; `backend/src/plantTypes.ts` - plant type table; `backend/src/auth.ts` - JWT/password helpers
- `backend/src/migrations/plantJournal.ts` - data migration run by `scripts/migrate-plant-journal.ts` (dev) or `src/cli/migratePlantJournal.ts` (compiled, for Railway)
- `ops/backup/` - Railway cron backup job (dump, encrypt, test-restore, upload to R2, Healthchecks ping); also restores. See [docs/operations.md](docs/operations.md)

`subscriptionTier` remains on the user document (and in `setSubscriptionTier`) for a possible future AI tier, but the UI does not use tiers. Superuser role gates the AI features.

### Frontend structure
Angular 21 standalone components, no NgModules. Tailwind CSS v4. Transloco for i18n.

- [frontend/src/app/app.routes.ts](frontend/src/app/app.routes.ts) - lazy-loaded routes. Outside the shell: `/login`, `/register`, `/forgot-password`, `/reset-password`, `/verify-email`, `/privacy`, `/terms`. Inside the shell: `/` (Home), `/plants`, `/plants/:id`, `/calendar`, `/history`, `/forecast`, `/settings` (a list; sub-pages `/settings/{account,language,location,thresholds,smart-tips,pro,help,about}`), `/admin`
- [frontend/src/app/shared/components/shell/shell.component.ts](frontend/src/app/shared/components/shell/shell.component.ts) - layout shell: desktop sidebar + mobile bottom nav (Home / Plants / Calendar / History, plus Admin for superusers and Settings)
- `frontend/src/app/core/services/` - `graphql-client`, `plant`, `auth`, `user-settings`, `admin`, `weather`, etc. Plants are loaded from the API and exposed as signals; mutations round-trip through GraphQL
- Weather warnings and due reminders are shown on Home

**Conventions**
- Components use `inject()` + `signal()`/`computed()`. Services return `Observable`s (wrapping Apollo promises) that components subscribe to and store in signals.
- Use `dayjs` (not native `Date`) for date work.
- **i18n**: always update `public/i18n/en.json`, `da.json`, `nb.json` (Norwegian Bokmål) and `sv.json` (Swedish) with identical key sets (Admin texts in nb and sv, and the sv privacy and terms bodies, are deliberate English copies; Transloco does not fall back for missing keys, it shows the raw key). After changes run `node scripts/find-unused-i18n.mjs`; it must report 0 unused / 0 only-in-en / 0 only-in-da / 0 missing-in-nb / 0 only-in-nb / 0 missing-in-sv / 0 only-in-sv. A new language also needs a line in `LANGUAGES` (`core/utils/device-locale.ts`), a dayjs locale in `language.service.ts`, and backend copy in `backend/src/locale.ts`, `pushCopy.ts` and `emailSender.ts`. Keys built dynamically need their prefix in `DYNAMIC_PREFIXES` in that script.
- **Visual system** (pass 3C-2): use the rem type tokens (`text-caption/small/body/lead/title/page`), the `gw-*` colour tokens and `btn-primary/secondary/danger/text`; a main action with Cancel goes in a `gw-actions` row, main action first in the markup (stacked full width on phones, side by side from 40rem); build forms and controls from `shared/components/{field,switch,icon-button,page-header}` and the `gwMenu` directive. Every control is at least 44×44. `node scripts/check-ui.mjs` must report 0 problems.
- Persist per-user state in MongoDB; use `localStorage` only when the DB isn't feasible.

**`localStorage` keys** (see [frontend/src/app/core/constants/storage-keys.ts](frontend/src/app/core/constants/storage-keys.ts)): `growwatch-token`, `growwatch-tier`, `growwatch-role`, `growwatch-location`, `growwatch-settings`, `growwatch-features` (JSON array of plan features, a startup hint; the server is the source of truth), `growwatch-show-debug`, `growwatch-has-signed-in` (device flag: set after any sign-in, never cleared; the auth guard sends signed-out visitors to `/login` when set, else `/register`), `growwatch-install-dismissed` (the install card was closed on this device), `growwatch-push-nudge-dismissed` (the Home tip to turn on notifications was closed on this device), `growwatch-lang` (language chosen on this device; English when the browser's language isn't Danish or English).
