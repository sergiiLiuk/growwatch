# Operations runbook

Backups and restore, staging, migration, hosting regions, monitoring. Written for the owner. The repository is public: never commit secrets, and keep secrets only in Railway, Vercel and your password manager.

## 1. Overview

| Service | Role |
|---|---|
| Railway `growwatch` | Backend (Express + GraphQL), region EU West (`europe-west4`). |
| Railway `MongoDB` | Database (image `mongo:8.0`, with a volume). Database name `test`. Region EU West (`europe-west4`) after the move in section 2, step 1. |
| Railway `backup` | Cron service built from `ops/backup`. Runs every night at 02:30 UTC. |
| Cloudflare R2 | Encrypted backups, kept 30 days. |
| Healthchecks.io | Alerts you when a nightly backup did not report success. |
| Vercel | Website and the `/api/graphql` proxy (Frankfurt, `fra1`, set in `frontend/vercel.json`). |
| Resend | Transactional email. |
| Sentry | Error reports (EU, Frankfurt). Not set up yet (section 2, step 7). |
| UptimeRobot | Uptime checks and email alerts. Not set up yet (section 2, step 8). |

### How the backup works
`ops/backup/backup.sh` runs these steps. The logs are private in Railway.

1. `mongodump` of the live database, then the live document counts are saved.
2. The dump is encrypted (AES-256, key from `BACKUP_PASSPHRASE`).
3. The encrypted file is decrypted and restored into a temporary `mongod` inside the job.
4. Counts of the restored copy are compared with the live counts (users, plants, actions, reminders).
5. The encrypted file is uploaded to R2 as `YYYY-MM-DDTHHMMZ.archive.gz.enc` (UTC time in the name, so a manual run never overwrites the nightly file).
6. Only after everything passed, the job pings Healthchecks.io.

Railway does not alert on a failed cron run. That is why the ping exists: if it does not arrive within the grace time, Healthchecks.io emails you.

### What the app reports
- Backend: only unexpected errors go to Sentry. User-facing errors are not sent. Only the internal user id is attached; email addresses are masked.
- `GET /health` returns 200 `{"status":"ok","db":"up","region":"...","timestamp":"..."}`, or 503 with `"db":"down"`. `region` comes from Railway and should start with `europe-west4`.
- An unhandled promise rejection crashes the backend and Railway restarts it.

## 2. One-time setup

1. **Move MongoDB to EU West.** Do this after step 5 (a first backup exists).
   1. Railway -> project -> `MongoDB` -> Settings -> Deploy -> Regions: select **EU West (Amsterdam)** (`europe-west4`). Apply. Railway moves the volume; expect a short downtime.
   2. Check `https://<backend>/health` shows `"db":"up"`, and the backend logs have no connection errors.
2. **Cloudflare R2.**
   1. R2 -> Create bucket `growwatch-backups`. Location: *Specify jurisdiction* -> *European Union*.
   2. Bucket -> Settings -> Object lifecycle rules -> Add rule `expire-30d`: delete objects 30 days after upload.
   3. R2 -> Manage API tokens -> Create token: *Object Read & Write*, this bucket only.
   4. Note the Access Key ID, the Secret Access Key and the endpoint. For an EU bucket the endpoint is `https://<ACCOUNT_ID>.eu.r2.cloudflarestorage.com`. Without `.eu.` you get `NoSuchBucket`.
