# Pre-launch fixes: walkthrough bugs, Railway backups, staging — Design

**Date:** 2026-12-01
**Status:** Approved by the owner (2026-12-01)
**Follows:** the final local walkthrough (13/14 pass) and the Railway review of 2026-12-01. Branch `refactor/plant-journal`, last commit f098e60.

## Why

Two facts from 2026-12-01 change sub-project 4:
- Production's database is **not Atlas**. It is a MongoDB 8.0 service inside the Railway project (5 GB volume, ~1.5 GB used), and the backend's `MONGODB_URI` has no database name, so the data is in database `test`. The privacy page ("MongoDB Atlas, AWS Stockholm") and the GitHub Actions backup (which would need the database open to the internet) are wrong for it.
- The walkthrough found two calendar bugs and a few small display issues.

Already done on 2026-12-01 (owner approved): `JWT_SECRET` (random) and `NODE_ENV=production` set on production.

## Decisions

| # | Decision |
|---|---|
| 1 | Backups run as a **Railway cron service** inside the project, on the private network. The GitHub workflow is removed. |
| 2 | A **staging** environment on Railway gets the new code and a copy of production data before production changes. |
| 3 | The migration runs inside Railway (staging first, then production), from compiled code. |
| 4 | Fix both calendar bugs and the three minor display issues. |

## Out of scope

Closing the Mongo public proxy and changing its password (owner's call; recommended once backups run inside Railway); landing page and Play listing (sub-project 5); a change-password screen.

## 1. Walkthrough fixes (frontend)

1. **Calendar Done overlay.** After Done on a reminder row, the "<Action>ed · Undo" bar is drawn on top of the row and the row still says "Upcoming". Fix: the undo bar replaces the row's action area in normal flow (no overlap at 360 px or 130% text), and the row shows the completed state (same as a logged action row) until Undo or the 5 s timeout. Test: after Done, the row has the completed label and no element of the row overlaps the undo bar (bounding boxes); Undo restores "Upcoming".
2. **Calendar header month.** The header uses the week's first day ("November 2026" on 1 December). Fix: the header shows the month of the **selected day** (today by default). Test: week 30 Nov–6 Dec with 1 Dec selected → "December 2026" (en) / "december 2026" (da).
3. **History title cut off.** At 360 px "Tomatoes · S…". Fix: the title wraps to two lines (`line-clamp-2`) instead of truncating to one; Restore and delete stay on the right.
4. **"Due today" too early.** Home's "Needs attention" lists a reminder as due as soon as its day starts, even if it is due at 23:00. Fix: "Needs attention" shows reminders whose due time has passed; reminders due later today show under the next-up line with their time ("Today 23:00"). Calendar is unchanged (it already shows today's reminders).
5. **Bottom nav labels at 130% (superuser, 6 items).** Labels truncate. Fix: at 6 items, labels use `text-caption` with `leading-tight` and may wrap to two lines; the icons stay. Normal users (5 items) are unchanged.

All with en/da keys if any text changes; `check-ui` 0; i18n 0/0/0.

## 2. Backups inside Railway

**Image** `ops/backup/Dockerfile`: `FROM mongo:8` (ships `mongod`, `mongodump`, `mongorestore`, `mongosh`), plus `openssl` and `curl` (already present or `apt-get install -y --no-install-recommends`). Entry `ops/backup/backup.sh`, verification `ops/backup/verify.js` (run by `mongosh`).

**Service** `backup` in the GrowWatch project: built from the repo with root `ops/backup`, Dockerfile builder, **cron schedule `30 2 * * *`** (UTC) and restart policy never, both set in the Railway dashboard (no `railway.json`: config-as-code is deprecated); it runs to completion and exits.

