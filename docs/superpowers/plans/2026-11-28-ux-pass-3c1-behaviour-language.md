# UX Pass 3C-1: Behaviour and Language — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the Calendar actionable, make every date, error and push follow the user's language, keep reminder times correct across DST and timezone changes, and finish feedback, loading and cleanup items.

**Architecture:** Backend changes stay in the existing modules (`reminders`, `plants`, `auth`, `settings`, `services`), with small pure helpers (`schedule.ts`, `pushCopy.ts`, `retime.ts`) under unit tests. Frontend adds pure utilities (`plural.ts`, `error-key.ts`, `calendar.ts`), one `LanguageService`, one `app-loading` atom, and edits screens to use them.

**Tech Stack:** Express + Apollo + Mongoose, Vitest + mongodb-memory-server (backend); Angular 21 standalone + signals, Tailwind v4, Transloco, dayjs, Vitest (frontend).

**Spec:** [docs/superpowers/specs/2026-11-28-ux-pass-3c1-behaviour-language-design.md](../specs/2026-11-28-ux-pass-3c1-behaviour-language-design.md)

---

## Ground rules (read first)

- **Never `git commit`.** The owner commits. Each task ends with a **Checkpoint** step instead: run the listed checks and report.
- Backend: `cd backend; npm test` (Vitest), `npm run build` (tsc).
- Frontend tests must run from **PowerShell**: `cd frontend; npx ng test --watch=false`. Build: `npx ng build`.
- i18n: every key added to `frontend/public/i18n/en.json` is added to `da.json` at the same path. Run `node scripts/find-unused-i18n.mjs` from `frontend/`; it must end at 0 unused / 0 only-in-en / 0 only-in-da (from Task 14 on, with the narrowed prefixes; before that, at least no only-in-en/only-in-da).
- Use `dayjs`, not native `Date`, for frontend date work.
- Components use `inject()`, `signal()`, `computed()`. No NgModules.
- Do not run any migration against a real database.

## File map

| File | Change |
|---|---|
| `backend/src/modules/reminders/schedule.ts` | + `addLocalDays` |
| `backend/src/modules/plants/resolvers.ts` | zoned projection in `plantEvents`; error keys |
| `backend/src/services/pushCopy.ts` | new: en/da push text |
| `backend/src/services/reminderScheduler.ts` | uses `pushCopy` + user locale |
| `backend/src/modules/auth/resolvers.ts`, `reminders/resolvers.ts`, `ai/resolvers.ts` | error keys |
| `backend/src/modules/reminders/retime.ts` | new: `retimeOne`, `retimeReminders` |
| `backend/src/modules/settings/resolvers.ts` | calls `retimeReminders` on a zone change |
| `backend/src/migrations/plantJournal.ts` | uses `retimeOne` |
| `backend/src/modules/reminders/{typeDefs,resolvers}.ts` | remove `disableAllReminders` |
| `frontend/src/app/core/services/language.service.ts` | new |
| `frontend/src/app/core/utils/{error-key,plural,calendar}.ts` (+ specs) | new |
| `frontend/src/app/core/services/weather.service.ts` | label keys, rain and tonight |
| `frontend/src/app/features/calendar/calendar.component.ts` | Done, upcoming load, strip |
| `frontend/src/app/shared/components/atoms/loading.component.ts` | new |
| `frontend/scripts/find-unused-i18n.mjs` | `One` rule, backend scan, narrowed prefixes |

---

### Task 1: DST-correct calendar projection

**Files:**
- Modify: `backend/src/modules/reminders/schedule.ts`
- Modify: `backend/src/modules/plants/resolvers.ts` (`plantEvents`, around lines 106–175)
- Test: `backend/test/schedule.test.ts`, `backend/test/calendar.test.ts`

- [ ] **Step 1: Failing unit test for `addLocalDays`** — append to `backend/test/schedule.test.ts`:

```ts
import { addLocalDays } from '../src/modules/reminders/schedule';

describe('addLocalDays', () => {
    it('keeps the local time across the October DST change in Copenhagen', () => {
        // 24 Oct 2026 08:00 CEST = 06:00Z; 26 Oct 08:00 CET = 07:00Z
        const from = new Date('2026-10-24T06:00:00Z');
        expect(addLocalDays(from, 2, '08:00', 'Europe/Copenhagen').toISOString()).toBe('2026-10-26T07:00:00.000Z');
    });
    it('keeps the local time across the March DST change', () => {
        // 28 Mar 2026 08:00 CET = 07:00Z; 30 Mar 08:00 CEST = 06:00Z
        expect(addLocalDays(new Date('2026-03-28T07:00:00Z'), 2, '08:00', 'Europe/Copenhagen').toISOString()).toBe('2026-03-30T06:00:00.000Z');
    });
});
```

- [ ] **Step 2: Run** `cd backend; npx vitest run test/schedule.test.ts` — expected FAIL (`addLocalDays` is not exported).

- [ ] **Step 3: Implement** — append to `schedule.ts`:

```ts
/**
 * `notifyTime` in `timeZone` on the local day `days` after the local day of
 * `date`. Used to project repeated occurrences without DST drift.
 */
export function addLocalDays(date: Date, days: number, notifyTime: string, timeZone: string): Date {
    const zone = resolveTimeZone(timeZone);
    const [hh, mm] = notifyTime.split(':').map(Number);
    const local = wallClock(date, zone);
    return zonedTimeToUtc(local.year, local.month, local.day + days, hh, mm, zone);
}
```

- [ ] **Step 4: Failing integration test** — append inside the `describe` of `backend/test/calendar.test.ts`:

```ts
    it('keeps 08:00 local across the October DST change', async () => {
        const a = await createUser('a@test.dk');
        await UserSettings.create({ userId: a.userId, timezone: 'Europe/Copenhagen' });
        const plantId = await add(a, 'Lettuce');
        await PlantReminder.create({ plantId, userId: a.userId, actionType: 'water', intervalDays: 1, notifyTime: '08:00', nextDueAt: new Date('2026-10-24T06:00:00Z'), enabled: true });
        const res = await exec(EVENTS, { from: '2026-10-24T00:00:00.000Z', to: '2026-10-27T00:00:00.000Z' }, a);
        expect(upcoming(res.data.plantEvents)).toEqual(['2026-10-24T06:00:00.000Z', '2026-10-25T07:00:00.000Z', '2026-10-26T07:00:00.000Z']);
    });

    it('steps legacy reminders without a time by 24 h', async () => {
        const a = await createUser('a@test.dk');
        const plantId = await add(a, 'Lettuce');
        await PlantReminder.collection.insertOne({ plantId, userId: a.userId, actionType: 'water', intervalDays: 1, nextDueAt: new Date('2026-10-24T06:00:00Z'), enabled: true });
        const res = await exec(EVENTS, { from: '2026-10-24T00:00:00.000Z', to: '2026-10-26T12:00:00.000Z' }, a);
        expect(upcoming(res.data.plantEvents)).toEqual(['2026-10-24T06:00:00.000Z', '2026-10-25T06:00:00.000Z', '2026-10-26T06:00:00.000Z']);
    });
```

Add `UserSettings` to the models import at the top of the file.

- [ ] **Step 5: Run** `npx vitest run test/calendar.test.ts` — expected FAIL on the first new test (second occurrence is `2026-10-25T06:00`).

- [ ] **Step 6: Implement in `plantEvents`.** Import `addLocalDays, NOTIFY_TIME_PATTERN` from `../reminders/schedule` and `userTimeZone` from `../reminders/userTimeZone`. Load the zone in the `Promise.all` (`userTimeZone(userId)`), then replace the projection loop body:

```ts
            for (const r of reminders) {
                const meta = plantMap.get(r.plantId);
                if (!meta) continue;
                // A snooze that ends after the due time moves the next occurrence.
                const dueAt = new Date(r.nextDueAt);
                const first = r.snoozedUntil && new Date(r.snoozedUntil) > dueAt ? new Date(r.snoozedUntil) : dueAt;
                const timed = typeof r.notifyTime === 'string' && NOTIFY_TIME_PATTERN.test(r.notifyTime);
                // Each later occurrence: the same local time N days on (no DST drift);
                // legacy rows without a time step by N x 24 h.
                const nth = (k: number) => k === 0 ? first
                    : timed ? addLocalDays(first, k * r.intervalDays, r.notifyTime!, zone)
                    : new Date(first.getTime() + k * r.intervalDays * 86_400_000);
                // Cap projections at 50 to avoid runaway loops on absurd ranges
                for (let k = 0, cursor = first; cursor <= toDate && k < 50; cursor = nth(++k)) {
                    if (cursor >= fromDate) {
                        events.push({
                            id: `reminder-${(r as any)._id.toString()}-${cursor.toISOString()}`,
                            plantId: r.plantId,
                            plantName: meta.name,
                            plantType: meta.type,
                            type: r.actionType,
                            scheduledAt: cursor.toISOString(),
                            status: 'upcoming',
                            note: null,
                        });
                    }
                }
            }
```

Note: an occurrence that starts at a snooze time (e.g. 14:00) is projected forward at `notifyTime` from the next one on — that is intended (the snooze is a one-off).

- [ ] **Step 7: Run** `npx vitest run test/calendar.test.ts test/schedule.test.ts` — expected PASS, including the two existing calendar tests.

- [ ] **Step 8: Checkpoint** — `npm test` and `npm run build` pass. Report; do not commit.

---

### Task 2: Push notifications in the user's language

**Files:**
- Create: `backend/src/services/pushCopy.ts`
- Modify: `backend/src/services/reminderScheduler.ts`
- Test: `backend/test/pushCopy.test.ts` (new), `backend/test/scheduler.test.ts`

- [ ] **Step 1: Failing test** — `backend/test/pushCopy.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { pushCopy, pushLocale } from '../src/services/pushCopy';

describe('pushCopy', () => {
    it('writes English', () => {
        expect(pushCopy('water', 'Tomatoes', 'en')).toEqual({ title: '💧 Time to water: Tomatoes', body: 'Time to water Tomatoes. Tap to open.' });
        expect(pushCopy('fertilize', 'Tomatoes', 'en').title).toBe('🌱 Time to fertilize: Tomatoes');
        expect(pushCopy('note', 'Tomatoes', 'en')).toEqual({ title: '📝 Check-in due: Tomatoes', body: 'Check in on Tomatoes and add a note. Tap to open.' });
    });
    it('writes Danish', () => {
        expect(pushCopy('water', 'Tomater', 'da')).toEqual({ title: '💧 Tid til at vande: Tomater', body: 'Tid til at vande Tomater. Tryk for at åbne.' });
        expect(pushCopy('fertilize', 'Tomater', 'da')).toEqual({ title: '🌱 Tid til at gøde: Tomater', body: 'Tid til at gøde Tomater. Tryk for at åbne.' });
        expect(pushCopy('note', 'Tomater', 'da')).toEqual({ title: '📝 Tid til et tjek: Tomater', body: 'Tjek Tomater og skriv en note. Tryk for at åbne.' });
    });
    it('returns null for actions without reminders', () => {
        expect(pushCopy('prune', 'X', 'en')).toBeNull();
    });
    it('falls back to Danish unless the locale is en', () => {
        expect(pushLocale('en')).toBe('en');
        expect(pushLocale('da')).toBe('da');
        expect(pushLocale(null)).toBe('da');
        expect(pushLocale('fr')).toBe('da');
    });
});
```

- [ ] **Step 2: Run** `npx vitest run test/pushCopy.test.ts` — FAIL (module missing).

- [ ] **Step 3: Implement** `backend/src/services/pushCopy.ts`:

```ts
export type PushLocale = 'en' | 'da';

/** Same rule as the emails: English only when the user chose it. */
export function pushLocale(locale: string | null | undefined): PushLocale {
    return locale === 'en' ? 'en' : 'da';
}

const COPY: Record<PushLocale, Record<string, (name: string) => { title: string; body: string }>> = {
    en: {
        water:     n => ({ title: `💧 Time to water: ${n}`,     body: `Time to water ${n}. Tap to open.` }),
        fertilize: n => ({ title: `🌱 Time to fertilize: ${n}`, body: `Time to fertilize ${n}. Tap to open.` }),
        note:      n => ({ title: `📝 Check-in due: ${n}`,      body: `Check in on ${n} and add a note. Tap to open.` }),
    },
    da: {
        water:     n => ({ title: `💧 Tid til at vande: ${n}`, body: `Tid til at vande ${n}. Tryk for at åbne.` }),
        fertilize: n => ({ title: `🌱 Tid til at gøde: ${n}`,  body: `Tid til at gøde ${n}. Tryk for at åbne.` }),
        note:      n => ({ title: `📝 Tid til et tjek: ${n}`,  body: `Tjek ${n} og skriv en note. Tryk for at åbne.` }),
    },
};

/** Title and body of a reminder push, or null for an action type without reminders. */
export function pushCopy(actionType: string, plantName: string, locale: PushLocale): { title: string; body: string } | null {
    return COPY[locale][actionType]?.(plantName) ?? null;
}
```

- [ ] **Step 4: Run** the test — PASS.

- [ ] **Step 5: Failing scheduler test** — append to `backend/test/scheduler.test.ts` (import `UserSettings` from models):

```ts
    it("sends the push in the user's language", async () => {
        const a = await createUser('a@test.dk');
        const b = await createUser('b@test.dk');
        await UserSettings.create({ userId: a.userId, locale: 'en' });
        const pa = (await exec(ADD, { name: 'Mint' }, a)).data.addPlant.id;
        const pb = (await exec(ADD, { name: 'Mynte' }, b)).data.addPlant.id;
        const due = new Date(Date.now() - 3_600_000);
        await PlantReminder.create([
            { plantId: pa, userId: a.userId, actionType: 'water', intervalDays: 2, notifyTime: '08:00', nextDueAt: due, enabled: true },
            { plantId: pb, userId: b.userId, actionType: 'water', intervalDays: 2, notifyTime: '08:00', nextDueAt: due, enabled: true },
        ]);
        await tick();
        const titles = Object.fromEntries(send.mock.calls.map(([userId, p]: any) => [userId, p.title]));
        expect(titles[a.userId]).toBe('💧 Time to water: Mint');
        expect(titles[b.userId]).toBe('💧 Tid til at vande: Mynte');
    });
```

- [ ] **Step 6: Run** — FAIL (the scheduler sends English to both).

- [ ] **Step 7: Implement** in `reminderScheduler.ts`: delete `ACTION_COPY`; import `UserSettings` from `../models` and `pushCopy, pushLocale` from `./pushCopy`. After building `plantById`, load locales once:

```ts
        const userIds = Array.from(new Set(due.map(r => r.userId)));
        const settingsRows = await UserSettings.find({ userId: { $in: userIds } }).select('userId locale').lean();
        const localeByUser = new Map(settingsRows.map((s: any) => [s.userId, pushLocale(s.locale)]));
```

In the loop replace the `copy` lines and the payload's title/body:

