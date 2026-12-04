# Early-Access Feedback Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Signed-in users can send problem reports and ideas from anywhere in GrowWatch (early-access strip, desktop rail, Settings, Home card, "Report" on error toasts); the owner gets an email per report and a Feedback list on Admin.

**Architecture:** A new `feedback` backend module (same shape as `waitlist`) with a `Feedback` collection, a DB-counted rate limit and an owner email via the existing Resend sender. On the frontend a root `FeedbackService` owns the dialog state and the API calls; one `FeedbackDialogComponent` lives in the shell, and every entry point just calls `feedback.open()`. Early access is a build-time flag (`environment.earlyAccess`).

**Tech Stack:** Express + Apollo GraphQL + Mongoose (backend, vitest + mongodb-memory-server); Angular 21 standalone + signals, Transloco, Tailwind v4 `gw-*` tokens (frontend, vitest via `ng test`).

**Spec:** [docs/superpowers/specs/2026-12-03-early-access-feedback-design.md](../specs/2026-12-03-early-access-feedback-design.md)

**Deviations from the spec (decided while planning):**
- The Home card rule (7 days since sign-up, at least one care action, not asked yet) is computed on the server by a new `feedbackAskDue: Boolean!` query. The frontend does not know the account's creation date, and this keeps the rule in one tested place.
- The desktop sidebar is an icon-only rail, so the desktop entry is a 💬 icon button (named "Send feedback (early access)") above Settings, shown while early access is on.
- `frontend/src/app/core/utils/error-key.ts` must accept `feedback.*` keys, otherwise the dialog cannot show the server's messages.

**House rules for whoever executes this:**
- **Never `git commit` unless the owner has asked for commits in this session.** The "Commit" steps give the message to use when they have.
- Work on branch `feat/early-access-feedback`, created from `feat/design-adapt` **after** that branch's work is committed (this feature edits files changed there: settings, home, shell). Ask the owner before branching.
- Frontend tests run from **PowerShell**: `cd frontend; npm test -- --include <spec path>` (plain `npx vitest` fails). Backend: `cd backend; npx vitest run test/<file>`.
- Every user-visible string goes into **both** `frontend/public/i18n/en.json` and `da.json`.
- Before finishing: `node scripts/find-unused-i18n.mjs` (0 / 0 / 0) and `node scripts/check-ui.mjs` (0) in `frontend`, and both full test suites green.

---

## File map

**Backend**
- Modify `backend/src/models.ts` — `Feedback` model + constants; two new `UserSettings` fields.
- Create `backend/src/modules/feedback/context.ts` — whitelist/cap of technical details.
- Create `backend/src/modules/feedback/typeDefs.ts`, `resolvers.ts` — GraphQL API.
- Modify `backend/src/graphql/schema.ts` — register the module.
- Modify `backend/src/services/emailSender.ts` — `feedbackEmailContent` + `sendFeedbackEmail`.
- Modify `backend/src/modules/settings/{typeDefs,resolvers}.ts` — expose the two dates.
- Modify `backend/src/modules/account/resolvers.ts` — delete + export feedback.
- Modify `backend/.env.example`, `CLAUDE.md`, `docs/operations.md` (env var lines).
- Create `backend/test/feedback.test.ts`.

**Frontend**
- Modify `frontend/src/environments/environment.ts`, `environment.prod.ts`, `frontend/scripts/set-env.js` — `earlyAccess`.
- Modify `frontend/src/app/core/utils/error-key.ts` — accept `feedback.*`.
- Modify `frontend/src/app/core/services/user-settings.service.ts` — two new signals.
- Create `frontend/src/app/core/services/feedback.service.ts` (+ spec).
- Modify `frontend/src/app/core/services/admin.service.ts` — admin feedback calls.
- Modify `frontend/src/app/core/services/toast.service.ts` — report context + `reportFor()`.
- Modify `frontend/src/app/shared/components/atoms/toast-list.component.ts` (+ new spec) — Report button.
- Modify `frontend/src/app/shared/components/atoms/icon.component.ts` — `message` icon.
- Create `frontend/src/app/shared/components/feedback/feedback-dialog.component.ts` (+ spec).
- Create `frontend/src/app/shared/components/feedback/early-access-strip.component.ts` (+ spec).
- Modify `frontend/src/app/shared/components/shell/shell.component.ts` (+ spec) — strip, dialog host, rail item, Admin badge.
- Create `frontend/src/app/features/home/feedback-ask-card.component.ts` (+ spec); modify `home.component.ts` (+ spec).
- Modify `frontend/src/app/features/plants/add-planting/add-planting.page.ts` — Welcome line.
- Modify `frontend/src/app/features/settings/settings.component.ts` (+ spec) — Send feedback row.
- Create `frontend/src/app/features/admin/feedback-list.component.ts` (+ spec); modify `admin.component.ts`.
- Modify 13 error-toast call sites (Task 15).
- Modify `frontend/public/i18n/{en,da}.json`, `frontend/scripts/find-unused-i18n.mjs`.

---

## Task 1: Feedback model and settings fields

**Files:**
- Modify: `backend/src/models.ts` (UserSettings interface + schema around lines 222–279; append after the waitlist block at the end)

- [ ] **Step 1: Add the two UserSettings fields**

In `interface IUserSettings`, after `reminderNudgeSnoozedUntil?: Date;` add:

```ts
    /** The early-access strip stays hidden until this time (✕ on the strip). */
    feedbackStripHiddenUntil?: Date;
    /** Set once the Home "GrowWatch is new" card was answered; it never shows again. */
    feedbackAskedAt?: Date;
```

In `userSettingsSchema`, after `reminderNudgeSnoozedUntil: { type: Date },` add:

```ts
        feedbackStripHiddenUntil: { type: Date },
        feedbackAskedAt: { type: Date },
```

- [ ] **Step 2: Append the Feedback model at the end of `models.ts`**

```ts
// ─── Feedback (early access) ────────────────────────────────────────────────
export type FeedbackType = 'problem' | 'idea' | 'other';
export type FeedbackStatus = 'new' | 'done';
export const FEEDBACK_TYPES: FeedbackType[] = ['problem', 'idea', 'other'];
export const FEEDBACK_MESSAGE_MIN = 5;
export const FEEDBACK_MESSAGE_MAX = 2000;

export interface IFeedback extends Document {
    userId: string;
    /** The sender's email when the report was sent. */
    email: string;
    type: FeedbackType;
    message: string;
    /** Whitelisted technical details (see modules/feedback/context.ts); absent when the user opted out. */
    context?: Record<string, string>;
    status: FeedbackStatus;
    doneAt?: Date;
    createdAt: Date;
    updatedAt: Date;
}

const feedbackSchema = new Schema<IFeedback>(
    {
        userId: { type: String, required: true, index: true },
        email: { type: String, required: true },
        type: { type: String, enum: FEEDBACK_TYPES, required: true },
        message: { type: String, required: true, maxlength: FEEDBACK_MESSAGE_MAX },
        context: { type: Schema.Types.Mixed },
        status: { type: String, enum: ['new', 'done'], default: 'new' },
        doneAt: { type: Date },
    },
    { timestamps: true },
);
feedbackSchema.index({ status: 1, createdAt: -1 });
feedbackSchema.index({ userId: 1, createdAt: -1 });

export const Feedback = mongoose.model<IFeedback>('Feedback', feedbackSchema);
```

- [ ] **Step 3: Type-check**

Run: `cd backend; npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 4: Commit** (only if the owner asked for commits)

```bash
git add backend/src/models.ts
git commit -m "feat(feedback): Feedback model and settings fields"
```

---

## Task 2: Technical-details whitelist

**Files:**
- Create: `backend/src/modules/feedback/context.ts`
- Test: `backend/test/feedback.test.ts` (new)

- [ ] **Step 1: Write the failing test**

Create `backend/test/feedback.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { cleanContext } from '../src/modules/feedback/context';

