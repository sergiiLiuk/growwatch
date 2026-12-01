# Sub-project 4: Operations Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Nightly encrypted, restore-tested database backups to EU storage; EU-pinned hosting stated on the privacy page; Sentry error reports (EU) from backend and frontend; a DB-aware `/health` for uptime checks.

**Architecture:** A GitHub Actions workflow dumps, encrypts, test-restores and uploads to Cloudflare R2. Backend gets `src/monitoring.ts` (Sentry init, expected-error filter, Apollo plugin) and `src/health.ts`. Frontend gets an `ErrorHandler` that lazy-loads `@sentry/browser` only when a DSN is configured. Docs: `docs/operations.md` runbook.

**Tech Stack:** Express + Apollo Server 3, Mongoose, Vitest + mongodb-memory-server (backend); Angular 21, Vitest/TestBed (frontend); GitHub Actions, MongoDB Database Tools, OpenSSL, AWS CLI against R2; `@sentry/node`, `@sentry/browser`.

**Spec:** [docs/superpowers/specs/2026-12-01-operations-design.md](../specs/2026-12-01-operations-design.md)

**Rules for every task**
- **Never run `git commit`, `git stash`, `git reset`, `git checkout --` or any git write.** Each task ends with a checkpoint: report the files changed and test output.
- Backend tests: `cd backend && npx vitest run <file>`. Frontend tests: from **PowerShell**, `cd frontend; npx ng test --watch=false`.
- Do not start the backend against the real database; no task needs a running server.
- i18n: change `en.json` and `da.json` together; `node scripts/find-unused-i18n.mjs` must report 0/0/0. `node scripts/check-ui.mjs` must report 0.

---

### Task 1: Backend monitoring module

**Files:**
- Create: `backend/src/monitoring.ts`
- Test: `backend/test/monitoring.test.ts`
- Modify: `backend/package.json` (dependency `@sentry/node`)

- [ ] **Step 1: Install** — `cd backend && npm install @sentry/node@^10` (if v10 is not published, use the latest major and note it).

- [ ] **Step 2: Write the failing test** `backend/test/monitoring.test.ts`:

```ts
import { beforeEach, describe, expect, it, vi } from 'vitest';

const captureException = vi.fn();
const init = vi.fn();
vi.mock('@sentry/node', () => ({ init, captureException, setupExpressErrorHandler: vi.fn() }));

import { isExpectedError, reportError, initMonitoring, scrubEvent, monitoringEnabled, _resetMonitoringForTests } from '../src/monitoring';

describe('isExpectedError', () => {
    it.each(['auth.featureNotIncluded', 'plant.notFound', 'reminder.invalidTime', 'Unauthorized', 'Forbidden: superuser only'])(
        'treats %s as expected', msg => expect(isExpectedError(new Error(msg))).toBe(true));
    it.each([new TypeError("Cannot read properties of undefined (reading 'x')"), new Error('connect ECONNREFUSED 127.0.0.1:27017'), new Error('Invalid tier')])(
        'treats %s as unexpected', err => expect(isExpectedError(err)).toBe(false));
    it('treats GraphQL validation and input codes as expected', () => {
        expect(isExpectedError(new Error('x'), 'GRAPHQL_VALIDATION_FAILED')).toBe(true);
        expect(isExpectedError(new Error('x'), 'GRAPHQL_PARSE_FAILED')).toBe(true);
        expect(isExpectedError(new Error('x'), 'BAD_USER_INPUT')).toBe(true);
    });
});

describe('reportError', () => {
    beforeEach(() => { captureException.mockClear(); init.mockClear(); _resetMonitoringForTests(); delete process.env.SENTRY_DSN; });

    it('does nothing without SENTRY_DSN', () => {
        initMonitoring();
        expect(init).not.toHaveBeenCalled();
        expect(monitoringEnabled()).toBe(false);
        reportError(new TypeError('boom'));
        expect(captureException).not.toHaveBeenCalled();
    });

    it('reports unexpected errors and skips expected ones when a DSN is set', () => {
        process.env.SENTRY_DSN = 'https://key@o1.ingest.de.sentry.io/1';
        initMonitoring();
        expect(init).toHaveBeenCalledTimes(1);
        expect(init.mock.calls[0][0]).toMatchObject({ sendDefaultPii: false, tracesSampleRate: 0 });
        reportError(new Error('auth.invalidPassword'));
        expect(captureException).not.toHaveBeenCalled();
        reportError(new TypeError('boom'), { where: 'test' });
        expect(captureException).toHaveBeenCalledTimes(1);
        expect(captureException.mock.calls[0][1]).toEqual({ extra: { where: 'test' } });
    });
});

describe('scrubEvent', () => {
    it('removes email, IP, authorization, cookies and request body', () => {
        const e: any = scrubEvent({
            user: { id: 'u1', email: 'a@b.c', ip_address: '1.2.3.4' },
            request: { data: '{"password":"x"}', cookies: { a: '1' }, headers: { authorization: 'Bearer t', 'user-agent': 'ua' } },
        } as any);
        expect(e.user).toEqual({ id: 'u1' });
        expect(e.request.data).toBeUndefined();
        expect(e.request.cookies).toBeUndefined();
        expect(e.request.headers).toEqual({ 'user-agent': 'ua' });
    });
});
```

