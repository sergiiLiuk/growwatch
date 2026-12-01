# Pre-launch Fixes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix the walkthrough bugs, move backups inside Railway for the real (Railway MongoDB) database, make the migration runnable inside Railway, and correct the docs; then (controller + owner) set up staging, move MongoDB to the EU and fix production settings.

**Architecture:** Frontend fixes in the calendar, history, home and shell components. A new `ops/backup/` Docker image (based on `mongo:8`) runs as a Railway cron service: dump → count → encrypt → test-restore into a temporary `mongod` → compare → upload to R2 with `curl --aws-sigv4` → ping Healthchecks.io. The GitHub Actions backup is removed. The migration gets a compiled entry point.

**Tech Stack:** Angular 21 + Vitest; bash, mongosh, MongoDB 8 tools, OpenSSL, curl; Node `node:test` for the verify logic; Railway config-as-code.

**Spec:** [docs/superpowers/specs/2026-12-01-pre-launch-fixes-design.md](../specs/2026-12-01-pre-launch-fixes-design.md)

**Rules for every task**
- **Never run git write commands** (commit, add, stash, reset, checkout, rm via git). Delete files with the normal file system. End each task with a checkpoint report.
- Frontend tests from **PowerShell**: `cd frontend; npx ng test --watch=false`. Backend: `cd backend && npx vitest run`.
- Do not start the backend against any database, do not touch Railway.
- i18n en + da together; `node scripts/find-unused-i18n.mjs` 0/0/0; `node scripts/check-ui.mjs` 0.

---

### Task 1: Calendar fixes (Done overlay, header month)

**Files:** `frontend/src/app/features/calendar/calendar.component.ts` (+ its spec if present, else create `calendar.component.spec.ts`)

- [ ] **Step 1: Reproduce** — read the template around the event rows and the undo bar (search `cal-undo-`, `undo()`, `markDone`/`done`) and `monthLabel` (line ~452, `dayjs(this.weekStart()).format('MMMM YYYY')`).
- [ ] **Step 2: Failing tests** in the component spec (TestBed with the services mocked the way other feature specs do — see `frontend/src/app/features/admin/funnel-card.component.spec.ts` for Transloco setup):
  - header: with `weekStart` = 2026-11-30 and selected date 2026-12-01, the header label is `December 2026`; selecting 2026-11-30 gives `November 2026`.
  - Done: after marking a reminder event done (mock the log-action call to return an action id), the row for that event renders the completed state (the same label/class used for logged action rows) and the undo bar; the undo bar is inside the row's normal flow (not `absolute`/`fixed` positioned — assert the element's computed `position` is `static` or `relative`); after `undo()` the row shows "Upcoming" again.
- [ ] **Step 3: Implement**
  - Header: `const label = dayjs(this.selectedDate()).format('MMMM YYYY');` (keep any capitalisation logic already there).
  - Done row: render the just-done row in the completed style while `undoFor` (or the existing state holding the just-logged reminder) matches it, and place the "<Action>ed · Undo" bar in place of the Done button area (normal flow, wraps under the title at 360 px). Remove any absolute positioning/overlay classes. Keep the existing live region and focus handling.
- [ ] **Step 4:** tests pass; `check-ui` 0.
- [ ] **Step 5: Checkpoint.**

### Task 2: History title wrap, Home "Needs attention", bottom nav labels

**Files:** `frontend/src/app/features/history/*.component.ts`, `frontend/src/app/features/home/home.component.ts`, `frontend/src/app/shared/components/shell/shell.component.ts` (+ specs)

- [ ] **History:** the archived-plant card title uses `truncate`; change to `line-clamp-2 break-words` and make sure the title container has `min-w-0 flex-1` so Restore/delete stay on the right.
- [ ] **Home "Needs attention":** find where Home decides a reminder is due (search `needsAttention`, `due`, `isDue` in `home.component.ts`). Failing test first: a reminder with `nextDueAt` today 23:00 and `now` today 10:00 is **not** in "Needs attention" and shows in the next-up line as "Today 23:00" (en) / "I dag 23:00" (da — add keys if new); a reminder due today 09:00 with `now` 10:00 **is** in "Needs attention". Use dayjs and the injected clock pattern already used in the component (if none, compare against `dayjs()` and set the time with `vi.setSystemTime`). Implement: due = `dayjs(nextDueAt).isSameOrBefore(now)`.
- [ ] **Bottom nav:** in the mobile nav label `<span … truncate … text-caption>`, when `mobileItems().length > 5` use `whitespace-normal leading-tight line-clamp-2 text-center` instead of `truncate`. Test: with a superuser AuthService mock (6 items), labels don't have `truncate`; with 5 items they do.
- [ ] tests pass, i18n 0/0/0, check-ui 0. **Checkpoint.**

