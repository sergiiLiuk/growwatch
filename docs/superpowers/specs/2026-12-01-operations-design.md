# Sub-project 4: Operations — Design

**Date:** 2026-12-01
**Status:** Approved by the owner (2026-12-01)
**Part of:** [Business Model and MVP](2026-11-26-business-model-mvp-design.md), build order item 4 (Must have: automatic backups, confirm EU hosting; Should have: error monitoring). Branch `refactor/plant-journal`, last commit 757eba1.

## Goal

Before other people's data is stored: the database is backed up every night and each backup is proven restorable; every service that handles personal data runs in the EU and the privacy page says where; the owner is told by email when the app throws unexpected errors or goes down.

## Decisions

| # | Decision |
|---|---|
| 1 | Atlas tier is unknown; plan for M0 (no built-in backups). Backups are our own: a nightly GitHub Actions job, encrypted, stored in a Cloudflare R2 bucket in the EU, kept 30 days. |
| 2 | Error monitoring: Sentry, EU data region, backend and frontend, no personal data beyond the internal user id. |
| 3 | Uptime: a free external check (UptimeRobot) of the backend `/health` and the website, email on failure. |
| 4 | The Vercel API proxy is pinned to Frankfurt (`fra1`); Railway is set to EU West by the owner. |

## Out of scope

Point-in-time recovery, an Atlas tier upgrade, log aggregation, performance tracing, session replay, alert routing beyond email, the landing page and Play listing (sub-project 5).

## 1. Nightly backups

**Workflow** `.github/workflows/backup.yml`:
- Triggers: `schedule` (`30 2 * * *`, 02:30 UTC) and `workflow_dispatch` (manual run, e.g. before the migration).
- Runs on `ubuntu-24.04` with a `mongo:8` service container (used only for the restore test; Atlas M0 runs MongoDB 8.0). Only `MONGODB_URI` is job-wide; the other secrets are scoped to the steps that use them.
- Steps:
  1. Install MongoDB Database Tools (official `.deb` from fastdl.mongodb.org, pinned version).
  2. `npm ci --ignore-scripts` for the backend, then `mongodump --uri "$MONGODB_URI" --archive=backup.archive.gz --gzip`, then a separate step that saves the live document counts right after the dump (`backup-verify.ts --save-live`).
  3. Encrypt: `openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt -pass env:BACKUP_PASSPHRASE -in backup.archive.gz -out backup.archive.gz.enc`.
  4. Restore test: decrypt the `.enc` file to a new file, `mongorestore --uri mongodb://localhost:27017 --archive=… --gzip --stopOnError`, then run `backend/scripts/backup-verify.ts` (logic in `backend/src/ops/backupVerify.ts`), which compares document counts in `users`, `plants`, `plantactions`, `plantreminders` between the live database and the restored copy and exits non-zero on any mismatch or a missing collection. Success log lines carry no numbers, because the repository is public. (The live counts are saved right after the dump; a write between dump and count can make the live count higher, so the check allows live ≥ restored and restored > 0 when live > 0.)
  5. Upload the `.enc` file with the AWS CLI (preinstalled) to `s3://$R2_BUCKET/YYYY-MM-DD.archive.gz.enc` using `--endpoint-url $R2_ENDPOINT`.