3. **Healthchecks.io.** New check: period 1 day, grace time 2 hours, notify your email. Copy its ping URL (this is `HEALTHCHECK_URL`).
4. **Backup passphrase.** Make a long random string and store it in your password manager. Without it no backup can be decrypted.
5. **Backup service.**
   1. Railway -> project -> New -> GitHub Repo -> this repo. Rename the service `backup`.
   2. Backup service -> Settings -> Source -> Root Directory: `ops/backup`. Railway builds the `Dockerfile` there. Set no start command. Then, in the same Settings page, set Cron Schedule to `30 2 * * *` and Restart Policy to `Never`. (Railway config-as-code is deprecated, so there is no `railway.json` for this service.)
   3. Backup service -> Variables:
      - `MONGODB_URI` = `${{MongoDB.MONGO_URL}}/test?authSource=admin`. This is a Railway reference variable. The root user lives in the `admin` database, so `authSource=admin` is required once the path has a database name.
      - `BACKUP_PASSPHRASE`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_ENDPOINT`, `R2_BUCKET` (`growwatch-backups`), `HEALTHCHECK_URL`.
   4. Deployments -> Run now (or redeploy). In the logs wait for `Backup OK: <timestamp>.archive.gz.enc`. Check the file is in R2 and the Healthchecks.io check turned green.
6. **Production variables** (Railway -> `growwatch` -> Variables unless stated):
   - `JWT_SECRET` and `NODE_ENV=production`: already set on 2026-12-01.
   - `CRON_SECRET`: a long random string. Optional extra trigger: the backend's own timer already checks reminders every minute, but an external cron (for example cron-job.org) can also call `GET https://<backend>/api/cron/tick` with the header `x-cron-secret: <CRON_SECRET>`.
   - `REMINDER_HEARTBEAT_URL`: the ping URL of a Healthchecks.io check named "GrowWatch reminders" (period 5 minutes, grace 10 minutes, email alert). The backend pings it after each reminder check (at most every 5 minutes) and pings `<url>/fail` when a check throws, so you get an email if reminders stop. Production only; staging leaves it unset. Admin → Reminders shows whether it is set.
   - `PROXY_SECRET`: same value here and in Vercel -> Project -> Settings -> Environment Variables (so the rate limiter sees real client IPs).
   - `FEEDBACK_EMAIL`: owner address that gets one email per feedback report (production only; staging leaves it unset, like `RESEND_API_KEY`).
   - `CORS_ORIGINS`: your website origin(s), comma-separated, no trailing slash.
   - `FRONTEND_URL`: the website URL **without a trailing slash**.
   - `SENTRY_DSN`: the backend DSN (step 7).
7. **Sentry.** Create an organisation with data storage **EU (Frankfurt)**. Projects `growwatch-backend` (Node.js) and `growwatch-web` (Browser JavaScript).
   - Railway -> `growwatch` -> Variables -> `SENTRY_DSN` = backend DSN.
   - Vercel -> Settings -> Environment Variables -> `SENTRY_DSN` = web DSN (Production). Read at build time, so redeploy.
   - Sentry -> Alerts: keep the default "new issue" email alert.
8. **UptimeRobot** (free). (The reminder check has its own alert: `REMINDER_HEARTBEAT_URL` in step 6.) Monitor 1: HTTP(s) `https://<backend>/health`, 5 minutes, alert to your email. Monitor 2: the website URL.
9. **Turn off the MongoDB public TCP proxy.** Railway -> `MongoDB` -> Settings -> Networking -> remove the TCP proxy. The backend and backup use the private network, so nothing needs the public address. Done in production on 2026-12-01; staging keeps its proxy for scripts.

## 3. Staging

Staging is a Railway environment forked from production, so you can test a branch and its migration on a copy of the real data before it reaches production.

Release flow: work on a branch -> staging -> owner approval -> merge to `master`. A push to `master` deploys production on both Railway and Vercel; no other step promotes code.

What exists:
- Railway environment `staging` (project -> Environments -> New Environment -> fork `production`).
- Its `growwatch` service deploys one branch, the one under test (service -> Settings -> Source -> Branch; set it at the start of each release) at `https://growwatch-staging.up.railway.app`. It has its own `JWT_SECRET`, `CRON_SECRET`, `PROXY_SECRET`, `FRONTEND_URL` and `CORS_ORIGINS`.
- Staging has **no** `VAPID_*`, `RESEND_API_KEY` or `ANTHROPIC_API_KEY`. Its data is a copy of production (real emails and push subscriptions), and the schedulers run inside the backend, so with those keys staging would notify real users. Never add them to staging.
- Its `MongoDB` is a separate database, seeded from a production backup.
- Its `backup` service has no Cron Schedule and `MODE=disabled` (the job exits at once). It shares the production R2 bucket, so a staging backup would become the "latest" file. Change `MODE` only for a reseed.
- Vercel Preview builds of every branch use the Preview `BACKEND_URL` (the staging backend) and the staging `PROXY_SECRET`; Production has its own values. A branch preview lives at `https://growwatch-git-<branch>-growwatch-s-projects.vercel.app` (behind Vercel login). Vercel reads variables at build time: redeploy the preview after changing them.