```ts
            const copy = pushCopy(r.actionType, plant.name, localeByUser.get(r.userId) ?? pushLocale(null));
            if (!copy) continue;
            ...
                const result = await sendPushToUser(r.userId, {
                    title: copy.title,
                    body: copy.body,
                    tag: `reminder-${r._id}`,
                    url: `/plants/${r.plantId}`,
                    data: { plantId: r.plantId, actionType: r.actionType, reminderId: (r as any)._id.toString() },
                });
```

- [ ] **Step 8: Run** `npx vitest run test/scheduler.test.ts test/pushCopy.test.ts` — PASS.

- [ ] **Step 9: Checkpoint** — `npm test`, `npm run build`. Report; do not commit.

---

### Task 3: Backend error keys

**Files:**
- Modify: `backend/src/modules/plants/resolvers.ts`, `backend/src/modules/reminders/resolvers.ts`, `backend/src/modules/auth/resolvers.ts`, `backend/src/modules/ai/resolvers.ts`
- Modify tests: `backend/test/history.test.ts`, `backend/test/plants.test.ts`, plus any test found by the grep in Step 1
- Test: `backend/test/error-keys.test.ts` (new)

Mapping (user-facing only; **`backend/src/modules/admin/resolvers.ts` is not changed**):

| File | Old message | New |
|---|---|---|
| plants/resolvers.ts (all) | `'Plant not found'` | `'plant.notFound'` |
| plants/resolvers.ts | `'Plant not archived'` | `'plant.notArchived'` |
| reminders/resolvers.ts | `'Plant not found'` | `'plant.notFound'` |
| reminders/resolvers.ts | `'Reminder not found'` | `'reminder.notFound'` |
| reminders/resolvers.ts | `'Interval must be a whole number between 1 and 365 days'` | `'reminder.invalidInterval'` |
| reminders/resolvers.ts | `'notifyTime must be in HH:mm 24-hour format'` | `'reminder.invalidTime'` |
| auth/resolvers.ts | `'Password must be at least 8 characters'` | `'auth.passwordTooShort'` |
| auth/resolvers.ts | `'An account with that email already exists'` | `'auth.emailTaken'` |
| auth/resolvers.ts | `'Please enter a valid email address'` | `'auth.invalidEmail'` |
| auth/resolvers.ts | `'This reset link has expired'`, `'This verification link has expired'` | `'auth.linkExpired'` |
| auth/resolvers.ts | `'This reset link has already been used'`, `'This verification link has already been used'` | `'auth.linkUsed'` |
| auth/resolvers.ts | `'Invalid or expired reset link'`, `'Invalid or expired verification link'`, `'Reset token is required'`, `'Verification token is required'` | `'auth.linkInvalid'` |
| ai/resolvers.ts | `` `Please wait ${waitSec}s before refreshing again` `` | `'ai.refreshTooSoon'` |

- [ ] **Step 1: Find assertions** — `grep -rn "not found\|not archived\|already exists\|expired\|already been used\|at least 8\|valid email\|whole number\|HH:mm\|refreshing" backend/test`. Note every assertion that will need the new key.

- [ ] **Step 2: Failing test** — `backend/test/error-keys.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { createUser, exec } from './helpers';

const first = (res: any) => res.errors?.[0]?.message;

describe('user-facing errors are translation keys', () => {
    it('plant.notFound', async () => {
        const a = await createUser('a@test.dk');
        expect(first(await exec(`mutation { setPlantArchived(id: "000000000000000000000000", archived: true) { id } }`, {}, a))).toBe('plant.notFound');
    });
    it('auth.passwordTooShort and auth.emailTaken', async () => {
        expect(first(await exec(`mutation { register(email: "x@test.dk", password: "short") { token } }`, {}))).toBe('auth.passwordTooShort');
        await createUser('taken@test.dk');
        expect(first(await exec(`mutation { register(email: "taken@test.dk", password: "longenough1") { token } }`, {}))).toBe('auth.emailTaken');
    });
    it('auth.linkInvalid for an unknown reset token', async () => {
        expect(first(await exec(`mutation { resetPassword(token: "nope", newPassword: "longenough1") }`, {}))).toBe('auth.linkInvalid');
    });
});
```

Before running, check the real mutation names and return shapes in `backend/src/modules/auth/typeDefs.ts` (`register`, `resetPassword` and their arguments) and in `test/helpers.ts` (how `exec` is called without a user) and adjust the GraphQL text to match. Keep the expected messages.

- [ ] **Step 3: Run** `npx vitest run test/error-keys.test.ts` — FAIL (English messages).

- [ ] **Step 4: Replace the messages** per the mapping table. Update the assertions found in Step 1 (e.g. `history.test.ts:129-139` → `'plant.notArchived'` / `'plant.notFound'`; `plants.test.ts:33` → `'plant.notFound'`).

- [ ] **Step 5: Run** `npm test` — PASS.

- [ ] **Step 6: Checkpoint** — `npm run build`. Report; do not commit. (The frontend keys for these messages are added in Task 7.)

---

### Task 4: Re-time reminders on a timezone change

**Files:**
- Create: `backend/src/modules/reminders/retime.ts`
- Modify: `backend/src/modules/settings/resolvers.ts`, `backend/src/migrations/plantJournal.ts` (lines ~59–83)
- Test: `backend/test/retime.test.ts` (new); `backend/test/migration.test.ts` must stay green

- [ ] **Step 1: Failing test** — `backend/test/retime.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { createUser, exec, TestUser } from './helpers';
import { PlantReminder, UserSettings } from '../src/models';
import { retimeOne } from '../src/modules/reminders/retime';

const SET_ZONE = `mutation($tz: String) { updateUserSettings(timezone: $tz) { timezone } }`;
const ADD = `mutation { addPlant(name: "Basil", type: BASIL, plantedDate: "2026-04-01", count: 1) { id } }`;
const addPlant = async (u: TestUser) => (await exec(ADD, {}, u)).data.addPlant.id as string;

describe('retimeOne', () => {
    it('keeps the local date and time in the new zone', () => {
        // 2 Dec 08:00 Copenhagen (07:00Z) -> 2 Dec 08:00 Lisbon (08:00Z)
        expect(retimeOne(new Date('2026-12-02T07:00:00Z'), '08:00', 'Europe/Copenhagen', 'Europe/Lisbon').toISOString()).toBe('2026-12-02T08:00:00.000Z');
    });
    it('uses the new zone offset on a DST date', () => {
        // 25 Oct 08:00 CET Copenhagen (07:00Z) -> 25 Oct 08:00 New York (EDT, 12:00Z)
        expect(retimeOne(new Date('2026-10-25T07:00:00Z'), '08:00', 'Europe/Copenhagen', 'America/New_York').toISOString()).toBe('2026-10-25T12:00:00.000Z');
    });
});

describe('updateUserSettings timezone change', () => {
    it('re-times enabled reminders and leaves legacy rows alone', async () => {
        const a = await createUser('a@test.dk');
        await UserSettings.create({ userId: a.userId, timezone: 'Europe/Copenhagen' });
        const plantId = await addPlant(a);
        await PlantReminder.create({ plantId, userId: a.userId, actionType: 'water', intervalDays: 2, notifyTime: '08:00', nextDueAt: new Date('2026-12-02T07:00:00Z'), enabled: true });
        await PlantReminder.collection.insertOne({ plantId, userId: a.userId, actionType: 'fertilize', intervalDays: 14, nextDueAt: new Date('2026-12-05T10:00:00Z'), enabled: true });

        const res = await exec(SET_ZONE, { tz: 'Europe/Lisbon' }, a);
        expect(res.errors).toBeUndefined();
        expect((await PlantReminder.findOne({ plantId, actionType: 'water' }).lean())!.nextDueAt.toISOString()).toBe('2026-12-02T08:00:00.000Z');
        expect((await PlantReminder.findOne({ plantId, actionType: 'fertilize' }).lean())!.nextDueAt.toISOString()).toBe('2026-12-05T10:00:00.000Z');
    });

    it('writes nothing when the zone is unchanged or invalid', async () => {
        const a = await createUser('a@test.dk');
        await UserSettings.create({ userId: a.userId, timezone: 'Europe/Copenhagen' });
        const plantId = await addPlant(a);
        const due = new Date('2026-12-02T07:00:00Z');
        await PlantReminder.create({ plantId, userId: a.userId, actionType: 'water', intervalDays: 2, notifyTime: '08:00', nextDueAt: due, enabled: true });
        await exec(SET_ZONE, { tz: 'Europe/Copenhagen' }, a);
        await exec(SET_ZONE, { tz: 'Not/AZone' }, a);
        expect((await PlantReminder.findOne({ plantId }).lean())!.nextDueAt.toISOString()).toBe(due.toISOString());
    });

    it('treats a first zone as a change from Europe/Copenhagen', async () => {
        const a = await createUser('a@test.dk');
        const plantId = await addPlant(a);
        await PlantReminder.create({ plantId, userId: a.userId, actionType: 'water', intervalDays: 2, notifyTime: '08:00', nextDueAt: new Date('2026-12-02T07:00:00Z'), enabled: true });
        await exec(SET_ZONE, { tz: 'Europe/Lisbon' }, a);
        expect((await PlantReminder.findOne({ plantId }).lean())!.nextDueAt.toISOString()).toBe('2026-12-02T08:00:00.000Z');
    });
});
```

