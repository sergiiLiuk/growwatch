# Operations runbook

Backups and restore, hosting regions, monitoring. Written for the owner.

## 1. Overview

| Service | Role |
|---|---|
| MongoDB Atlas | Database. Check the cluster tier on the cluster card: M0 has no built-in backups, which is why the backup job exists. M0 runs MongoDB 8.0. |
| Railway | Backend (Express + GraphQL). Region: EU West (Amsterdam). |
| Vercel | Website and the `/api/graphql` proxy (pinned to Frankfurt, `fra1`, in `frontend/vercel.json`). |
| Resend | Transactional email. |
| Cloudflare R2 | Encrypted nightly backups, kept 30 days. |
| Sentry | Error reports (EU, Frankfurt). |
| UptimeRobot | Uptime checks and email alerts. |
| GitHub Actions | Nightly backup job (`.github/workflows/backup.yml`). |

### How the backup job works
Runs every night at 02:30 UTC and on demand. Steps:

1. `npm ci` for the backend (install scripts disabled).
2. `mongodump` of the live database.
3. Live document counts are saved right after the dump.
4. The dump is encrypted (AES-256, key from `BACKUP_PASSPHRASE`).
5. The encrypted file is decrypted and restored into a temporary MongoDB 8 container.
6. Document counts of the restored copy are compared with the live counts. The logs show pass/fail only, no numbers, because the repository is public.
7. The encrypted file is uploaded to R2 as `YYYY-MM-DD.archive.gz.enc`. A manual run on the same day overwrites that night's file.

Any failed step fails the job and GitHub emails you.

### What the app reports and what it does not
- Backend: only unexpected errors. User-facing errors (translation keys, "Unauthorized", validation errors) are not sent. Only the internal user id is attached. No breadcrumbs, no request bodies, only the `user-agent` and `content-type` headers, email addresses are masked.
- Browser: the Sentry SDK is loaded only when the first error happens.
- `GET /health` returns 200 `{"status":"ok","db":"up","region":"...","timestamp":"..."}`, or 503 with `"db":"down"`. `region` comes from Railway (`RAILWAY_REPLICA_REGION`) and should start with `europe-west4`.
- An unhandled promise rejection crashes the backend and Railway restarts it. With Sentry on, it is reported first.

## 2. One-time setup

1. **Cloudflare R2.**
   1. R2 -> Create bucket `growwatch-backups`. Location: *Specify jurisdiction* -> *European Union*.
   2. Bucket -> Settings -> Object lifecycle rules -> Add rule `expire-30d`: delete objects 30 days after upload.
   3. R2 -> Manage API tokens -> Create token: *Object Read & Write*, this bucket only.
   4. Note the Access Key ID, the Secret Access Key and the endpoint. For an EU-jurisdiction bucket the endpoint is `https://<ACCOUNT_ID>.eu.r2.cloudflarestorage.com`. The plain `https://<ACCOUNT_ID>.r2.cloudflarestorage.com` gives `NoSuchBucket`.
2. **Atlas.**
   1. Database Access -> Add New Database User `backup`, password auth, built-in role *Only read any database* (`readAnyDatabase`).
   2. Network Access must include `0.0.0.0/0` (GitHub runners have changing IPs).
   3. Build the connection string **with the database name in the path**: `mongodb+srv://backup:<pw>@<cluster>/smart-greenhouse?retryWrites=true&w=majority`. Use the real database name of production. The job refuses a URI without a database name. (`backend/.env.example` shows a different example name; do not copy it.)
   4. Note the cluster tier and region on the cluster card.
3. **GitHub secrets.** Repo -> Settings -> Secrets and variables -> Actions -> New repository secret. Six secrets:
   - `MONGODB_URI`: the backup user's URI from step 2.
   - `BACKUP_PASSPHRASE`: a long random string. **Store it in your password manager. Without it no backup can be decrypted.**
   - `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`: from the R2 token.
   - `R2_ENDPOINT`: the EU endpoint from step 1.
   - `R2_BUCKET`: `growwatch-backups`.