describe('cleanContext', () => {
    it('keeps only known keys, trims and caps each at 200 characters', () => {
        const out = cleanContext({ page: ' /plants ', userAgent: 'x'.repeat(300), secret: 'drop me', viewport: '' });
        expect(out).toEqual({ page: '/plants', userAgent: 'x'.repeat(200) });
    });

    it('returns null for nothing usable', () => {
        expect(cleanContext(null)).toBeNull();
        expect(cleanContext({ other: 'x' })).toBeNull();
        expect(cleanContext('text')).toBeNull();
    });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `cd backend; npx vitest run test/feedback.test.ts`
Expected: FAIL — cannot find module `../src/modules/feedback/context`.

- [ ] **Step 3: Implement**

Create `backend/src/modules/feedback/context.ts`:

```ts
/** The technical details a feedback report may carry. Anything else is dropped. */
export const CONTEXT_KEYS = ['appVersion', 'page', 'userAgent', 'viewport', 'language', 'failedAction'] as const;
export type ContextKey = typeof CONTEXT_KEYS[number];
export type FeedbackContext = Partial<Record<ContextKey, string>>;

const MAX_VALUE = 200;

/** Whitelisted, trimmed, capped copy of `raw`; null when nothing is left. */
export function cleanContext(raw: unknown): FeedbackContext | null {
    if (!raw || typeof raw !== 'object') return null;
    const out: FeedbackContext = {};
    for (const key of CONTEXT_KEYS) {
        const value = (raw as Record<string, unknown>)[key];
        if (typeof value === 'string' && value.trim()) out[key] = value.trim().slice(0, MAX_VALUE);
    }
    return Object.keys(out).length > 0 ? out : null;
}
```

- [ ] **Step 4: Run the test**

Run: `cd backend; npx vitest run test/feedback.test.ts`
Expected: PASS (2 tests).

- [ ] **Step 5: Commit** (only if asked)

```bash
git add backend/src/modules/feedback/context.ts backend/test/feedback.test.ts
git commit -m "feat(feedback): whitelist for technical details"
```

---

## Task 3: Owner email

**Files:**
- Modify: `backend/src/services/emailSender.ts` (append at the end)
- Test: `backend/test/feedback.test.ts`

- [ ] **Step 1: Write the failing test**

Append to `backend/test/feedback.test.ts` (add `feedbackEmailContent` to the imports at the top: `import { feedbackEmailContent } from '../src/services/emailSender';`):

```ts
describe('feedbackEmailContent', () => {
    const report = {
        id: 'abc123',
        type: 'problem' as const,
        email: 'grower@test.dk',
        message: 'Watering <b>failed</b>\nTwice',
        context: { page: '/plants/1', appVersion: '1.0.0' },
        createdAt: new Date('2026-12-04T10:00:00Z'),
    };

    it('builds subject, text and escaped HTML with a link to Admin', () => {
        process.env.FRONTEND_URL = 'https://www.growwatch.app';
        const c = feedbackEmailContent(report);
        expect(c.subject).toBe('[GrowWatch feedback] Problem from grower@test.dk');
        expect(c.text).toContain('Watering <b>failed</b>\nTwice');
        expect(c.text).toContain('page: /plants/1');
        expect(c.text).toContain('https://www.growwatch.app/admin#feedback');
        expect(c.html).toContain('Watering &lt;b&gt;failed&lt;/b&gt;');
        expect(c.html).not.toContain('<b>failed</b>');
    });

    it('says when no technical details were included', () => {
        expect(feedbackEmailContent({ ...report, context: null }).text).toContain('Technical details: not included');
    });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `cd backend; npx vitest run test/feedback.test.ts`
Expected: FAIL — `feedbackEmailContent` is not exported.

- [ ] **Step 3: Implement**

Append to `backend/src/services/emailSender.ts`:

```ts
// ─── Owner email per feedback report (English only, owner-facing) ──────────
export interface FeedbackEmailReport {
    id: string;
    type: 'problem' | 'idea' | 'other';
    email: string;
    message: string;
    context: Record<string, string> | null;
    createdAt: Date;
}

const FEEDBACK_TYPE_LABEL = { problem: 'Problem', idea: 'Idea', other: 'Other' } as const;

function escapeHtml(s: string): string {
    return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

export function feedbackEmailContent(r: FeedbackEmailReport): { subject: string; text: string; html: string } {
    const label = FEEDBACK_TYPE_LABEL[r.type];
    const adminUrl = `${process.env.FRONTEND_URL || 'http://localhost:4200'}/admin#feedback`;
    const details = r.context ? Object.entries(r.context).map(([k, v]) => `${k}: ${v}`) : [];
    const subject = `[GrowWatch feedback] ${label} from ${r.email}`;
    const text = [
        `${label} from ${r.email}`,
        `Sent: ${r.createdAt.toISOString()}`,
        '',
        r.message,
        '',
        details.length ? `Technical details:\n${details.join('\n')}` : 'Technical details: not included',
        '',
        `Open in Admin: ${adminUrl}`,
    ].join('\n');
    const html = `<div style="font-family:sans-serif;font-size:15px;line-height:1.5;color:#1f2937;">
  <p style="margin:0 0 8px;"><strong>${label}</strong> from <a href="mailto:${escapeHtml(r.email)}">${escapeHtml(r.email)}</a></p>
  <p style="margin:0 0 16px;color:#6b7280;font-size:13px;">Sent ${r.createdAt.toISOString()}</p>
  <p style="margin:0 0 16px;white-space:pre-wrap;">${escapeHtml(r.message)}</p>
  <p style="margin:0 0 16px;color:#374151;font-size:13px;white-space:pre-wrap;">${details.length ? escapeHtml(details.join('\n')) : 'Technical details: not included'}</p>
  <p style="margin:0;"><a href="${escapeHtml(adminUrl)}">Open in Admin</a></p>
</div>`;
    return { subject, text, html };
}

/**
 * Emails the owner (FEEDBACK_EMAIL) about a new report. 'off' when FEEDBACK_EMAIL
 * is unset, 'stub' without RESEND_API_KEY (logged only); throws on a provider error.
 */
export async function sendFeedbackEmail(r: FeedbackEmailReport): Promise<'sent' | 'stub' | 'off'> {
    const to = (process.env.FEEDBACK_EMAIL ?? '').trim();
    if (!to) return 'off';
    const c = feedbackEmailContent(r);
    const client = getClient();
    if (!client) {
        console.log(`────────── [STUB EMAIL] Feedback ──────────\nTo: ${to}\nSubject: ${c.subject}\n${c.text}\n─────────────────────────────────────────────────`);
        return 'stub';
    }
    const { error } = await client.emails.send({ from: FROM, to, replyTo: r.email, subject: c.subject, html: c.html, text: c.text });
    if (error) {
        console.error('Resend feedback send failed:', error);
        throw new Error('Failed to send feedback email');
    }
    return 'sent';
}
```

- [ ] **Step 4: Run the test**

Run: `cd backend; npx vitest run test/feedback.test.ts`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit** (only if asked)

```bash
git add backend/src/services/emailSender.ts backend/test/feedback.test.ts
git commit -m "feat(feedback): owner email for each report"
```

---

## Task 4: GraphQL module — sending, strip, ask card

**Files:**
- Create: `backend/src/modules/feedback/typeDefs.ts`, `backend/src/modules/feedback/resolvers.ts`
- Modify: `backend/src/graphql/schema.ts`
- Test: `backend/test/feedback.test.ts`

- [ ] **Step 1: Write the failing tests**

At the very top of `backend/test/feedback.test.ts` (before other imports) add the email mock, and extend the imports:

```ts
import { vi } from 'vitest';
vi.mock('../src/services/emailSender', async (orig) => ({
    ...(await orig<typeof import('../src/services/emailSender')>()),
    sendFeedbackEmail: vi.fn(async () => 'sent' as const),
}));
```

```ts
import { beforeEach } from 'vitest';
import mongoose from 'mongoose';
import { createUser, exec, firstError } from './helpers';
import { Feedback, PlantAction, User, UserSettings } from '../src/models';
import { sendFeedbackEmail } from '../src/services/emailSender';
const sendMock = vi.mocked(sendFeedbackEmail);
```

Then append:

```ts
const SEND = `mutation($type: String!, $message: String!, $context: FeedbackContextInput) {
  sendFeedback(type: $type, message: $message, context: $context) }`;

describe('sendFeedback', () => {
    beforeEach(() => { sendMock.mockClear(); sendMock.mockImplementation(async () => 'sent'); });

    it('saves a trimmed report with whitelisted context and emails the owner', async () => {
        const u = await createUser('a@test.dk');
        const res = await exec(SEND, { type: 'problem', message: '  Water button does nothing  ', context: { page: '/plants', failedAction: 'logCare' } }, u);
        expect(res.errors).toBeUndefined();
        expect(res.data.sendFeedback).toBe(true);
        const doc = (await Feedback.findOne({ userId: u.userId }).lean())!;
        expect(doc.message).toBe('Water button does nothing');
        expect(doc.email).toBe('a@test.dk');
        expect(doc.status).toBe('new');
        expect(doc.context).toEqual({ page: '/plants', failedAction: 'logCare' });
        expect(sendMock).toHaveBeenCalledWith(expect.objectContaining({ type: 'problem', email: 'a@test.dk', message: 'Water button does nothing' }));
    });

    it('stores no context when none is sent', async () => {
        const u = await createUser('a@test.dk');
        await exec(SEND, { type: 'idea', message: 'Dark mode please' }, u);
        expect((await Feedback.findOne({ userId: u.userId }).lean())!.context).toBeUndefined();
    });

    it('rejects signed-out, too short, too long and unknown type', async () => {
        const u = await createUser('a@test.dk');
        expect(firstError(await exec(SEND, { type: 'problem', message: 'Hello there' }, null))).toBe('Unauthorized');
        expect(firstError(await exec(SEND, { type: 'problem', message: '  abc  ' }, u))).toBe('feedback.tooShort');
        expect(firstError(await exec(SEND, { type: 'problem', message: 'x'.repeat(2001) }, u))).toBe('feedback.tooLong');
        expect(firstError(await exec(SEND, { type: 'bug', message: 'Hello there' }, u))).toBe('feedback.invalidType');
        expect(await Feedback.countDocuments()).toBe(0);
    });

    it('refuses the 6th report within an hour; older reports do not count', async () => {
        const u = await createUser('a@test.dk');
        for (let i = 0; i < 5; i++) expect((await exec(SEND, { type: 'other', message: `Report ${i}` }, u)).errors).toBeUndefined();
        expect(firstError(await exec(SEND, { type: 'other', message: 'One more' }, u))).toBe('feedback.rateLimited');
        // Age the five reports past the hour (native driver: Mongoose treats createdAt as immutable).
        await Feedback.collection.updateMany({}, { $set: { createdAt: new Date(Date.now() - 61 * 60_000) } });
        expect((await exec(SEND, { type: 'other', message: 'Later report' }, u)).errors).toBeUndefined();
    });

    it('keeps the report and returns true when the email fails', async () => {
        sendMock.mockImplementation(async () => { throw new Error('resend down'); });
        const u = await createUser('a@test.dk');
        const res = await exec(SEND, { type: 'problem', message: 'Still saved?' }, u);
        expect(res.data.sendFeedback).toBe(true);
        expect(await Feedback.countDocuments({ userId: u.userId })).toBe(1);
    });
});

describe('early-access strip and ask card', () => {
    it('hideFeedbackStrip hides the strip for 14 days and exposes the date in settings', async () => {
        const u = await createUser('a@test.dk');
        const res = await exec(`mutation { hideFeedbackStrip }`, {}, u);
        const until = new Date(res.data.hideFeedbackStrip).getTime();
        expect(Math.abs(until - (Date.now() + 14 * 86_400_000))).toBeLessThan(5000);
        const s = await exec(`query { myUserSettings { feedbackStripHiddenUntil feedbackAskedAt } }`, {}, u);
        expect(s.data.myUserSettings.feedbackStripHiddenUntil).toBe(res.data.hideFeedbackStrip);
        expect(s.data.myUserSettings.feedbackAskedAt).toBeNull();
    });

    it('markFeedbackAsked sets the date once', async () => {
        const u = await createUser('a@test.dk');
        await exec(`mutation { markFeedbackAsked }`, {}, u);
        const first = (await UserSettings.findOne({ userId: u.userId }).lean())!.feedbackAskedAt!;
        await new Promise(r => setTimeout(r, 10));
        await exec(`mutation { markFeedbackAsked }`, {}, u);
        expect((await UserSettings.findOne({ userId: u.userId }).lean())!.feedbackAskedAt!.getTime()).toBe(first.getTime());
    });

    it('feedbackAskDue: 7 days old, at least one care action, not asked yet', async () => {
        const u = await createUser('a@test.dk');
        const due = async () => (await exec(`query { feedbackAskDue }`, {}, u)).data.feedbackAskDue;
        const age = (days: number) => User.collection.updateOne(
            { _id: new mongoose.Types.ObjectId(u.userId) }, { $set: { createdAt: new Date(Date.now() - days * 86_400_000) } });

        await age(8);
        expect(await due()).toBe(false); // no care action yet
        await PlantAction.create({ userId: u.userId, plantId: 'p1', type: 'water' });
        expect(await due()).toBe(true);
        await age(6);
        expect(await due()).toBe(false); // too new
        await age(8);
        await exec(`mutation { markFeedbackAsked }`, {}, u);
        expect(await due()).toBe(false); // already answered
    });
});
```

> If `PlantAction.create` fails validation, open `backend/src/models.ts` (`plantActionSchema`, ~line 170) and add the other required fields with simple values.

- [ ] **Step 2: Run to see them fail**

Run: `cd backend; npx vitest run test/feedback.test.ts`
Expected: FAIL — `Unknown type "FeedbackContextInput"` / `Cannot query field "feedbackAskDue"`.

- [ ] **Step 3: Write the type definitions**

Create `backend/src/modules/feedback/typeDefs.ts`:

```ts
import { gql } from 'graphql-tag';

export const typeDefs = gql`
  input FeedbackContextInput {
    appVersion: String
    page: String
    userAgent: String
    viewport: String
    language: String
    failedAction: String
  }

  type FeedbackContext {
    appVersion: String
    page: String
    userAgent: String
    viewport: String
    language: String
    failedAction: String
  }

  type Feedback {
    id: ID!
    email: String!
    "problem | idea | other"
    type: String!
    message: String!
    context: FeedbackContext
    "new | done"
    status: String!
    createdAt: String!
    doneAt: String
  }

  type Query {
    "True when Home should ask for feedback: account at least 7 days old, at least one care action, not asked before."
    feedbackAskDue: Boolean!
    "Superuser: reports, newest first. status new | done; omitted means all. limit defaults to 50 (max 100)."
    feedback(status: String, offset: Int, limit: Int): [Feedback!]!
    "Superuser: number of reports with status new."
    feedbackNewCount: Int!
  }

  type Mutation {
    "Fails with feedback.invalidType, feedback.tooShort, feedback.tooLong or feedback.rateLimited (5 per hour)."
    sendFeedback(type: String!, message: String!, context: FeedbackContextInput): Boolean!
    "Hides the early-access strip for 14 days; returns the hidden-until ISO date."
    hideFeedbackStrip: String!
    "Records that the Home feedback card was answered (first time only)."
    markFeedbackAsked: Boolean!
    "Superuser: mark a report done or new."
    setFeedbackStatus(id: ID!, status: String!): Feedback!
  }
`;
```

- [ ] **Step 4: Write the resolvers**

Create `backend/src/modules/feedback/resolvers.ts`:

```ts
import mongoose from 'mongoose';
import { Feedback, FEEDBACK_MESSAGE_MAX, FEEDBACK_MESSAGE_MIN, FEEDBACK_TYPES, FeedbackType, PlantAction, User, UserSettings } from '../../models';
import { Ctx, requireSuperuser, requireUser } from '../../graphql/context';
import { toIso } from '../../graphql/dates';
import { sendFeedbackEmail } from '../../services/emailSender';
import { reportError } from '../../monitoring';
import { cleanContext } from './context';

const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;
/** Reports one user may send per rolling hour. */
const RATE_LIMIT = 5;
const STRIP_HIDE_MS = 14 * DAY_MS;
const ASK_AFTER_MS = 7 * DAY_MS;
const PAGE_DEFAULT = 50;
const PAGE_MAX = 100;

function mapFeedback(doc: any) {
    return {
        id: String(doc._id),
        email: doc.email,
        type: doc.type,
        message: doc.message,
        context: doc.context ?? null,
        status: doc.status,
        createdAt: toIso(doc.createdAt),
        doneAt: doc.doneAt ? toIso(doc.doneAt) : null,
    };
}

export const resolvers = {
    Query: {
        feedbackAskDue: async (_: any, __: any, ctx: Ctx) => {
            const user = requireUser(ctx);
            const [account, settings, acted] = await Promise.all([
                User.findById(user.userId).select('createdAt').lean(),
                UserSettings.findOne({ userId: user.userId }).select('feedbackAskedAt').lean(),
                PlantAction.exists({ userId: user.userId }),
            ]);
            if (!account || settings?.feedbackAskedAt || !acted) return false;
            return Date.now() - new Date((account as any).createdAt).getTime() >= ASK_AFTER_MS;
        },

        feedback: async (_: any, args: { status?: string | null; offset?: number | null; limit?: number | null }, ctx: Ctx) => {
            requireSuperuser(ctx);
            const filter = args.status === 'new' || args.status === 'done' ? { status: args.status } : {};
            const offset = Math.max(0, args.offset ?? 0);
            const limit = Math.min(PAGE_MAX, Math.max(1, args.limit ?? PAGE_DEFAULT));
            const docs = await Feedback.find(filter).sort({ createdAt: -1 }).skip(offset).limit(limit).lean();
            return docs.map(mapFeedback);
        },

        feedbackNewCount: async (_: any, __: any, ctx: Ctx) => {
            requireSuperuser(ctx);
            return Feedback.countDocuments({ status: 'new' });
        },
    },

    Mutation: {
        sendFeedback: async (_: any, args: { type: string; message: string; context?: unknown }, ctx: Ctx) => {
            const user = requireUser(ctx);
            if (!FEEDBACK_TYPES.includes(args.type as FeedbackType)) throw new Error('feedback.invalidType');
            const message = (args.message ?? '').trim();
            if (message.length < FEEDBACK_MESSAGE_MIN) throw new Error('feedback.tooShort');
            if (message.length > FEEDBACK_MESSAGE_MAX) throw new Error('feedback.tooLong');

            const recent = await Feedback.countDocuments({ userId: user.userId, createdAt: { $gt: new Date(Date.now() - HOUR_MS) } });
            if (recent >= RATE_LIMIT) throw new Error('feedback.rateLimited');

            const account = await User.findById(user.userId).select('email').lean();
            const email = account?.email ?? user.email;
            const context = cleanContext(args.context);
            const doc = await Feedback.create({
                userId: user.userId, email, type: args.type, message, status: 'new',
                ...(context ? { context } : {}),
            });

            // The report is saved; an email problem must never fail the request.
            try {
                await sendFeedbackEmail({ id: String(doc._id), type: doc.type, email, message, context, createdAt: doc.createdAt });
            } catch (err) {
                console.error('Feedback email failed:', err);
                reportError(err, { feedbackId: String(doc._id) });
            }
            return true;
        },

        hideFeedbackStrip: async (_: any, __: any, ctx: Ctx) => {
            const user = requireUser(ctx);
            const until = new Date(Date.now() + STRIP_HIDE_MS);
            await UserSettings.updateOne(
                { userId: user.userId },
                { $set: { feedbackStripHiddenUntil: until }, $setOnInsert: { userId: user.userId } },
                { upsert: true },
            );
            return until.toISOString();
        },

        markFeedbackAsked: async (_: any, __: any, ctx: Ctx) => {
            const user = requireUser(ctx);
            const settings = await UserSettings.findOne({ userId: user.userId }).select('feedbackAskedAt').lean();
            if (!settings?.feedbackAskedAt) {
                await UserSettings.updateOne(
                    { userId: user.userId },
                    { $set: { feedbackAskedAt: new Date() }, $setOnInsert: { userId: user.userId } },
                    { upsert: true },
                );
            }
            return true;
        },

        setFeedbackStatus: async (_: any, args: { id: string; status: string }, ctx: Ctx) => {
            requireSuperuser(ctx);
            if (args.status !== 'new' && args.status !== 'done') throw new Error('feedback.invalidStatus');
            if (!mongoose.isValidObjectId(args.id)) throw new Error('feedback.notFound');
            const update = args.status === 'done'
                ? { $set: { status: 'done', doneAt: new Date() } }
                : { $set: { status: 'new' }, $unset: { doneAt: '' } };
            const doc = await Feedback.findByIdAndUpdate(args.id, update, { new: true }).lean();
            if (!doc) throw new Error('feedback.notFound');
            return mapFeedback(doc);
        },
    },
};
```

- [ ] **Step 5: Register the module**

In `backend/src/graphql/schema.ts` add imports after the waitlist ones:

```ts
import * as feedback from '../modules/feedback/typeDefs';
import * as feedbackR from '../modules/feedback/resolvers';
```

and append `feedback.typeDefs` to the `typeDefs` array and `feedbackR.resolvers` to the `resolvers` array.

- [ ] **Step 6: Expose the two dates in settings**

In `backend/src/modules/settings/typeDefs.ts`, inside `type UserSettings` after `reminderNudgeSnoozedUntil: String`:

```graphql
    "The early-access strip is hidden until this time (ISO). Null when shown."
    feedbackStripHiddenUntil: String
    "When the Home feedback card was answered (ISO). Null when not yet."
    feedbackAskedAt: String
```

In `backend/src/modules/settings/resolvers.ts`, inside `mapSettings` after `reminderNudgeSnoozedUntil: ...,`:

```ts
        feedbackStripHiddenUntil: settings?.feedbackStripHiddenUntil
            ? new Date(settings.feedbackStripHiddenUntil).toISOString()
            : null,
        feedbackAskedAt: settings?.feedbackAskedAt ? new Date(settings.feedbackAskedAt).toISOString() : null,
```

- [ ] **Step 7: Run the tests**

Run: `cd backend; npx vitest run test/feedback.test.ts`
Expected: PASS (all tests in the file).

- [ ] **Step 8: Commit** (only if asked)

```bash
git add backend/src/modules/feedback backend/src/graphql/schema.ts backend/src/modules/settings backend/test/feedback.test.ts
git commit -m "feat(feedback): sendFeedback, strip and ask-card API"
```

---

## Task 5: Admin queries, account deletion and export

**Files:**
- Modify: `backend/src/modules/account/resolvers.ts` (lines 1, 12–25, 34–57)
- Test: `backend/test/feedback.test.ts`

- [ ] **Step 1: Write the failing tests**

Append to `backend/test/feedback.test.ts` (add `import { hashPassword } from '../src/auth';` to the imports):

```ts
describe('admin feedback list', () => {
    const LIST = `query($s: String) { feedback(status: $s) { id type message status doneAt email } }`;

    it('is refused for normal users', async () => {
        const u = await createUser('a@test.dk');
        expect(firstError(await exec(LIST, {}, u))).toMatch(/Forbidden/);
        expect(firstError(await exec(`query { feedbackNewCount }`, {}, u))).toMatch(/Forbidden/);
        expect(firstError(await exec(`mutation { setFeedbackStatus(id: "000000000000000000000000", status: "done") { id } }`, {}, u))).toMatch(/Forbidden/);
    });

    it('filters by status, counts new, and toggles status with doneAt', async () => {
        const u = await createUser('a@test.dk');
        const admin = await createUser('boss@test.dk', 'superuser');
        await exec(SEND, { type: 'problem', message: 'First report' }, u);
        await exec(SEND, { type: 'idea', message: 'Second report' }, u);

        const all = (await exec(LIST, {}, admin)).data.feedback;
        expect(all.map((f: any) => f.message)).toEqual(['Second report', 'First report']);
        expect((await exec(`query { feedbackNewCount }`, {}, admin)).data.feedbackNewCount).toBe(2);

        const id = all[1].id;
        const done = await exec(`mutation($id: ID!) { setFeedbackStatus(id: $id, status: "done") { status doneAt } }`, { id }, admin);
        expect(done.data.setFeedbackStatus.status).toBe('done');
        expect(done.data.setFeedbackStatus.doneAt).toEqual(expect.any(String));
        expect((await exec(LIST, { s: 'new' }, admin)).data.feedback).toHaveLength(1);
        expect((await exec(LIST, { s: 'done' }, admin)).data.feedback[0].id).toBe(id);

        const back = await exec(`mutation($id: ID!) { setFeedbackStatus(id: $id, status: "new") { status doneAt } }`, { id }, admin);
        expect(back.data.setFeedbackStatus).toEqual({ status: 'new', doneAt: null });
        expect(firstError(await exec(`mutation { setFeedbackStatus(id: "nope", status: "done") { id } }`, {}, admin))).toBe('feedback.notFound');
    });
});

describe('feedback and the account', () => {
    it('is removed when the account is deleted', async () => {
        const u = await createUser('a@test.dk');
        await User.updateOne({ _id: u.userId }, { passwordHash: await hashPassword('secret-123') });
        await exec(SEND, { type: 'idea', message: 'Before I go' }, u);
        const res = await exec(`mutation { deleteMyAccount(password: "secret-123") }`, {}, u);
        expect(res.errors).toBeUndefined();
        expect(await Feedback.countDocuments({ userId: u.userId })).toBe(0);
    });

    it('is included in the data export', async () => {
        const u = await createUser('a@test.dk');
        await exec(SEND, { type: 'idea', message: 'Export me', context: { page: '/' } }, u);
        const data = JSON.parse((await exec(`query { exportMyData }`, {}, u)).data.exportMyData);
        expect(data.feedback).toHaveLength(1);
        expect(data.feedback[0]).toMatchObject({ type: 'idea', message: 'Export me', status: 'new', context: { page: '/' } });
        expect(data.feedback[0].userId).toBeUndefined();
    });
});
```

- [ ] **Step 2: Run to see the account tests fail**

Run: `cd backend; npx vitest run test/feedback.test.ts`
Expected: the admin tests PASS (Task 4 code); "removed when the account is deleted" and "included in the data export" FAIL.

- [ ] **Step 3: Implement**

In `backend/src/modules/account/resolvers.ts`:
- Add `Feedback` to the models import on line 1.
- In `cascadeDeleteUser`, after `WaitlistEntry.deleteMany({ userId }),` add `Feedback.deleteMany({ userId }),`.
- In `exportUserData`, add `feedback` to the destructured array and the query list, and to the returned object:

```ts
    const [user, settings, plants, plantActions, reminders, dailyBriefings, smartTips, waitlist, feedback] = await Promise.all([
        // ...existing eight queries unchanged...
        Feedback.find({ userId }).select('-__v -userId -email').sort({ createdAt: 1 }).lean(),
    ]);
    return {
        // ...existing fields unchanged...
        waitlist,
        feedback,
    };
```

- [ ] **Step 4: Run the whole backend suite**

Run: `cd backend; npm test`
Expected: all test files PASS (`schema-fields.test.ts` and `schema-removals.test.ts` included; if one of them lists every type or field, add the new ones there as the failure message says).

- [ ] **Step 5: Document the env var**

- `backend/.env.example`: add
  ```
  # Where each feedback report is emailed (owner). Unset = no email; reports still appear on Admin.
  FEEDBACK_EMAIL=
  ```
- `CLAUDE.md`, "Environment variables (backend)": add `- \`FEEDBACK_EMAIL\` - owner address that gets one email per feedback report; off when unset`. In the frontend paragraph mention: "`EARLY_ACCESS` (Vercel, build time; `false` turns the early-access strip, Home card and Welcome line off)".
- `docs/operations.md`: in the env-var list for production add `FEEDBACK_EMAIL` (production only; staging leaves it unset, like `RESEND_API_KEY`).

- [ ] **Step 6: Commit** (only if asked)

```bash
git add backend CLAUDE.md docs/operations.md
git commit -m "feat(feedback): admin list, account deletion and export"
```

---

## Task 6: Frontend plumbing — flag, error keys, settings signals, icon

**Files:**
- Modify: `frontend/src/environments/environment.ts`, `frontend/src/environments/environment.prod.ts`, `frontend/scripts/set-env.js`
- Modify: `frontend/src/app/core/utils/error-key.ts`
- Modify: `frontend/src/app/core/services/user-settings.service.ts`
- Modify: `frontend/src/app/shared/components/atoms/icon.component.ts`

- [ ] **Step 1: Early-access flag**

`environment.ts` — add after `appVersion: 'dev'` (add the comma):

```ts
  /** Early access: the feedback strip, Home card and Welcome line. Production reads EARLY_ACCESS (scripts/set-env.js). */
  earlyAccess: true
```

`environment.prod.ts` — add `,\n  earlyAccess: true` after `appVersion: '1.0.0'`.

`scripts/set-env.js` — after the `appVersion` line add:

```js
// Early access is on unless EARLY_ACCESS is "false" (Vercel env var).
const earlyAccess = (process.env.EARLY_ACCESS || 'true').trim().toLowerCase() !== 'false';
```

and in the template, after the `appVersion` line (add a comma to it):

```js
  earlyAccess: ${JSON.stringify(earlyAccess)}
```

- [ ] **Step 2: Accept `feedback.*` error keys**

In `frontend/src/app/core/utils/error-key.ts` change the regex to:

```ts
const BACKEND_KEY = /^(auth|account|plant|reminder|ai|feedback)\.[A-Za-z]+$/;
```

- [ ] **Step 3: Settings signals**

In `user-settings.service.ts`:
- After `reminderNudgeSnoozedUntil = signal<Date | null>(null);` add:
  ```ts
  /** The early-access strip is hidden until this time (✕ on the strip). */
  feedbackStripHiddenUntil = signal<Date | null>(null);
  ```
- In the signed-out reset branch add `this.feedbackStripHiddenUntil.set(null);`.
- In the `myUserSettings` result type add `feedbackStripHiddenUntil: string | null;`, in the query add `feedbackStripHiddenUntil` after `reminderNudgeSnoozedUntil`, and after setting `reminderNudgeSnoozedUntil` add:
  ```ts
        this.feedbackStripHiddenUntil.set(s.feedbackStripHiddenUntil ? new Date(s.feedbackStripHiddenUntil) : null);
  ```

- [ ] **Step 4: `message` icon**

In `icon.component.ts` add `| 'message'` to the Actions line of `IconName`, and next to `@case ('pencil')` add:

```html
        @case ('message') {
          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
        }
```

- [ ] **Step 5: Build check**

Run (PowerShell): `cd frontend; npx ng build --configuration development`
Expected: build succeeds.

- [ ] **Step 6: Commit** (only if asked)

```bash
git add frontend/src/environments frontend/scripts/set-env.js frontend/src/app/core frontend/src/app/shared/components/atoms/icon.component.ts
git commit -m "feat(feedback): early-access flag, error keys, settings signal, icon"
```

---

## Task 7: FeedbackService

**Files:**
- Create: `frontend/src/app/core/services/feedback.service.ts`
- Test: `frontend/src/app/core/services/feedback.service.spec.ts`

- [ ] **Step 1: Write the failing test**

Create `feedback.service.spec.ts`:

```ts
import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { Router } from '@angular/router';
import { TranslocoService } from '@jsverse/transloco';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FeedbackService } from './feedback.service';
import { GraphQLClientService } from './graphql-client.service';
import { AuthService } from './auth.service';
import { UserSettingsService } from './user-settings.service';

describe('FeedbackService', () => {
  const mutate = vi.fn();
  const query = vi.fn();
  const hiddenUntil = signal<Date | null>(null);
  let svc: FeedbackService;

  beforeEach(() => {
    mutate.mockReset(); query.mockReset(); hiddenUntil.set(null);
    TestBed.configureTestingModule({
      providers: [
        { provide: GraphQLClientService, useValue: { client: { mutate, query } } },
        { provide: Router, useValue: { url: '/plants/42?tab=log' } },
        { provide: TranslocoService, useValue: { getActiveLang: () => 'da' } },
        { provide: AuthService, useValue: { isAuthenticated: signal(true) } },
        { provide: UserSettingsService, useValue: { loaded: signal(true), feedbackStripHiddenUntil: hiddenUntil } },
      ],
    });
    svc = TestBed.inject(FeedbackService);
  });

  it('opens with an optional failed action and closes', () => {
    svc.open('logCare · network');
    expect(svc.isOpen()).toBe(true);
    expect(svc.failedAction()).toBe('logCare · network');
    svc.close();
    expect(svc.isOpen()).toBe(false);
    svc.open();
    expect(svc.failedAction()).toBeNull();
  });

  it('builds technical details without the query string', () => {
    svc.open('saveSettings');
    const d = svc.technicalDetails();
    expect(d.page).toBe('/plants/42');
    expect(d.language).toBe('da');
    expect(d.failedAction).toBe('saveSettings');
    expect(d.viewport).toMatch(/^\d+×\d+$/);
    expect(d.appVersion).toBeTruthy();
  });

  it('sends the context only when details are included', async () => {
    mutate.mockResolvedValue({ data: { sendFeedback: true } });
    await svc.send('idea', '  More crops  ', true);
    expect(mutate.mock.calls[0][0].variables).toMatchObject({ type: 'idea', message: 'More crops', context: { page: '/plants/42' } });
    await svc.send('problem', 'Broken thing', false);
    expect(mutate.mock.calls[1][0].variables.context).toBeNull();
  });

  it('shows the strip unless hidden into the future', () => {
    expect(svc.stripVisible()).toBe(true);
    hiddenUntil.set(new Date(Date.now() + 86_400_000));
    expect(svc.stripVisible()).toBe(false);
    hiddenUntil.set(new Date(Date.now() - 1000));
    expect(svc.stripVisible()).toBe(true);
  });

  it('hideStrip hides at once and stores the server date', async () => {
    mutate.mockResolvedValue({ data: { hideFeedbackStrip: '2027-01-01T00:00:00.000Z' } });
    await svc.hideStrip();
    expect(hiddenUntil()?.toISOString()).toBe('2027-01-01T00:00:00.000Z');
  });

  it('markAsked hides the Home card', async () => {
    query.mockResolvedValue({ data: { feedbackAskDue: true } });
    await svc.loadAskDue();
    expect(svc.askDue()).toBe(true);
    mutate.mockResolvedValue({ data: { markFeedbackAsked: true } });
    await svc.markAsked();
    expect(svc.askDue()).toBe(false);
  });
});
```

- [ ] **Step 2: Run to see it fail**

Run (PowerShell): `cd frontend; npm test -- --include src/app/core/services/feedback.service.spec.ts`
Expected: FAIL — cannot resolve `./feedback.service`.

- [ ] **Step 3: Implement**

Create `feedback.service.ts`:

```ts
import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { ApolloClient, gql } from '@apollo/client/core';
import { TranslocoService } from '@jsverse/transloco';
import { environment } from '../../../environments/environment';
import { GraphQLClientService } from './graphql-client.service';
import { AuthService } from './auth.service';
import { UserSettingsService } from './user-settings.service';

export type FeedbackType = 'problem' | 'idea' | 'other';

/** Technical details sent with a report (the server keeps only these keys). */
export interface FeedbackContext {
  appVersion?: string;
  page?: string;
  userAgent?: string;
  viewport?: string;
  language?: string;
  failedAction?: string;
}

/**
 * Early-access feedback: owns the dialog's open state (the shell hosts one
 * dialog; every entry point calls open()), sends reports, and remembers the
 * strip and Home-card answers.
 */
@Injectable({ providedIn: 'root' })
export class FeedbackService {
  private router = inject(Router);
  private transloco = inject(TranslocoService);
  private auth = inject(AuthService);
  private settings = inject(UserSettingsService);
  private apollo: ApolloClient = inject(GraphQLClientService).client;

  /** Build-time switch (EARLY_ACCESS on Vercel). */
  readonly earlyAccess = environment.earlyAccess;

  readonly isOpen = signal(false);
  /** Set when opened from a toast's Report button. */
  readonly failedAction = signal<string | null>(null);
  /** The Home "GrowWatch is new" card is due (server rule). */
  readonly askDue = signal(false);
  /** Superusers: reports with status new (Admin badge). */
  readonly newCount = signal(0);

  readonly stripVisible = computed(() => {
    if (!this.earlyAccess || !this.auth.isAuthenticated() || !this.settings.loaded()) return false;
    const until = this.settings.feedbackStripHiddenUntil();
    return !until || until.getTime() <= Date.now();
  });

  open(failedAction?: string) {
    this.failedAction.set(failedAction ?? null);
    this.isOpen.set(true);
  }

  close() { this.isOpen.set(false); }

  technicalDetails(): FeedbackContext {
    const details: FeedbackContext = {
      appVersion: environment.appVersion,
      page: this.router.url.split(/[?#]/)[0],
      userAgent: navigator.userAgent,
      viewport: `${window.innerWidth}×${window.innerHeight}`,
      language: this.transloco.getActiveLang(),
    };
    const failed = this.failedAction();
    if (failed) details.failedAction = failed;
    return details;
  }

  /** Throws on failure; the error message is a translation key when the server sent one. */
  async send(type: FeedbackType, message: string, includeDetails: boolean): Promise<void> {
    await this.apollo.mutate({
      mutation: gql`mutation SendFeedback($type: String!, $message: String!, $context: FeedbackContextInput) {
        sendFeedback(type: $type, message: $message, context: $context)
      }`,
      variables: { type, message: message.trim(), context: includeDetails ? this.technicalDetails() : null },
    });
  }

  /** ✕ on the strip: hidden at once on this device, for 14 days everywhere once the server answers. */
  async hideStrip(): Promise<void> {
    this.settings.feedbackStripHiddenUntil.set(new Date(Date.now() + 14 * 86_400_000));
    try {
      const res = await this.apollo.mutate<{ hideFeedbackStrip: string }>({ mutation: gql`mutation HideFeedbackStrip { hideFeedbackStrip }` });
      const until = res.data?.hideFeedbackStrip;
      if (until) this.settings.feedbackStripHiddenUntil.set(new Date(until));
    } catch (err) {
      console.error('Failed to hide the early-access strip:', err); // stays hidden for this session
    }
  }

  async loadAskDue(): Promise<void> {
    try {
      const res = await this.apollo.query<{ feedbackAskDue: boolean }>({ query: gql`query FeedbackAskDue { feedbackAskDue }`, fetchPolicy: 'network-only' });
      this.askDue.set(!!res.data?.feedbackAskDue);
    } catch (err) {
      console.error('Failed to check the feedback card:', err);
    }
  }

  async markAsked(): Promise<void> {
    this.askDue.set(false);
    try {
      await this.apollo.mutate({ mutation: gql`mutation MarkFeedbackAsked { markFeedbackAsked }` });
    } catch (err) {
      console.error('Failed to save the feedback card answer:', err);
    }
  }

  async refreshNewCount(): Promise<void> {
    try {
      const res = await this.apollo.query<{ feedbackNewCount: number }>({ query: gql`query FeedbackNewCount { feedbackNewCount }`, fetchPolicy: 'network-only' });
      this.newCount.set(res.data?.feedbackNewCount ?? 0);
    } catch (err) {
      console.error('Failed to count new feedback:', err);
    }
  }
}
```

- [ ] **Step 4: Run the test**

Run (PowerShell): `cd frontend; npm test -- --include src/app/core/services/feedback.service.spec.ts`
Expected: PASS (6 tests).

- [ ] **Step 5: Commit** (only if asked)

```bash
git add frontend/src/app/core/services/feedback.service.ts frontend/src/app/core/services/feedback.service.spec.ts
git commit -m "feat(feedback): FeedbackService"
```

---

## Task 8: Translations

**Files:**
- Modify: `frontend/public/i18n/en.json`, `frontend/public/i18n/da.json`, `frontend/scripts/find-unused-i18n.mjs`

All later tasks use these keys. Add them now; the unused-key check is run at the end (Task 17), when every key is referenced.

- [ ] **Step 1: Add a top-level `feedback` block to `en.json`**

```json
  "feedback": {
    "strip": {
      "label": "Early access",
      "text": "Found a problem or have an idea?",
      "send": "Send feedback",
      "hide": "Hide for 14 days"
    },
    "railLabel": "Send feedback (early access)",
    "title": "Send feedback",
    "typeLegend": "What is it about?",
    "type": { "problem": "Problem", "idea": "Idea", "other": "Other" },
    "message": "What happened?",
    "messageHint": "What did you do, and what did you expect?",
    "counter": "{{ n }} / 2000",
    "includeDetails": "Include technical details",
    "whatsIncluded": "What's included",
    "detail": {
      "appVersion": "App version",
      "page": "Page",
      "userAgent": "Browser",
      "viewport": "Screen size",
      "language": "Language",
      "failedAction": "What failed"
    },
    "send": "Send",
    "sending": "Sending…",
    "thanks": "Thanks! We read every message.",
    "failed": "Couldn't send. Please try again.",
    "tooShort": "Please write at least 5 characters.",
    "tooLong": "Please keep it under 2000 characters.",
    "rateLimited": "You've sent several reports in a short time. Please try again in a little while.",
    "invalidType": "Choose Problem, Idea or Other.",
    "report": "Report",
    "ask": {
      "title": "GrowWatch is new.",
      "body": "Is anything not working, or missing?",
      "tellUs": "Tell us",
      "allGood": "All good"
    },
    "settingsRow": "Send feedback",
    "settingsRowSub": "Report a problem or suggest an idea"
  },
```

- [ ] **Step 2: Add the same block to `da.json`**

```json
  "feedback": {
    "strip": {
      "label": "Tidlig adgang",
      "text": "Har du fundet en fejl eller en idé?",
      "send": "Send feedback",
      "hide": "Skjul i 14 dage"
    },
    "railLabel": "Send feedback (tidlig adgang)",
    "title": "Send feedback",
    "typeLegend": "Hvad drejer det sig om?",
    "type": { "problem": "Fejl", "idea": "Idé", "other": "Andet" },
    "message": "Hvad skete der?",
    "messageHint": "Hvad gjorde du, og hvad forventede du?",
    "counter": "{{ n }} / 2000",
    "includeDetails": "Send tekniske oplysninger med",
    "whatsIncluded": "Hvad sendes med",
    "detail": {
      "appVersion": "App-version",
      "page": "Side",
      "userAgent": "Browser",
      "viewport": "Skærmstørrelse",
      "language": "Sprog",
      "failedAction": "Hvad fejlede"
    },
    "send": "Send",
    "sending": "Sender…",
    "thanks": "Tak! Vi læser hver eneste besked.",
    "failed": "Kunne ikke sende. Prøv igen.",
    "tooShort": "Skriv mindst 5 tegn.",
    "tooLong": "Hold dig under 2000 tegn.",
    "rateLimited": "Du har sendt flere beskeder på kort tid. Prøv igen om lidt.",
    "invalidType": "Vælg Fejl, Idé eller Andet.",
    "report": "Rapportér",
    "ask": {
      "title": "GrowWatch er ny.",
      "body": "Er der noget, der ikke virker, eller som mangler?",
      "tellUs": "Fortæl os det",
      "allGood": "Alt er fint"
    },
    "settingsRow": "Send feedback",
    "settingsRowSub": "Meld en fejl eller foreslå en idé"
  },
```

- [ ] **Step 3: Welcome line and Admin keys**

`en.json`:
- In `"welcome"` add `"earlyAccess": "GrowWatch is brand new. If something's broken or confusing, tap Send feedback."`
- In `"admin"` add:
  ```json
    "feedback": {
      "title": "Feedback",
      "filter": { "new": "New", "done": "Done", "all": "All" },
      "empty": "No reports here.",
      "markDone": "Mark done",
      "markNew": "Mark new",
      "loadMore": "Load more",
      "details": "Technical details",
      "noDetails": "No technical details",
      "newBadge": "{{ n }} new feedback reports"
    },
  ```

`da.json`:
- `"welcome"`: `"earlyAccess": "GrowWatch er helt ny. Hvis noget ikke virker eller er forvirrende, så tryk på Send feedback."`
- `"admin"`:
  ```json
    "feedback": {
      "title": "Feedback",
      "filter": { "new": "Nye", "done": "Færdige", "all": "Alle" },
      "empty": "Ingen beskeder her.",
      "markDone": "Markér som færdig",
      "markNew": "Markér som ny",
      "loadMore": "Vis flere",
      "details": "Tekniske oplysninger",
      "noDetails": "Ingen tekniske oplysninger",
      "newBadge": "{{ n }} nye feedback-beskeder"
    },
  ```

- [ ] **Step 4: Privacy policy paragraph**

In both files, `privacy.body` lists data under "1. Data we collect" with `•` lines. After the `• Waitlist (if you join): …` line, insert a new line (keep the `\n` separators of the surrounding text):

en: `• Feedback (if you send it): the type (problem, idea or other), your message, your email address, and, unless you untick it, technical details: app version, the page you were on, browser, screen size, language and, when you report an error, which action failed. Used only to fix problems and improve GrowWatch; kept until you delete your account, included in your data export.`

da: `• Feedback (hvis du sender den): typen (fejl, idé eller andet), din besked, din e-mailadresse og, medmindre du fravælger det, tekniske oplysninger: app-version, siden du var på, browser, skærmstørrelse, sprog og, når du rapporterer en fejl, hvilken handling der fejlede. Bruges kun til at rette fejl og forbedre GrowWatch; gemmes, indtil du sletter din konto, og er med i din dataeksport.`

Set `privacy.lastUpdated` to the release date in both files (en `"4 December 2026"`, da `"4. december 2026"`; adjust if it ships later).

- [ ] **Step 5: Dynamic prefixes**

In `frontend/scripts/find-unused-i18n.mjs`, add to `DYNAMIC_PREFIXES`:

```js
  'feedback.type.', 'feedback.detail.', 'admin.feedback.filter.',
```

- [ ] **Step 6: Key parity check**

Run: `cd frontend; node scripts/find-unused-i18n.mjs`
Expected: 0 only-in-en / 0 only-in-da. (Unused keys are expected until Task 16; ignore that number now.)

- [ ] **Step 7: Commit** (only if asked)

```bash
git add frontend/public/i18n frontend/scripts/find-unused-i18n.mjs
git commit -m "feat(feedback): en/da texts and privacy paragraph"
```

---

## Task 9: Feedback dialog

**Files:**
- Create: `frontend/src/app/shared/components/feedback/feedback-dialog.component.ts`
- Test: `frontend/src/app/shared/components/feedback/feedback-dialog.component.spec.ts`

- [ ] **Step 1: Write the failing test**

```ts
import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FeedbackDialogComponent } from './feedback-dialog.component';
import { FeedbackService } from '../../../core/services/feedback.service';
import { ToastService } from '../../../core/services/toast.service';

const en = {
  common: { cancel: 'Cancel', close: 'Close', dismiss: 'Dismiss' },
  feedback: {
    title: 'Send feedback', typeLegend: 'About', type: { problem: 'Problem', idea: 'Idea', other: 'Other' },
    message: 'What happened?', messageHint: 'Hint', counter: '{{ n }} / 2000', includeDetails: 'Include technical details',
    whatsIncluded: "What's included", detail: { appVersion: 'App version', page: 'Page', userAgent: 'Browser', viewport: 'Screen size', language: 'Language', failedAction: 'What failed' },
    send: 'Send', sending: 'Sending…', thanks: 'Thanks!', failed: 'Failed', rateLimited: 'Too many',
  },
};

describe('FeedbackDialogComponent', () => {
  const isOpen = signal(false);
  const send = vi.fn();
  const close = vi.fn(() => isOpen.set(false));
  const success = vi.fn();

  const render = () => {
    const f = TestBed.createComponent(FeedbackDialogComponent);
    f.detectChanges();
    return f;
  };
  const typeIn = (el: HTMLElement, text: string) => {
    const ta = el.querySelector('textarea') as HTMLTextAreaElement;
    ta.value = text;
    ta.dispatchEvent(new Event('input'));
  };

  beforeEach(async () => {
    isOpen.set(true); send.mockReset(); close.mockClear(); success.mockClear();
    await TestBed.configureTestingModule({
      imports: [FeedbackDialogComponent, TranslocoTestingModule.forRoot({
        langs: { en }, translocoConfig: { availableLangs: ['en'], defaultLang: 'en' }, preloadLangs: true,
      })],
      providers: [
        { provide: FeedbackService, useValue: {
          isOpen, close, send, failedAction: signal('logCare · offline'),
          technicalDetails: () => ({ page: '/plants', failedAction: 'logCare · offline' }),
        } },
        { provide: ToastService, useValue: { success, toasts: signal([]), dismiss: vi.fn() } },
      ],
    }).compileComponents();
  });

  it('keeps Send disabled under 5 characters, then sends type, text and the details choice', async () => {
    const f = render();
    const el = f.nativeElement as HTMLElement;
    const sendBtn = () => el.querySelector('[data-testid=feedback-send]') as HTMLButtonElement;
    typeIn(el, 'abc'); f.detectChanges(); await f.whenStable(); f.detectChanges();
    expect(sendBtn().disabled).toBe(true);

    (el.querySelector('input[value=idea]') as HTMLInputElement).click();
    typeIn(el, '  Add beans  '); f.detectChanges(); await f.whenStable(); f.detectChanges();
    (el.querySelector('input[type=checkbox]') as HTMLInputElement).click();
    f.detectChanges();
    send.mockResolvedValue(undefined);
    sendBtn().click();
    await f.whenStable();
    expect(send).toHaveBeenCalledWith('idea', '  Add beans  ', false);
    expect(close).toHaveBeenCalled();
    expect(success).toHaveBeenCalledWith('feedback.thanks');
  });

  it('lists the technical details, including the failed action', () => {
    const el = render().nativeElement as HTMLElement;
    expect(el.textContent).toContain('/plants');
    expect(el.textContent).toContain('logCare · offline');
  });

  it('stays open with the text and shows the server message on failure', async () => {
    const f = render();
    const el = f.nativeElement as HTMLElement;
    typeIn(el, 'Something broke'); f.detectChanges(); await f.whenStable(); f.detectChanges();
    send.mockRejectedValue(new Error('feedback.rateLimited'));
    (el.querySelector('[data-testid=feedback-send]') as HTMLButtonElement).click();
    await f.whenStable(); f.detectChanges();
    expect(close).not.toHaveBeenCalled();
    expect(el.querySelector('[role=alert]')!.textContent).toContain('Too many');
    expect((el.querySelector('textarea') as HTMLTextAreaElement).value).toBe('Something broke');
  });
});
```

- [ ] **Step 2: Run to see it fail**

Run (PowerShell): `cd frontend; npm test -- --include src/app/shared/components/feedback/feedback-dialog.component.spec.ts`
Expected: FAIL — cannot resolve `./feedback-dialog.component`.

- [ ] **Step 3: Implement**

```ts
import { Component, effect, inject, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslocoDirective } from '@jsverse/transloco';
import { FeedbackService, FeedbackType } from '../../../core/services/feedback.service';
import { ToastService } from '../../../core/services/toast.service';
import { errorKey } from '../../../core/utils/error-key';
import { DialogComponent } from '../dialog/dialog.component';
import { FieldComponent } from '../field/field.component';
import { InputDirective, CheckboxDirective } from '../field/input.directive';

const MIN = 5;
const MAX = 2000;
const COUNTER_FROM = 1800;

/** The feedback form. The shell hosts one; FeedbackService.open() shows it from anywhere. */
@Component({
  selector: 'app-feedback-dialog',
  imports: [FormsModule, TranslocoDirective, DialogComponent, FieldComponent, InputDirective, CheckboxDirective],
  template: `
    <ng-container *transloco="let t">
      <app-dialog [open]="feedback.isOpen()" [title]="t('feedback.title')" (closed)="cancel()">
        <form id="feedback-form" (ngSubmit)="submit()">
          <fieldset class="mb-4">
            <legend class="text-small font-medium text-gw-text mb-2">{{ t('feedback.typeLegend') }}</legend>
            <div class="flex flex-wrap gap-2">
              @for (option of types; track option) {
                <label class="inline-flex items-center gap-2 min-h-11 px-3 rounded-xl border border-gw-border cursor-pointer has-[:checked]:border-gw-green has-[:checked]:bg-gw-green-light">
                  <input type="radio" name="feedbackType" [value]="option" [(ngModel)]="type" />
                  <span class="text-body text-gw-text">{{ t('feedback.type.' + option) }}</span>
                </label>
              }
            </div>
          </fieldset>

          <app-field label="feedback.message" hint="feedback.messageHint">
            <textarea id="feedback-message" gwInput name="message" rows="5" [attr.maxlength]="max" autofocus
                      [(ngModel)]="message"></textarea>
          </app-field>
          @if (message.length >= counterFrom) {
            <p class="text-caption text-gw-muted text-right mt-1 tabular-nums">{{ t('feedback.counter', { n: message.length }) }}</p>
          }

          <label class="flex items-center gap-3 min-h-11 mt-3">
            <input type="checkbox" gwCheckbox name="includeDetails" [(ngModel)]="includeDetails" />
            <span class="text-body text-gw-text">{{ t('feedback.includeDetails') }}</span>
          </label>
          @if (includeDetails) {
            <details class="mt-1">
              <summary class="text-small text-gw-muted cursor-pointer min-h-11 flex items-center">{{ t('feedback.whatsIncluded') }}</summary>
              <dl class="text-small text-gw-muted grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 pb-2">
                @for (row of detailRows(); track row.key) {
                  <dt class="font-medium">{{ t('feedback.detail.' + row.key) }}</dt>
                  <dd class="break-all">{{ row.value }}</dd>
                }
              </dl>
            </details>
          }

          @if (error()) {
            <p class="text-small text-gw-red-dark mt-3" role="alert">{{ t(error()!) }}</p>
          }
        </form>
        <div dialog-actions class="gw-actions">
          <button type="submit" form="feedback-form" data-testid="feedback-send" [disabled]="!canSend()" class="btn-primary">
            {{ sending() ? t('feedback.sending') : t('feedback.send') }}
          </button>
          <button type="button" (click)="cancel()" [disabled]="sending()" class="btn-secondary">{{ t('common.cancel') }}</button>
        </div>
      </app-dialog>
    </ng-container>
  `,
})
export class FeedbackDialogComponent {
  readonly feedback = inject(FeedbackService);
  private toast = inject(ToastService);

  readonly types: FeedbackType[] = ['problem', 'idea', 'other'];
  readonly max = MAX;
  readonly counterFrom = COUNTER_FROM;

  type: FeedbackType = 'problem';
  message = '';
  includeDetails = true;
  sending = signal(false);
  error = signal<string | null>(null);

  constructor() {
    // Each opening starts a fresh form (a failed send keeps the text until the dialog is closed).
    effect(() => {
      if (!this.feedback.isOpen()) return;
      untracked(() => {
        this.type = 'problem';
        this.message = '';
        this.includeDetails = true;
        this.error.set(null);
      });
    });
  }

  canSend(): boolean {
    const n = this.message.trim().length;
    return !this.sending() && n >= MIN && n <= MAX;
  }

  detailRows(): { key: string; value: string }[] {
    return Object.entries(this.feedback.technicalDetails()).map(([key, value]) => ({ key, value: String(value) }));
  }

  async submit() {
    if (!this.canSend()) return;
    this.sending.set(true);
    this.error.set(null);
    try {
      await this.feedback.send(this.type, this.message, this.includeDetails);
      this.sending.set(false);
      this.feedback.close();
      this.toast.success('feedback.thanks');
    } catch (err) {
      console.error('Failed to send feedback:', err);
      this.sending.set(false);
      this.error.set(errorKey(err, 'feedback.failed'));
    }
  }

  cancel() {
    if (this.sending()) return;
    this.feedback.close();
  }
}
```

- [ ] **Step 4: Run the test**

Run (PowerShell): `cd frontend; npm test -- --include src/app/shared/components/feedback/feedback-dialog.component.spec.ts`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit** (only if asked)

```bash
git add frontend/src/app/shared/components/feedback
git commit -m "feat(feedback): feedback dialog"
```

---

## Task 10: Early-access strip

**Files:**
- Create: `frontend/src/app/shared/components/feedback/early-access-strip.component.ts`
- Test: `frontend/src/app/shared/components/feedback/early-access-strip.component.spec.ts`

- [ ] **Step 1: Write the failing test**

```ts
import { TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EarlyAccessStripComponent } from './early-access-strip.component';
import { FeedbackService } from '../../../core/services/feedback.service';

const en = { feedback: { strip: { label: 'Early access', text: 'Found a problem?', send: 'Send feedback', hide: 'Hide for 14 days' } } };

describe('EarlyAccessStripComponent', () => {
  const open = vi.fn();
  const hideStrip = vi.fn(async () => {});

  beforeEach(async () => {
    open.mockClear(); hideStrip.mockClear();
    await TestBed.configureTestingModule({
      imports: [EarlyAccessStripComponent, TranslocoTestingModule.forRoot({
        langs: { en }, translocoConfig: { availableLangs: ['en'], defaultLang: 'en' }, preloadLangs: true,
      })],
      providers: [{ provide: FeedbackService, useValue: { open, hideStrip } }],
    }).compileComponents();
  });

  it('opens the form and hides itself', () => {
    const f = TestBed.createComponent(EarlyAccessStripComponent);
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Early access');
    (el.querySelector('[data-testid=strip-send]') as HTMLButtonElement).click();
    expect(open).toHaveBeenCalledWith();
    (el.querySelector('button[aria-label="Hide for 14 days"]') as HTMLButtonElement).click();
    expect(hideStrip).toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Run to see it fail**

Run (PowerShell): `cd frontend; npm test -- --include src/app/shared/components/feedback/early-access-strip.component.spec.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement**

```ts
import { Component, inject } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { FeedbackService } from '../../../core/services/feedback.service';
import { IconButtonComponent } from '../icon-button/icon-button.component';

/** Thin early-access line above the page on phone and tablet. The shell decides when it shows. */
@Component({
  selector: 'app-early-access-strip',
  imports: [TranslocoDirective, IconButtonComponent],
  template: `
    <div class="flex items-center gap-2 pl-4 pr-1 min-h-11 bg-gw-green-light text-small text-gw-green-dark" *transloco="let t">
      <span aria-hidden="true">🌱</span>
      <p class="flex-1 min-w-0 truncate"><strong class="font-semibold">{{ t('feedback.strip.label') }}</strong> · {{ t('feedback.strip.text') }}</p>
      <button type="button" data-testid="strip-send" (click)="feedback.open()"
              class="shrink-0 min-h-11 px-2 font-semibold underline underline-offset-2">{{ t('feedback.strip.send') }}</button>
      <app-icon-button icon="x" label="feedback.strip.hide" (click)="feedback.hideStrip()" />
    </div>
  `,
  host: { class: 'block lg:hidden' },
})
export class EarlyAccessStripComponent {
  readonly feedback = inject(FeedbackService);
}
```

> `app-icon-button` takes a translation key as `label` and renders the aria-label; it has no output, so the DOM `(click)` from its inner button bubbles to the host.

- [ ] **Step 4: Run the test**

Expected: PASS.

- [ ] **Step 5: Commit** (only if asked)

```bash
git add frontend/src/app/shared/components/feedback
git commit -m "feat(feedback): early-access strip"
```

---

## Task 11: Shell — strip, dialog host, rail item, Admin badge

**Files:**
- Modify: `frontend/src/app/shared/components/shell/shell.component.ts`
- Modify: `frontend/src/app/shared/components/shell/shell.component.spec.ts`

- [ ] **Step 1: Update the spec and add failing tests**

In `shell.component.spec.ts`:
- Add imports: `import { FeedbackService } from '../../../core/services/feedback.service';` and `vi` from vitest.
- Add state at the top of `describe`: `const stripVisible = signal(false); const newCount = signal(0); const open = vi.fn();`
- Add to providers:
  ```ts
  { provide: FeedbackService, useValue: { stripVisible, newCount, open, earlyAccess: true, isOpen: signal(false), refreshNewCount: vi.fn() } },
  ```
- Add `feedback: { railLabel: 'Send feedback (early access)', strip: { label: 'Early access', text: 'Found?', send: 'Send feedback', hide: 'Hide' }, title: 'Send feedback' }, admin: { feedback: { newBadge: '{{ n }} new' } }` to the `en` object, and `common: { cancel: 'Cancel', close: 'Close', dismiss: 'Dismiss' }`.
- Add tests:

```ts
  it('shows the early-access strip only when the service says so', () => {
    stripVisible.set(false);
    let f = TestBed.createComponent(ShellComponent); f.detectChanges();
    expect(f.nativeElement.querySelector('app-early-access-strip')).toBeNull();
    stripVisible.set(true);
    f = TestBed.createComponent(ShellComponent); f.detectChanges();
    expect(f.nativeElement.querySelector('app-early-access-strip')).not.toBeNull();
  });

  it('opens feedback from the desktop rail', () => {
    const f = TestBed.createComponent(ShellComponent); f.detectChanges();
    (f.nativeElement.querySelector('button[aria-label="Send feedback (early access)"]') as HTMLButtonElement).click();
    expect(open).toHaveBeenCalled();
  });

  it('shows the new-feedback count on Admin for superusers', () => {
    isSuperuser.set(true); newCount.set(3);
    const f = TestBed.createComponent(ShellComponent); f.detectChanges();
    const badges = Array.from(f.nativeElement.querySelectorAll('[data-testid=admin-badge]')) as HTMLElement[];
    expect(badges.length).toBeGreaterThan(0);
    expect(badges[0].textContent).toContain('3');
    newCount.set(0); f.detectChanges();
    expect(f.nativeElement.querySelector('[data-testid=admin-badge]')).toBeNull();
  });
```

- [ ] **Step 2: Run to see them fail**

Run (PowerShell): `cd frontend; npm test -- --include src/app/shared/components/shell/shell.component.spec.ts`
Expected: the three new tests FAIL.

- [ ] **Step 3: Implement in `shell.component.ts`**

- Imports: `effect` from `@angular/core`; `FeedbackService`; `EarlyAccessStripComponent`; `FeedbackDialogComponent`. Add both components to `imports`.
- Class: `readonly feedback = inject(FeedbackService);` and in a constructor:
  ```ts
  constructor() {
    // Superusers see how many feedback reports are new on the Admin item.
    effect(() => { if (this.auth.isSuperuser()) void this.feedback.refreshNewCount(); });
  }
  ```
  (Keep `private auth` — change it to `protected readonly auth` only if the template needs it; it does not.)
- In the desktop rail footer, before the `@for (item of railFooterItems() …)` loop:
  ```html
          @if (feedback.earlyAccess) {
            <button type="button" (click)="feedback.open()" [title]="t('feedback.railLabel')" [attr.aria-label]="t('feedback.railLabel')"
                    class="w-11 h-11 flex items-center justify-center rounded-xl text-gw-muted hover:bg-gw-surface hover:text-gw-text transition-colors">
              <app-icon name="message" class="w-[22px] h-[22px]" />
            </button>
          }
  ```
- Admin badge, in both the rail loop and the mobile loop. Give the icon wrapper `relative` and add right after the `<app-icon …>` (rail: inside the `<a>`, add class `relative` to the `<a>`; mobile: inside the `<span class="w-12 h-8 …">`, add `relative` to it):
  ```html
              @if (item.path === '/admin' && feedback.newCount() > 0) {
                <span data-testid="admin-badge" class="absolute top-0.5 right-0.5 min-w-4 h-4 px-1 rounded-full bg-gw-red-dark text-white text-caption leading-4 text-center tabular-nums"
                      [attr.aria-label]="t('admin.feedback.newBadge', { n: feedback.newCount() })">{{ feedback.newCount() }}</span>
              }
  ```
- In `<main>`, before `<router-outlet />`:
  ```html
        @if (feedback.stripVisible()) { <app-early-access-strip /> }
  ```
- After `<app-toasts />`: `<app-feedback-dialog />`.

- [ ] **Step 4: Run the shell tests**

Expected: PASS (old and new).

- [ ] **Step 5: UI check**

Run: `cd frontend; node scripts/check-ui.mjs`
Expected: 0 problems.

- [ ] **Step 6: Commit** (only if asked)

```bash
git add frontend/src/app/shared/components/shell
git commit -m "feat(feedback): strip, dialog, rail item and Admin badge in the shell"
```

---

## Task 12: "Report" on error toasts

**Files:**
- Modify: `frontend/src/app/core/services/toast.service.ts`
- Modify: `frontend/src/app/shared/components/atoms/toast-list.component.ts`
- Test: `frontend/src/app/shared/components/atoms/toast-list.component.spec.ts` (new)

- [ ] **Step 1: Write the failing test**

```ts
import { TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastListComponent } from './toast-list.component';
import { ToastService, reportFor } from '../../../core/services/toast.service';
import { FeedbackService } from '../../../core/services/feedback.service';

const en = { common: { dismiss: 'Dismiss', saveFailed: 'Could not save' }, feedback: { report: 'Report' } };

describe('ToastListComponent Report button', () => {
  const open = vi.fn();

  beforeEach(async () => {
    open.mockClear();
    await TestBed.configureTestingModule({
      imports: [ToastListComponent, TranslocoTestingModule.forRoot({
        langs: { en }, translocoConfig: { availableLangs: ['en'], defaultLang: 'en' }, preloadLangs: true,
      })],
      providers: [{ provide: FeedbackService, useValue: { open } }],
    }).compileComponents();
  });

  it('shows Report only for toasts with a report context, and opens the form with it', () => {
    const toasts = TestBed.inject(ToastService);
    const f = TestBed.createComponent(ToastListComponent);
    toasts.error('common.saveFailed');
    f.detectChanges();
    expect(f.nativeElement.textContent).not.toContain('Report');

    toasts.dismiss(toasts.toasts()[0].id);
    toasts.error('common.saveFailed', undefined, reportFor('logCare', new Error('Network down')));
    f.detectChanges();
    const btn = Array.from(f.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>).find(b => b.textContent!.includes('Report'))!;
    btn.click();
    expect(open).toHaveBeenCalledWith('logCare · Network down');
    expect(toasts.toasts()).toHaveLength(0);
  });

  it('reportFor caps the detail and copes without an error', () => {
    expect(reportFor('loadPlants')).toEqual({ action: 'loadPlants' });
    expect(reportFor('x', 'y'.repeat(300)).detail).toHaveLength(120);
  });
});
```

- [ ] **Step 2: Run to see it fail**

Run (PowerShell): `cd frontend; npm test -- --include src/app/shared/components/atoms/toast-list.component.spec.ts`
Expected: FAIL — `reportFor` is not exported.

- [ ] **Step 3: Extend `toast.service.ts`**

```ts
/** What failed, for the Report button on an error toast. */
export interface ToastReport {
  /** Short action name, e.g. 'logCare'. */
  action: string;
  /** The error message, capped. */
  detail?: string;
}

/** A report context for toast.error(): the action plus the caught error's message. */
export function reportFor(action: string, err?: unknown): ToastReport {
  const raw = err instanceof Error ? err.message : err == null ? '' : String(err);
  const detail = raw.trim().slice(0, 120);
  return detail ? { action, detail } : { action };
}
```

- `Toast` gains `report?: ToastReport;`.
- Add `const REPORT_MS = 12000;` (more time to tap Report).
- Replace `error(...)` and `push(...)`:

```ts
  error(key: string, params?: Record<string, unknown>, report?: ToastReport) {
    this.push('error', key, params, report ? REPORT_MS : ERROR_MS, report);
  }
  success(key: string, params?: Record<string, unknown>) { this.push('success', key, params, SUCCESS_MS); }

  private push(kind: ToastKind, key: string, params: Record<string, unknown> | undefined, ms: number, report?: ToastReport) {
    if (this.list().some(t => t.kind === kind && t.key === key)) return;
    const id = this.nextId++;
    this.list.update(l => [...l, { id, kind, key, params, report }]);
    setTimeout(() => this.dismiss(id), ms);
  }
```

- [ ] **Step 4: Report button in `toast-list.component.ts`**

- Inject `FeedbackService`: `private feedback = inject(FeedbackService);` and import `Toast` from the toast service.
- Between the message `<span class="flex-1">…</span>` and the ✕ button add:

```html
          @if (toast.report) {
            <button type="button" (click)="report(toast)"
                    class="shrink-0 min-h-11 -my-2 px-2 font-semibold text-white underline underline-offset-2">{{ t('feedback.report') }}</button>
          }
```

- Method:

```ts
  report(toast: Toast) {
    const r = toast.report!;
    this.toasts.dismiss(toast.id);
    this.feedback.open(r.detail ? `${r.action} · ${r.detail}` : r.action);
  }
```

- [ ] **Step 5: Run the test**

Expected: PASS (2 tests).

- [ ] **Step 6: Commit** (only if asked)

```bash
git add frontend/src/app/core/services/toast.service.ts frontend/src/app/shared/components/atoms
git commit -m "feat(feedback): Report button on error toasts"
```

---

## Task 13: Home ask card

**Files:**
- Create: `frontend/src/app/features/home/feedback-ask-card.component.ts`
- Test: `frontend/src/app/features/home/feedback-ask-card.component.spec.ts`
- Modify: `frontend/src/app/features/home/home.component.ts`, `home.component.spec.ts`

- [ ] **Step 1: Write the failing card test**

```ts
import { TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FeedbackAskCardComponent } from './feedback-ask-card.component';
import { FeedbackService } from '../../core/services/feedback.service';

const en = { feedback: { ask: { title: 'GrowWatch is new.', body: 'Anything missing?', tellUs: 'Tell us', allGood: 'All good' } } };

describe('FeedbackAskCardComponent', () => {
  const open = vi.fn();
  const markAsked = vi.fn(async () => {});

  beforeEach(async () => {
    open.mockClear(); markAsked.mockClear();
    await TestBed.configureTestingModule({
      imports: [FeedbackAskCardComponent, TranslocoTestingModule.forRoot({
        langs: { en }, translocoConfig: { availableLangs: ['en'], defaultLang: 'en' }, preloadLangs: true,
      })],
      providers: [{ provide: FeedbackService, useValue: { open, markAsked } }],
    }).compileComponents();
  });

  const button = (el: HTMLElement, text: string) =>
    Array.from(el.querySelectorAll('button')).find(b => b.textContent!.includes(text)) as HTMLButtonElement;

  it('Tell us records the answer and opens the form', () => {
    const f = TestBed.createComponent(FeedbackAskCardComponent); f.detectChanges();
    button(f.nativeElement, 'Tell us').click();
    expect(markAsked).toHaveBeenCalled();
    expect(open).toHaveBeenCalled();
  });

  it('All good records the answer only', () => {
    const f = TestBed.createComponent(FeedbackAskCardComponent); f.detectChanges();
    button(f.nativeElement, 'All good').click();
    expect(markAsked).toHaveBeenCalled();
    expect(open).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Run to see it fail**

Run (PowerShell): `cd frontend; npm test -- --include src/app/features/home/feedback-ask-card.component.spec.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement the card**

```ts
import { Component, inject } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { FeedbackService } from '../../core/services/feedback.service';

/** One-time Home card asking for feedback; either answer hides it for good. Home decides when it shows. */
@Component({
  selector: 'app-feedback-ask-card',
  imports: [TranslocoDirective],
  template: `
    <section class="bg-white shadow-gw-sm rounded-2xl p-4 mb-5 flex items-start gap-3" data-testid="feedback-ask" *transloco="let t">
      <span class="text-title leading-none shrink-0" aria-hidden="true">💬</span>
      <div class="flex-1 min-w-0">
        <p class="font-h2 text-gw-text">{{ t('feedback.ask.title') }}</p>
        <p class="font-body text-gw-muted mt-1">{{ t('feedback.ask.body') }}</p>
        <div class="flex flex-wrap items-center gap-2 mt-3">
          <button type="button" class="btn-primary" (click)="tellUs()">{{ t('feedback.ask.tellUs') }}</button>
          <button type="button" class="btn-text" (click)="feedback.markAsked()">{{ t('feedback.ask.allGood') }}</button>
        </div>
      </div>
    </section>
  `,
})
export class FeedbackAskCardComponent {
  readonly feedback = inject(FeedbackService);

  tellUs() {
    void this.feedback.markAsked();
    this.feedback.open();
  }
}
```

- [ ] **Step 4: Wire it into Home**

In `home.component.ts`:
- Import `FeedbackService` and `FeedbackAskCardComponent`; add the component to `imports`.
- Class: `readonly feedback = inject(FeedbackService);`
- Computed:
  ```ts
  /** The one-time feedback card: early access, server says due, and no first-planting / first-reminder card showing. */
  showFeedbackAsk = computed(() =>
    this.feedback.earlyAccess && this.feedback.askDue() && (this.step().kind === 'caughtUp' || this.step().kind === 'attention'));
  ```
- In `ngOnInit`, at the end: `if (this.feedback.earlyAccess) void this.feedback.loadAskDue();`
- Template: directly after the closing `}` of the status `@if … @else if (step().kind === 'attention') { … }` chain and before `@if (weatherService.locationMissing())`:
  ```html
      @if (showFeedbackAsk()) { <app-feedback-ask-card /> }
  ```

- [ ] **Step 5: Home spec**

In `home.component.spec.ts`:
- Add `const askDue = signal(false);` and a provider:
  ```ts
  { provide: FeedbackService, useValue: { earlyAccess: true, askDue, loadAskDue: vi.fn(async () => {}), markAsked: vi.fn(), open: vi.fn() } },
  ```
  (reset `askDue.set(false)` in `beforeEach`).
- Add `feedback: { ask: { title: 'GrowWatch is new.', body: 'B', tellUs: 'Tell us', allGood: 'All good' } }` to its `en` object.
- Add a test that reuses the file's existing setup for a caught-up Home (copy the arrangement of an existing caught-up test in that file):
  ```ts
  it('shows the feedback card when due and caught up, never on the first-planting card', () => {
    // arrange plants + reminders exactly as the existing caught-up test does
    askDue.set(true);
    const el = render().nativeElement as HTMLElement;
    expect(el.querySelector('[data-testid=feedback-ask]')).not.toBeNull();
  });
  ```
  and a second one with no plants (first-planting card) asserting `[data-testid=feedback-ask]` is null.

- [ ] **Step 6: Run the Home tests**

Run (PowerShell): `cd frontend; npm test -- --include src/app/features/home`
Expected: PASS.

- [ ] **Step 7: Commit** (only if asked)

```bash
git add frontend/src/app/features/home
git commit -m "feat(feedback): one-time feedback card on Home"
```

---

## Task 14: Settings row and Welcome line

**Files:**
- Modify: `frontend/src/app/features/settings/settings.component.ts` (Help & app section, lines 86–94), `settings.component.spec.ts`
- Modify: `frontend/src/app/features/plants/add-planting/add-planting.page.ts` (intro block, lines 36–38)

- [ ] **Step 1: Failing Settings test**

In `settings.component.spec.ts` add a provider `{ provide: FeedbackService, useValue: { open } }` with `const open = vi.fn();`, add `feedback: { settingsRow: 'Send feedback', settingsRowSub: 'Report a problem' }` to its `en`, and:

```ts
  it('opens the feedback form from Help & app', () => {
    const el = render().nativeElement as HTMLElement;
    (el.querySelector('[data-testid=feedback-row]') as HTMLButtonElement).click();
    expect(open).toHaveBeenCalled();
  });
```

(Use the spec's existing render helper name.)

- [ ] **Step 2: Run to see it fail**

Run (PowerShell): `cd frontend; npm test -- --include src/app/features/settings/settings.component.spec.ts`
Expected: FAIL — no `[data-testid=feedback-row]`.

- [ ] **Step 3: Add the row**

In `settings.component.ts`, inject `readonly feedback = inject(FeedbackService);` and, as the first row inside the Help & app list (before the Pro row):

```html
          <button type="button" (click)="feedback.open()" data-testid="feedback-row"
                  class="w-full flex items-center gap-3 px-4 py-3 min-h-14 text-left hover:bg-gw-surface-muted transition-colors">
            <span class="text-title leading-none w-6 text-center shrink-0" aria-hidden="true">💬</span>
            <span class="flex-1 min-w-0">
              <span class="block text-body text-gw-text">{{ t('feedback.settingsRow') }}</span>
              <span class="block text-small text-gw-muted truncate">{{ t('feedback.settingsRowSub') }}</span>
            </span>
            <app-icon name="chevron-right" class="w-4 h-4 text-gw-muted shrink-0" />
          </button>
```

Update the class doc comment to mention the Send feedback row.

- [ ] **Step 4: Run the test**

Expected: PASS.

- [ ] **Step 5: Welcome line**

In `add-planting.page.ts`: import `environment` (`../../../../environments/environment`), add `protected readonly earlyAccess = environment.earlyAccess;`, and after the `<p class="text-body text-gw-muted mt-3 max-w-sm">{{ t('welcome.body') }}</p>` line:

```html
          @if (earlyAccess) {
            <p class="text-small text-gw-muted mt-3 max-w-sm">{{ t('welcome.earlyAccess') }}</p>
          }
```

- [ ] **Step 6: Commit** (only if asked)

```bash
git add frontend/src/app/features/settings frontend/src/app/features/plants/add-planting/add-planting.page.ts
git commit -m "feat(feedback): Settings row and Welcome line"
```

---

## Task 15: Report contexts on the important error toasts

**Files (each: replace the `this.toast.error(...)` call shown; every site already has `err` in scope):**

Import `reportFor` from the toast service in each file (`import { ToastService, reportFor } from '…/core/services/toast.service';`).

| File:line | New call |
|---|---|
| `core/services/plant.service.ts:267` | `this.toast.error('common.loadFailedBody', undefined, reportFor('loadPlants', err));` |
| `core/services/user-settings.service.ts:284` | `this.toast.error('common.saveFailed', undefined, reportFor('saveSettings', err));` |
| `features/calendar/calendar.component.ts:391` | `this.toast.error('common.saveFailed', undefined, reportFor('logCare', err));` |
| `features/home/home.component.ts:517` | `this.toast.error('common.saveFailed', undefined, reportFor('logCare', err));` |
| `features/plants/plant-detail/plant-page.store.ts:94` | `this.toast.error('common.saveFailed', undefined, reportFor('logCare', err));` |
| `features/plants/quick-log-sheet.component.ts:228` | `this.toast.error('common.saveFailed', undefined, reportFor('logCare', err));` |
| `features/plants/plant-detail/plant-page.store.ts:64` | `this.toast.error('common.loadFailedBody', undefined, reportFor('loadCareLog', err));` |
| `features/plants/add-planting/add-planting.page.ts:190` | `this.toast.error('common.saveFailed', undefined, reportFor('addPlanting', err));` |
| `features/plants/plant-edit-modal.component.ts:171` | `this.toast.error('common.saveFailed', undefined, reportFor('editPlanting', err))` (inside the arrow body) |
| `features/plants/plant-care-modal.component.ts:58` | `this.toast.error('common.saveFailed', undefined, reportFor('saveCarePlan', err))` |
| `features/plants/add-planting/add-planting.page.ts:210` | `this.toast.error('addPlanting.reminderFailed', params, reportFor('setReminder', err));` |
| `features/plants/plant-detail/plant-reminders.component.ts:251` | `this.toast.error('common.saveFailed', undefined, reportFor('saveReminder', err));` |
| `features/plants/plant-detail/next-care.component.ts:102` | `this.toast.error('common.saveFailed', undefined, reportFor('snoozeReminder', err));` |

All paths are under `frontend/src/app/`. Line numbers are from 2026-12-04; find the call by its surrounding `console.error` if they moved.

- [ ] **Step 1: Make the 13 replacements above.**
- [ ] **Step 2: Run the frontend suite**

Run (PowerShell): `cd frontend; npm test`
Expected: all PASS. Specs that assert `toast.error` was called with exactly one argument need the extra arguments: change them to `expect(error).toHaveBeenCalledWith('common.saveFailed', undefined, expect.objectContaining({ action: 'logCare' }))`.

- [ ] **Step 3: Commit** (only if asked)

```bash
git add frontend/src/app
git commit -m "feat(feedback): Report on care, planting, reminder, settings and load errors"
```

---

## Task 16: Admin › Feedback

**Files:**
- Modify: `frontend/src/app/core/services/admin.service.ts`
- Create: `frontend/src/app/features/admin/feedback-list.component.ts`, `feedback-list.component.spec.ts`
- Modify: `frontend/src/app/features/admin/admin.component.ts`

- [ ] **Step 1: AdminService calls**

Append to `admin.service.ts` (above the class add the type; `FeedbackContext` and `FeedbackType` come from `./feedback.service`):

```ts
import { FeedbackContext, FeedbackType } from './feedback.service';

export interface FeedbackItem {
  id: string;
  email: string;
  type: FeedbackType;
  message: string;
  context: FeedbackContext | null;
  status: 'new' | 'done';
  createdAt: string;
  doneAt: string | null;
}
export type FeedbackFilter = 'new' | 'done' | 'all';
const FEEDBACK_FIELDS = `id email type message status createdAt doneAt context { appVersion page userAgent viewport language failedAction }`;
export const FEEDBACK_PAGE = 50;
```

Methods in the class:

```ts
  feedback(filter: FeedbackFilter, offset = 0): Observable<FeedbackItem[]> {
    return defer(() =>
      this.apolloClient.query<{ feedback: FeedbackItem[] }>({
        query: gql`query Feedback($status: String, $offset: Int, $limit: Int) { feedback(status: $status, offset: $offset, limit: $limit) { ${FEEDBACK_FIELDS} } }`,
        variables: { status: filter === 'all' ? null : filter, offset, limit: FEEDBACK_PAGE },
        fetchPolicy: 'network-only',
      }).then(r => r.data?.feedback ?? [])
    );
  }

  setFeedbackStatus(id: string, status: 'new' | 'done'): Observable<FeedbackItem> {
    return defer(() =>
      this.apolloClient.mutate<{ setFeedbackStatus: FeedbackItem }>({
        mutation: gql`mutation SetFeedbackStatus($id: ID!, $status: String!) { setFeedbackStatus(id: $id, status: $status) { ${FEEDBACK_FIELDS} } }`,
        variables: { id, status },
      }).then(r => r.data!.setFeedbackStatus)
    );
  }
```

- [ ] **Step 2: Write the failing list test**

```ts
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FeedbackListComponent } from './feedback-list.component';
import { AdminService, FeedbackItem } from '../../core/services/admin.service';
import { FeedbackService } from '../../core/services/feedback.service';

const en = {
  feedback: { type: { problem: 'Problem', idea: 'Idea', other: 'Other' }, detail: { page: 'Page', appVersion: 'App version', userAgent: 'Browser', viewport: 'Screen', language: 'Language', failedAction: 'What failed' } },
  admin: { feedback: { title: 'Feedback', filter: { new: 'New', done: 'Done', all: 'All' }, empty: 'No reports here.', markDone: 'Mark done', markNew: 'Mark new', loadMore: 'Load more', details: 'Technical details', noDetails: 'None' } },
};

const item = (over: Partial<FeedbackItem> = {}): FeedbackItem => ({
  id: 'f1', email: 'a@test.dk', type: 'problem', message: 'Broken\nbutton', context: { page: '/plants' },
  status: 'new', createdAt: '2026-12-04T10:00:00.000Z', doneAt: null, ...over,
});

describe('FeedbackListComponent', () => {
  const feedback = vi.fn();
  const setFeedbackStatus = vi.fn();
  const refreshNewCount = vi.fn();

  beforeEach(async () => {
    feedback.mockReset(); setFeedbackStatus.mockReset(); refreshNewCount.mockReset();
    await TestBed.configureTestingModule({
      imports: [FeedbackListComponent, TranslocoTestingModule.forRoot({
        langs: { en }, translocoConfig: { availableLangs: ['en'], defaultLang: 'en' }, preloadLangs: true,
      })],
      providers: [
        { provide: AdminService, useValue: { feedback, setFeedbackStatus } },
        { provide: FeedbackService, useValue: { refreshNewCount } },
      ],
    }).compileComponents();
  });

  it('loads New first, then switches filter', () => {
    feedback.mockReturnValue(of([item()]));
    const f = TestBed.createComponent(FeedbackListComponent); f.detectChanges();
    expect(feedback).toHaveBeenCalledWith('new', 0);
    const el = f.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Broken');
    expect(el.querySelector('a[href="mailto:a@test.dk"]')).not.toBeNull();

    feedback.mockReturnValue(of([]));
    (Array.from(el.querySelectorAll('button')).find(b => b.textContent!.trim() === 'Done') as HTMLButtonElement).click();
    f.detectChanges();
    expect(feedback).toHaveBeenLastCalledWith('done', 0);
    expect(el.textContent).toContain('No reports here.');
  });

  it('Mark done removes the item from New and refreshes the badge', () => {
    feedback.mockReturnValue(of([item()]));
    setFeedbackStatus.mockReturnValue(of(item({ status: 'done', doneAt: '2026-12-04T11:00:00.000Z' })));
    const f = TestBed.createComponent(FeedbackListComponent); f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    (Array.from(el.querySelectorAll('button')).find(b => b.textContent!.includes('Mark done')) as HTMLButtonElement).click();
    f.detectChanges();
    expect(setFeedbackStatus).toHaveBeenCalledWith('f1', 'done');
    expect(el.textContent).not.toContain('Broken');
    expect(refreshNewCount).toHaveBeenCalled();
  });
});
```

- [ ] **Step 3: Run to see it fail**

Run (PowerShell): `cd frontend; npm test -- --include src/app/features/admin/feedback-list.component.spec.ts`
Expected: FAIL — module not found.

- [ ] **Step 4: Implement the list**

```ts
import { Component, OnInit, inject, signal } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import dayjs from 'dayjs';
import { AdminService, FEEDBACK_PAGE, FeedbackFilter, FeedbackItem } from '../../core/services/admin.service';
import { FeedbackService } from '../../core/services/feedback.service';

/** Admin › Feedback: reports newest first, filtered New / Done / All, with Mark done / Mark new. */
@Component({
  selector: 'app-feedback-list',
  imports: [TranslocoDirective],
  template: `
    <section id="feedback" class="bg-white shadow-gw-sm rounded-2xl p-4 mb-4" *transloco="let t">
      <h2 class="text-body font-medium text-gw-text mb-3">{{ t('admin.feedback.title') }}</h2>
      <div class="flex gap-2 mb-3" role="group" [attr.aria-label]="t('admin.feedback.title')">
        @for (f of filters; track f) {
          <button type="button" (click)="setFilter(f)" [attr.aria-pressed]="filter() === f"
                  class="min-h-11 px-3 rounded-xl text-small border border-gw-border"
                  [class.bg-gw-green-light]="filter() === f" [class.text-gw-green-dark]="filter() === f">{{ t('admin.feedback.filter.' + f) }}</button>
        }
      </div>

      @if (items().length === 0 && !loading()) {
        <p class="text-small text-gw-muted">{{ t('admin.feedback.empty') }}</p>
      }
      <ul class="divide-y divide-gw-border">
        @for (it of items(); track it.id) {
          <li class="py-3">
            <div class="flex flex-wrap items-center gap-2 text-small">
              <span class="rounded-full px-2 py-0.5 font-medium"
                    [class.bg-gw-red-light]="it.type === 'problem'" [class.text-gw-red-dark]="it.type === 'problem'"
                    [class.bg-gw-green-light]="it.type !== 'problem'" [class.text-gw-green-dark]="it.type !== 'problem'">{{ t('feedback.type.' + it.type) }}</span>
              <a [href]="'mailto:' + it.email" class="text-gw-green-dark underline break-all">{{ it.email }}</a>
              <span class="text-gw-muted tabular-nums">{{ when(it.createdAt) }}</span>
            </div>
            <p class="text-body text-gw-text mt-2 whitespace-pre-line break-words">{{ it.message }}</p>
            <details class="mt-1">
              <summary class="text-small text-gw-muted cursor-pointer min-h-11 flex items-center">{{ t('admin.feedback.details') }}</summary>
              @if (it.context) {
                <dl class="text-small text-gw-muted grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
                  @for (row of contextRows(it); track row.key) {
                    <dt class="font-medium">{{ t('feedback.detail.' + row.key) }}</dt><dd class="break-all">{{ row.value }}</dd>
                  }
                </dl>
              } @else {
                <p class="text-small text-gw-muted">{{ t('admin.feedback.noDetails') }}</p>
              }
            </details>
            <button type="button" class="btn-text mt-1" [disabled]="busy() === it.id" (click)="toggle(it)">
              {{ it.status === 'new' ? t('admin.feedback.markDone') : t('admin.feedback.markNew') }}
            </button>
          </li>
        }
      </ul>
      @if (hasMore()) {
        <button type="button" class="btn-secondary w-full mt-2" [disabled]="loading()" (click)="loadMore()">{{ t('admin.feedback.loadMore') }}</button>
      }
    </section>
  `,
})
export class FeedbackListComponent implements OnInit {
  private admin = inject(AdminService);
  private feedbackService = inject(FeedbackService);

  readonly filters: FeedbackFilter[] = ['new', 'done', 'all'];
  filter = signal<FeedbackFilter>('new');
  items = signal<FeedbackItem[]>([]);
  loading = signal(false);
  hasMore = signal(false);
  busy = signal<string | null>(null);

  ngOnInit() { this.load(); }

  setFilter(f: FeedbackFilter) {
    if (f === this.filter()) return;
    this.filter.set(f);
    this.items.set([]);
    this.load();
  }

  loadMore() { this.load(this.items().length); }

  private load(offset = 0) {
    this.loading.set(true);
    this.admin.feedback(this.filter(), offset).subscribe({
      next: list => {
        this.items.update(cur => (offset === 0 ? list : [...cur, ...list]));
        this.hasMore.set(list.length === FEEDBACK_PAGE);
        this.loading.set(false);
      },
      error: err => { console.error('Failed to load feedback:', err); this.loading.set(false); },
    });
  }

  toggle(it: FeedbackItem) {
    this.busy.set(it.id);
    this.admin.setFeedbackStatus(it.id, it.status === 'new' ? 'done' : 'new').subscribe({
      next: updated => {
        this.busy.set(null);
        this.items.update(list => this.filter() === 'all'
          ? list.map(x => (x.id === updated.id ? updated : x))
          : list.filter(x => x.id !== updated.id));
        void this.feedbackService.refreshNewCount();
      },
      error: err => { console.error('Failed to update feedback:', err); this.busy.set(null); },
    });
  }

  contextRows(it: FeedbackItem) {
    return Object.entries(it.context ?? {}).filter(([, v]) => !!v).map(([key, value]) => ({ key, value: String(value) }));
  }

  when(iso: string) { return dayjs(iso).format('D MMM YYYY HH:mm'); }
}
```

> Apollo returns `__typename` inside `context`; `contextRows` would list it. Filter it out: `.filter(([k, v]) => k !== '__typename' && !!v)`.

- [ ] **Step 5: Add it to the Admin page**

In `admin.component.ts` import `FeedbackListComponent`, add it to `imports`, and place `<app-feedback-list />` right after the `@if (funnel(); as f) { … }` block.

- [ ] **Step 6: Run the Admin tests**

Run (PowerShell): `cd frontend; npm test -- --include src/app/features/admin`
Expected: PASS.

- [ ] **Step 7: Commit** (only if asked)

```bash
git add frontend/src/app/core/services/admin.service.ts frontend/src/app/features/admin
git commit -m "feat(feedback): Admin feedback list"
```

---

## Task 17: Full verification

- [ ] **Step 1: Backend suite** — `cd backend; npm test` → all PASS.
- [ ] **Step 2: Backend build** — `cd backend; npm run build` → no errors.
- [ ] **Step 3: Frontend suite** — PowerShell `cd frontend; npm test` → all PASS.
- [ ] **Step 4: i18n** — `cd frontend; node scripts/find-unused-i18n.mjs` → 0 unused / 0 only-in-en / 0 only-in-da.
- [ ] **Step 5: UI guard** — `cd frontend; node scripts/check-ui.mjs` → 0 problems.
- [ ] **Step 6: Production build** — `cd frontend; npm run build` → succeeds (the existing ~541 kB budget warning is known). Then `git checkout -- frontend/src/environments/environment.prod.ts` if the build regenerated it with different values.
- [ ] **Step 7: Manual check in the app** (`npm run dev` in backend, `npm start` in frontend):
  - Phone width: strip shows on every shell page; ✕ hides it; reload → still hidden.
  - Send a Problem with details; backend console shows the stub feedback email (no `RESEND_API_KEY`) when `FEEDBACK_EMAIL` is set in `backend/.env`.
  - Desktop: 💬 rail button opens the form; strip not shown.
  - Superuser: Admin shows the report under New, badge shows 1; Mark done → badge disappears.
  - Stop the backend, log water on a plant → error toast with Report → form opens with "What failed" in "What's included".
  - Settings › Help & app › Send feedback opens the form.
- [ ] **Step 8: Tell the owner** what changed, the test results, and the two settings to add before release: `FEEDBACK_EMAIL` on Railway production, and (optional) `EARLY_ACCESS` on Vercel (defaults to on).