- [ ] **Step 2: Run** `npx vitest run test/retime.test.ts` — FAIL (module missing).

- [ ] **Step 3: Implement** `backend/src/modules/reminders/retime.ts`:

```ts
import { PlantReminder } from '../../models';
import { NOTIFY_TIME_PATTERN, atLocalTime, resolveTimeZone, wallClock, zonedTimeToUtc } from './schedule';

/**
 * The instant showing `notifyTime` in `toZone` on the local day that `dueAt`
 * falls on in `fromZone`. With fromZone === toZone this is the 3B migration's
 * "keep the due day, move the time".
 */
export function retimeOne(dueAt: Date, notifyTime: string, fromZone: string, toZone: string): Date {
    const from = resolveTimeZone(fromZone);
    const to = resolveTimeZone(toZone);
    if (from === to) return atLocalTime(dueAt, notifyTime, to);
    const [hh, mm] = notifyTime.split(':').map(Number);
    const d = wallClock(dueAt, from);
    return zonedTimeToUtc(d.year, d.month, d.day, hh, mm, to);
}

/**
 * After a user's zone changes, every enabled reminder with a time keeps its
 * local due day and time in the new zone. Rows without a valid notifyTime
 * (legacy) are left alone. Returns the number of rows written.
 */
export async function retimeReminders(userId: string, fromZone: string, toZone: string): Promise<number> {
    const reminders = await PlantReminder.find({ userId, enabled: true }).select('nextDueAt notifyTime').lean();
    let written = 0;
    for (const r of reminders) {
        if (typeof r.notifyTime !== 'string' || !NOTIFY_TIME_PATTERN.test(r.notifyTime) || !r.nextDueAt) continue;
        const current = new Date(r.nextDueAt);
        const next = retimeOne(current, r.notifyTime, fromZone, toZone);
        if (next.getTime() === current.getTime()) continue;
        await PlantReminder.updateOne({ _id: (r as any)._id }, { $set: { nextDueAt: next } });
        written++;
    }
    return written;
}
```

- [ ] **Step 4: Wire into `updateUserSettings`** (`backend/src/modules/settings/resolvers.ts`). Import `retimeReminders` from `../reminders/retime` and `resolveTimeZone` from `../reminders/schedule`. Before `findOneAndUpdate`, read the previous zone only when a zone was accepted:

```ts
            const previousZone = $set.timezone !== undefined
                ? resolveTimeZone((await UserSettings.findOne({ userId: user.userId }).select('timezone').lean())?.timezone)
                : null;
```

After `findOneAndUpdate`:

```ts
            if (previousZone && $set.timezone && resolveTimeZone($set.timezone) !== previousZone) {
                // Never fail a settings save because of reminders.
                try { await retimeReminders(user.userId, previousZone, $set.timezone); }
                catch (err) { console.error('Re-timing reminders after a zone change failed:', err); }
            }
```

- [ ] **Step 5: Refactor the migration** (`plantJournal.ts`): import `retimeOne` from `../modules/reminders/retime`; replace `const nextDueAt = current ? atLocalTime(current, notifyTime, zone) : null;` with `const nextDueAt = current ? retimeOne(current, notifyTime, zone, zone) : null;`. Remove `atLocalTime` from that file's imports if it is no longer used.

- [ ] **Step 6: Run** `npx vitest run test/retime.test.ts test/migration.test.ts test/settings.test.ts` — PASS.

- [ ] **Step 7: Checkpoint** — `npm test`, `npm run build`. Report; do not commit.

---

### Task 5: Remove `disableAllReminders`

**Files:**
- Modify: `backend/src/modules/reminders/typeDefs.ts` (line ~34), `backend/src/modules/reminders/resolvers.ts` (line ~70)
- Modify: `backend/test/schema-fields.test.ts` (line 10), `backend/test/schema-removals.test.ts`

- [ ] **Step 1: Failing test** — in `schema-removals.test.ts`, add `'disableAllReminders'` to the `it.each` list. In `schema-fields.test.ts` remove `'disableAllReminders'` from the mutation list.
- [ ] **Step 2: Run** `npx vitest run test/schema-removals.test.ts` — FAIL.
- [ ] **Step 3:** Delete the `disableAllReminders: Int!` line from `typeDefs.ts` and the `disableAllReminders` resolver from `resolvers.ts`. Delete any test that calls it (`grep -rn disableAllReminders backend/test`). Confirm `grep -rn disableAllReminders frontend/src` returns nothing.
- [ ] **Step 4: Run** `npm test` — PASS.
- [ ] **Step 5: Checkpoint** — `npm run build`. Report; do not commit.

---

### Task 6: Language service — dayjs locale, `<html lang>`, locale sync

**Files:**
- Create: `frontend/src/app/core/services/language.service.ts`, `frontend/src/app/core/services/language.service.spec.ts`
- Modify: `frontend/src/app/app.config.ts`, `frontend/src/app/core/services/user-settings.service.ts`

- [ ] **Step 1: Failing test** — `language.service.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import dayjs from 'dayjs';
import { applyLanguage } from './language.service';

describe('applyLanguage', () => {
  it('sets the dayjs locale and the page language', () => {
    applyLanguage('da');
    expect(dayjs('2026-12-01').format('MMMM dddd')).toBe('december tirsdag');
    expect(document.documentElement.lang).toBe('da');
    applyLanguage('en');
    expect(dayjs('2026-12-01').format('MMMM dddd')).toBe('December Tuesday');
    expect(document.documentElement.lang).toBe('en');
  });
});
```

- [ ] **Step 2: Run** (PowerShell) `cd frontend; npx ng test --watch=false` — FAIL (module missing).

- [ ] **Step 3: Implement** `language.service.ts`:

```ts
import { DestroyRef, Injectable, inject } from '@angular/core';
import { TranslocoService } from '@jsverse/transloco';
import dayjs from 'dayjs';
import 'dayjs/locale/da';

/** dayjs month/weekday names and the page language follow the app language. */
export function applyLanguage(lang: string): void {
  dayjs.locale(lang === 'da' ? 'da' : 'en');
  document.documentElement.lang = lang;
}

@Injectable({ providedIn: 'root' })
export class LanguageService {
  private transloco = inject(TranslocoService);

  constructor() {
    applyLanguage(this.transloco.getActiveLang());
    const sub = this.transloco.langChanges$.subscribe(applyLanguage);
    inject(DestroyRef).onDestroy(() => sub.unsubscribe());
  }
}
```

- [ ] **Step 4: Start it at boot** — in `app.config.ts` add a second initializer: `provideAppInitializer(() => { inject(LanguageService); }),` (import `LanguageService`).

- [ ] **Step 5: Locale sync** — in `user-settings.service.ts` `loadFromBackend`, right after `this.syncBrowserTimezone(s.timezone);` add `this.syncLocale(s.locale);` and the method:

```ts
  /** Accounts with no saved language get the one the app is showing, so pushes and emails match. */
  private syncLocale(stored: string | null): void {
    if (stored) return;
    const active = this.transloco.getActiveLang();
    this.locale.set(active);
    this.persist({ locale: active }, true);
  }
```

- [ ] **Step 6: Run** frontend tests — PASS. Manually: `grep -rn "Intl.DateTimeFormat(this.transloco" frontend/src/app` — History's `monthLabel` may stay (it already uses the active language).

- [ ] **Step 7: Checkpoint** — tests, `npx ng build`. Report; do not commit.

---

### Task 7: `errorKey`, auth screens and backend error keys in en/da

**Files:**
- Create: `frontend/src/app/core/utils/error-key.ts`, `error-key.spec.ts`
- Modify: `frontend/src/app/features/auth/{login,register,forgot-password,reset-password,verify-email}.component.ts`, `frontend/src/app/features/settings/settings.component.ts` (lines ~552, ~603)
- Modify: `frontend/public/i18n/en.json`, `da.json`

- [ ] **Step 1: Failing test** — `error-key.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { errorKey } from './error-key';

describe('errorKey', () => {
  it('passes backend keys through', () => {
    expect(errorKey(new Error('auth.emailTaken'))).toBe('auth.emailTaken');
    expect(errorKey(new Error('plant.notFound'))).toBe('plant.notFound');
    expect(errorKey(new Error('reminder.invalidTime'))).toBe('reminder.invalidTime');
  });
  it('falls back for plain messages and network errors', () => {
    expect(errorKey(new Error('Plant not found'))).toBe('common.genericError');
    expect(errorKey(new TypeError('Failed to fetch'))).toBe('common.genericError');
    expect(errorKey(undefined)).toBe('common.genericError');
  });
  it('uses a custom fallback', () => {
    expect(errorKey(new Error('boom'), 'auth.loginFailed')).toBe('auth.loginFailed');
  });
});
```

- [ ] **Step 2: Run** — FAIL.

- [ ] **Step 3: Implement** `error-key.ts`:

```ts
const BACKEND_KEY = /^(auth|account|plant|reminder|ai)\.[A-Za-z]+$/;

/** The translation key for an error: the backend's key when it sent one, else `fallback`. */
export function errorKey(err: unknown, fallback = 'common.genericError'): string {
  const msg = String((err as { message?: unknown } | null | undefined)?.message ?? '');
  return BACKEND_KEY.test(msg) ? msg : fallback;
}
```

- [ ] **Step 4: Translation keys.** Add to `en.json` / `da.json` (create the `plant`, `reminder`, `ai` top-level objects; `auth.passwordTooShort` already exists — keep it):

| Key | en | da |
|---|---|---|
| `common.genericError` | Something went wrong. Try again. | Noget gik galt. Prøv igen. |
| `common.saved` | Saved ✓ | Gemt ✓ |
| `auth.emailTaken` | An account with that email already exists. | Der findes allerede en konto med den e-mail. |
| `auth.invalidEmail` | Enter a valid email address. | Skriv en gyldig e-mailadresse. |
| `auth.linkExpired` | This link has expired. Ask for a new one. | Linket er udløbet. Bed om et nyt. |
| `auth.linkUsed` | This link has already been used. | Linket er allerede brugt. |
| `auth.linkInvalid` | This link isn't valid. Ask for a new one. | Linket er ikke gyldigt. Bed om et nyt. |
| `auth.enterEmail` | Enter your email. | Skriv din e-mail. |
| `auth.resetFailed` | Couldn't reset the password. Try again. | Kunne ikke nulstille adgangskoden. Prøv igen. |
| `auth.resetLinkFailed` | Couldn't send the reset link. Try again. | Kunne ikke sende linket. Prøv igen. |
| `plant.notFound` | This planting no longer exists. | Plantningen findes ikke længere. |
| `plant.notArchived` | This planting isn't archived. | Plantningen er ikke arkiveret. |
| `reminder.notFound` | This reminder no longer exists. | Påmindelsen findes ikke længere. |
| `reminder.invalidInterval` | Choose between 1 and 365 days. | Vælg mellem 1 og 365 dage. |
| `reminder.invalidTime` | Enter a time as HH:mm. | Skriv tiden som TT:mm. |
| `ai.refreshTooSoon` | Wait a moment before refreshing again. | Vent lidt, før du opdaterer igen. |

- [ ] **Step 5: Use it on the screens.**
  - `forgot-password.component.ts`: `'Please enter your email'` → `this.transloco.translate('auth.enterEmail')`; the catch → `this.error.set(this.transloco.translate(errorKey(err, 'auth.resetLinkFailed')))`.
  - `reset-password.component.ts`: `'Please fill in both fields'` → `t('auth.fillAllFields')`; `'Password must be at least 8 characters'` → `t('auth.passwordTooShort')`; `'Passwords do not match'` → `t('auth.passwordsDontMatch')`; the catch → `errorKey(err, 'auth.resetFailed')` translated. Inject `TranslocoService` if the component does not have it.
  - `login.component.ts` (~148, ~164), `register.component.ts` (~168, ~200): replace the `msg.startsWith('auth.') ? msg : X` logic with `errorKey(err, X)`.
  - `verify-email.component.ts`: wherever `err.message` is shown, show `transloco.translate(errorKey(err, 'common.genericError'))`.
  - `settings.component.ts` (~552, ~603): replace the `startsWith` logic with `errorKey(err, 'settings.exportFailed')` / `errorKey(err, 'settings.deleteAccountFailed')`.
  - Then `grep -rn "error.set('[A-Z]" frontend/src/app/features` must return nothing.

- [ ] **Step 6: Run** frontend tests and `node scripts/find-unused-i18n.mjs` (no only-in-en/only-in-da; the new `plant.`/`reminder.`/`ai.` keys may show as unused until Task 14 adds the backend scan — that is expected).

- [ ] **Step 7: Checkpoint** — tests, build. Report; do not commit.

---

### Task 8: Weather labels in both languages; Home card shows rain and tonight

**Files:**
- Modify: `frontend/src/app/core/services/weather.service.ts`, `frontend/src/app/core/utils/weather-risk.ts` (`DailyForecast.conditionLabel`), `frontend/src/app/features/forecast/forecast.component.ts` (lines ~14, ~69, ~134), `frontend/src/app/features/home/home.component.ts` (lines ~86–112)
- Create: `frontend/src/app/core/services/weather.service.spec.ts`
- Modify: i18n files

- [ ] **Step 1: Failing test** — `weather.service.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { weatherInfo } from './weather.service';

describe('weatherInfo', () => {
  it('returns translation keys', () => {
    expect(weatherInfo(0)).toEqual({ labelKey: 'weather.code.clear', icon: '☀️' });
    expect(weatherInfo(45).labelKey).toBe('weather.code.fog');
    expect(weatherInfo(63).labelKey).toBe('weather.code.rain');
    expect(weatherInfo(95).labelKey).toBe('weather.code.thunder');
  });
});
```