4. **First backup.** After the workflow is on `master`: Actions -> *Nightly database backup* -> Run workflow. Check it is green and the file is in the bucket. Scheduled runs start only once the workflow is on `master`.
5. **Sentry.** Create an organisation with data storage location **EU (Frankfurt)**. Create projects `growwatch-backend` (Node.js) and `growwatch-web` (Browser JavaScript). Two DSNs:
   - Railway -> service -> Variables -> `SENTRY_DSN` = backend DSN.
   - Vercel -> Project -> Settings -> Environment Variables -> `SENTRY_DSN` = web DSN (Production). It is read at build time, so redeploy after setting it.
   - Sentry -> Alerts: keep the default "new issue" email alert.
6. **Railway region.** Service -> Settings -> Deploy -> Regions: **EU West (Amsterdam)**. Redeploy. Open `https://<backend>/health` and check `"db":"up"` and a `region` starting with `europe-west4`.
7. **UptimeRobot** (free). Add monitor: HTTP(s), `https://<backend>/health`, 5-minute interval, alert contact your email. Add a second monitor for the website URL.

### Public repository: two limits
The repository is public.
- GitHub disables scheduled workflows after 60 days without repository activity. It emails a warning. Re-enable the workflow in the Actions tab (or push any commit).
- Actions logs are public. The job logs no secrets and no counts, but making the repository private removes both this concern and the 60-day rule.

## 3. Where to confirm EU hosting

| Service | Where to look | Expected |
|---|---|---|
| Atlas | Cluster card | AWS Stockholm `eu-north-1` |
| Railway | Settings -> Regions; `/health` `region` | EU West (`europe-west4`) |
| Vercel | Settings -> Functions -> Function Region; `vercel.json` `regions` | Frankfurt `fra1` |
| Resend | Domains -> region | Ireland `eu-west-1` |
| R2 | Bucket -> Settings -> Location | EU jurisdiction |
| Sentry | Organization Settings -> Data storage location | EU |

## 4. Restore

You need `openssl` and the MongoDB Database Tools (`mongorestore`). Use MongoDB Database Tools 100.x against a MongoDB 8 server.

1. Download the file from R2: dashboard -> bucket -> object -> Download. Or: `aws s3 cp s3://<bucket>/<date>.archive.gz.enc . --endpoint-url <R2_ENDPOINT>`.
2. Decrypt (asks for `BACKUP_PASSPHRASE`):
   `openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -in <date>.archive.gz.enc -out restore.archive.gz`
3. Inspect first, in a local MongoDB:
   `mongorestore --uri mongodb://localhost:27017 --archive=restore.archive.gz --gzip`
4. Restore into production only when you are sure. **Stop the backend first** (Railway -> service -> Deployments -> Remove/stop) so the schedulers do not write during the restore.
   `mongorestore --uri "<admin URI>" --archive=restore.archive.gz --gzip --drop`
   `--drop` **replaces each collection in the archive with the backup**. Anything written after the backup is lost. Start the backend again afterwards.
5. Delete `restore.archive.gz` and the `.enc` file.

## 5. Manual backup before risky changes

Actions -> *Nightly database backup* -> Run workflow. Wait for green before you migrate or run a destructive script.

## 6. When something breaks

- **Sentry email:** open the issue. It shows the stack trace, the operation name and the user id.
- **UptimeRobot email:** check Railway -> Deployments -> logs, then the Atlas status page. `/health` with `"db":"down"` means the backend cannot reach MongoDB.
- **Failed backup:** GitHub emails you. Open the run log in the Actions tab (it never prints secrets). Common causes: `MONGODB_URI` without a database name, wrong R2 endpoint (`NoSuchBucket`), or Atlas Network Access blocking the runner.
- **No backup emails and no runs for weeks:** check the Actions tab for a disabled schedule (see "Public repository" above).