### Task 3: Backup image (ops/backup)

**Files:** Create `ops/backup/Dockerfile`, `ops/backup/backup.sh`, `ops/backup/verify.js`, `ops/backup/verify.test.mjs`, `ops/backup/railway.json`, `ops/backup/README.md` (5 lines: what it is, link to docs/operations.md).

- [ ] **Step 1: `verify.js`** (runs inside `mongosh`; also `require`-able from Node for tests):

```js
// Backup count check. Runs in mongosh:
//   VERIFY_MODE=save-live LIVE_FILE=/tmp/live.json mongosh "$MONGODB_URI" --quiet --file verify.js
//   VERIFY_MODE=compare   LIVE_FILE=/tmp/live.json mongosh "mongodb://127.0.0.1:27018" --quiet --file verify.js
const COLLECTIONS = ['users', 'plants', 'plantactions', 'plantreminders'];

/** live may be higher (writes after the dump); restored never higher, never empty when live has data, none missing. */
function compareCounts(live, restored) {
  return COLLECTIONS.map(collection => {
    const l = live[collection] ?? null;
    const r = restored[collection] ?? null;
    const base = { collection, live: l, restored: r };
    if (l === null) return { ...base, ok: false, reason: 'missing in live database' };
    if (r === null) return { ...base, ok: false, reason: 'missing in restored copy' };
    if (l > 0 && r === 0) return { ...base, ok: false, reason: 'restored copy is empty' };
    if (r > l) return { ...base, ok: false, reason: 'restored copy has more documents than live' };
    return { ...base, ok: true };
  });
}

function countAll(database) {
  const names = new Set(database.getCollectionNames());
  const out = {};
  for (const c of COLLECTIONS) out[c] = names.has(c) ? database.getCollection(c).countDocuments({}) : null;
  return out;
}

if (typeof module !== 'undefined' && module.exports && typeof db === 'undefined') {
  module.exports = { compareCounts, COLLECTIONS };
} else {
  const fs = require('fs');
  const mode = process.env.VERIFY_MODE;
  const file = process.env.LIVE_FILE;
  if (!file) throw new Error('LIVE_FILE is required');
  if (mode === 'save-live') {
    fs.writeFileSync(file, JSON.stringify({ dbName: db.getName(), counts: countAll(db) }));
    print('Saved live counts');
  } else if (mode === 'compare') {
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    const checks = compareCounts(saved.counts, countAll(db.getSiblingDB(saved.dbName)));
    for (const c of checks) print(`${c.ok ? 'OK  ' : 'FAIL'} ${c.collection}: live ${c.live ?? '-'}, restored ${c.restored ?? '-'}${c.reason ? ' (' + c.reason + ')' : ''}`);
    if (checks.some(c => !c.ok)) quit(1);
  } else {
    throw new Error('VERIFY_MODE must be save-live or compare');
  }
}
```

- [ ] **Step 2: `verify.test.mjs`** (run with `node --test ops/backup/verify.test.mjs`):

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { compareCounts, COLLECTIONS } = createRequire(import.meta.url)('./verify.js');
const all = n => Object.fromEntries(COLLECTIONS.map(c => [c, n]));
const find = (rs, c) => rs.find(r => r.collection === c);

test('equal counts pass', () => assert.ok(compareCounts(all(5), all(5)).every(r => r.ok)));
test('live higher passes', () => assert.ok(compareCounts({ ...all(5), users: 6 }, all(5)).every(r => r.ok)));
test('both empty pass', () => assert.ok(compareCounts(all(0), all(0)).every(r => r.ok)));
test('restored higher fails', () => assert.equal(find(compareCounts(all(5), { ...all(5), plants: 6 }), 'plants').ok, false));
test('live 0 restored >0 fails', () => assert.equal(find(compareCounts(all(0), { ...all(0), plants: 1 }), 'plants').ok, false));
test('restored empty fails', () => assert.match(find(compareCounts(all(5), { ...all(5), plantactions: 0 }), 'plantactions').reason, /empty/));
test('missing collections fail', () => {
  assert.match(find(compareCounts({ ...all(1), users: null }, all(1)), 'users').reason, /missing in live/);
  assert.match(find(compareCounts(all(1), { ...all(1), plantreminders: null }), 'plantreminders').reason, /missing in restored/);
});
```

  Write the test first, run it (fails: module missing), then write `verify.js`, run again (passes).

- [ ] **Step 3: `backup.sh`**:

```bash
#!/usr/bin/env bash
# GrowWatch database backup / restore. Runs as a Railway cron service (see docs/operations.md).
# MODE=backup (default): dump, count, encrypt, test-restore, compare, upload to R2, ping healthcheck.
# MODE=restore: download RESTORE_KEY (or "latest") from R2, decrypt, mongorestore --drop into TARGET_URI.
set -euo pipefail