- [ ] **Step 3: Run** `npx vitest run test/monitoring.test.ts` → FAIL (module not found).

- [ ] **Step 4: Implement** `backend/src/monitoring.ts`:

```ts
import * as Sentry from '@sentry/node';
import type { ErrorEvent } from '@sentry/node';

/** Messages that are translation keys (e.g. `auth.invalidPassword`) are shown to users; they are not faults. */
const KEY_PATTERN = /^[a-z]+\.[a-zA-Z.]+$/;
const EXPECTED_MESSAGES = new Set(['Unauthorized', 'Forbidden: superuser only']);
const EXPECTED_CODES = new Set(['GRAPHQL_VALIDATION_FAILED', 'GRAPHQL_PARSE_FAILED', 'BAD_USER_INPUT']);

let enabled = false;

export function monitoringEnabled(): boolean {
    return enabled;
}

/** Test hook: forget a previous init. */
export function _resetMonitoringForTests(): void {
    enabled = false;
}

export function isExpectedError(err: unknown, code?: string): boolean {
    if (code && EXPECTED_CODES.has(code)) return true;
    const message = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
    return KEY_PATTERN.test(message) || EXPECTED_MESSAGES.has(message);
}

/** Remove personal data before an event leaves the server. Only the internal user id is kept. */
export function scrubEvent(event: ErrorEvent): ErrorEvent {
    if (event.user) event.user = event.user.id ? { id: event.user.id } : {};
    if (event.request) {
        delete event.request.data;
        delete event.request.cookies;
        if (event.request.headers) {
            const { authorization, Authorization, cookie, ...rest } = event.request.headers as Record<string, string>;
            event.request.headers = rest;
        }
    }
    return event;
}

/** Start Sentry when SENTRY_DSN is set; otherwise monitoring stays off. Call once at boot. */
export function initMonitoring(): void {
    const dsn = process.env.SENTRY_DSN;
    if (!dsn || enabled) return;
    Sentry.init({
        dsn,
        environment: process.env.NODE_ENV ?? 'development',
        sendDefaultPii: false,
        tracesSampleRate: 0,
        beforeSend: event => scrubEvent(event),
    });
    enabled = true;
    console.log('🛰️  Error monitoring on (Sentry)');
}

/** Report an unexpected error. No-op without a DSN or for user-facing errors. */
export function reportError(err: unknown, extra?: Record<string, unknown>, code?: string): void {
    if (!enabled || isExpectedError(err, code)) return;
    Sentry.captureException(err, extra ? { extra } : undefined);
}

/** Apollo Server 3 plugin: report resolver errors that are not user-facing. */
export function monitoringPlugin() {
    return {
        async requestDidStart() {
            return {
                async didEncounterErrors(rc: any) {
                    for (const e of rc.errors ?? []) {
                        reportError(e.originalError ?? e, {
                            operation: rc.operationName ?? null,
                            userId: rc.context?.user?.userId ?? null,
                            path: e.path?.join('.') ?? null,
                        }, e.extensions?.code);
                    }
                },
            };
        },
    };
}
```

Note: the `reportError` call in the test passes `{ where: 'test' }` and expects `{ extra: { where: 'test' } }`.

- [ ] **Step 5: Run** `npx vitest run test/monitoring.test.ts` → PASS. Then `npx tsc --noEmit -p .` → no errors. If the `ErrorEvent` type name differs in the installed version, use the type of `beforeSend`'s first parameter (`Parameters<NonNullable<Sentry.NodeOptions['beforeSend']>>[0]`).

- [ ] **Step 6: Checkpoint** — report files and test output. No commit.

---

### Task 2: Wire monitoring into the server and schedulers

**Files:**
- Modify: `backend/src/index.ts`, `backend/src/services/reminderScheduler.ts`, `backend/src/services/smartTipScheduler.ts`, `backend/src/services/weatherPush.ts`, `backend/.env.example`, `CLAUDE.md`

- [ ] **Step 1: `index.ts`** —
  - Add `import { initMonitoring, monitoringPlugin, reportError, monitoringEnabled } from './monitoring';` and `import * as Sentry from '@sentry/node';`.
  - First line of `startServer()` (before `await connectDB()`): `initMonitoring();`.
  - In `new ApolloServer({ … })` add `plugins: [monitoringPlugin()],`.
  - After `apolloServer.applyMiddleware(...)` and before `httpServer.listen`: `if (monitoringEnabled()) Sentry.setupExpressErrorHandler(app);`.
  - At module level, after the `startServer().catch(...)` block:

```ts
process.on('unhandledRejection', reason => {
    console.error('Unhandled rejection:', reason);
    reportError(reason, { source: 'unhandledRejection' });
});
```

  - In the existing `startServer().catch` handler add `reportError(err, { source: 'startup' });` before `process.exit(1)` (the process exits; that is acceptable — Sentry may not flush, which is fine).

- [ ] **Step 2: Schedulers** — import `reportError` from `'../monitoring'` and add a call next to each existing `console.error` (keep the `console.error`):
  - `reminderScheduler.ts`: `'reminder tick error:'` → `reportError(err, { source: 'reminderTick' })`; the weather `.catch(err => …)` → `{ source: 'weatherPushTick' }`; `'reminder push failed:'` → `{ source: 'reminderPush' }`; the three `tick().catch(...)` callbacks → `{ source: 'reminderTick' }`. Convert single-expression arrow callbacks to blocks: `.catch(err => { console.error('…', err); reportError(err, { source: '…' }); })`.
  - `smartTipScheduler.ts`: the per-user failure → `{ source: 'smartTip', userId: s.userId, cycle }`; both `tick().catch` → `{ source: 'smartTipTick' }`.
  - `weatherPush.ts`: `'weather push failed:'` → `{ source: 'weatherPush' }`.
  - Do not add reporting to `pushSender.ts` (410/404 expiries are normal) or `emailSender.ts` (the error is rethrown or returned to the caller).

- [ ] **Step 3: Env docs** — `backend/.env.example`: add

```
# Sentry error reports (optional). Use a project in Sentry's EU data region.
SENTRY_DSN=
```

  `CLAUDE.md`, Environment variables list, after `FUNNEL_START`: `- \`SENTRY_DSN\` - Sentry error reports (EU region); off when unset. The frontend reads its own \`SENTRY_DSN\` at build time (Vercel)`.