- A failed run fails the job; GitHub emails the owner about failed scheduled runs.
- Secrets: `MONGODB_URI` (a read-only Atlas user, role `backup` or `readAnyDatabase`), `BACKUP_PASSPHRASE`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_ENDPOINT`, `R2_BUCKET`.
- No secret is echoed; the dump and decrypted files exist only in the runner and are deleted at the end.

**Retention:** a 30-day expiry lifecycle rule on the R2 bucket (owner sets it). No code deletes backups.

**Note:** scheduled workflows run only from the default branch, so nightly runs start once `refactor/plant-journal` is merged to `master`. Atlas Network Access must allow the runner (GitHub runners have changing IPs, so `0.0.0.0/0` with a strong password, which Railway already needs).

**Runbook** `docs/operations.md` (new):
- Restore: download from R2, decrypt (`openssl enc -d …`), `mongorestore --drop` into the target, how to restore into a separate database first to inspect.
- Manual backup before risky changes (Run workflow button).
- Owner setup checklist (section 4).

## 2. EU hosting

- `frontend/vercel.json`: `"regions": ["fra1"]` so the `/api/graphql` function runs in Frankfurt.
- `GET /health`:
  - `200 { status: 'ok', db: 'up', region, timestamp }` when `mongoose.connection.readyState === 1`;
  - `503 { status: 'error', db: 'down', region, timestamp }` otherwise;
  - `region` = `process.env.RAILWAY_REPLICA_REGION ?? null`.
  - Railway's deploy health check keeps using `/health` (the server listens only after the DB connects, so a fresh deploy is healthy).
- Privacy page (en + da, `privacy.lastUpdated` updated):
  - "Backend hosting: Railway, EU West (Amsterdam, Netherlands)."
  - "Website and API proxy: Vercel (the API proxy runs in Frankfurt, Germany)."
  - New line: "Error reports: Sentry (EU, Frankfurt, Germany) — technical error details and your internal account id; no email address."
  - Backups: "Encrypted nightly backups are kept for 30 days in Cloudflare R2 (EU)." under "Where it's stored", and "Backups are kept for 30 days, so deleted data disappears from backups within 30 days." under "How long".
- `docs/operations.md` lists each service with where to check its region: Atlas (cluster card), Railway (service Settings → Region), Vercel (Project → Settings → Functions → Region, and `vercel.json`), Resend (domain region), R2 (bucket location), Sentry (organisation data region).

## 3. Error monitoring

**Backend** — new `backend/src/monitoring.ts`:
- `initMonitoring()`: calls `Sentry.init` only when `SENTRY_DSN` is set; `sendDefaultPii: false`, no `tracesSampleRate`, no breadcrumbs, unhandled rejections handled by Sentry's strict mode (report, then exit as Node does), `environment: process.env.NODE_ENV`, `beforeSend` strips `request.data`, `request.cookies`, `request.headers.authorization`, `user.email`, `user.ip_address`.
- `isExpectedError(err)`: true for errors whose message is a translation key (`/^[a-z]+\.[a-zA-Z.]+$/`, e.g. `auth.invalidPassword`, `plant.notFound`, `reminder.invalidTime`), for the access messages `Unauthorized` and `Forbidden: superuser only`, and for GraphQL validation/parse errors (`GRAPHQL_VALIDATION_FAILED`, `GRAPHQL_PARSE_FAILED`, `BAD_USER_INPUT`). These are not reported. Superuser-only admin validation messages (e.g. `Invalid tier`) are reported; they are rare and only the owner can trigger them.
- `reportError(err, context?)`: no-op without a DSN or for expected errors; otherwise `Sentry.captureException` with the context as extras.
- Wiring: `initMonitoring()` at the top of `index.ts`; `Sentry.setupExpressErrorHandler(app)`; an Apollo plugin `didEncounterErrors` that calls `reportError` for each error's `originalError` with the operation name and the user id (id only); the reminder, weather-push and smart-tip schedulers' catch blocks call `reportError` next to `console.error`; unhandled rejections are reported by Sentry's `onUnhandledRejectionIntegration` in strict mode.
- Env: `SENTRY_DSN` (optional) added to `.env.example` and CLAUDE.md.

**Frontend**:
- `scripts/set-env.js` adds `sentryDsn: process.env.SENTRY_DSN || ''` to `environment.prod.ts`; `environment.ts` has `sentryDsn: ''`.
- New `core/services/monitoring.ts`: an `ErrorHandler` provided in `app.config.ts` that logs to the console and, when `environment.sentryDsn` is set, lazily imports `@sentry/browser` once (the framework-agnostic SDK; `@sentry/angular` may not support Angular 21 yet) (dynamic `import()`, so it is not in the initial bundle) and reports the error. Init options: `sendDefaultPii: false`, `defaultIntegrations: false`, breadcrumbs off, no tracing, no replay, `beforeSend` drops `user.email`/`ip_address`. The user id is set from `AuthService` when known.
- Apollo/GraphQL errors already shown to the user as translated keys are not reported (same key pattern as the backend).

**Uptime**: UptimeRobot (owner) — HTTP monitor on `https://<railway>/health` (expects 200) and on the website URL, 5-minute interval, email alert. Steps in the runbook.

## 4. Owner setup (in `docs/operations.md`)

1. Cloudflare R2: create bucket (location hint Europe / jurisdiction EU), add a 30-day expiry lifecycle rule, create an API token with Object Read & Write on that bucket.
2. Atlas: create a read-only database user for backups; confirm Network Access allows GitHub runners; note the cluster tier and region.
3. GitHub → Settings → Secrets → Actions: the six secrets from section 1; run the workflow once by hand after the merge.
4. Sentry: create an organisation in the EU data region and two projects (Node, Angular); put the DSNs in Railway (`SENTRY_DSN`) and Vercel (`SENTRY_DSN`, build-time).
5. Railway: set the service region to EU West; redeploy; check `/health` shows the region.
6. UptimeRobot: two monitors as in section 3.

## 5. Testing

**Backend (Vitest):**
- `/health`: 200 with `db: 'up'` when connected; 503 with `db: 'down'` when `readyState` ≠ 1.
- `isExpectedError`: true for `auth.featureNotIncluded`, `plant.notFound`, `Unauthorized`, `Forbidden: superuser only`; false for a `TypeError`, `Error('connect ECONNREFUSED 127.0.0.1:27017')`, `Error('Invalid tier')`.
- `reportError`: no call to `captureException` without a DSN; no call for an expected error; one call otherwise (Sentry mocked).
- `beforeSend` scrub: removes email, IP, authorization header and request body.
- `compareCounts` in `backend/src/ops/backupVerify.ts` (pure function): equal counts pass; restored < live passes only when restored > 0; missing collection fails; restored 0 with live > 0 fails.

**Frontend (Vitest):** the error handler does not import Sentry when `sentryDsn` is empty; it skips errors whose message is a user-facing key.

**Workflow:** `actionlint` clean (run via `npx`/docker if available, otherwise a YAML parse check); the first real run happens after the owner adds the secrets.

**Guards:** i18n 0 / 0 / 0; `check-ui` 0; both builds; bundle size of the initial chunk not increased by Sentry (it is lazy).