- [ ] **Step 2: Run** — FAIL (`weatherInfo` not exported / returns `label`).

- [ ] **Step 3: Implement.** Export `weatherInfo` returning `{ labelKey, icon }` with keys `weather.code.clear` (0), `mainlyClear` (1), `partlyCloudy` (2), `overcast` (3), `fog` (≤48), `drizzle` (≤55), `rain` (≤65), `snow` (≤77), `rainShowers` (≤82), `snowShowers` (≤86), `thunder` (else). Rename `conditionLabel` → `conditionKey` in `WeatherData`, `DailyForecast` and the forecast component's card type; templates render `{{ t(w.conditionKey) }}` / `{{ t(card.conditionKey) }}`.

  In `WeatherData` remove `humidity`, `pressure`, `cloudCover`; add `rainToday: number` and `tonightLow: number`. The current-weather URL becomes:

```ts
        `&current=temperature_2m,weather_code,wind_speed_10m` +
        `&daily=sunrise,sunset,precipitation_sum,temperature_2m_min&forecast_days=2&wind_speed_unit=ms&timezone=auto`
```

  and the mapping sets `rainToday: Math.round((data.daily.precipitation_sum?.[0] ?? 0) * 10) / 10` and `tonightLow: Math.round(data.daily.temperature_2m_min?.[1] ?? data.daily.temperature_2m_min?.[0])` (the coming night's low falls in the early hours of tomorrow).

  Home card: the three tiles become Rain · Tonight · Wind:

```html
            <div>
              <div class="font-h2 text-gw-text tabular-nums">{{ w.rainToday }} <span class="text-[11px] text-gw-muted">mm</span></div>
              <div class="text-[10px] text-gw-muted mt-0.5 flex items-center justify-center gap-1"><span>🌧️</span>{{ t('home.rainToday') }}</div>
            </div>
            <div class="border-l border-gw-border">
              <div class="font-h2 text-gw-text tabular-nums">{{ w.tonightLow }}<span class="text-[11px] text-gw-muted">°C</span></div>
              <div class="text-[10px] text-gw-muted mt-0.5 flex items-center justify-center gap-1"><span>🌙</span>{{ t('home.tonightLow') }}</div>
            </div>
            <div class="border-l border-gw-border">
              <!-- existing wind tile unchanged -->
            </div>
```

- [ ] **Step 4: Keys.** Add `weather.code.*` (en: Clear sky, Mainly clear, Partly cloudy, Overcast, Fog, Drizzle, Rain, Snow, Rain showers, Snow showers, Thunderstorm; da: Klart, Overvejende klart, Delvis skyet, Overskyet, Tåge, Støvregn, Regn, Sne, Regnbyger, Snebyger, Tordenvejr), `home.rainToday` (Rain today / Regn i dag), `home.tonightLow` (Tonight / I nat). Delete `home.humidity` and `home.pressure` from both files.

- [ ] **Step 5: Run** frontend tests, `npx ng build`, i18n script (no only-in-en/da; `weather.code.*` keys are referenced literally in `weather.service.ts`).

- [ ] **Step 6: Checkpoint.** Report; do not commit.

---

### Task 9: Plurals

**Files:**
- Create: `frontend/src/app/core/utils/plural.ts`, `plural.spec.ts`
- Modify: `frontend/scripts/find-unused-i18n.mjs`; i18n files; callers: `features/history/history.component.ts` (26, 39), `features/plants/plants.component.ts` (32, 163, 223), `features/plants/plant-detail.component.ts` (267), `features/plants/plant-detail/plant-reminders.component.ts` (73, 152), `features/plants/quick-log-sheet.component.ts` (20, 95), `features/home/home.component.ts` (212 and the `home.todayCount` caller), `features/calendar/calendar.component.ts` (`selectedDayCountLabel`, `cellCountLabel`)

- [ ] **Step 1: Failing test** — `plural.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { pluralKey } from './plural';

describe('pluralKey', () => {
  it('uses the One key for exactly one', () => {
    expect(pluralKey('history.plantCount', 1)).toBe('history.plantCountOne');
    expect(pluralKey('history.plantCount', 0)).toBe('history.plantCount');
    expect(pluralKey('history.plantCount', 2)).toBe('history.plantCount');
  });
});
```

- [ ] **Step 2: Run** — FAIL.

- [ ] **Step 3: Implement** `plural.ts`:

```ts
/** `{key}One` for exactly one, else `key` (keys follow the `plants.plantCountOne` convention). */
export function pluralKey(key: string, n: number): string {
  return n === 1 ? `${key}One` : key;
}
```

- [ ] **Step 4: Keys.** Add `One` siblings (en / da):

| Key | en | da |
|---|---|---|
| `history.subtitleOne` | 1 archived plant | 1 arkiveret plante |
| `history.plantCountOne` | 1 plant | 1 plante |
| `plants.archiveConfirmTitleOne` | Archive 1 plant? | Arkivér 1 plante? |
| `reminders.dayCountOne` | 1 day | 1 dag |
| `reminders.dueInDaysOne` | Due in 1 day | Om 1 dag |
| `quickLog.logForNOne` | Log {{ action }} for 1 plant | Log {{ action }} for 1 plante |
| `quickLog.toastOne` | {{ verb }} logged for 1 plant | {{ verb }} logget for 1 plante |
| `home.needsAttentionBodyOne` | 1 reminder due today. | 1 påmindelse skal udføres i dag. |
| `home.todayCountOne` | 1 due | 1 forfalden |

  Change the plural forms: `quickLog.toast` → "{{ verb }} logged for {{ n }} plants" / "{{ verb }} logget for {{ n }} planter"; `home.needsAttentionBody` → "{{ n }} reminders due today." / "{{ n }} påmindelser skal udføres i dag.".

- [ ] **Step 5: Callers.** Replace each call with `t(pluralKey('<key>', n), { n, ... })` (in TS: `this.transloco.translate(pluralKey(...), {...})`). Existing `n === 1 ? t('plants.plantCountOne') : t('plants.plantCount', { n })` and the calendar `eventCountOne` branches become `pluralKey` calls too (keep `calendar.noEvents` for 0).

- [ ] **Step 6: Script rule.** In `find-unused-i18n.mjs`, treat `xOne` as used when `x` is used:

```js
const isUsed = k => code.includes(`'${k}'`) || code.includes(`"${k}"`) || code.includes(`\`${k}\``);
const unused = enKeys.filter(k => !isUsed(k)
  && !(k.endsWith('One') && isUsed(k.slice(0, -3)))
  && !DYNAMIC_PREFIXES.some(p => k.startsWith(p)));
```

- [ ] **Step 7: Run** tests, build, i18n script.

- [ ] **Step 8: Checkpoint.** Report; do not commit.

---

### Task 10: Calendar — upcoming list, week strip, Today button

**Files:**
- Create: `frontend/src/app/core/utils/calendar.ts`, `calendar.spec.ts`
- Modify: `frontend/src/app/features/calendar/calendar.component.ts`; i18n files

- [ ] **Step 1: Failing test** — `calendar.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import dayjs from 'dayjs';
import { upcomingWindow, canMarkDone } from './calendar';

describe('upcomingWindow', () => {
  it('runs from tomorrow 00:00 for 7 days, whatever week is shown', () => {
    const w = upcomingWindow(dayjs('2026-12-03T15:00:00'));
    expect(dayjs(w.from).format('YYYY-MM-DD HH:mm')).toBe('2026-12-04 00:00');
    expect(dayjs(w.to).format('YYYY-MM-DD HH:mm')).toBe('2026-12-10 23:59');
  });
});