Reseed staging from the latest backup:
1. Staging -> `backup` service -> Variables: `MODE=restore`, `RESTORE_KEY=latest` (or a file name such as `2026-12-01T0230Z.archive.gz.enc`), `TARGET_URI` = `${{MongoDB.MONGO_URL}}/test?authSource=admin`. The job refuses unless the database name in `TARGET_URI` is `test`. Staging restores need no confirmation variable.
2. Run it once. The logs end with `Restore OK: <file>`.
3. Set `MODE=disabled` with "skip deploys" first, then remove `RESTORE_KEY` and `TARGET_URI` (removing a variable redeploys the job).
4. Re-run the migration (section 4) on staging.

## 4. Migration (plant journal)

Always on staging first, and in production right after a manual backup (section 6).

1. `railway ssh --environment <env> --service growwatch`
2. `node dist/cli/migratePlantJournal.js --dry-run` and read the counts. A dry run writes nothing.
3. `node dist/cli/migratePlantJournal.js` to apply. It is safe to run twice.

`railway ssh` needs an SSH key added to your Railway account. Without one, run it from your computer instead: `cd backend && npm run build`, then `MONGODB_URI="<MongoDB MONGO_PUBLIC_URL of that environment>/test?authSource=admin" node dist/cli/migratePlantJournal.js --dry-run`. The script prints the target host (credentials hidden); check it before applying. This needs a public TCP proxy. Staging has one. Production does not: add one for the run (MongoDB -> Settings -> Networking -> TCP Proxy, port 27017), use its address in place of the private host in `MONGO_URL`, and remove the proxy right after.

## 5. Restore

With the backup image:
1. Production only: stop the backend first (Railway -> `growwatch` -> Deployments -> menu -> Remove) so the schedulers do not write during the restore.
2. `backup` service -> Variables: `MODE=restore`, `RESTORE_KEY=latest` (or a date file), `TARGET_URI` (the database to overwrite).
3. In the `production` Railway environment the job refuses to restore unless you also set `CONFIRM_PRODUCTION_RESTORE=yes`. The database name in `TARGET_URI` must be `test`.
4. Run once. `--drop` replaces each collection with the backup; anything written after the backup is lost.
5. Remove the four variables above, then redeploy the backend.

Fallback by hand (needs `openssl` and MongoDB Database Tools 100.x):
1. Download the file from R2 (dashboard -> bucket -> object -> Download).
2. `openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -in <file>.archive.gz.enc -out restore.archive.gz` (asks for `BACKUP_PASSPHRASE`).
3. Inspect in a local MongoDB first: `mongorestore --uri mongodb://localhost:27017 --archive=restore.archive.gz --gzip`.
4. Delete `restore.archive.gz` and the `.enc` file afterwards.

## 6. Manual backup before risky changes

Railway -> `backup` service -> Deployments -> Run now. Wait for `Backup OK` in the logs before you migrate or run a destructive script.

## 7. Where to confirm EU hosting

| Service | Where to look | Expected |
|---|---|---|
| Railway backend | Settings -> Regions; `/health` `region` | EU West (`europe-west4`) |
| Railway MongoDB | `MongoDB` -> Settings -> Regions | EU West (`europe-west4`) |
| Vercel | Settings -> Functions -> Function Region; `vercel.json` `regions` | Frankfurt `fra1` |
| Resend | Domains -> region | Ireland `eu-west-1` |
| R2 | Bucket -> Settings -> Location | EU jurisdiction |
| Sentry | Organization Settings -> Data storage location | EU |

## 8. When something breaks

- **Sentry email:** open the issue. It shows the stack trace, the operation name and the user id.
- **UptimeRobot email:** check Railway -> `growwatch` -> Deployments -> logs, then the `MongoDB` service. `/health` with `"db":"down"` means the backend cannot reach MongoDB.
- **Healthchecks.io email (no backup):** open the `backup` service logs. Common causes: `MONGODB_URI` without a database name or without `authSource=admin` (login fails), wrong R2 endpoint (`NoSuchBucket`), a count mismatch (`FAIL` lines).
- **Backup mails never stop arriving after a fix:** run the backup once by hand (section 6).

Note: the existing `backend/railway.json` keeps working until 2027-01-01 (Railway is retiring config-as-code). Before then, set its healthcheck path and start command in the dashboard (service -> Settings).