WORK="$(mktemp -d)"
RESTORE_PID=""
cleanup() {
  if [ -n "$RESTORE_PID" ]; then mongod --dbpath "$WORK/restore" --shutdown >/dev/null 2>&1 || true; fi
  rm -rf "$WORK"
}
trap cleanup EXIT

require() { for v in "$@"; do if [ -z "${!v:-}" ]; then echo "ERROR: $v is not set" >&2; exit 1; fi; done; }
require BACKUP_PASSPHRASE R2_ACCESS_KEY_ID R2_SECRET_ACCESS_KEY R2_ENDPOINT R2_BUCKET

s3() { # s3 <curl args...>  — signed request to R2
  curl --fail --silent --show-error --aws-sigv4 "aws:amz:auto:s3" --user "$R2_ACCESS_KEY_ID:$R2_SECRET_ACCESS_KEY" "$@"
}
ENC=(-aes-256-cbc -pbkdf2 -iter 200000)
MODE="${MODE:-backup}"

if [ "$MODE" = "backup" ]; then
  require MONGODB_URI
  [[ "$MONGODB_URI" =~ ^mongodb(\+srv)?://[^/]+/[^/?]+ ]] || { echo "ERROR: MONGODB_URI must include the database name (e.g. .../test)" >&2; exit 1; }
  KEY="$(date -u +%F).archive.gz.enc"

  echo "1/6 dump"
  mongodump --uri "$MONGODB_URI" --archive="$WORK/b.archive.gz" --gzip --quiet
  VERIFY_MODE=save-live LIVE_FILE="$WORK/live.json" mongosh "$MONGODB_URI" --quiet --file /app/verify.js

  echo "2/6 encrypt"
  openssl enc "${ENC[@]}" -salt -pass env:BACKUP_PASSPHRASE -in "$WORK/b.archive.gz" -out "$WORK/b.archive.gz.enc"

  echo "3/6 restore test"
  openssl enc -d "${ENC[@]}" -pass env:BACKUP_PASSPHRASE -in "$WORK/b.archive.gz.enc" -out "$WORK/r.archive.gz"
  mkdir -p "$WORK/restore"
  mongod --dbpath "$WORK/restore" --port 27018 --bind_ip 127.0.0.1 --fork --logpath "$WORK/mongod.log" --quiet >/dev/null
  RESTORE_PID=1
  mongorestore --uri "mongodb://127.0.0.1:27018" --archive="$WORK/r.archive.gz" --gzip --stopOnError --quiet

  echo "4/6 compare counts"
  VERIFY_MODE=compare LIVE_FILE="$WORK/live.json" mongosh "mongodb://127.0.0.1:27018" --quiet --file /app/verify.js
  mongod --dbpath "$WORK/restore" --shutdown >/dev/null; RESTORE_PID=""

  echo "5/6 upload $KEY ($(du -h "$WORK/b.archive.gz.enc" | cut -f1))"
  s3 -T "$WORK/b.archive.gz.enc" "$R2_ENDPOINT/$R2_BUCKET/$KEY" >/dev/null

  echo "6/6 healthcheck"
  if [ -n "${HEALTHCHECK_URL:-}" ]; then curl -fsS -m 10 --retry 3 "$HEALTHCHECK_URL" >/dev/null; fi
  echo "Backup OK: $KEY"

elif [ "$MODE" = "restore" ]; then
  require TARGET_URI RESTORE_KEY
  if [ -n "${MONGODB_URI:-}" ] && [ "$TARGET_URI" = "$MONGODB_URI" ] && [ "${CONFIRM_PRODUCTION_RESTORE:-}" != "yes" ]; then
    echo "ERROR: TARGET_URI is the production database. Set CONFIRM_PRODUCTION_RESTORE=yes to overwrite it." >&2; exit 1
  fi
  KEY="$RESTORE_KEY"
  if [ "$KEY" = "latest" ]; then
    KEY="$(s3 "$R2_ENDPOINT/$R2_BUCKET?list-type=2" | grep -o '<Key>[^<]*\.archive\.gz\.enc</Key>' | sed 's/<[^>]*>//g' | sort | tail -n 1)"
    [ -n "$KEY" ] || { echo "ERROR: no backups found in the bucket" >&2; exit 1; }
  fi
  echo "Restoring $KEY"
  s3 -o "$WORK/b.archive.gz.enc" "$R2_ENDPOINT/$R2_BUCKET/$KEY"
  openssl enc -d "${ENC[@]}" -pass env:BACKUP_PASSPHRASE -in "$WORK/b.archive.gz.enc" -out "$WORK/b.archive.gz"
  mongorestore --uri "$TARGET_URI" --archive="$WORK/b.archive.gz" --gzip --drop --stopOnError --quiet
  echo "Restore OK: $KEY"
else
  echo "ERROR: MODE must be backup or restore" >&2; exit 1
fi
```

  Note: when `TARGET_URI` has a database name different from the dump's (both use `test` here), add `--nsFrom 'test.*' --nsTo '<db>.*'`; not needed for staging (also `test`). Check the script with `bash -n ops/backup/backup.sh` (Git Bash) and, if `shellcheck` is available (`npx --yes shellcheck` is not a thing — skip if not installed), report.

- [ ] **Step 4: `Dockerfile`**:

```dockerfile
# GrowWatch backup/restore job. mongo:8 ships mongod, mongodump, mongorestore and mongosh.
FROM mongo:8
RUN apt-get update \
 && apt-get install -y --no-install-recommends curl openssl ca-certificates \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY backup.sh verify.js ./
RUN chmod +x backup.sh
ENTRYPOINT ["/app/backup.sh"]
```

- [ ] **Step 5: `railway.json`** (config-as-code for the `backup` service, root directory `ops/backup`):

```json
{
  "$schema": "https://railway.com/railway.schema.json",
  "build": { "builder": "DOCKERFILE", "dockerfilePath": "Dockerfile" },
  "deploy": { "cronSchedule": "30 2 * * *", "restartPolicyType": "NEVER" }
}
```

- [ ] **Step 6:** `node --test ops/backup/verify.test.mjs` → 7 pass; `bash -n ops/backup/backup.sh` → no output. Make sure `backup.sh` has LF line endings (add `ops/backup/*.sh text eol=lf` to a new root `.gitattributes`, and convert the file to LF now). **Checkpoint.**

### Task 4: Remove the GitHub backup; migration entry point

**Files:**
- Delete: `.github/workflows/backup.yml` (and the empty `.github/` folders), `backend/scripts/backup-verify.ts`, `backend/src/ops/backupVerify.ts` (and the empty `src/ops/`), `backend/test/backupVerify.test.ts`.
- Create: `backend/src/cli/migratePlantJournal.ts`
- Modify: `backend/scripts/migrate-plant-journal.ts`

- [ ] Move the body of `scripts/migrate-plant-journal.ts` (its `main()` and `catch`) into `src/cli/migratePlantJournal.ts` unchanged except imports (`../db`, `../migrations/plantJournal`) and a header comment: run in Railway with `node dist/cli/migratePlantJournal.js --dry-run`. Replace the script's body with `import '../src/cli/migratePlantJournal';` plus its usage comment.
- [ ] `cd backend && npm run build` → `dist/cli/migratePlantJournal.js` exists; `node dist/cli/migratePlantJournal.js --help` is not needed — do NOT run it (it would connect to a database).
- [ ] `npx tsc --noEmit -p . && npx vitest run` → all pass (count drops by the removed backupVerify tests). **Checkpoint.**

### Task 5: Docs and privacy

**Files:** `frontend/public/i18n/en.json`, `da.json` (privacy.body), `docs/operations.md`, `CLAUDE.md`

- [ ] Privacy (node script, exact-substring replace, throw if missing):
  - en: `• Primary database: MongoDB Atlas, AWS Stockholm, Sweden (EU).` → `• Primary database: MongoDB, hosted by Railway in EU West (Amsterdam, Netherlands).`
  - da: `• Primær database: MongoDB Atlas, AWS Stockholm, Sverige (EU).` → `• Primær database: MongoDB, hostet af Railway i EU West (Amsterdam, Nederlandene).`
  - en: `Database storage is encrypted at rest by MongoDB Atlas.` → `Backups are encrypted before they leave the server.`; da: `Databaselagring er krypteret i hvile af MongoDB Atlas.` → `Sikkerhedskopier krypteres, før de forlader serveren.`
  - Check no remaining "Atlas" in either privacy body.
- [ ] `docs/operations.md`: rewrite sections that mention GitHub Actions or Atlas:
  - Overview table: MongoDB = Railway service `MongoDB` (mongo 8, volume), database `test`, region EU West after the move; backup = Railway cron service `backup` (`ops/backup`), 02:30 UTC; Healthchecks.io.
  - How the backup works (the 6 steps of `backup.sh`); logs are private in Railway.
  - Setup: R2 (unchanged, EU endpoint `.eu.`), Healthchecks.io check (period 1 day, grace 2 h, email) → `HEALTHCHECK_URL`; Railway `backup` service: New → GitHub repo → root directory `ops/backup` (config from `railway.json`); variables: `MONGODB_URI` = `${{MongoDB.MONGO_URL}}/test?authSource=admin` (Railway reference variable; the root user lives in `admin`, so `authSource=admin` is required once a database name is in the path), `BACKUP_PASSPHRASE`, `R2_*`, `HEALTHCHECK_URL`; "Run now" once and check logs + R2.
  - Restore: with the image — on the `backup` service set `MODE=restore`, `RESTORE_KEY=latest` (or a date file), `TARGET_URI`, run once, then remove those variables; production needs `CONFIRM_PRODUCTION_RESTORE=yes` and the backend stopped. Keep the manual openssl/mongorestore steps as a fallback.
  - Migration: `railway ssh --environment <env> --service growwatch`, then `node dist/cli/migratePlantJournal.js --dry-run`, then without `--dry-run`; staging first; production right after a manual backup run.
  - Staging: what exists (section 3 of the spec) and how to reseed it (restore mode into staging).
  - EU table: Railway backend and MongoDB `europe-west4`; Vercel `fra1`; Resend; R2; Sentry. Remove Atlas rows and the "Public repository / Actions" section (keep one line: the repo is public, so never commit secrets).
  - Security: the MongoDB public TCP proxy should be off (Railway → MongoDB → Settings → Networking) — the backend and backup use the private network.
- [ ] `CLAUDE.md`: in Environment variables, `MONGODB_URI` line add "production: Railway MongoDB service, database `test`"; in Architecture add `ops/backup/` (Railway cron backup job, see docs/operations.md); update the one-off scripts line (remove `backup-verify`, add `node dist/cli/migratePlantJournal.js` for Railway).
- [ ] i18n 0/0/0. **Checkpoint.**

### Task 6: Verification

- [ ] Backend tsc + tests; `npm run build`. Frontend tests (PowerShell); i18n; check-ui; `npm run build` (restore `environment.prod.ts` to committed content afterwards). `node --test ops/backup/verify.test.mjs`; `bash -n ops/backup/backup.sh`. `git status --short` for the owner.

---

## Controller and owner steps (after the code, not subagent tasks)

1. **Owner:** R2 bucket (EU) + token; Healthchecks.io check; choose `BACKUP_PASSPHRASE` (password manager).
2. **Controller (Railway CLI, owner approves each step):**
   1. Push the branch. Create the `backup` service in **production** from the repo, root `ops/backup`, variables as in the runbook; "Run now"; confirm `Backup OK` and the file in R2.
   2. Move **MongoDB to EU West**: backup first (step 1), then change the MongoDB service region to `europe-west4` (Railway migrates the volume; short downtime). Check `/health` and the backend logs.
   3. Create `staging` (fork of production): backend on `refactor/plant-journal`, new `JWT_SECRET`, staging `FRONTEND_URL`, `CORS_ORIGINS`; seed its MongoDB with the backup image in restore mode (`RESTORE_KEY=latest`, `TARGET_URI` = staging Mongo URL + `/test?authSource=admin`); run the migration dry run then real run via `railway ssh`.
   4. Vercel Preview for the branch with `BACKEND_URL` = staging backend (owner sets the Preview env var, or controller via Vercel CLI if available).
   5. Production variables: `CRON_SECRET` + external cron, `PROXY_SECRET` (and in Vercel), `CORS_ORIGINS`, `FRONTEND_URL` without trailing slash.
3. **Testing on staging:** rerun the walkthrough script against staging; owner's phone check (checklist section 9) on staging.
4. **After approval:** merge to `master` → production deploy; manual backup run; migration in production; remove `SHELLY_ENC_KEY`; owner turns off the MongoDB public proxy.