describe('canMarkDone', () => {
  const now = dayjs('2026-12-03T15:00:00');
  const ev = (type: string, at: string, status: 'upcoming' | 'completed' = 'upcoming') => ({ type, status, scheduledAt: new Date(at) });
  it('is true for due water and fertilize reminders today or earlier', () => {
    expect(canMarkDone(ev('water', '2026-12-03T20:00:00'), now)).toBe(true);
    expect(canMarkDone(ev('fertilize', '2026-12-01T08:00:00'), now)).toBe(true);
  });
  it('is false for later days, notes and completed events', () => {
    expect(canMarkDone(ev('water', '2026-12-04T08:00:00'), now)).toBe(false);
    expect(canMarkDone(ev('note', '2026-12-03T08:00:00'), now)).toBe(false);
    expect(canMarkDone(ev('water', '2026-12-03T08:00:00', 'completed'), now)).toBe(false);
  });
});
```

- [ ] **Step 2: Run** — FAIL.

- [ ] **Step 3: Implement** `calendar.ts`:

```ts
import dayjs, { Dayjs } from 'dayjs';

/** "Next 7 days": tomorrow 00:00 to the end of the 7th day, independent of the visible week. */
export function upcomingWindow(now: Dayjs = dayjs()): { from: Date; to: Date } {
  const from = now.add(1, 'day').startOf('day');
  return { from: from.toDate(), to: from.add(6, 'day').endOf('day').toDate() };
}

/** A reminder that is due (today or earlier) and is one you can log from the Calendar. */
export function canMarkDone(e: { type: string; status: string; scheduledAt: Date }, now: Dayjs = dayjs()): boolean {
  return e.status === 'upcoming'
    && (e.type === 'water' || e.type === 'fertilize')
    && !dayjs(e.scheduledAt).isAfter(now.endOf('day'));
}
```

- [ ] **Step 4: Component changes** in `calendar.component.ts`:
  - New signal `upcoming = signal<PlantEvent[]>([])`. `load()` makes two requests: the visible week (`weekStart` → `weekStart + 6 days end of day`) into `events`, and `upcomingWindow()` into `upcoming`; `loading` stays true until both finish (use `forkJoin` from rxjs); `loadError` if either fails.
  - `upcomingEvents` computed: `upcoming()` filtered by the type chip, `status === 'upcoming'`, sliced to 6. Remove the old date-window logic.
  - Week strip cell: drop the weekend red classes (`text-gw-red-dark` on weekend in the strip and in "other days" rows); weekend cells use the normal `text-gray-700`. Today: add `[class.ring-2]="cell.isToday && !cell.isSelected"` `[class.ring-gw-green]="cell.isToday && !cell.isSelected"`, `[attr.aria-current]="cell.isToday ? 'date' : null"`, and a `<span class="sr-only">{{ t('calendar.today') }}</span>` inside today's cell. Remove the `isWeekend` field if nothing uses it.
  - Header: the month button becomes `<p class="mt-0.5 text-[12px] text-gray-500">{{ monthLabel() }}</p>`. Add `isCurrentWeek = computed(() => dayjs(this.weekStart()).isSame(dayjs().startOf('isoWeek'), 'day'))` and, before the arrows, `@if (!isCurrentWeek()) { <button type="button" (click)="resetToThisWeek()" class="h-10 px-3 bg-white shadow-gw-sm rounded-xl text-[12px] font-medium text-gw-green-dark">{{ t('calendar.today') }}</button> }`.
  - Completed rows: in the selected-day list, when `e.status === 'completed'` show `✓` before the action label; the status pill for upcoming uses an outline (`border border-gw-amber-dark text-gw-amber-dark bg-transparent`).
- [ ] **Step 5: Keys** — `calendar.today` (Today / I dag). Remove `calendar.upcomingSubtitle` if its text claimed something now untrue — check its value; keep it if it reads "Next 7 days"-style.
- [ ] **Step 6: Run** tests, build, i18n script.
- [ ] **Step 7: Checkpoint.** Report; do not commit.

---

### Task 11: Calendar — Done and Undo

**Files:**
- Modify: `frontend/src/app/features/calendar/calendar.component.ts`
- Uses: `PlantActionService.log(plantId, type)` and `.remove(id)` (`frontend/src/app/core/services/plant-action.service.ts:111,120`), `ToastService`, `PLANT_ACTION_META`, `canMarkDone` (Task 10)

- [ ] **Step 1: Row structure.** In the selected-day list, the row becomes a `div` container (`flex items-center`) holding the existing `<a [routerLink]>` (now `flex-1 min-w-0`, same content) and, when `canMarkDone(e)` is true, a sibling button:

```html
                  @if (isDone(e)) {
                    <!-- inline undo bar replaces the button for 5 s -->
                  } @else if (canDone(e)) {
                    <button type="button" (click)="markDone(e)" [disabled]="busy().has(e.id)"
                            [attr.aria-busy]="busy().has(e.id)"
                            [attr.aria-label]="t('calendar.doneFor', { action: t('plantDetail.action.' + e.type), name: e.plantName })"
                            class="mr-3 min-h-11 px-3 rounded-lg bg-gw-green-light text-gw-green-dark text-[13px] font-semibold shrink-0">
                      ✓ {{ t('calendar.done') }}
                    </button>
                  }
```

- [ ] **Step 2: State and actions** in the class:

```ts
  private actions = inject(PlantActionService);
  private toast = inject(ToastService);
  busy = signal<Set<string>>(new Set());
  /** Event id → the logged action, shown as "Watered · Undo" for 5 s. */
  logged = signal<{ eventId: string; actionId: string; type: string } | null>(null);
  private undoTimer?: ReturnType<typeof setTimeout>;

  canDone(e: PlantEvent) { return canMarkDone(e); }
  isDone(e: PlantEvent) { return this.logged()?.eventId === e.id; }

  markDone(e: PlantEvent) {
    if (this.busy().has(e.id)) return;
    this.busy.update(s => new Set(s).add(e.id));
    this.actions.log(e.plantId, e.type as PlantActionType).subscribe({
      next: a => {
        this.busy.update(s => { const n = new Set(s); n.delete(e.id); return n; });
        clearTimeout(this.undoTimer);
        this.logged.set({ eventId: e.id, actionId: a.id, type: e.type });
        this.undoTimer = setTimeout(() => { this.logged.set(null); this.load(); }, 5000);
      },
      error: err => {
        console.error('Failed to log from the calendar:', err);
        this.busy.update(s => { const n = new Set(s); n.delete(e.id); return n; });
        this.toast.error('common.saveFailed');
      },
    });
  }

  undo() {
    const l = this.logged();
    if (!l) return;
    clearTimeout(this.undoTimer);
    this.logged.set(null);
    this.actions.remove(l.actionId).subscribe({
      next: () => this.load(),
      error: err => { console.error('Undo failed:', err); this.toast.error('common.deleteFailed'); this.load(); },
    });
  }
```

  Register `inject(DestroyRef).onDestroy(() => clearTimeout(this.undoTimer))` in the constructor. The undo bar markup (in the `@if (isDone(e))` branch):

```html
                    <span class="mr-3 flex items-center gap-2 text-[13px] text-gw-green-dark shrink-0" role="status">
                      {{ actionEmoji(e.type) }} {{ t('plantDetail.logged.' + e.type) }} ·
                      <button type="button" (click)="undo()" class="min-h-11 px-2 font-medium underline underline-offset-2">{{ t('common.undo') }}</button>
                    </span>