- [ ] **Step 4: Run** `cd backend && npx tsc --noEmit -p . && npx vitest run` → all tests pass (183 + Task 1's).

- [ ] **Step 5: Checkpoint.** No commit.

---

### Task 3: DB-aware `/health`

**Files:**
- Create: `backend/src/health.ts`
- Test: `backend/test/health.test.ts`
- Modify: `backend/src/index.ts` (the `/health` route)

- [ ] **Step 1: Failing test** `backend/test/health.test.ts`:

```ts
import { afterEach, describe, expect, it } from 'vitest';
import { healthStatus } from '../src/health';

describe('healthStatus', () => {
    afterEach(() => { delete process.env.RAILWAY_REPLICA_REGION; });

    it('is ok with db up when connected', () => {
        process.env.RAILWAY_REPLICA_REGION = 'europe-west4-drams3a';
        const { code, body } = healthStatus(1, new Date('2026-12-01T10:00:00Z'));
        expect(code).toBe(200);
        expect(body).toEqual({ status: 'ok', db: 'up', region: 'europe-west4-drams3a', timestamp: '2026-12-01T10:00:00.000Z' });
    });

    it.each([0, 2, 3])('is 503 with db down when readyState is %i', state => {
        const { code, body } = healthStatus(state, new Date('2026-12-01T10:00:00Z'));
        expect(code).toBe(503);
        expect(body).toMatchObject({ status: 'error', db: 'down', region: null });
    });
});
```

- [ ] **Step 2: Run** → FAIL.

- [ ] **Step 3: Implement** `backend/src/health.ts`:

```ts
export interface Health {
    status: 'ok' | 'error';
    db: 'up' | 'down';
    region: string | null;
    timestamp: string;
}

/** Health for uptime checks: 200 only when MongoDB is connected (mongoose readyState 1). */
export function healthStatus(readyState: number, now = new Date()): { code: number; body: Health } {
    const up = readyState === 1;
    return {
        code: up ? 200 : 503,
        body: {
            status: up ? 'ok' : 'error',
            db: up ? 'up' : 'down',
            region: process.env.RAILWAY_REPLICA_REGION ?? null,
            timestamp: now.toISOString(),
        },
    };
}
```

  In `index.ts`, replace the `/health` handler body:

```ts
    app.get('/health', (_req: Request, res: Response) => {
        const { code, body } = healthStatus(mongoose.connection.readyState);
        res.status(code).json(body);
    });
```

  with imports `import mongoose from 'mongoose';` and `import { healthStatus } from './health';`.

- [ ] **Step 4: Run** `npx vitest run test/health.test.ts` → PASS; `npx tsc --noEmit -p .` clean.

- [ ] **Step 5: Checkpoint.** No commit.

---

### Task 4: Backup verification script

**Files:**
- Create: `backend/src/ops/backupVerify.ts`, `backend/scripts/backup-verify.ts`
- Test: `backend/test/backupVerify.test.ts`

- [ ] **Step 1: Failing test** `backend/test/backupVerify.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { compareCounts, VERIFIED_COLLECTIONS } from '../src/ops/backupVerify';

const all = (n: number | null) => Object.fromEntries(VERIFIED_COLLECTIONS.map(c => [c, n]));

describe('compareCounts', () => {
    it('passes when counts are equal', () => {
        expect(compareCounts(all(5), all(5)).every(r => r.ok)).toBe(true);
    });
    it('passes when live has a few more (writes after the dump) and restored is not empty', () => {
        expect(compareCounts({ ...all(5), users: 6 }, all(5)).every(r => r.ok)).toBe(true);
    });
    it('fails when restored has more than live', () => {
        const r = compareCounts(all(5), { ...all(5), plants: 6 }).find(x => x.collection === 'plants')!;
        expect(r.ok).toBe(false);
    });
    it('fails when restored is empty but live is not', () => {
        const r = compareCounts(all(5), { ...all(5), plantactions: 0 }).find(x => x.collection === 'plantactions')!;
        expect(r.ok).toBe(false);
        expect(r.reason).toMatch(/empty/);
    });
    it('passes when both are empty', () => {
        expect(compareCounts(all(0), all(0)).every(r => r.ok)).toBe(true);
    });
    it('fails when a collection is missing on either side', () => {
        expect(compareCounts({ ...all(1), users: null }, all(1)).find(x => x.collection === 'users')!.ok).toBe(false);
        expect(compareCounts(all(1), { ...all(1), plantreminders: null }).find(x => x.collection === 'plantreminders')!.ok).toBe(false);
    });
});
```

- [ ] **Step 2: Run** → FAIL.

- [ ] **Step 3: Implement** `backend/src/ops/backupVerify.ts`:

```ts
/** Collections whose document counts prove a backup restored. */
export const VERIFIED_COLLECTIONS = ['users', 'plants', 'plantactions', 'plantreminders'] as const;

export type Counts = Record<string, number | null>; // null = collection missing

export interface CountCheck {
    collection: string;
    live: number | null;
    restored: number | null;
    ok: boolean;
    reason?: string;
}

/**
 * Compare live and restored counts. Live may be higher (writes between the dump and the count);
 * restored may never be higher, never be empty when live has data, and no collection may be missing.
 */
export function compareCounts(live: Counts, restored: Counts): CountCheck[] {
    return VERIFIED_COLLECTIONS.map(collection => {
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
```

  `backend/scripts/backup-verify.ts` (run by the workflow; prints counts only, never URIs):

```ts
/**
 * Compare document counts between the live database (MONGODB_URI) and a restored copy
 * (RESTORED_URI, same database name). Exits 1 on any failed check. Used by .github/workflows/backup.yml.
 */
import mongoose from 'mongoose';
import { VERIFIED_COLLECTIONS, compareCounts, Counts } from '../src/ops/backupVerify';

async function countAll(conn: mongoose.Connection): Promise<Counts> {
    const names = new Set((await conn.db!.listCollections().toArray()).map(c => c.name));
    const out: Counts = {};
    for (const name of VERIFIED_COLLECTIONS) {
        out[name] = names.has(name) ? await conn.db!.collection(name).countDocuments() : null;
    }
    return out;
}

async function main() {
    const liveUri = process.env.MONGODB_URI;
    const restoredUri = process.env.RESTORED_URI;
    if (!liveUri || !restoredUri) throw new Error('MONGODB_URI and RESTORED_URI are required');
    const live = await mongoose.createConnection(liveUri).asPromise();
    const dbName = live.db!.databaseName;
    const restored = await mongoose.createConnection(restoredUri, { dbName }).asPromise();
    try {
        const checks = compareCounts(await countAll(live), await countAll(restored));
        for (const c of checks) {
            console.log(`${c.ok ? 'OK  ' : 'FAIL'} ${c.collection}: live ${c.live ?? '—'}, restored ${c.restored ?? '—'}${c.reason ? ` (${c.reason})` : ''}`);
        }
        if (checks.some(c => !c.ok)) process.exitCode = 1;
    } finally {
        await live.close();
        await restored.close();
    }
}

main().catch(err => {
    console.error('backup verify failed:', err?.message ?? err);
    process.exit(1);
});
```

- [ ] **Step 4: Run** `npx vitest run test/backupVerify.test.ts` → PASS; `npx tsc --noEmit -p .` clean (the script is outside `src`, so also run `npx tsc --noEmit --esModuleInterop --skipLibCheck scripts/backup-verify.ts`).

- [ ] **Step 5: Checkpoint.** No commit.

---

### Task 5: Backup workflow

**Files:**
- Create: `.github/workflows/backup.yml`

- [ ] **Step 1: Check the tools URL** — `curl -sI https://fastdl.mongodb.org/tools/db/mongodb-database-tools-ubuntu2404-x86_64-100.10.0.deb | head -1` must be `HTTP/... 200`. If not, find the newest `ubuntu2404-x86_64` `.deb` on https://www.mongodb.com/try/download/database-tools and use it.

- [ ] **Step 2: Write** `.github/workflows/backup.yml`:

```yaml
name: Nightly database backup

on:
  schedule:
    - cron: '30 2 * * *'   # 02:30 UTC every night (scheduled runs only work on the default branch)
  workflow_dispatch:        # "Run workflow" button, e.g. before a migration

permissions:
  contents: read

concurrency:
  group: database-backup
  cancel-in-progress: false

jobs:
  backup:
    runs-on: ubuntu-24.04
    timeout-minutes: 30
    services:
      mongo:
        image: mongo:7
        ports:
          - 27017:27017
    env:
      MONGODB_URI: ${{ secrets.MONGODB_URI }}
      BACKUP_PASSPHRASE: ${{ secrets.BACKUP_PASSPHRASE }}
    steps:
      - uses: actions/checkout@v4

      - uses: actions/setup-node@v4
        with:
          node-version: 20
          cache: npm
          cache-dependency-path: backend/package-lock.json

      - name: Check secrets
        run: |
          for v in MONGODB_URI BACKUP_PASSPHRASE; do
            if [ -z "${!v}" ]; then echo "::error::Secret $v is not set"; exit 1; fi
          done

      - name: Install MongoDB Database Tools
        run: |
          curl -fsSL -o "$RUNNER_TEMP/tools.deb" https://fastdl.mongodb.org/tools/db/mongodb-database-tools-ubuntu2404-x86_64-100.10.0.deb
          sudo apt-get install -y "$RUNNER_TEMP/tools.deb"

      - name: Dump
        run: mongodump --uri "$MONGODB_URI" --archive="$RUNNER_TEMP/backup.archive.gz" --gzip --quiet

      - name: Encrypt
        run: openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt -pass env:BACKUP_PASSPHRASE -in "$RUNNER_TEMP/backup.archive.gz" -out "$RUNNER_TEMP/backup.archive.gz.enc"

      - name: Restore test (from the encrypted file)
        run: |
          openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass env:BACKUP_PASSPHRASE -in "$RUNNER_TEMP/backup.archive.gz.enc" -out "$RUNNER_TEMP/restored.archive.gz"
          mongorestore --uri mongodb://localhost:27017 --archive="$RUNNER_TEMP/restored.archive.gz" --gzip --quiet

      - name: Verify document counts
        working-directory: backend
        env:
          RESTORED_URI: mongodb://localhost:27017
          MONGOMS_DISABLE_POSTINSTALL: '1'
        run: |
          npm ci --no-audit --no-fund
          npx ts-node scripts/backup-verify.ts

      - name: Upload to Cloudflare R2
        env:
          AWS_ACCESS_KEY_ID: ${{ secrets.R2_ACCESS_KEY_ID }}
          AWS_SECRET_ACCESS_KEY: ${{ secrets.R2_SECRET_ACCESS_KEY }}
          AWS_DEFAULT_REGION: auto
          AWS_REQUEST_CHECKSUM_CALCULATION: when_required
          AWS_RESPONSE_CHECKSUM_VALIDATION: when_required
          R2_ENDPOINT: ${{ secrets.R2_ENDPOINT }}
          R2_BUCKET: ${{ secrets.R2_BUCKET }}
        run: |
          aws s3 cp "$RUNNER_TEMP/backup.archive.gz.enc" "s3://$R2_BUCKET/$(date -u +%F).archive.gz.enc" \
            --endpoint-url "$R2_ENDPOINT" --only-show-errors
          echo "Uploaded $(date -u +%F).archive.gz.enc ($(du -h "$RUNNER_TEMP/backup.archive.gz.enc" | cut -f1))"

      - name: Remove local copies
        if: always()
        run: rm -f "$RUNNER_TEMP"/backup.archive.gz "$RUNNER_TEMP"/backup.archive.gz.enc "$RUNNER_TEMP"/restored.archive.gz "$RUNNER_TEMP"/tools.deb
```

- [ ] **Step 3: Lint** — if Docker is available: `docker run --rm -v "$PWD:/repo" -w /repo rhysd/actionlint:latest -color .github/workflows/backup.yml` → no output. Otherwise check that the YAML parses: `npx --yes yaml@2 valid < .github/workflows/backup.yml` (exit 0). Report which check ran.

- [ ] **Step 4: Checkpoint.** No commit. Do not run the workflow.

---

### Task 6: Pin the Vercel proxy to Frankfurt

**Files:**
- Modify: `frontend/vercel.json`

- [ ] **Step 1:** Add `"regions": ["fra1"],` after `"outputDirectory"`, keeping the rest unchanged:

```json
{
  "buildCommand": "npm run build",
  "outputDirectory": "dist/smart-green-house/browser",
  "regions": ["fra1"],
  "rewrites": [
    { "source": "/((?!api/).*)", "destination": "/index.html" }
  ]
}
```

- [ ] **Step 2:** `node -e "JSON.parse(require('fs').readFileSync('frontend/vercel.json','utf8'))"` → no error.

- [ ] **Step 3: Checkpoint.** No commit.

---

### Task 7: Frontend error handler

**Files:**
- Create: `frontend/src/app/core/services/monitoring.ts`, `frontend/src/app/core/services/monitoring.spec.ts`
- Modify: `frontend/src/environments/environment.ts`, `frontend/src/environments/environment.prod.ts`, `frontend/scripts/set-env.js`, `frontend/src/app/app.config.ts`, `frontend/package.json` (`@sentry/browser`)

- [ ] **Step 1: Install** — `cd frontend && npm install @sentry/browser@^10` (latest major if 10 is not out).

- [ ] **Step 2: Environments** — add `sentryDsn: ''` to `environment.ts` (with comment `/** Sentry DSN for browser error reports; empty disables reporting. */`) and to the committed `environment.prod.ts`. In `scripts/set-env.js` add `const sentryDsn = process.env.SENTRY_DSN || '';` and the line `  sentryDsn: '${sentryDsn}'` (add a comma after the `googleClientId` line).

- [ ] **Step 3: Failing spec** `frontend/src/app/core/services/monitoring.spec.ts`:

```ts
import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MONITORING_DSN, MonitoringErrorHandler, isUserFacingError } from './monitoring';
import { AuthService } from './auth.service';

describe('isUserFacingError', () => {
  it('recognises translation-key messages', () => {
    expect(isUserFacingError(new Error('auth.invalidPassword'))).toBe(true);
    expect(isUserFacingError(new TypeError('x is undefined'))).toBe(false);
    expect(isUserFacingError('plain string')).toBe(false);
  });
});

describe('MonitoringErrorHandler', () => {
  const setup = (dsn: string) => {
    TestBed.configureTestingModule({
      providers: [
        MonitoringErrorHandler,
        { provide: MONITORING_DSN, useValue: dsn },
        { provide: AuthService, useValue: { user: signal({ userId: 'u1' }) } },
      ],
    });
    const h = TestBed.inject(MonitoringErrorHandler);
    const load = vi.spyOn(h as any, 'loadSentry').mockResolvedValue({ captureException: vi.fn(), setUser: vi.fn() });
    return { h, load };
  };
  beforeEach(() => vi.spyOn(console, 'error').mockImplementation(() => {}));
  afterEach(() => vi.restoreAllMocks());

  it('does not load Sentry without a DSN', () => {
    const { h, load } = setup('');
    h.handleError(new TypeError('boom'));
    expect(load).not.toHaveBeenCalled();
    expect(console.error).toHaveBeenCalled();
  });

  it('does not report user-facing errors', () => {
    const { h, load } = setup('https://k@o1.ingest.de.sentry.io/1');
    h.handleError(new Error('plant.notFound'));
    expect(load).not.toHaveBeenCalled();
  });

  it('reports unexpected errors with only the user id', async () => {
    const { h, load } = setup('https://k@o1.ingest.de.sentry.io/1');
    const err = new TypeError('boom');
    h.handleError(err);
    const sentry = await load.mock.results[0].value;
    expect(sentry.setUser).toHaveBeenCalledWith({ id: 'u1' });
    expect(sentry.captureException).toHaveBeenCalledWith(err);
  });
});
```

- [ ] **Step 4: Run** (PowerShell) `cd frontend; npx ng test --watch=false` → the new spec fails.

- [ ] **Step 5: Implement** `frontend/src/app/core/services/monitoring.ts`:

```ts
import { ErrorHandler, Injectable, InjectionToken, inject } from '@angular/core';
import { environment } from '../../../environments/environment';
import { AuthService } from './auth.service';

/** Sentry DSN for browser error reports; empty disables reporting. */
export const MONITORING_DSN = new InjectionToken<string>('MONITORING_DSN', {
  providedIn: 'root',
  factory: () => environment.sentryDsn,
});

/** Messages that are translation keys are shown to the user; they are not faults. */
export function isUserFacingError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : '';
  return /^[a-z]+\.[a-zA-Z.]+$/.test(message);
}

type SentryLike = Pick<typeof import('@sentry/browser'), 'captureException' | 'setUser'>;

/** Logs every error; with a DSN, also reports unexpected ones to Sentry (loaded on first use). */
@Injectable()
export class MonitoringErrorHandler implements ErrorHandler {
  private dsn = inject(MONITORING_DSN);
  private auth = inject(AuthService);
  private sentry: Promise<SentryLike> | null = null;

  handleError(error: unknown): void {
    console.error(error);
    if (!this.dsn || isUserFacingError(error)) return;
    this.loadSentry()
      .then(sentry => {
        const id = this.auth.user()?.userId;
        sentry.setUser(id ? { id } : null);
        sentry.captureException(error);
      })
      .catch(() => { /* reporting must never break the app */ });
  }

  protected loadSentry(): Promise<SentryLike> {
    this.sentry ??= import('@sentry/browser').then(sentry => {
      sentry.init({
        dsn: this.dsn,
        environment: environment.production ? 'production' : 'development',
        sendDefaultPii: false,
        tracesSampleRate: 0,
        integrations: [],
        beforeSend: event => {
          if (event.user) event.user = event.user.id ? { id: event.user.id } : {};
          return event;
        },
      });
      return sentry;
    });
    return this.sentry;
  }
}
```

  `app.config.ts`: import `ErrorHandler` from `@angular/core` and `MonitoringErrorHandler` from `./core/services/monitoring`; add `{ provide: ErrorHandler, useClass: MonitoringErrorHandler },` after `provideBrowserGlobalErrorListeners(),`.

  Note: `integrations: []` turns off default integrations including global handlers; Angular's `ErrorHandler` (fed by `provideBrowserGlobalErrorListeners`) is the single source. If the test for `setUser`/`captureException` cannot read `load.mock.results[0].value` because the spy returns a promise, `await` it as written.

- [ ] **Step 6: Run** tests → all pass. Run `npm run build` (from `frontend`; it regenerates `environment.prod.ts` — afterwards restore that file's committed content plus the `sentryDsn: ''` line if set-env changed anything else). Check the build output: `@sentry/browser` must appear in a lazy chunk, not in `main`; the initial total must not grow by more than 2 kB versus before the change (record both numbers).

- [ ] **Step 7: Checkpoint.** No commit.

---

### Task 8: Privacy page

**Files:**
- Modify: `frontend/public/i18n/en.json`, `frontend/public/i18n/da.json` (`privacy.body`; `privacy.lastUpdated` stays "1 December 2026" / "1. december 2026" — already today)

- [ ] **Step 1:** Edit with a small node script (read JSON, replace exact substrings, throw if any source string is missing, write with 2-space indent + trailing newline). Replacements:

English:
- `• Backend hosting: Railway, region [confirm before launch].` → `• Backend hosting: Railway, EU West (Amsterdam, Netherlands).`
- `• Website and API proxy: Vercel.` → `• Website and API proxy: Vercel (the API proxy runs in Frankfurt, Germany).\n• Error reports: Sentry (EU, Frankfurt, Germany) — technical error details and your internal account id; no email address.\n• Backups: encrypted nightly backups are kept for 30 days in Cloudflare R2 (EU).`
- `• Accounts not used for two years are deleted after a warning email.` → `• Accounts not used for two years are deleted after a warning email.\n• Backups are kept for 30 days, so deleted data disappears from backups within 30 days.`

Danish:
- `• Backend-hosting: Railway, region [confirm before launch].` → `• Backend-hosting: Railway, EU West (Amsterdam, Nederlandene).`
- `• Website og API-proxy: Vercel.` → `• Website og API-proxy: Vercel (API-proxyen kører i Frankfurt, Tyskland).\n• Fejlrapporter: Sentry (EU, Frankfurt, Tyskland) — tekniske fejloplysninger og dit interne konto-id; ingen e-mailadresse.\n• Sikkerhedskopier: krypterede natlige sikkerhedskopier gemmes i 30 dage i Cloudflare R2 (EU).`
- `• Konti, der ikke har været brugt i to år, slettes efter en advarsels-e-mail.` → `• Konti, der ikke har været brugt i to år, slettes efter en advarsels-e-mail.\n• Sikkerhedskopier gemmes i 30 dage, så slettede data forsvinder fra sikkerhedskopierne inden for 30 dage.`

- [ ] **Step 2:** `cd frontend && node scripts/find-unused-i18n.mjs` → 0/0/0; `grep -c "confirm before launch" public/i18n/*.json` → 0 in both.

- [ ] **Step 3: Checkpoint.** No commit.

---

### Task 9: Operations runbook

**Files:**
- Create: `docs/operations.md`
- Modify: `CLAUDE.md` (one line under Commands/Backend: `Backups and restore, hosting regions, monitoring: see [docs/operations.md](docs/operations.md).`)

- [ ] **Step 1: Write** `docs/operations.md` with these sections (plain English, numbered steps, exact menu paths):

1. **Overview** — what runs where: Atlas (database), Railway (backend), Vercel (website + `/api/graphql` proxy in `fra1`), Resend (email), R2 (backups), Sentry (errors), UptimeRobot (uptime), GitHub Actions (backup job).
2. **One-time setup** (owner):
   1. Cloudflare R2 → Create bucket `growwatch-backups`, Location: *Specify jurisdiction → European Union*. Bucket → Settings → Object lifecycle rules → Add rule "expire-30d": delete objects 30 days after upload. R2 → Manage API tokens → Create token: *Object Read & Write*, this bucket only. Note the Access Key ID, Secret Access Key and the S3 endpoint (`https://<account-id>.eu.r2.cloudflarestorage.com` for EU-jurisdiction buckets).
   2. Atlas → Database Access → Add user `backup`, password auth, built-in role *Only read any database* (`readAnyDatabase`). Connection string with the database name in the path: `mongodb+srv://backup:<pw>@<cluster>/smart-greenhouse?retryWrites=true&w=majority`. Network Access must include `0.0.0.0/0` (GitHub runners have changing IPs). Note the cluster tier and region shown on the cluster card.
   3. GitHub → repo → Settings → Secrets and variables → Actions → New repository secret: `MONGODB_URI` (the backup user's URI), `BACKUP_PASSPHRASE` (a long random string — **store it in your password manager; without it backups cannot be decrypted**), `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_ENDPOINT`, `R2_BUCKET`.
   4. After merging to `master`: Actions → *Nightly database backup* → Run workflow. Check it is green and the file is in the bucket.
   5. Sentry → create an organisation with data storage location **EU (Frankfurt)**; create projects `growwatch-backend` (Node.js) and `growwatch-web` (Browser JavaScript). Railway → service → Variables → `SENTRY_DSN` = backend DSN. Vercel → Project → Settings → Environment Variables → `SENTRY_DSN` = web DSN (Production) → redeploy. Sentry → Alerts: keep the default "new issue" email alert.
   6. Railway → service → Settings → Deploy → Regions: **EU West (Amsterdam)**; redeploy; open `https://<backend>/health` and check `"db":"up"` and a `region` starting with `europe-west4`.
   7. UptimeRobot (free) → Add monitor: HTTP(s), `https://<backend>/health`, 5-minute interval, alert contact your email. Second monitor: the website URL.
3. **Where to confirm EU hosting** — table: service | where to look | expected: Atlas (cluster card) AWS Stockholm `eu-north-1`; Railway (Settings → Regions, `/health` `region`) EU West; Vercel (Settings → Functions → Function Region; `vercel.json` `regions`) Frankfurt `fra1`; Resend (Domains → region) Ireland `eu-west-1`; R2 (bucket → Settings → Location) EU jurisdiction; Sentry (Organization Settings → Data storage location) EU.
4. **Restore** —
   1. Download the file from R2 (dashboard → bucket → object → Download, or `aws s3 cp s3://<bucket>/<date>.archive.gz.enc . --endpoint-url <R2_ENDPOINT>`).
   2. Decrypt: `openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -in <date>.archive.gz.enc -out restore.archive.gz` (asks for the passphrase).
   3. Inspect first, into a local MongoDB: `mongorestore --uri mongodb://localhost:27017 --archive=restore.archive.gz --gzip`.
   4. Restore into production only when sure: `mongorestore --uri "<admin URI>" --archive=restore.archive.gz --gzip --drop` (`--drop` replaces each collection). Stop the backend first so schedulers don't write mid-restore; start it again after.
   5. Delete the decrypted files.
5. **Manual backup before risky changes** — Actions → *Nightly database backup* → Run workflow; wait for green.
6. **When something breaks** — Sentry email → open the issue (stack trace, operation name, user id); UptimeRobot email → check Railway deploy logs and Atlas status; failed backup → GitHub emails you; open the run log (it never prints secrets).

- [ ] **Step 2: Checkpoint.** No commit.

---

### Task 10: Final verification

- [ ] `cd backend && npx tsc --noEmit -p . && npx vitest run` → all pass; record the count.
- [ ] PowerShell: `cd frontend; npx ng test --watch=false` → all pass; record the count.
- [ ] `cd frontend && node scripts/find-unused-i18n.mjs` → 0/0/0; `node scripts/check-ui.mjs` → 0.
- [ ] `cd backend && npm run build`; `cd frontend && npm run build` → succeed; restore `environment.prod.ts` to the committed content (with `sentryDsn: ''`) if the build rewrote it; record the initial bundle size versus before (537 kB).
- [ ] `git status --short` → list every changed file for the owner. No commit.