**`backup.sh`** (bash, `set -euo pipefail`, never prints secrets or the URI):
1. Check env: `MONGODB_URI` (must include a database name), `BACKUP_PASSPHRASE`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_ENDPOINT`, `R2_BUCKET`; optional `HEALTHCHECK_URL`.
2. `mongodump --uri "$MONGODB_URI" --archive=/tmp/b.archive.gz --gzip --quiet`; immediately count the live collections with `mongosh … verify.js --save-live`.
3. Encrypt (`openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt -pass env:BACKUP_PASSPHRASE`).
4. Restore test: decrypt to a new file, start a temporary `mongod --dbpath /tmp/restore --port 27018 --bind_ip 127.0.0.1 --fork --logpath /tmp/mongod.log`, `mongorestore --port 27018 --archive=… --gzip --stopOnError --quiet`, compare counts with `verify.js` (same rules as `compareCounts`: no collection missing; restored ≤ live; restored > 0 when live > 0; collections `users`, `plants`, `plantactions`, `plantreminders`), shut the temporary `mongod` down. Railway logs are private, so counts are printed.
5. Upload with `curl --fail --aws-sigv4 "aws:amz:auto:s3" --user "$R2_ACCESS_KEY_ID:$R2_SECRET_ACCESS_KEY" -T b.archive.gz.enc "$R2_ENDPOINT/$R2_BUCKET/YYYY-MM-DDTHHMMZ.archive.gz.enc"`.
6. On success, `curl -fsS "$HEALTHCHECK_URL"` if set (Healthchecks.io free: emails the owner when a nightly ping is missing — Railway does not alert on failed cron runs). Exit non-zero on any failure.
7. Remove all temp files (trap on EXIT).

**Restore mode** (same image): `MODE=restore`, `RESTORE_KEY` (object name, or `latest`), `TARGET_URI` → download from R2, decrypt, `mongorestore --drop` into `TARGET_URI`. Used to seed staging (section 3) and in a real recovery. Refuses when Railway's `RAILWAY_ENVIRONMENT_NAME` is `production` unless `CONFIRM_PRODUCTION_RESTORE=yes`, and refuses unless the database in `TARGET_URI` is `test`.

**Removed:** `.github/workflows/backup.yml`, `backend/scripts/backup-verify.ts`, `backend/src/ops/backupVerify.ts` and its test (the logic moves to `verify.js`). `ops/backup/verify.test.mjs` tests the pure `compareCounts` under `node:test` (equal, live higher, both empty, restored higher, restored empty, missing collections). The mongosh side of `verify.js` is integration-tested by the first staging run.

**Variables on the `backup` service:** `MONGODB_URI` = reference to the Mongo service's private URL with `/test` appended (production data lives in `test`); the R2 and passphrase secrets; `HEALTHCHECK_URL`.

## 3. Staging environment

- Railway → GrowWatch → New environment `staging`, **forked from production** (copies services and variables), then:
  - `growwatch` service: branch `refactor/plant-journal`; its own domain `growwatch-staging.up.railway.app`; `FRONTEND_URL` = the staging frontend URL; new `JWT_SECRET`; **VAPID keys kept** (push to the same browsers works only per subscription, staging users are separate accounts), `RESEND_API_KEY` kept (real email to the owner's test addresses).
  - `MongoDB` service: its own empty volume; seeded once by running the backup image in restore mode with the latest production backup (`TARGET_URI` = staging Mongo `/test`).
  - `backup` service: kept in staging **without a cron schedule**; it is run once in restore mode to seed the staging database.
- Frontend for staging: a Vercel **Preview** deployment of the branch with `BACKEND_URL` = staging backend URL (Preview-scoped env var) and `SENTRY_DSN` unset. Add the preview URL to staging `CORS_ORIGINS`.
- Google sign-in on staging requires the preview origin in the Google client's authorised origins (owner, optional; email sign-in works without it).

## 4. Migration inside Railway

- New compiled entry `backend/src/cli/migratePlantJournal.ts` (same logic as `scripts/migrate-plant-journal.ts`, which becomes a thin wrapper importing it), built to `dist/cli/migratePlantJournal.js`.
- Run: `railway ssh --environment staging --service growwatch` → `node dist/cli/migratePlantJournal.js --dry-run`, review, then without `--dry-run`. Same for production after approval, right after a fresh manual backup run.
- Runbook documents it.

## 5. Production settings

- Set `CRON_SECRET` (random) and an external cron (cron-job.org, every 10 min) calling `GET /api/cron/tick` with header `x-cron-secret` (or `?secret=`), as the existing endpoint expects; `PROXY_SECRET` (random, same value in Vercel Production); `CORS_ORIGINS=https://growwatch.app,https://www.growwatch.app`; `FRONTEND_URL` without the trailing slash; check and, if needed, set the service region to EU West (both services; moving the Mongo volume's region is a migration — only if it is not already in the EU).
- After the production deploy: remove `SHELLY_ENC_KEY`.

## 6. Docs

- Privacy page (en + da): "Primary database: MongoDB, hosted by Railway in <region> (EU)" replacing the Atlas line; backups line unchanged (R2, EU, 30 days).
- `docs/operations.md`: backup service, restore mode, staging, migration via `railway ssh`, Healthchecks.io; remove the GitHub Actions and Atlas setup; EU table with Railway Mongo.
- CLAUDE.md: `MONGODB_URI` note (production uses Railway Mongo, database `test`); `ops/backup/`.

## 7. Testing

- Frontend unit tests for fixes 1, 2, 4 (and 3, 5 via the phone-size measure in the walkthrough script).
- `verify.test.mjs` (pure `compareCounts`); `backup.sh` run end to end locally is not possible on Windows without Docker — first real run is a manual "Run now" of the cron service (cron schedule and restart policy are set in the Railway dashboard) in staging, then production; both must succeed and the file must be in R2.
- Staging walkthrough: rerun the final walkthrough script against the staging URLs, plus the owner's phone check (checklist section 9) on staging.