```

  Check the field name of the returned action id in `plant-action.service.ts` (`PlantAction.id`) and the import path of `PlantActionType`.

- [ ] **Step 3: Keys** — `calendar.done` (Done / Udført), `calendar.doneFor` ("Mark {{ action }} done for {{ name }}" / "Markér {{ action }} udført for {{ name }}").
- [ ] **Step 4: Run** tests, build, i18n script.
- [ ] **Step 5: Checkpoint.** Report; do not commit.

---

### Task 12: Saved toast, History summary line, Water colour

**Files:**
- Modify: `frontend/src/app/core/services/user-settings.service.ts` (`persist`), `frontend/src/app/features/history/history.component.ts` (`ratingLine` and template ~58–63), `frontend/src/app/core/constants/plant-actions.ts`; i18n files

- [ ] **Step 1: Saved toast.** In `persist`, after syncing state on success: `if (!silent) this.toast.success('common.saved');` (key added in Task 7). Check every `persist(..., true)` caller is a background sync (timezone, locale, location mirror) and every user-driven setter uses the default `silent = false`.
- [ ] **Step 2: History.** Extend the summary: add `history.growAgain` ("Grow next season: {{ answer }}" / "Dyrk igen næste sæson: {{ answer }}"). In `ratingLine`, after the ratings: `if (h.recommendation) parts.push(t('history.growAgain', { answer: t('harvest.rec.' + h.recommendation) }));`. Below the rating line in the template:

```html
                          @if (h.notes) {
                            <p class="text-[11px] text-gw-muted mt-0.5 line-clamp-2">{{ h.notes }}</p>
                          }
```

  Keep the `Rate harvest` button rule as is (shown only without a summary).
- [ ] **Step 3: Water colour.** In `PLANT_ACTION_META.water`: `activeClass: 'border-gw-blue-light bg-gw-blue-light/60'`, `iconBg: 'bg-gw-blue-light'`.
- [ ] **Step 4: Run** tests, build, i18n script.
- [ ] **Step 5: Checkpoint.** Report; do not commit.

---

### Task 13: One loading indicator

**Files:**
- Create: `frontend/src/app/shared/components/atoms/loading.component.ts`
- Modify: Home, Plants, plant page, Calendar, History, Forecast, Admin components (find ad-hoc loading with `grep -rn "loading()" frontend/src/app/features` and `t('common.loading')`, `t('calendar.loading')`, `home.loadingWeather`)

- [ ] **Step 1: Component:**

```ts
import { Component, DestroyRef, inject, input, signal } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';

/** The one loading state: a spinner and a label, shown after 200 ms so quick loads don't flicker. */
@Component({
  selector: 'app-loading',
  imports: [TranslocoDirective],
  template: `
    <div role="status" class="flex items-center justify-center gap-2 py-8 text-[13px] text-gw-muted" *transloco="let t">
      @if (visible()) {
        <span class="w-4 h-4 rounded-full border-2 border-gw-border border-t-gw-green-dark animate-spin" aria-hidden="true"></span>
        <span>{{ t(label()) }}</span>
      }
    </div>
  `,
})
export class LoadingComponent {
  label = input('common.loading');
  visible = signal(false);
  constructor() {
    const timer = setTimeout(() => this.visible.set(true), 200);
    inject(DestroyRef).onDestroy(() => clearTimeout(timer));
  }
}
```

- [ ] **Step 2: Replace** each ad-hoc loading paragraph with `<app-loading />` (or `<app-loading label="home.loadingWeather" />` on the weather card). Screens that wait for data with no indicator today (Plants and History before `plantService` has loaded — check for a `loaded`/`loading` signal on `PlantService`; if none exists, add `loaded = signal(false)` set after the first successful or failed load) show `<app-loading />` until loaded. Remove `calendar.loading` if it becomes unused.
- [ ] **Step 3: Run** tests, build, i18n script.
- [ ] **Step 4: Checkpoint.** Report; do not commit.

---

### Task 14: Cleanup and stricter translation check

**Files:**
- Modify: `frontend/src/app/core/services/plant.service.ts` (delete `getAgeLabel`, `getAgeShort`, ~385–401)
- Delete: `frontend/src/app/shared/components/atoms/today-card.component.ts`
- Modify: `frontend/scripts/find-unused-i18n.mjs`; i18n files

- [ ] **Step 1:** Delete the two methods and `today-card.component.ts` (confirm no imports: `grep -rn "today-card\|getAge" frontend/src`). Delete the `age` object and every `reminders.alert*` key from both files.
- [ ] **Step 2: Scan the backend too.** In the script, after `walk(join(root, 'src'));` add `walk(join(root, '..', 'backend', 'src'));`.
- [ ] **Step 3: Narrow the prefixes.** Replace `DYNAMIC_PREFIXES` with only the prefixes that are really built at runtime. Start from:

```js
const DYNAMIC_PREFIXES = [
  'cropPlural.', 'plantTypes.', 'plantTypeGroups.', 'settings.tab.', 'plants.sortBy.',
  'forecast.alert.', 'forecast.badge.', 'forecast.risk.', 'forecast.action.', 'home.greeting.',
  'legal.', 'privacy.', 'terms.',
  'calendar.weekday.', 'calendar.status.', 'season.phase.',
  'plantDetail.action.', 'plantDetail.logged.', 'plantDetail.history.',
  'harvest.rec.', 'harvest.tasteScale.', 'harvest.fertilityScale.',
  'addPlanting.reminder.', 'addPlanting.seed',
];
```

  Run the script. For every key reported unused, `grep -rn` its last segment and its parent prefix in `frontend/src`: if it is built dynamically (e.g. `t('plantCare.' + x)`), add that exact prefix to the list; otherwise delete the key from **both** files. Repeat until 0 / 0 / 0. Update the comment at the top of the script (backend error keys are now found by the backend scan).
- [ ] **Step 4: Run** frontend tests and build.
- [ ] **Step 5: Checkpoint.** Report the list of deleted keys; do not commit.

---

### Task 15: Final verification and phone check

- [ ] **Step 1:** Backend: `npm test`, `npm run build`. Frontend (PowerShell): `npx ng test --watch=false`, `npx ng build`. i18n: 0 / 0 / 0.
- [ ] **Step 2:** Restart the backend dev server (it does not hot-reload): stop the process on port 4000, then `cd backend; npm run dev` in the background. The frontend dev server on 4200 hot-reloads.
- [ ] **Step 3: Phone check** (headless Chrome via puppeteer-core in the scratchpad, 360×740, Chrome at `C:/Program Files/Google/Chrome/Application/chrome.exe`). Register a throwaway account and **save its credentials to a file immediately**; delete it at the end with `deleteMyAccount(password:)` even if a step fails. Never mint tokens. Checks:
  1. Calendar: Done on a due water reminder shows "Watered · Undo"; Undo restores the reminder (its due date on the plant page is back).
  2. Page to next week: "Next 7 days" is unchanged; the Today button appears and returns to this week.
  3. Today is marked; weekend dates are not red.
  4. Danish: calendar month and weekday names are Danish, `document.documentElement.lang === 'da'`, Home weather card shows Regn i dag and I nat.
  5. A settings change shows "Saved ✓" / "Gemt ✓".
  6. A planting with count 1 reads "1 plant" / "1 plante".
  7. Forgot password with an invalid address shows the Danish error.
- [ ] **Step 4:** Add a pass 3C-1 note to `docs/superpowers/specs/2026-11-26-ux-audit-report.md` under the existing pass notes (findings 24, 25, 27, 38, 44, 45, 46 addressed; 3C-2 remains for 28–33, 42, 43).
- [ ] **Step 5: Checkpoint** — report results with evidence; do not commit.
