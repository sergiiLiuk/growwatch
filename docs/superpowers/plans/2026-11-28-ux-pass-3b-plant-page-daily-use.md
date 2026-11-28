# UX Pass 3B: The Plant Page and Daily Use — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A returning grower opens a planting and logs care without scrolling, with one entry per tap and a "Watered · Undo" bar. The Reminders section is always there, says plainly when notifications are off and asks for permission in place. Reminders fire at 08:00 (or the chosen time) in the user's own time zone, and skip archived plantings. Archive comes before Delete everywhere; ratings are optional and can be added later from History. Back returns to the previous screen.

**Architecture:** Backend: `computeNextDueAt` gains a time-zone argument (Intl offset arithmetic, documented DST rule), every caller passes the user's `UserSettings.timezone` (fallback Europe/Copenhagen) and defaults the time to 08:00; `removePlantAction` rolls the matching reminder back; the scheduler and `plantEvents` skip archived plantings and `plantEvents` honours snoozes; the harvest summary becomes optional and gains `setHarvestSummary`; a migration step backfills 08:00 and recomputes due times. Frontend: the 843-line plant page becomes a thin page plus focused sections under `features/plants/plant-detail/` that share a page-scoped `PlantPageStore`; two pure helpers (`buildPlantSummary`, `mergeCareLog`) and a shared `BackLinkComponent` are unit-tested; `PushService.subscribe()` reports why it failed.

**Tech Stack:** Angular 21 standalone components with signals and `inject()`, Tailwind CSS v4, Transloco, Apollo Client, dayjs; Node, Express, Apollo Server, Mongoose; Vitest on both sides (jsdom on the frontend, mongodb-memory-server on the backend).

**Source:** [Pass 3B design](../specs/2026-11-28-ux-pass-3b-plant-page-daily-use-design.md). Closes audit findings 14, 15, 16 (remainder), 20, 21, 22, 23, 37, 39, 40 and the pass 2 leftovers (variety and seed/seedling shown and editable; the crop picker no longer stays in back history).

---

## Rules for this plan

- **No git commits.** The repository owner commits manually. Each task ends with a checkpoint (tests and build), not a commit. Do not run any git command that changes the repository.
- **i18n:** every new or changed key goes into both `frontend/public/i18n/en.json` and `frontend/public/i18n/da.json` with identical key sets. All new and changed keys are written in Task 6, so later tasks can use them; they may stay unused until the task that uses them. `node scripts/find-unused-i18n.mjs` (run from `frontend`) must report 0 unused / 0 only-in-en / 0 only-in-da at the end (Task 19), after the retired keys are deleted.
- **Dates:** use `dayjs` for date work on the frontend. Backend time-zone maths uses `Intl.DateTimeFormat` (no new dependency), as the spec requires.
- **Frontend tests must be run from PowerShell**, not Git Bash (path casing breaks Vitest there): `cd frontend; npx ng test --watch=false`.
- **Backend tests:** `cd backend && npm test`. A single file: `cd backend && npx vitest run test/<file>.test.ts`.
- **Builds:** `cd backend && npm run build` and `cd frontend && npm run build` (only the known budget and calendar warnings are expected from the frontend build).
- **Dev servers** may already be running on :4200 (frontend) and :4000 (backend). Tasks must not start or stop them. The backend dev server is `ts-node` without watch, so backend changes are only live after a restart; the controller handles restarts before any manual check.
- **Headless checks** (Task 19 and any manual check a reviewer adds): at most 2 throwaway accounts per task. Register through the API (`register` mutation) and write `{ email, password, token }` to a JSON file in `$SCRATCH` **immediately** after `register` returns, before anything else can fail. Always delete each account in a `finally` block with `deleteMyAccount(password: …)`. Unverified accounts can log in, so a failed cleanup can be retried later from the saved file.
- Scratch scripts live in the session scratchpad `C:\Users\Sergii\AppData\Local\Temp\claude\2ef4e9c37c73bb1b\be477721-f121-48b3-8795-3a80e170a5b9\scratchpad` (called `$SCRATCH` below). `puppeteer-core` is installed there; Chrome is `C:/Program Files/Google/Chrome/Application/chrome.exe`. Scratch scripts are tools, not part of the repository.
- Line numbers refer to the working tree on branch `refactor/plant-journal` at HEAD 32a16b4 (2026-11-28). If a line has moved, search for the quoted code. When a step says "replace the block from X to Y", X and Y are quoted lines that are still present after earlier tasks.

## Decisions made while planning

- **DST rule for reminder times** (spec left it open): the same as Temporal's `disambiguation: 'compatible'`. A time that does not exist (spring forward, e.g. 02:30 on 2026-03-29 in Copenhagen) moves forward by the gap (03:30 CEST). A time that happens twice (fall back, e.g. 02:30 on 2026-10-25) uses the earlier instant (02:30 CEST). Implemented by trying the zone offsets in force a day before and a day after the target and keeping the valid candidate(s). Checked against 24 cases with Node 25 before writing this plan.
- **"Next day" means the next local calendar day in the user's zone**, not +24 h, so a 3-day reminder at 08:00 stays at 08:00 across a DST change. Reminders without a valid `notifyTime` (legacy) keep the old "+N × 24 h" rule.
- **An unknown stored zone falls back to Europe/Copenhagen** (`resolveTimeZone`). The settings resolver already rejects zones Intl cannot resolve.
- **A zone change does not re-time existing reminders.** The new zone applies the next time a reminder is set, logged or rolled back. (The frontend syncs the browser zone silently; recomputing all reminders on every sync is not worth it for this pass.)
- **The backend also defaults `notifyTime` to 08:00** when `setPlantReminder` gets none, so the API matches the UI ("every reminder has a time"). The migration covers existing rows.
- **Re-enabling a reminder recomputes `nextDueAt` from the last matching action (or now)**, like a new reminder. Before, a reminder switched back on kept its old, usually past, due time and showed "Due now" at once.
- **The removal rollback also covers note reminders.** The spec names water and fertilize; `logPlantAction` already resets note reminders too, so deleting a note entry rolls a note reminder back the same way. `lastNotifiedAt` is left alone on rollback (keeps the 24 h push cooldown).
- **Shared helpers:** `nextDueFromLastAction()` (`backend/src/modules/reminders/recompute.ts`) is used by `setPlantReminder`, `removePlantAction` and the migration; `userTimeZone(userId)` lives in `backend/src/modules/reminders/userTimeZone.ts`, so `schedule.ts` stays pure.
- **The scheduler's `tick()` is exported** (unchanged name) so a test can run one tick with the push sender mocked.
- **Archived plantings are also left out of the calendar's completed events**, not only its projections ("skips archived plants").
- **Harvest summary storage:** `cleanHarvestSummary()` validates only provided values and returns `null` when nothing is left. `archivePlantWithSummary` with no summary (or an empty one) writes no summary and **keeps an earlier one** (restore, then archive again without rating, keeps the old rating). `setHarvestSummary` with an empty summary removes the summary. `setHarvestSummary` keeps `archivedAt` and stamps the summary's `archivedAt` with the planting's.
- **Rating chips can be cleared** by tapping the selected value again (ratings are optional, so there must be a way back to "not rated").
- **The harvest form resets every time it opens** (tracks the planting id). That covers "after success" and "a different planting"; cancelling already reset it before this pass.
- **Archive with nothing set behaves like "Archive without rating".** In rate mode the Save button stays disabled until something is set.
- **Delete dialog layout:** "Archive instead" is a full-width secondary button above a row with Cancel and Delete, because three buttons do not fit one row at 360 px in Danish. Archived plantings (plant page and History) get no "Archive instead".
- **History uses the same delete texts as the Plants page** (`plants.deleteTitle`, `plants.deleteBody`, `common.delete`); the History-only delete keys retire.
- **Plant page split.** `plant-detail.component.ts` stays at its path (the route imports it) and keeps only the pinned bar, summary, menus, dialogs, the archived view and the archive footer. Sections move to `features/plants/plant-detail/`: `log-care`, `plant-reminders`, `care-log`, `care-notes`, `smart-tip`, sharing a component-provided `PlantPageStore` (care log, reminders, per-tile busy state, the undo bar, the note-sheet request). The sections are built in Tasks 11–14 and wired in by the page rewrite in Task 16; until then they compile but are unused.
- **The care log fetches up to 500 entries** (`plantActions(limit: 500)`) so "See all (n)" counts the whole log; the backend has no cap. Before, the page asked for the default 100.
- **Logging a note also shows the bar** ("📝 Note saved · Undo"), with a key added for it. "Mark done" on a note reminder opens the note sheet (it needs text), as before.
- **Turning a reminder on asks for notification permission in the same tap:** the permission request starts in the click handler, in parallel with the save (a request started after an awaited network call may be ignored by the browser). The VAPID key is fetched when the section loads (`push.prepare()`), as the add flow does.
- **Where push cannot work** (no service worker, as on `ng serve`, or no Notification API), the status line shows "This browser can't show notifications." in place of the Turn on button, instead of a button that can only fail.
- **`PushService.known`** is a new signal: false until the service-worker subscription has emitted (true at once when push is unsupported). The status line renders only when `known() && !enabled()`, which removes the first-paint flash.
- **`PushService.subscribe()` result mapping:** no service worker or no Notification API → `'unsupported'`; permission already `'denied'` → `'denied'` without asking; no VAPID key → `'failed'`; subscription succeeded → `'granted'`; subscription threw → `'denied'` when the permission is now `'denied'`, else `'failed'` (prompt dismissed, network error). `pushResultMessage()` maps a result to a translation key for both the plant page and Settings.
- **Add flow, back history.** The spec says `history.go(-n)` then push `/plants/:id`. The plan steps back over `?step=2` only (`history.go(-1)`) and then **replaces** `/plants/new` with `/plants/:id`. The resulting stack is the same (`…, previous page, /plants/:id`), but the previous page is never rendered in between, and the welcome flow (opened from `/register`) does not land on the sign-up page. A directly opened add page ends as just `/plants/:id`, which is better than today's `replaceUrl` result (`/plants/new, /plants/:id`). The page hides its content while it leaves.
- **`hasInAppHistory(location)`** (`core/utils/navigation.ts`) holds the `navigationId > 1` heuristic; `BackLinkComponent`, the delete-then-back on the plant page and the add page use it.
- **The Back label is the new `common.back`;** `legal.back` retires. `LegalBackComponent` becomes a one-line wrapper (`<app-back-link fallback="/" />`), so legal pages show "‹ Back" instead of "← Back".
- **Care notes reuse the `plantCare.*` keys with new values** ("Care plan" → "Care notes" for the section, modal and add link) instead of new keys. Only water amount and fertilizer type are shown; stored frequencies stay in the data and are sent back unchanged when the notes are saved.
- **Plant page ⋮ menu for an archived planting:** Edit · Share · Delete permanently (no Archive; Restore is on the page).
- **The ⋮ button gets an accessible name** (`plants.moreActions`), and the code chip copies with a "{code} copied" toast (`plants.codeCopied`).
- **Pre-existing dead keys hidden by `DYNAMIC_PREFIXES`** in the namespaces this pass rewrites are deleted with the retired ones in Task 19: `plantDetail.seeAllActions`, `plantDetail.archive.confirmTitle|confirmBody|confirm`, `plantDetail.rec.*` (7 keys, sensor era).
- **Turning push off in Settings only unsubscribes this device** (added on review). It no longer calls `disableAllReminders`, because reminders now work without notifications (Home and calendar). The confirm dialog is rewritten: "Turn off notifications on this device?" / "Your reminders stay on and still show on Home and in the calendar.", buttons Cancel / Turn off (primary, no longer danger). The three keys keep their names with new values, so no key retires. The backend `disableAllReminders` mutation stays (the API-surface test lists it) but nothing in the UI calls it any more; `ReminderService.disableAll()` is removed from the frontend.
- **Out of scope, noticed:** `PlantService.getAgeShort`/`getAgeLabel` and the `age.*` keys become unused by the plant page but are still referenced as literals in `plant.service.ts`; left as they are.

## File structure

| File | Change | Responsibility |
|---|---|---|
| `backend/src/modules/reminders/schedule.ts` | rewrite | `computeNextDueAt(interval, from, time, zone)`, zone helpers, DST rule, defaults |
| `backend/src/modules/reminders/userTimeZone.ts` | create | The user's saved zone, or Europe/Copenhagen |
| `backend/src/modules/reminders/recompute.ts` | create | `isReminderAction`, `nextDueFromLastAction` |
| `backend/src/modules/reminders/resolvers.ts` | modify | `setPlantReminder`: zone, 08:00 default, re-enable recompute |
| `backend/src/modules/plants/resolvers.ts` | modify | `logPlantAction` zone; `removePlantAction` rollback; `plantEvents` archived + snooze; optional summary; `setHarvestSummary` |
| `backend/src/modules/plants/typeDefs.ts` | modify | Nullable summary fields; optional `summary`; `setHarvestSummary` |
| `backend/src/modules/plants/harvestSummary.ts` | create | `cleanHarvestSummary`, `hasHarvestSummary` |
| `backend/src/models.ts` | modify | Optional summary fields; `notifyTime` comment |
| `backend/src/services/reminderScheduler.ts` | modify | Skip archived; export `tick` |
| `backend/src/migrations/plantJournal.ts` | modify | Reminder step (08:00, recompute) |
| `backend/scripts/migrate-plant-journal.ts` | modify | Print the reminder counts |
| `backend/test/schedule.test.ts` | create | `computeNextDueAt` / `zonedTimeToUtc` |
| `backend/test/reminders.test.ts` | create | Zone in callers; removal rollback |
| `backend/test/scheduler.test.ts` | create | Tick skips archived |
| `backend/test/calendar.test.ts` | create | `plantEvents` archived + snooze |
| `backend/test/history.test.ts` | modify | Optional summary; `setHarvestSummary` |
| `backend/test/migration.test.ts` | modify | Reminder step; report shape |
| `backend/test/schema-fields.test.ts` | modify | `setHarvestSummary` in the API surface |
| `frontend/public/i18n/en.json`, `da.json` | modify | New, rewritten and deleted keys |
| `frontend/src/app/core/utils/navigation.ts` | create | `hasInAppHistory` |
| `frontend/src/app/shared/components/back-link/back-link.component.ts` (+ `.spec.ts`) | create | Shared Back |
| `frontend/src/app/features/legal/legal-back.component.ts` | rewrite | Wrapper, fallback `/` |
| `frontend/src/app/features/forecast/forecast.component.ts` | modify | Back link |
| `frontend/src/app/features/admin/admin.component.ts` | modify | Back link |
| `frontend/src/app/features/plants/add-planting/add-planting.page.ts` | modify | Push result; leave without the crop picker in history |
| `frontend/src/app/core/services/push.service.ts` (+ `.spec.ts`) | modify / create | `PushResult`, `known`, `pushResultMessage` |
| `frontend/src/app/features/settings/settings.component.ts` | modify | Push messages inline |
| `frontend/src/app/core/utils/season.ts` | modify | Optional `now` for `getSeasonInfo` |
| `frontend/src/app/core/utils/planting.ts` | modify | `DEFAULT_REMINDER_TIME` |
| `frontend/src/app/core/utils/plant-page.ts` (+ `.spec.ts`) | create | `buildPlantSummary`, `mergeCareLog` |
| `frontend/src/app/features/plants/plant-detail/plant-page.store.ts` (+ `.spec.ts`) | create | Page state: log, busy, undo, remove, reminders |
| `frontend/src/app/features/plants/plant-detail/log-care.component.ts` | create | Tiles, logged bar, note sheet |
| `frontend/src/app/features/plants/plant-detail/plant-reminders.component.ts` | create | Reminders, push status and permission |
| `frontend/src/app/features/plants/plant-detail/care-log.component.ts` | create | Care log, See all, delete confirm |
| `frontend/src/app/features/plants/plant-detail/care-notes.component.ts` | create | Water amount and fertilizer chips |
| `frontend/src/app/features/plants/plant-detail/smart-tip.component.ts` | create | AI tip (moved unchanged) |
| `frontend/src/app/features/plants/plant-care-fields.component.ts` | rewrite | No frequency groups |
| `frontend/src/app/features/plants/harvest-summary-modal.component.ts` | rewrite | Optional ratings, archive/rate modes, reset on open |
| `frontend/src/app/core/services/plant.service.ts` | modify | Nullable summary; `HarvestSummaryInput`; `setHarvestSummary` |
| `frontend/src/app/features/plants/plant-detail.component.ts` | rewrite | Pinned bar, summary, layout, menus, dialogs |
| `frontend/src/app/features/plants/plants.component.ts` | modify | Menu, archive dialog, delete dialog |
| `frontend/src/app/features/plants/plant-edit-modal.component.ts` | modify | Seed / Seedling chips |
| `frontend/src/app/features/history/history.component.ts` | rewrite | Rate harvest, restored toast, names |
| `docs/superpowers/specs/2026-11-26-ux-audit-report.md` | modify | Pass 3B note |

---

### Task 1: Backend — reminder times in the user's time zone (TDD)

**Files:**
- Rewrite: `backend/src/modules/reminders/schedule.ts`
- Create: `backend/src/modules/reminders/userTimeZone.ts`
- Create: `backend/src/modules/reminders/recompute.ts`
- Rewrite: `backend/src/modules/reminders/resolvers.ts`
- Modify: `backend/src/modules/plants/resolvers.ts:7, 271-290` (`logPlantAction`)
- Modify: `backend/src/models.ts:314` (comment)
- Create: `backend/test/schedule.test.ts`
- Create: `backend/test/reminders.test.ts`

- [ ] **Step 1: Write the failing schedule tests**

Create `backend/test/schedule.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { computeNextDueAt, resolveTimeZone, zonedTimeToUtc, zoneOffsetMs } from '../src/modules/reminders/schedule';

const CPH = 'Europe/Copenhagen';
const at = (iso: string) => new Date(iso);
const due = (days: number, from: string, time: string | null, zone?: string) =>
    computeNextDueAt(days, at(from), time, zone).toISOString();

describe('time-zone helpers', () => {
    it('reads the Copenhagen offset in summer and in winter', () => {
        expect(zoneOffsetMs(at('2026-06-10T12:00:00Z'), CPH)).toBe(2 * 3_600_000);
        expect(zoneOffsetMs(at('2026-01-10T12:00:00Z'), CPH)).toBe(3_600_000);
    });

    it('falls back to Europe/Copenhagen for an unknown or missing zone', () => {
        expect(resolveTimeZone('Mars/Base')).toBe(CPH);
        expect(resolveTimeZone(null)).toBe(CPH);
        expect(resolveTimeZone(undefined)).toBe(CPH);
        expect(resolveTimeZone('Asia/Tokyo')).toBe('Asia/Tokyo');
    });

    it('turns a local wall-clock time into an instant, with day overflow', () => {
        expect(zonedTimeToUtc(2026, 6, 11, 0, 0, CPH).toISOString()).toBe('2026-06-10T22:00:00.000Z');
        expect(zonedTimeToUtc(2026, 1, 32, 8, 0, CPH).toISOString()).toBe('2026-02-01T07:00:00.000Z');
    });

    it('moves a time inside the spring-forward gap forward by the gap', () => {
        // 2026-03-29 02:00 CET jumps to 03:00 CEST; 02:30 becomes 03:30 CEST.
        expect(zonedTimeToUtc(2026, 3, 29, 2, 30, CPH).toISOString()).toBe('2026-03-29T01:30:00.000Z');
        // 2026-03-08 in New York: 02:30 becomes 03:30 EDT.
        expect(zonedTimeToUtc(2026, 3, 8, 2, 30, 'America/New_York').toISOString()).toBe('2026-03-08T07:30:00.000Z');
    });

    it('uses the earlier instant for a time that happens twice in autumn', () => {
        // 2026-10-25 03:00 CEST falls back to 02:00 CET; 02:30 happens twice.
        expect(zonedTimeToUtc(2026, 10, 25, 2, 30, CPH).toISOString()).toBe('2026-10-25T00:30:00.000Z');
        expect(zonedTimeToUtc(2026, 10, 25, 3, 30, CPH).toISOString()).toBe('2026-10-25T02:30:00.000Z');
    });
});

describe('computeNextDueAt', () => {
    it('daily: today when the time is still ahead (Copenhagen, summer)', () => {
        expect(due(1, '2026-06-10T05:00:00Z', '08:00', CPH)).toBe('2026-06-10T06:00:00.000Z');
    });

    it('daily: tomorrow when the time has passed or is now', () => {
        expect(due(1, '2026-06-10T07:00:00Z', '08:00', CPH)).toBe('2026-06-11T06:00:00.000Z');
        expect(due(1, '2026-06-10T06:00:00Z', '08:00', CPH)).toBe('2026-06-11T06:00:00.000Z');
    });

    it('evaluates the time in the given zone, not the server zone', () => {
        expect(due(1, '2026-06-10T07:00:00Z', '08:00', 'UTC')).toBe('2026-06-10T08:00:00.000Z');
        expect(due(1, '2026-06-10T12:00:00Z', '08:00', 'America/New_York')).toBe('2026-06-11T12:00:00.000Z');
    });

    it('multi-day: the time on the local day N days later', () => {
        expect(due(3, '2026-06-10T18:00:00Z', '08:00', CPH)).toBe('2026-06-13T06:00:00.000Z');
        expect(due(2, '2026-01-15T12:00:00Z', '08:00', CPH)).toBe('2026-01-17T07:00:00.000Z');
        expect(due(3, '2026-01-30T12:00:00Z', '08:00', CPH)).toBe('2026-02-02T07:00:00.000Z');
    });

    it('counts days from the local date, which can differ from the UTC date', () => {
        // 22:30 UTC on 10 June is already 00:30 on 11 June in Copenhagen.
        expect(due(2, '2026-06-10T22:30:00Z', '08:00', CPH)).toBe('2026-06-13T06:00:00.000Z');
        expect(due(2, '2026-06-10T22:30:00Z', '08:00', 'UTC')).toBe('2026-06-12T08:00:00.000Z');
    });

    it('keeps 08:00 local across the spring change (last Sunday of March)', () => {
        expect(due(1, '2026-03-28T08:00:00Z', '08:00', CPH)).toBe('2026-03-29T06:00:00.000Z');
        expect(due(3, '2026-03-27T10:00:00Z', '08:00', CPH)).toBe('2026-03-30T06:00:00.000Z');
    });

    it('keeps 08:00 local across the autumn change (last Sunday of October)', () => {
        expect(due(1, '2026-10-24T07:00:00Z', '08:00', CPH)).toBe('2026-10-25T07:00:00.000Z');
        expect(due(2, '2026-10-24T07:00:00Z', '08:00', CPH)).toBe('2026-10-26T07:00:00.000Z');
    });

    it('applies the DST rule to a reminder time in the gap or the overlap', () => {
        expect(due(1, '2026-03-28T12:00:00Z', '02:30', CPH)).toBe('2026-03-29T01:30:00.000Z');
        expect(due(1, '2026-10-24T12:00:00Z', '02:30', CPH)).toBe('2026-10-25T00:30:00.000Z');
    });

    it('defaults to Europe/Copenhagen, also for an unknown zone', () => {
        expect(due(1, '2026-06-10T05:00:00Z', '08:00')).toBe('2026-06-10T06:00:00.000Z');
        expect(due(1, '2026-06-10T05:00:00Z', '08:00', 'Mars/Base')).toBe('2026-06-10T06:00:00.000Z');
    });

    it('adds exact days when there is no valid time (legacy rows)', () => {
        expect(due(3, '2026-06-10T10:15:00Z', null, CPH)).toBe('2026-06-13T10:15:00.000Z');
        expect(due(3, '2026-06-10T10:15:00Z', '8am', CPH)).toBe('2026-06-13T10:15:00.000Z');
    });
});
```

- [ ] **Step 2: Write the failing resolver tests**

Create `backend/test/reminders.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { createUser, exec, TestUser } from './helpers';
import { PlantAction, PlantReminder, UserSettings } from '../src/models';
import { computeNextDueAt } from '../src/modules/reminders/schedule';

const ADD = `mutation { addPlant(name: "Basil", type: BASIL, plantedDate: "2026-04-01", count: 1) { id } }`;
const SET = `mutation($plantId: String!, $type: ReminderActionType!, $days: Int!, $enabled: Boolean!, $time: String) {
  setPlantReminder(plantId: $plantId, actionType: $type, intervalDays: $days, enabled: $enabled, notifyTime: $time) {
    id notifyTime nextDueAt snoozedUntil enabled
  }
}`;
const LOG = `mutation($plantId: String!, $type: PlantActionType!) { logPlantAction(plantId: $plantId, type: $type) { id } }`;

const addPlant = async (u: TestUser) => (await exec(ADD, {}, u)).data.addPlant.id as string;
const withZone = (u: TestUser, timezone: string) => UserSettings.create({ userId: u.userId, timezone });
/** An action at a fixed time (the API always stamps "now"). */
const pastAction = (u: TestUser, plantId: string, type: string, iso: string) =>
    PlantAction.collection.insertOne({ plantId, userId: u.userId, type, createdAt: new Date(iso), updatedAt: new Date(iso) });
/** A result counted "from now" equals the value computed just before or just after the call. */
const expectFromNow = (iso: string, before: Date, after: Date, days: number, time: string, zone: string) =>
    expect([computeNextDueAt(days, before, time, zone), computeNextDueAt(days, after, time, zone)].map(d => d.toISOString())).toContain(iso);
const reminderOf = (plantId: string, actionType = 'water') => PlantReminder.findOne({ plantId, actionType }).lean();

describe("reminder times in the user's time zone", () => {
    it('setPlantReminder evaluates the time in the saved zone', async () => {
        const a = await createUser('a@test.dk');
        await withZone(a, 'America/New_York');
        const plantId = await addPlant(a);
        const before = new Date();
        const res = await exec(SET, { plantId, type: 'water', days: 1, enabled: true, time: '08:00' }, a);
        const after = new Date();
        expect(res.errors).toBeUndefined();
        expectFromNow(res.data.setPlantReminder.nextDueAt, before, after, 1, '08:00', 'America/New_York');
    });

    it('falls back to Europe/Copenhagen without a saved zone', async () => {
        const a = await createUser('a@test.dk');
        const plantId = await addPlant(a);
        const before = new Date();
        const res = await exec(SET, { plantId, type: 'water', days: 1, enabled: true, time: '08:00' }, a);
        const after = new Date();
        expectFromNow(res.data.setPlantReminder.nextDueAt, before, after, 1, '08:00', 'Europe/Copenhagen');
    });

    it('defaults the time to 08:00 when none is sent', async () => {
        const a = await createUser('a@test.dk');
        const plantId = await addPlant(a);
        const res = await exec(SET, { plantId, type: 'fertilize', days: 14, enabled: true, time: null }, a);
        expect(res.errors).toBeUndefined();
        expect(res.data.setPlantReminder.notifyTime).toBe('08:00');
    });

    it('counts a new or re-enabled reminder from the last matching action', async () => {
        const a = await createUser('a@test.dk');
        await withZone(a, 'UTC');
        const plantId = await addPlant(a);
        await pastAction(a, plantId, 'water', '2026-11-20T10:00:00Z');
        const first = await exec(SET, { plantId, type: 'water', days: 2, enabled: true, time: '08:00' }, a);
        expect(first.data.setPlantReminder.nextDueAt).toBe('2026-11-22T08:00:00.000Z');

        await exec(SET, { plantId, type: 'water', days: 2, enabled: false, time: '08:00' }, a);
        await PlantReminder.updateOne({ plantId }, { $set: { nextDueAt: new Date('2026-01-01T00:00:00Z') } });
        const again = await exec(SET, { plantId, type: 'water', days: 2, enabled: true, time: '08:00' }, a);
        expect(again.data.setPlantReminder.nextDueAt).toBe('2026-11-22T08:00:00.000Z');
    });

    it('logPlantAction resets the reminder in the saved zone', async () => {
        const a = await createUser('a@test.dk');
        await withZone(a, 'Asia/Tokyo');
        const plantId = await addPlant(a);
        await exec(SET, { plantId, type: 'water', days: 3, enabled: true, time: '07:30' }, a);
        const before = new Date();
        await exec(LOG, { plantId, type: 'water' }, a);
        const after = new Date();
        const r = await reminderOf(plantId);
        expectFromNow(r!.nextDueAt.toISOString(), before, after, 3, '07:30', 'Asia/Tokyo');
    });
});
```

- [ ] **Step 3: Run the tests to verify they fail**

Run: `cd backend && npx vitest run test/schedule.test.ts test/reminders.test.ts`
Expected: FAIL.
- `schedule.test.ts`: the time-zone helper tests fail with `TypeError: … is not a function` (`zoneOffsetMs`, `resolveTimeZone`, `zonedTimeToUtc` do not exist yet); the zone-specific `computeNextDueAt` tests fail because the current code uses the server's local zone. On a machine set to Danish time some Copenhagen-only cases pass by coincidence.
- `reminders.test.ts`: `evaluates the time in the saved zone`, `defaults the time to 08:00` (`expected null to be '08:00'`), `counts a new or re-enabled reminder…` (the re-enabled value stays `2026-01-01T00:00:00.000Z`) and `logPlantAction resets the reminder in the saved zone` fail. The Copenhagen fallback test may pass on a Danish machine.

- [ ] **Step 4: Write the schedule module**

Replace the whole of `backend/src/modules/reminders/schedule.ts` with:

```ts
/**
 * Reminder scheduling. A reminder's notifyTime (HH:mm) is a wall-clock time
 * in the user's time zone (UserSettings.timezone, fallback Europe/Copenhagen).
 *
 * Time-zone maths uses Intl.DateTimeFormat only (no extra dependency): the
 * offset of a zone at an instant is the instant's wall-clock fields read as
 * if they were UTC, minus the instant.
 *
 * DST rule (the same as Temporal's `disambiguation: 'compatible'`):
 * - Gap (spring forward; the time does not exist, e.g. 02:30 on 2026-03-29 in
 *   Copenhagen): the time moves forward by the length of the gap, so 02:30
 *   becomes 03:30 CEST.
 * - Overlap (fall back; the time happens twice, e.g. 02:30 on 2026-10-25 in
 *   Copenhagen): the earlier of the two instants is used (02:30 CEST).
 */

export const DEFAULT_TIME_ZONE = 'Europe/Copenhagen';
export const DEFAULT_NOTIFY_TIME = '08:00';
export const NOTIFY_TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

const DAY_MS = 24 * 60 * 60 * 1000;
const formatters = new Map<string, Intl.DateTimeFormat>();

/** True when Intl knows the IANA zone name. */
export function isValidTimeZone(timeZone: string | null | undefined): timeZone is string {
    if (!timeZone) return false;
    try {
        new Intl.DateTimeFormat('en-US', { timeZone });
        return true;
    } catch {
        return false;
    }
}

/** The zone to schedule in: the given one when valid, else Europe/Copenhagen. */
export function resolveTimeZone(timeZone: string | null | undefined): string {
    return isValidTimeZone(timeZone) ? timeZone : DEFAULT_TIME_ZONE;
}

function formatter(timeZone: string): Intl.DateTimeFormat {
    let f = formatters.get(timeZone);
    if (!f) {
        f = new Intl.DateTimeFormat('en-US', {
            timeZone, hourCycle: 'h23',
            year: 'numeric', month: '2-digit', day: '2-digit',
            hour: '2-digit', minute: '2-digit', second: '2-digit',
        });
        formatters.set(timeZone, f);
    }
    return f;
}

export interface WallClock { year: number; month: number; day: number; hour: number; minute: number; second: number }

/** The wall-clock fields of `date` in `timeZone` (month is 1-12). */
export function wallClock(date: Date, timeZone: string): WallClock {
    const out: Record<string, number> = {};
    for (const part of formatter(timeZone).formatToParts(date)) {
        if (part.type !== 'literal') out[part.type] = Number(part.value);
    }
    return { year: out.year, month: out.month, day: out.day, hour: out.hour, minute: out.minute, second: out.second };
}

/** Milliseconds to add to UTC to get the wall clock in `timeZone` at `date` (+01:00 is 3 600 000). */
export function zoneOffsetMs(date: Date, timeZone: string): number {
    const w = wallClock(date, timeZone);
    const asUtc = Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute, w.second);
    return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}

/**
 * The instant at which the wall clock in `timeZone` reads year-month-day
 * hour:minute (month 1-12; the day may overflow, e.g. 32 January is
 * 1 February). Gaps and overlaps follow the rule in the file header.
 */
export function zonedTimeToUtc(year: number, month: number, day: number, hour: number, minute: number, timeZone: string): Date {
    const localAsUtc = Date.UTC(year, month - 1, day, hour, minute);
    // The offsets in force a day either side; they differ only around a DST change.
    const offsetBefore = zoneOffsetMs(new Date(localAsUtc - DAY_MS), timeZone);
    const offsetAfter = zoneOffsetMs(new Date(localAsUtc + DAY_MS), timeZone);
    const valid = [localAsUtc - offsetBefore, localAsUtc - offsetAfter]
        .filter(t => zoneOffsetMs(new Date(t), timeZone) === localAsUtc - t)
        .sort((a, b) => a - b);
    // Normal time: both candidates are the same instant. Overlap: take the earlier.
    if (valid.length > 0) return new Date(valid[0]);
    // Gap: no instant shows this time. Keeping the offset from before the
    // change lands the length of the gap later (02:30 becomes 03:30).
    return new Date(localAsUtc - offsetBefore);
}

/**
 * Next due time of a reminder.
 * - With a valid notifyTime (HH:mm): that time in `timeZone`, on the local
 *   day `intervalDays` after the local day of `from`. A daily reminder fires
 *   today when the time is still ahead of `from`, otherwise tomorrow.
 * - Without one (legacy rows): exactly `intervalDays` x 24 h after `from`.
 * An unknown zone falls back to Europe/Copenhagen.
 */
export function computeNextDueAt(
    intervalDays: number,
    from: Date,
    notifyTime?: string | null,
    timeZone: string = DEFAULT_TIME_ZONE,
): Date {
    if (!notifyTime || !NOTIFY_TIME_PATTERN.test(notifyTime)) {
        return new Date(from.getTime() + intervalDays * DAY_MS);
    }
    const zone = resolveTimeZone(timeZone);
    const [hh, mm] = notifyTime.split(':').map(Number);
    const local = wallClock(from, zone);
    if (intervalDays === 1) {
        const today = zonedTimeToUtc(local.year, local.month, local.day, hh, mm, zone);
        if (today.getTime() > from.getTime()) return today;
        return zonedTimeToUtc(local.year, local.month, local.day + 1, hh, mm, zone);
    }
    return zonedTimeToUtc(local.year, local.month, local.day + intervalDays, hh, mm, zone);
}
```

- [ ] **Step 5: Add the user-zone and "from the last action" helpers**

Create `backend/src/modules/reminders/userTimeZone.ts`:

```ts
import { UserSettings } from '../../models';
import { resolveTimeZone } from './schedule';

/** The user's saved IANA zone, or Europe/Copenhagen when none (or an unknown one) is saved. */
export async function userTimeZone(userId: string): Promise<string> {
    const settings = await UserSettings.findOne({ userId }).select('timezone').lean();
    return resolveTimeZone(settings?.timezone);
}
```

Create `backend/src/modules/reminders/recompute.ts`:

```ts
import { PlantAction, PlantActionType, ReminderActionType } from '../../models';
import { computeNextDueAt } from './schedule';

const REMINDER_ACTIONS: readonly string[] = ['water', 'fertilize', 'note'];

/** True for the action types that have reminders (water, fertilize, note). */
export function isReminderAction(type: PlantActionType | string): type is ReminderActionType {
    return REMINDER_ACTIONS.includes(type);
}

export interface ReminderTiming {
    plantId: string;
    userId: string;
    actionType: ReminderActionType;
    intervalDays: number;
    notifyTime?: string | null;
}

/**
 * nextDueAt counted from the newest action of the reminder's type on its
 * planting, or from `now` when there is none.
 */
export async function nextDueFromLastAction(r: ReminderTiming, timeZone: string, now: Date = new Date()): Promise<Date> {
    const last = await PlantAction.findOne({ plantId: r.plantId, userId: r.userId, type: r.actionType })
        .sort({ createdAt: -1 }).lean();
    return computeNextDueAt(r.intervalDays, last ? new Date(last.createdAt) : now, r.notifyTime, timeZone);
}
```

- [ ] **Step 6: Use the zone in `setPlantReminder`**

Replace the whole of `backend/src/modules/reminders/resolvers.ts` with:

```ts
import { Plant, PlantReminder, PushSubscription, ReminderActionType } from '../../models';
import { Ctx, requireUser } from '../../graphql/context';
import { DEFAULT_NOTIFY_TIME, NOTIFY_TIME_PATTERN, computeNextDueAt } from './schedule';
import { nextDueFromLastAction } from './recompute';
import { userTimeZone } from './userTimeZone';

function mapReminder(doc: any) {
    // Legacy testing rows may have fractional intervalDays (sub-day intervals
    // were briefly supported). Coerce to a whole number ≥ 1 so the GraphQL
    // Int! return type doesn't reject the response.
    const intervalDays = Math.max(1, Math.round(Number(doc.intervalDays) || 1));
    return {
        id: doc._id.toString(),
        plantId: doc.plantId,
        actionType: doc.actionType,
        intervalDays,
        notifyTime: doc.notifyTime ?? null,
        nextDueAt: doc.nextDueAt instanceof Date ? doc.nextDueAt.toISOString() : String(doc.nextDueAt),
        snoozedUntil: doc.snoozedUntil instanceof Date ? doc.snoozedUntil.toISOString() : (doc.snoozedUntil ?? null),
        enabled: doc.enabled,
    };
}

export const resolvers = {
    Query: {
        plantReminders: async (_: any, { plantId }: { plantId?: string }, ctx: Ctx) => {
            const user = requireUser(ctx);
            const query: any = { userId: user.userId };
            if (plantId) query.plantId = plantId;
            const docs = await PlantReminder.find(query).sort({ nextDueAt: 1 }).lean();
            return docs.map(mapReminder);
        },
        vapidPublicKey: () => process.env.VAPID_PUBLIC_KEY ?? null,
    },

    Mutation: {
        setPlantReminder: async (_: any, { plantId, actionType, intervalDays, enabled, notifyTime }: { plantId: string; actionType: ReminderActionType; intervalDays: number; enabled: boolean; notifyTime?: string | null }, ctx: Ctx) => {
            const user = requireUser(ctx);
            const plant = await Plant.findOne({ _id: plantId, userId: user.userId });
            if (!plant) throw new Error('Plant not found');
            if (!Number.isInteger(intervalDays) || intervalDays < 1 || intervalDays > 365) {
                throw new Error('Interval must be a whole number between 1 and 365 days');
            }
            if (notifyTime && !NOTIFY_TIME_PATTERN.test(notifyTime)) {
                throw new Error('notifyTime must be in HH:mm 24-hour format');
            }
            // Every reminder has a time of day; 08:00 when the client sends none.
            const time = notifyTime || DEFAULT_NOTIFY_TIME;
            const timeZone = await userTimeZone(user.userId);

            const existing = await PlantReminder.findOne({ plantId, userId: user.userId, actionType });
            let nextDueAt: Date;
            if (!existing || (enabled && !existing.enabled)) {
                // New, or switched back on: count from the last time this was done (or now).
                nextDueAt = await nextDueFromLastAction({ plantId, userId: user.userId, actionType, intervalDays, notifyTime: time }, timeZone);
            } else if (existing.intervalDays !== intervalDays || (existing.notifyTime ?? null) !== time) {
                // New interval or time: count from now.
                nextDueAt = computeNextDueAt(intervalDays, new Date(), time, timeZone);
            } else {
                nextDueAt = existing.nextDueAt;
            }

            const doc = await PlantReminder.findOneAndUpdate(
                { plantId, userId: user.userId, actionType },
                {
                    $set: { intervalDays, enabled, nextDueAt, notifyTime: time },
                    $setOnInsert: { plantId, userId: user.userId, actionType },
                },
                { upsert: true, new: true },
            ).lean();
            return mapReminder(doc);
        },
        disableAllReminders: async (_: any, __: unknown, ctx: Ctx) => {
            const user = requireUser(ctx);
            const result = await PlantReminder.updateMany(
                { userId: user.userId, enabled: true },
                { $set: { enabled: false } },
            );
            return result.modifiedCount ?? 0;
        },
        removePlantReminder: async (_: any, { id }: { id: string }, ctx: Ctx) => {
            const user = requireUser(ctx);
            const result = await PlantReminder.findOneAndDelete({ _id: id, userId: user.userId });
            return result !== null;
        },
        snoozeReminder: async (_: any, { id, hours }: { id: string; hours?: number }, ctx: Ctx) => {
            const user = requireUser(ctx);
            // A snooze is relative ("24 h from now"), so it needs no time zone.
            const h = hours && hours > 0 ? Math.min(hours, 168) : 24;
            const doc = await PlantReminder.findOneAndUpdate(
                { _id: id, userId: user.userId },
                { $set: { snoozedUntil: new Date(Date.now() + h * 60 * 60 * 1000), lastNotifiedAt: null } },
                { new: true },
            ).lean();
            if (!doc) throw new Error('Reminder not found');
            return mapReminder(doc);
        },
        subscribeToPush: async (_: any, { subscription }: { subscription: { endpoint: string; p256dh: string; auth: string } }, ctx: Ctx) => {
            const user = requireUser(ctx);
            await PushSubscription.findOneAndUpdate(
                { userId: user.userId, endpoint: subscription.endpoint },
                { $set: { p256dh: subscription.p256dh, auth: subscription.auth }, $setOnInsert: { userId: user.userId, endpoint: subscription.endpoint } },
                { upsert: true },
            );
            return true;
        },
        unsubscribeFromPush: async (_: any, { endpoint }: { endpoint: string }, ctx: Ctx) => {
            const user = requireUser(ctx);
            await PushSubscription.deleteOne({ userId: user.userId, endpoint });
            return true;
        },
    },
};
```

- [ ] **Step 7: Use the zone in `logPlantAction`**

In `backend/src/modules/plants/resolvers.ts`, replace line 7:

```ts
import { computeNextDueAt } from '../reminders/schedule';
```

with:

```ts
import { computeNextDueAt } from '../reminders/schedule';
import { isReminderAction, nextDueFromLastAction } from '../reminders/recompute';
import { userTimeZone } from '../reminders/userTimeZone';
```

(`nextDueFromLastAction` is used from Task 2 on.) In `logPlantAction`, replace:

```ts
            // If this action matches a reminder, reset its timer. "Mark done."
            if (type === 'water' || type === 'fertilize' || type === 'note') {
                const reminder = await PlantReminder.findOne({
                    plantId, userId: user.userId, actionType: type, enabled: true,
                });
                if (reminder) {
                    reminder.nextDueAt = computeNextDueAt(reminder.intervalDays, new Date(), reminder.notifyTime);
```

with:

```ts
            // If this action matches a reminder, reset its timer. "Mark done."
            if (isReminderAction(type)) {
                const reminder = await PlantReminder.findOne({
                    plantId, userId: user.userId, actionType: type, enabled: true,
                });
                if (reminder) {
                    reminder.nextDueAt = computeNextDueAt(reminder.intervalDays, new Date(), reminder.notifyTime, await userTimeZone(user.userId));
```

- [ ] **Step 8: Fix the model comment**

In `backend/src/models.ts`, replace line 314:

```ts
    /** HH:mm in server local timezone. When unset, nextDueAt is "now + intervalDays" with no time anchoring. */
```

with:

```ts
    /** HH:mm in the user's time zone (UserSettings.timezone, fallback Europe/Copenhagen). Legacy rows without it use "from + intervalDays × 24 h". */
```

- [ ] **Step 9: Run the tests to verify they pass**

Run: `cd backend && npx vitest run test/schedule.test.ts test/reminders.test.ts`
Expected: PASS (15 schedule tests, 5 reminder tests).

Run: `cd backend && npm test`
Expected: PASS, all files.

- [ ] **Step 10: Checkpoint**

Run: `cd backend && npm run build`
Expected: exits 0. The running backend needs a restart before manual checks (controller). No commit.

---

### Task 2: Backend — deleting a logged action rolls the reminder back (TDD)

**Files:**
- Modify: `backend/src/modules/plants/resolvers.ts` (`removePlantAction`)
- Modify: `backend/test/reminders.test.ts`

- [ ] **Step 1: Write the failing tests**

Append to `backend/test/reminders.test.ts`:

```ts
const REMOVE = `mutation($id: String!) { removePlantAction(id: $id) }`;

describe('removePlantAction rolls the reminder back', () => {
    it('recomputes from the previous matching action and clears the snooze', async () => {
        const a = await createUser('a@test.dk');
        await withZone(a, 'UTC');
        const plantId = await addPlant(a);
        await pastAction(a, plantId, 'water', '2026-11-20T10:00:00Z');
        await exec(SET, { plantId, type: 'water', days: 2, enabled: true, time: '08:00' }, a);
        const logged = (await exec(LOG, { plantId, type: 'water' }, a)).data.logPlantAction.id;
        await PlantReminder.updateOne({ plantId }, { $set: { snoozedUntil: new Date(Date.now() + 86_400_000) } });

        const res = await exec(REMOVE, { id: logged }, a);
        expect(res.data.removePlantAction).toBe(true);
        const r = await reminderOf(plantId);
        expect(r!.nextDueAt.toISOString()).toBe('2026-11-22T08:00:00.000Z');
        expect(r!.snoozedUntil ?? null).toBeNull();
    });

    it('counts from now when no matching action is left', async () => {
        const a = await createUser('a@test.dk');
        await withZone(a, 'UTC');
        const plantId = await addPlant(a);
        await exec(SET, { plantId, type: 'water', days: 2, enabled: true, time: '08:00' }, a);
        const logged = (await exec(LOG, { plantId, type: 'water' }, a)).data.logPlantAction.id;
        await PlantReminder.updateOne({ plantId }, { $set: { nextDueAt: new Date('2030-01-01T00:00:00Z') } });
        const before = new Date();
        await exec(REMOVE, { id: logged }, a);
        const after = new Date();
        const r = await reminderOf(plantId);
        expectFromNow(r!.nextDueAt.toISOString(), before, after, 2, '08:00', 'UTC');
    });

    it('also rolls back a note reminder', async () => {
        const a = await createUser('a@test.dk');
        await withZone(a, 'UTC');
        const plantId = await addPlant(a);
        await pastAction(a, plantId, 'note', '2026-11-21T09:00:00Z');
        await exec(SET, { plantId, type: 'note', days: 7, enabled: true, time: '08:00' }, a);
        const logged = (await exec(LOG, { plantId, type: 'note' }, a)).data.logPlantAction.id;
        await exec(REMOVE, { id: logged }, a);
        const r = await reminderOf(plantId, 'note');
        expect(r!.nextDueAt.toISOString()).toBe('2026-11-28T08:00:00.000Z');
    });

    it('leaves the reminder alone when another action type is deleted', async () => {
        const a = await createUser('a@test.dk');
        const plantId = await addPlant(a);
        await exec(SET, { plantId, type: 'water', days: 2, enabled: true, time: '08:00' }, a);
        const before = (await reminderOf(plantId))!.nextDueAt.toISOString();
        const pruned = (await exec(LOG, { plantId, type: 'prune' }, a)).data.logPlantAction.id;
        await exec(REMOVE, { id: pruned }, a);
        expect((await reminderOf(plantId))!.nextDueAt.toISOString()).toBe(before);
    });

    it("only removes the caller's own entries", async () => {
        const a = await createUser('a@test.dk');
        const b = await createUser('b@test.dk');
        const plantId = await addPlant(a);
        const logged = (await exec(LOG, { plantId, type: 'water' }, a)).data.logPlantAction.id;
        const res = await exec(REMOVE, { id: logged }, b);
        expect(res.data.removePlantAction).toBe(false);
        expect(await PlantAction.countDocuments({ plantId })).toBe(1);
    });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `cd backend && npx vitest run test/reminders.test.ts`
Expected: FAIL. `recomputes from the previous matching action…` (nextDueAt stays at the value the log set, and the snooze stays), `counts from now…` (stays `2030-01-01T00:00:00.000Z`) and `also rolls back a note reminder` fail. The other two new tests and the 5 tests from Task 1 pass.

- [ ] **Step 3: Recompute the reminder on removal**

In `backend/src/modules/plants/resolvers.ts`, replace the `removePlantAction` resolver:

```ts
        removePlantAction: async (_: any, { id }: { id: string }, ctx: Ctx) => {
            const user = requireUser(ctx);
            const result = await PlantAction.findOneAndDelete({ _id: id, userId: user.userId });
            return result !== null;
        },
```

with:

```ts
        removePlantAction: async (_: any, { id }: { id: string }, ctx: Ctx) => {
            const user = requireUser(ctx);
            const removed = await PlantAction.findOneAndDelete({ _id: id, userId: user.userId }).lean();
            if (!removed) return false;
            // Deleting (or undoing) a water/fertilize/note entry rolls its reminder
            // back: count again from the newest remaining entry of that type, or now.
            if (isReminderAction(removed.type)) {
                const reminder = await PlantReminder.findOne({
                    plantId: removed.plantId, userId: user.userId, actionType: removed.type, enabled: true,
                });
                if (reminder) {
                    reminder.nextDueAt = await nextDueFromLastAction(reminder, await userTimeZone(user.userId));
                    reminder.snoozedUntil = undefined;
                    await reminder.save();
                }
            }
            return true;
        },
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `cd backend && npx vitest run test/reminders.test.ts`
Expected: PASS (10 tests).

- [ ] **Step 5: Checkpoint**

Run: `cd backend && npm test && npm run build`
Expected: all tests pass; build exits 0. No commit.

---

### Task 3: Backend — archived plantings send no reminders and leave the calendar; snoozes move projections (TDD)

**Files:**
- Modify: `backend/src/services/reminderScheduler.ts:21, 49-51`
- Modify: `backend/src/modules/plants/resolvers.ts` (`plantEvents`)
- Create: `backend/test/scheduler.test.ts`
- Create: `backend/test/calendar.test.ts`

- [ ] **Step 1: Write the failing scheduler test**

Create `backend/test/scheduler.test.ts`:

```ts
import { beforeEach, describe, expect, it, vi } from 'vitest';

// No real Web Push in tests: record what would be sent.
vi.mock('../src/services/pushSender', () => ({
    sendPushToUser: vi.fn(async () => ({ sent: 1, pruned: 0 })),
}));

import { sendPushToUser } from '../src/services/pushSender';
import { tick } from '../src/services/reminderScheduler';
import { createUser, exec } from './helpers';
import { PlantReminder } from '../src/models';

const send = vi.mocked(sendPushToUser);
const ADD = `mutation($name: String!) { addPlant(name: $name, type: MINT, plantedDate: "2026-04-01", count: 1) { id } }`;

describe('reminder scheduler', () => {
    beforeEach(() => send.mockClear());

    it('skips reminders of archived plantings and leaves them unchanged', async () => {
        const a = await createUser('a@test.dk');
        const active = (await exec(ADD, { name: 'Mint' }, a)).data.addPlant.id;
        const archived = (await exec(ADD, { name: 'Old mint' }, a)).data.addPlant.id;
        await exec(`mutation($id: String!) { setPlantArchived(id: $id, archived: true) { id } }`, { id: archived }, a);
        const due = new Date(Date.now() - 3_600_000);
        await PlantReminder.create([
            { plantId: active, userId: a.userId, actionType: 'water', intervalDays: 2, notifyTime: '08:00', nextDueAt: due, enabled: true },
            { plantId: archived, userId: a.userId, actionType: 'water', intervalDays: 2, notifyTime: '08:00', nextDueAt: due, enabled: true },
        ]);

        await tick();

        expect(send).toHaveBeenCalledTimes(1);
        expect(send.mock.calls[0][1].url).toBe(`/plants/${active}`);
        const skipped = await PlantReminder.findOne({ plantId: archived }).lean();
        expect(skipped!.enabled).toBe(true);
        expect(skipped!.lastNotifiedAt ?? null).toBeNull();
        expect(skipped!.nextDueAt.getTime()).toBe(due.getTime());
    });
});
```

- [ ] **Step 2: Write the failing calendar tests**

Create `backend/test/calendar.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { createUser, exec, TestUser } from './helpers';
import { PlantAction, PlantReminder } from '../src/models';

const EVENTS = `query($from: String!, $to: String!) {
  plantEvents(from: $from, to: $to) { plantId type status scheduledAt }
}`;
const RANGE = { from: '2026-12-01T00:00:00.000Z', to: '2026-12-15T00:00:00.000Z' };
const add = async (u: TestUser, name: string) =>
    (await exec(`mutation($name: String!) { addPlant(name: $name, type: LETTUCE, plantedDate: "2026-04-01", count: 1) { id } }`, { name }, u)).data.addPlant.id as string;
const remind = (u: TestUser, plantId: string, extra: Record<string, unknown> = {}) =>
    PlantReminder.create({ plantId, userId: u.userId, actionType: 'water', intervalDays: 7, notifyTime: '08:00', nextDueAt: new Date('2026-12-02T07:00:00Z'), enabled: true, ...extra });
const upcoming = (events: any[]) => events.filter(e => e.status === 'upcoming').map(e => e.scheduledAt);

describe('plantEvents (calendar)', () => {
    it('leaves archived plantings out', async () => {
        const a = await createUser('a@test.dk');
        const active = await add(a, 'Lettuce');
        const archived = await add(a, 'Old lettuce');
        await exec(`mutation($id: String!) { setPlantArchived(id: $id, archived: true) { id } }`, { id: archived }, a);
        for (const plantId of [active, archived]) {
            await remind(a, plantId);
            await PlantAction.collection.insertOne({ plantId, userId: a.userId, type: 'water', createdAt: new Date('2026-12-01T10:00:00Z') });
        }

        const res = await exec(EVENTS, RANGE, a);
        expect(res.errors).toBeUndefined();
        const events = res.data.plantEvents;
        expect(events.every((e: any) => e.plantId === active)).toBe(true);
        expect(events.filter((e: any) => e.status === 'completed')).toHaveLength(1);
        expect(upcoming(events)).toEqual(['2026-12-02T07:00:00.000Z', '2026-12-09T07:00:00.000Z']);
    });

    it('starts projections at an active snooze', async () => {
        const a = await createUser('a@test.dk');
        const plantId = await add(a, 'Lettuce');
        await remind(a, plantId, { snoozedUntil: new Date('2026-12-04T07:00:00Z') });
        const res = await exec(EVENTS, RANGE, a);
        expect(upcoming(res.data.plantEvents)).toEqual(['2026-12-04T07:00:00.000Z', '2026-12-11T07:00:00.000Z']);
    });

    it('ignores a snooze that ends before the due time', async () => {
        const a = await createUser('a@test.dk');
        const plantId = await add(a, 'Lettuce');
        await remind(a, plantId, { snoozedUntil: new Date('2026-11-30T07:00:00Z') });
        const res = await exec(EVENTS, RANGE, a);
        expect(upcoming(res.data.plantEvents)).toEqual(['2026-12-02T07:00:00.000Z', '2026-12-09T07:00:00.000Z']);
    });
});
```

- [ ] **Step 3: Run the tests to verify they fail**

Run: `cd backend && npx vitest run test/scheduler.test.ts test/calendar.test.ts`
Expected: FAIL.
- `scheduler.test.ts` fails to run the test: `tick` is not exported (`TypeError: tick is not a function`).
- `calendar.test.ts`: `leaves archived plantings out` fails (events of the archived planting are present) and `starts projections at an active snooze` fails (`'2026-12-02T07:00:00.000Z'` first). `ignores a snooze that ends before the due time` passes.

- [ ] **Step 4: Skip archived plantings in the scheduler**

In `backend/src/services/reminderScheduler.ts`, replace lines 16-21:

```ts
/**
 * Looks for due reminders that haven't been notified in the last 24h, sends
 * push notifications, and stamps lastNotifiedAt. The Home page surfaces
 * due reminders live regardless — this scheduler exists only to drive push.
 */
async function tick() {
```

with:

```ts
/**
 * Looks for due reminders that haven't been notified in the last 24h, sends
 * push notifications, and stamps lastNotifiedAt. The Home page surfaces
 * due reminders live regardless — this scheduler exists only to drive push.
 * Exported for tests.
 */
export async function tick() {
```

and replace:

```ts
            const plant: any = plantById.get(r.plantId);
            if (!plant) continue;
```

with:

```ts
            const plant: any = plantById.get(r.plantId);
            // Archived plantings keep their reminders untouched (restoring brings
            // them back as they were) but send nothing while archived.
            if (!plant || plant.archived) continue;
```

- [ ] **Step 5: Skip archived plantings and honour snoozes in `plantEvents`**

In `backend/src/modules/plants/resolvers.ts`, in `plantEvents`, replace:

```ts
                Plant.find({ userId }).select('name type').lean(),
```

with:

```ts
                // Archived plantings are left out of the calendar entirely.
                Plant.find({ userId, archived: { $ne: true } }).select('name type').lean(),
```

and replace:

```ts
                let cursor = new Date(r.nextDueAt);
```

with:

```ts
                // A snooze that ends after the due time moves the next occurrence.
                const dueAt = new Date(r.nextDueAt);
                let cursor = r.snoozedUntil && new Date(r.snoozedUntil) > dueAt ? new Date(r.snoozedUntil) : dueAt;
```

- [ ] **Step 6: Run the tests to verify they pass**

Run: `cd backend && npx vitest run test/scheduler.test.ts test/calendar.test.ts`
Expected: PASS (1 + 3 tests).

- [ ] **Step 7: Checkpoint**

Run: `cd backend && npm test && npm run build`
Expected: all tests pass; build exits 0. No commit.

---

### Task 4: Backend — optional harvest summary and `setHarvestSummary` (TDD)

**Files:**
- Create: `backend/src/modules/plants/harvestSummary.ts`
- Modify: `backend/src/modules/plants/typeDefs.ts:53-66, 134`
- Modify: `backend/src/modules/plants/resolvers.ts:34-42, 55-60, 206-229`
- Modify: `backend/src/models.ts:101-106`
- Modify: `backend/test/history.test.ts`
- Modify: `backend/test/schema-fields.test.ts:12`

- [ ] **Step 1: Write the failing tests**

In `backend/test/history.test.ts`, change line 2 to:

```ts
import { createUser, exec, firstError } from './helpers';
```

and append:

```ts
const ARCHIVE = `mutation($id: String!, $summary: HarvestSummaryInput) {
  archivePlantWithSummary(id: $id, summary: $summary) {
    archived archivedAt harvestSummary { taste fertility recommendation notes }
  }
}`;
const RATE = `mutation($id: String!, $summary: HarvestSummaryInput!) {
  setHarvestSummary(id: $id, summary: $summary) {
    archived archivedAt harvestSummary { taste fertility recommendation notes }
  }
}`;

describe('optional harvest summary (pass 3B)', () => {
    it('archives without a summary', async () => {
        const a = await createUser('a@test.dk');
        const id = await add(a, 'L1');
        const res = await exec(ARCHIVE, { id }, a);
        expect(res.errors).toBeUndefined();
        expect(res.data.archivePlantWithSummary).toMatchObject({ archived: true, harvestSummary: null });
        expect(res.data.archivePlantWithSummary.archivedAt).toEqual(expect.any(String));
    });

    it('stores only the fields that were given', async () => {
        const a = await createUser('a@test.dk');
        const id = await add(a, 'L1');
        const res = await exec(ARCHIVE, { id, summary: { taste: 4, notes: '  sweet  ' } }, a);
        expect(res.errors).toBeUndefined();
        expect(res.data.archivePlantWithSummary.harvestSummary).toEqual({ taste: 4, fertility: null, recommendation: null, notes: 'sweet' });
    });

    it('treats a summary with no values as none', async () => {
        const a = await createUser('a@test.dk');
        const id = await add(a, 'L1');
        const res = await exec(ARCHIVE, { id, summary: { notes: '   ' } }, a);
        expect(res.data.archivePlantWithSummary.harvestSummary).toBeNull();
    });

    it('validates the values that were given and leaves the planting active on error', async () => {
        const a = await createUser('a@test.dk');
        const id = await add(a, 'L1');
        expect(firstError(await exec(ARCHIVE, { id, summary: { fertility: 9 } }, a))).toBe('Invalid fertility rating');
        expect(firstError(await exec(ARCHIVE, { id, summary: { taste: 0 } }, a))).toBe('Invalid taste rating');
        expect(firstError(await exec(ARCHIVE, { id, summary: { recommendation: 'perhaps' } }, a))).toBe('Invalid recommendation');
        const list = (await exec(LIST, {}, a)).data.plants;
        expect(list[0].archived).toBe(false);
    });

    it('keeps an earlier summary when archived again without one', async () => {
        const a = await createUser('a@test.dk');
        const id = await add(a, 'L1');
        await exec(ARCHIVE, { id, summary: { taste: 5 } }, a);
        await exec(`mutation($id: String!) { setPlantArchived(id: $id, archived: false) { id } }`, { id }, a);
        const res = await exec(ARCHIVE, { id }, a);
        expect(res.data.archivePlantWithSummary.harvestSummary.taste).toBe(5);
    });

    it('setHarvestSummary rates an archived planting and keeps archivedAt', async () => {
        const a = await createUser('a@test.dk');
        const id = await add(a, 'L1');
        const archivedAt = (await exec(ARCHIVE, { id }, a)).data.archivePlantWithSummary.archivedAt;
        const res = await exec(RATE, { id, summary: { taste: 3, fertility: 4, recommendation: 'maybe' } }, a);
        expect(res.errors).toBeUndefined();
        expect(res.data.setHarvestSummary).toEqual({
            archived: true, archivedAt,
            harvestSummary: { taste: 3, fertility: 4, recommendation: 'maybe', notes: null },
        });
    });

    it('setHarvestSummary is owner-scoped', async () => {
        const a = await createUser('a@test.dk');
        const b = await createUser('b@test.dk');
        const id = await add(a, 'L1');
        await exec(ARCHIVE, { id }, a);
        expect(firstError(await exec(RATE, { id, summary: { taste: 1 } }, b))).toBe('Plant not found');
        const res = await exec(`query { plants(includeArchived: true) { harvestSummary { taste } } }`, {}, a);
        expect(res.data.plants[0].harvestSummary).toBeNull();
    });
});
```

In `backend/test/schema-fields.test.ts`, change line 12 to:

```ts
    'requestPasswordReset', 'resendVerificationEmail', 'resetPassword', 'setHarvestSummary', 'setPlantArchived',
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `cd backend && npx vitest run test/history.test.ts test/schema-fields.test.ts`
Expected: FAIL. The new `history.test.ts` cases fail with GraphQL validation errors (`Field "taste" of required type "Int!" was not provided.`, `Cannot query field "setHarvestSummary" on type "Mutation".`, or `Variable "$summary" of type "HarvestSummaryInput" used in position expecting type "HarvestSummaryInput!"`). `exposes exactly the expected mutations` fails (missing `setHarvestSummary`). The 4 older history tests pass.

- [ ] **Step 3: Add the summary helper**

Create `backend/src/modules/plants/harvestSummary.ts`:

```ts
import { HarvestRecommendation } from '../../models';

/** What the client may send. Every field is optional. */
export interface HarvestSummaryInput {
    taste?: number | null;
    fertility?: number | null;
    recommendation?: string | null;
    notes?: string | null;
}

export interface CleanHarvestSummary {
    taste?: number;
    fertility?: number;
    recommendation?: HarvestRecommendation;
    notes?: string;
}

const RECOMMENDATIONS: readonly string[] = ['yes', 'maybe', 'no'];

function rating(value: number | null | undefined, error: string): number | undefined {
    if (value === null || value === undefined) return undefined;
    if (!Number.isInteger(value) || value < 1 || value > 5) throw new Error(error);
    return value;
}

/**
 * Validates the fields that were provided (taste and fertility 1-5,
 * recommendation yes/maybe/no) and trims the notes. Returns null when no
 * field is left: "a summary with no fields is stored as none".
 */
export function cleanHarvestSummary(input: HarvestSummaryInput | null | undefined): CleanHarvestSummary | null {
    if (!input) return null;
    const out: CleanHarvestSummary = {};
    const taste = rating(input.taste, 'Invalid taste rating');
    if (taste !== undefined) out.taste = taste;
    const fertility = rating(input.fertility, 'Invalid fertility rating');
    if (fertility !== undefined) out.fertility = fertility;
    if (input.recommendation !== null && input.recommendation !== undefined) {
        if (!RECOMMENDATIONS.includes(input.recommendation)) throw new Error('Invalid recommendation');
        out.recommendation = input.recommendation as HarvestRecommendation;
    }
    const notes = input.notes?.trim();
    if (notes) out.notes = notes;
    return Object.keys(out).length > 0 ? out : null;
}

/** True when a stored summary has at least one field. */
export function hasHarvestSummary(s: Partial<CleanHarvestSummary> | null | undefined): boolean {
    return !!s && (s.taste != null || s.fertility != null || !!s.recommendation || !!s.notes);
}
```

(`HarvestRecommendation` is already exported from `backend/src/models.ts:99`.)

- [ ] **Step 4: Make the stored fields optional**

In `backend/src/models.ts`, replace lines 101-106:

```ts
export interface IHarvestSummary {
    taste: number;       // 1-5
    fertility: number;   // 1-5
    recommendation: HarvestRecommendation;
    notes?: string;
    archivedAt: Date;
}
```

with:

```ts
export interface IHarvestSummary {
    taste?: number;       // 1-5, optional
    fertility?: number;   // 1-5, optional
    recommendation?: HarvestRecommendation;
    notes?: string;
    archivedAt: Date;
}
```

- [ ] **Step 5: Change the schema**

In `backend/src/modules/plants/typeDefs.ts`, replace lines 53-66:

```graphql
  type HarvestSummary {
    taste: Int!
    fertility: Int!
    recommendation: String!
    notes: String
    archivedAt: String!
  }

  input HarvestSummaryInput {
    taste: Int!
    fertility: Int!
    recommendation: String!
    notes: String
  }
```

with:

```graphql
  "Ratings are optional; a summary has at least one field."
  type HarvestSummary {
    taste: Int
    fertility: Int
    recommendation: String
    notes: String
    archivedAt: String!
  }

  input HarvestSummaryInput {
    taste: Int
    fertility: Int
    recommendation: String
    notes: String
  }
```

and replace line 134:

```graphql
    archivePlantWithSummary(id: String!, summary: HarvestSummaryInput!): Plant!
```

with:

```graphql
    archivePlantWithSummary(id: String!, summary: HarvestSummaryInput): Plant!
    setHarvestSummary(id: String!, summary: HarvestSummaryInput!): Plant!
```

- [ ] **Step 6: Change the resolvers**

In `backend/src/modules/plants/resolvers.ts`:

Add after the `userTimeZone` import (added in Task 1):

```ts
import { HarvestSummaryInput, cleanHarvestSummary, hasHarvestSummary } from './harvestSummary';
```

In `mapPlant`, replace:

```ts
        harvestSummary: doc.harvestSummary && doc.harvestSummary.taste
            ? {
                taste: doc.harvestSummary.taste,
                fertility: doc.harvestSummary.fertility,
                recommendation: doc.harvestSummary.recommendation,
                notes: doc.harvestSummary.notes ?? null,
                archivedAt: dateAsString(doc.harvestSummary.archivedAt ?? new Date()),
            }
            : null,
```

with:

```ts
        harvestSummary: hasHarvestSummary(doc.harvestSummary)
            ? {
                taste: doc.harvestSummary.taste ?? null,
                fertility: doc.harvestSummary.fertility ?? null,
                recommendation: doc.harvestSummary.recommendation ?? null,
                notes: doc.harvestSummary.notes ?? null,
                archivedAt: dateAsString(doc.harvestSummary.archivedAt ?? doc.archivedAt ?? new Date()),
            }
            : null,
```

Delete the local interface (lines 55-60):

```ts
interface HarvestSummaryInput {
    taste: number;
    fertility: number;
    recommendation: 'yes' | 'maybe' | 'no';
    notes?: string;
}
```

Replace the whole `archivePlantWithSummary` resolver (from `archivePlantWithSummary: async (_: any, { id, summary }: { id: string; summary: HarvestSummaryInput }, ctx: Ctx) => {` to its closing `},` before `setPlantMonitored`) with:

```ts
        archivePlantWithSummary: async (_: any, { id, summary }: { id: string; summary?: HarvestSummaryInput | null }, ctx: Ctx) => {
            const user = requireUser(ctx);
            // Validates before anything is written, so a bad rating leaves the planting active.
            const clean = cleanHarvestSummary(summary);
            const now = new Date();
            const set: Record<string, unknown> = { archived: true, archivedAt: now };
            // Without ratings no summary is written; an earlier one (from a previous archive) is kept.
            if (clean) set.harvestSummary = { ...clean, archivedAt: now };
            const doc = await Plant.findOneAndUpdate({ _id: id, userId: user.userId }, { $set: set }, { new: true });
            if (!doc) throw new Error('Plant not found');
            return mapPlant(doc);
        },
        setHarvestSummary: async (_: any, { id, summary }: { id: string; summary: HarvestSummaryInput }, ctx: Ctx) => {
            const user = requireUser(ctx);
            const clean = cleanHarvestSummary(summary);
            const current = await Plant.findOne({ _id: id, userId: user.userId }).select('archivedAt').lean();
            if (!current) throw new Error('Plant not found');
            // Rating later keeps the planting's archivedAt; an empty summary removes it.
            const update = clean
                ? { $set: { harvestSummary: { ...clean, archivedAt: current.archivedAt ?? new Date() } } }
                : { $unset: { harvestSummary: '' } };
            const doc = await Plant.findOneAndUpdate({ _id: id, userId: user.userId }, update, { new: true });
            if (!doc) throw new Error('Plant not found');
            return mapPlant(doc);
        },
```

- [ ] **Step 7: Run the tests to verify they pass**

Run: `cd backend && npx vitest run test/history.test.ts test/schema-fields.test.ts`
Expected: PASS (11 history tests, 3 schema tests).

- [ ] **Step 8: Checkpoint**

Run: `cd backend && npm test && npm run build`
Expected: all tests pass; build exits 0. No commit.

---

### Task 5: Backend — migration step for reminder times (TDD)

**Files:**
- Modify: `backend/src/migrations/plantJournal.ts`
- Modify: `backend/scripts/migrate-plant-journal.ts:23-27`
- Modify: `backend/test/migration.test.ts`

- [ ] **Step 1: Write the failing tests**

In `backend/test/migration.test.ts`:

Change lines 1-4 to:

```ts
import { describe, expect, it } from 'vitest';
import mongoose from 'mongoose';
import { migratePlantJournal } from '../src/migrations/plantJournal';
import { Plant, PlantAction, PlantReminder, UserSettings } from '../src/models';
import { computeNextDueAt } from '../src/modules/reminders/schedule';
```

Change line 30 to:

```ts
        expect(report).toEqual({ archivedAtBackfilled: 2, plantFieldsUnset: 3, settingsFieldsUnset: 1, legacyLocationsCleared: 1, droppedCollections: ['hourlysensordatas'], remindersTimeDefaulted: 0, remindersRecomputed: 0 });
```

Change line 58 to:

```ts
        expect(second).toEqual({ archivedAtBackfilled: 0, plantFieldsUnset: 0, settingsFieldsUnset: 0, legacyLocationsCleared: 0, droppedCollections: [], remindersTimeDefaulted: 0, remindersRecomputed: 0 });
```

Append:

```ts
describe('migratePlantJournal — reminder times (pass 3B)', () => {
    async function seedReminders() {
        await UserSettings.collection.insertOne({ userId: 'u-ny', timezone: 'America/New_York' });
        await PlantReminder.collection.insertMany([
            // Enabled, no time, last watered 2026-11-20 10:00 New York time.
            { userId: 'u-ny', plantId: 'p1', actionType: 'water', intervalDays: 2, enabled: true, nextDueAt: new Date('2026-11-21T09:00:00Z') },
            // Enabled, has a time, never done, user without a saved zone.
            { userId: 'u-none', plantId: 'p2', actionType: 'water', intervalDays: 3, notifyTime: '18:00', enabled: true, nextDueAt: new Date('2026-11-01T09:00:00Z') },
            // Disabled: untouched.
            { userId: 'u-ny', plantId: 'p3', actionType: 'fertilize', intervalDays: 14, enabled: false, nextDueAt: new Date('2026-10-01T09:00:00Z') },
        ]);
        await PlantAction.collection.insertMany([
            { userId: 'u-ny', plantId: 'p1', type: 'water', createdAt: new Date('2026-11-20T15:00:00Z') },
            { userId: 'u-ny', plantId: 'p1', type: 'fertilize', createdAt: new Date('2026-11-25T15:00:00Z') },
        ]);
    }
    const byPlant = (plantId: string) => PlantReminder.collection.findOne({ plantId });

    it('dry run counts the reminders without changing them', async () => {
        await seedReminders();
        const report = await migratePlantJournal({ dryRun: true });
        expect(report.remindersTimeDefaulted).toBe(1);
        expect(report.remindersRecomputed).toBe(2);
        const p1 = await byPlant('p1');
        expect(p1!.notifyTime).toBeUndefined();
        expect(p1!.nextDueAt).toEqual(new Date('2026-11-21T09:00:00Z'));
    });

    it("sets 08:00 and recomputes nextDueAt in each user's zone", async () => {
        await seedReminders();
        const before = new Date();
        const report = await migratePlantJournal({ dryRun: false });
        const after = new Date();
        expect(report.remindersTimeDefaulted).toBe(1);
        expect(report.remindersRecomputed).toBe(2);

        const p1 = await byPlant('p1');
        expect(p1!.notifyTime).toBe('08:00');
        // From the last water action (10:00 EST on 20 Nov) + 2 days, at 08:00 EST.
        expect(p1!.nextDueAt).toEqual(new Date('2026-11-22T13:00:00Z'));

        const p2 = await byPlant('p2');
        expect(p2!.notifyTime).toBe('18:00');
        expect([computeNextDueAt(3, before, '18:00', 'Europe/Copenhagen'), computeNextDueAt(3, after, '18:00', 'Europe/Copenhagen')]
            .map(d => d.getTime())).toContain(p2!.nextDueAt.getTime());

        const p3 = await byPlant('p3');
        expect(p3!.notifyTime).toBeUndefined();
        expect(p3!.nextDueAt).toEqual(new Date('2026-10-01T09:00:00Z'));

        const second = await migratePlantJournal({ dryRun: false });
        expect(second.remindersTimeDefaulted).toBe(0);
        expect((await byPlant('p1'))!.nextDueAt).toEqual(new Date('2026-11-22T13:00:00Z'));
    });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `cd backend && npx vitest run test/migration.test.ts`
Expected: FAIL. The two existing tests fail on the report shape (missing `remindersTimeDefaulted`/`remindersRecomputed`); the two new tests fail (`expected undefined to be 1`).

- [ ] **Step 3: Add the migration step**

In `backend/src/migrations/plantJournal.ts`, replace lines 1-10:

```ts
import mongoose from 'mongoose';
import { Plant, UserSettings } from '../models';

export interface MigrationReport {
    archivedAtBackfilled: number;
    plantFieldsUnset: number;
    settingsFieldsUnset: number;
    legacyLocationsCleared: number;
    droppedCollections: string[];
}
```

with:

```ts
import mongoose from 'mongoose';
import { Plant, PlantReminder, UserSettings } from '../models';
import { DEFAULT_NOTIFY_TIME, resolveTimeZone } from '../modules/reminders/schedule';
import { nextDueFromLastAction } from '../modules/reminders/recompute';

export interface MigrationReport {
    archivedAtBackfilled: number;
    plantFieldsUnset: number;
    settingsFieldsUnset: number;
    legacyLocationsCleared: number;
    droppedCollections: string[];
    /** Enabled reminders without a time that get 08:00. */
    remindersTimeDefaulted: number;
    /** Enabled reminders whose nextDueAt is recomputed in the user's zone. */
    remindersRecomputed: number;
}
```

Replace the last line of the function:

```ts
    return { archivedAtBackfilled: undated.length, plantFieldsUnset, settingsFieldsUnset, legacyLocationsCleared, droppedCollections };
```

with:

```ts
    // Pass 3B: every enabled reminder gets a time (08:00 when it had none) and
    // its nextDueAt is recomputed in its user's zone from the newest matching
    // action, or from now. Safe to re-run: reminders with an action land on the
    // same value; reminders without one are counted from the new "now".
    const enabledReminders = await PlantReminder.collection.find({ enabled: true }).toArray();
    const userIds = [...new Set(enabledReminders.map(r => String(r.userId)))];
    const zoneRows = await settings.find({ userId: { $in: userIds } }).project({ userId: 1, timezone: 1 }).toArray();
    const zones = new Map(zoneRows.map(s => [String(s.userId), resolveTimeZone(s.timezone)]));
    const remindersTimeDefaulted = enabledReminders.filter(r => !r.notifyTime).length;
    if (!opts.dryRun) {
        const now = new Date();
        for (const r of enabledReminders) {
            const notifyTime: string = r.notifyTime || DEFAULT_NOTIFY_TIME;
            const nextDueAt = await nextDueFromLastAction({
                plantId: String(r.plantId),
                userId: String(r.userId),
                actionType: r.actionType,
                intervalDays: Math.max(1, Math.round(Number(r.intervalDays) || 1)),
                notifyTime,
            }, zones.get(String(r.userId)) ?? resolveTimeZone(null), now);
            await PlantReminder.collection.updateOne({ _id: r._id }, { $set: { notifyTime, nextDueAt } });
        }
    }

    return {
        archivedAtBackfilled: undated.length, plantFieldsUnset, settingsFieldsUnset, legacyLocationsCleared, droppedCollections,
        remindersTimeDefaulted, remindersRecomputed: enabledReminders.length,
    };
```

- [ ] **Step 4: Print the new counts**

In `backend/scripts/migrate-plant-journal.ts`, after line 27:

```ts
    console.log(`   collections to drop:        ${report.droppedCollections.join(', ') || '—'}`);
```

add:

```ts
    console.log(`   reminders given 08:00:       ${report.remindersTimeDefaulted}`);
    console.log(`   reminders re-timed (user tz): ${report.remindersRecomputed}`);
```

- [ ] **Step 5: Run the tests to verify they pass**

Run: `cd backend && npx vitest run test/migration.test.ts`
Expected: PASS (4 tests).

- [ ] **Step 6: Checkpoint**

Run: `cd backend && npm test && npm run build`
Expected: all tests pass; build exits 0.

Run: `cd backend && npx ts-node scripts/migrate-plant-journal.ts --dry-run`
Expected (against the local database): the usual lines plus `reminders given 08:00:` and `reminders re-timed (user tz):` with counts; nothing is written. Do **not** run it without `--dry-run`; the owner runs the real migration (local and production) after review. No commit.

---

### Task 6: Frontend — all new and changed translation keys

**Files:**
- Modify: `frontend/public/i18n/en.json`, `frontend/public/i18n/da.json`

- [ ] **Step 1: Write the keys**

New keys (N) and rewritten values (R):

| Key | | English | Danish |
|---|---|---|---|
| `common.back` | N | Back | Tilbage |
| `common.delete` | N | Delete | Slet |
| `common.undo` | N | Undo | Fortryd |
| `plants.archive` | N | Archive | Arkivér |
| `plants.deletePermanently` | N | Delete permanently | Slet permanent |
| `plants.deleteTitle` | N | Delete {{ name }} permanently? | Slet {{ name }} permanent? |
| `plants.deleteBody` | N | This deletes the planting and its whole care log. It can't be undone. | Dette sletter plantningen og hele dens plejelog. Det kan ikke fortrydes. |
| `plants.archiveInstead` | N | Archive instead | Arkivér i stedet |
| `plants.deleting` | N | Deleting… | Sletter… |
| `plants.codeCopied` | N | {{ code }} copied | {{ code }} er kopieret |
| `plants.moreActions` | N | More actions | Flere handlinger |
| `plantDetail.logAction` | R | Log care | Registrér pleje |
| `plantDetail.careLog` | N | Care log | Plejelog |
| `plantDetail.seeAll` | N | See all ({{ n }}) | Se alle ({{ n }}) |
| `plantDetail.noEntries` | N | Nothing logged yet. | Intet registreret endnu. |
| `plantDetail.deleteAction` | R | Delete this entry | Slet registreringen |
| `plantDetail.deleteEntryTitle` | N | Delete this entry? | Slet denne registrering? |
| `plantDetail.logged.water` | N | Watered | Vandet |
| `plantDetail.logged.fertilize` | N | Fertilized | Gødet |
| `plantDetail.logged.prune` | N | Pruned | Beskåret |
| `plantDetail.logged.harvest` | N | Harvested | Høstet |
| `plantDetail.logged.bloom` | N | Bloom noted | Blomstring noteret |
| `plantDetail.logged.note` | N | Note saved | Note gemt |
| `plantDetail.summary.fromSeed` | N | from seed | fra frø |
| `plantDetail.summary.fromSeedlings` | N | from seedlings | fra småplanter |
| `plantDetail.summary.planted` | N | planted {{ date }} | plantet {{ date }} |
| `plantDetail.summary.week` | N | Week {{ n }} of {{ total }} | Uge {{ n }} af {{ total }} |
| `reminders.pushOff` | N | Notifications are off. Reminders still show on Home and in the calendar. | Notifikationer er slået fra. Påmindelser vises stadig på Hjem og i kalenderen. |
| `reminders.turnOn` | N | Turn on | Slå til |
| `reminders.pushBlocked` | N | Notifications are blocked. Allow them for GrowWatch in your browser or phone settings. | Notifikationer er blokeret. Tillad dem for GrowWatch i indstillingerne på din browser eller telefon. |
| `reminders.pushUnsupported` | N | This browser can't show notifications. | Denne browser kan ikke vise notifikationer. |
| `reminders.pushFailed` | N | Couldn't turn on notifications. Try again. | Notifikationer kunne ikke slås til. Prøv igen. |
| `harvest.subtitleOptional` | N | Ratings are optional. They help you remember what worked next season. | Vurderinger er valgfrie. De hjælper dig med at huske, hvad der virkede, til næste sæson. |
| `harvest.archive` | N | Archive | Arkivér |
| `harvest.archiveWithoutRating` | N | Archive without rating | Arkivér uden vurdering |
| `harvest.rateTitle` | N | Rate {{ name }} | Vurdér {{ name }} |
| `history.rateHarvest` | N | Rate harvest | Vurdér høsten |
| `history.restored` | N | {{ name }} restored | {{ name }} er gendannet |
| `plantCare.modalTitle` | R | Care notes | Plejenoter |
| `plantCare.sectionTitle` | R | Care notes | Plejenoter |
| `plantCare.addLink` | R | + Add care notes | + Tilføj plejenoter |
| `settings.disablePushTitle` | R | Turn off notifications on this device? | Slå notifikationer fra på denne enhed? |
| `settings.disablePushBody` | R | Your reminders stay on and still show on Home and in the calendar. | Dine påmindelser forbliver slået til og vises stadig på Hjem og i kalenderen. |
| `settings.disablePushConfirm` | R | Turn off | Slå fra |

Unchanged keys this pass relies on: `history.restore` (Restore / Gendan), `history.title` and `nav.history` (History / Historik), `plantDetail.archive.button` (Archive / Arkivér), `addPlanting.startedFrom|seed|seedling`, `plants.plantCount|plantCountOne`, `season.phase.*`, `harvest.subtitle`, `plantCare.optional`, `common.cancel|save|edit|archived`.

The two JSON files round-trip exactly through `JSON.stringify(obj, null, 2) + '\n'` (checked in pass 3A). Create `$SCRATCH\i18n-pass3b.mjs`:

```js
// Pass 3B translation keys. Run from frontend/: node <path>/i18n-pass3b.mjs
import { readFileSync, writeFileSync } from 'node:fs';

const EN = {
  'common.back': 'Back',
  'common.delete': 'Delete',
  'common.undo': 'Undo',
  'plants.archive': 'Archive',
  'plants.deletePermanently': 'Delete permanently',
  'plants.deleteTitle': 'Delete {{ name }} permanently?',
  'plants.deleteBody': "This deletes the planting and its whole care log. It can't be undone.",
  'plants.archiveInstead': 'Archive instead',
  'plants.deleting': 'Deleting…',
  'plants.codeCopied': '{{ code }} copied',
  'plants.moreActions': 'More actions',
  'plantDetail.logAction': 'Log care',
  'plantDetail.careLog': 'Care log',
  'plantDetail.seeAll': 'See all ({{ n }})',
  'plantDetail.noEntries': 'Nothing logged yet.',
  'plantDetail.deleteAction': 'Delete this entry',
  'plantDetail.deleteEntryTitle': 'Delete this entry?',
  'plantDetail.logged.water': 'Watered',
  'plantDetail.logged.fertilize': 'Fertilized',
  'plantDetail.logged.prune': 'Pruned',
  'plantDetail.logged.harvest': 'Harvested',
  'plantDetail.logged.bloom': 'Bloom noted',
  'plantDetail.logged.note': 'Note saved',
  'plantDetail.summary.fromSeed': 'from seed',
  'plantDetail.summary.fromSeedlings': 'from seedlings',
  'plantDetail.summary.planted': 'planted {{ date }}',
  'plantDetail.summary.week': 'Week {{ n }} of {{ total }}',
  'reminders.pushOff': 'Notifications are off. Reminders still show on Home and in the calendar.',
  'reminders.turnOn': 'Turn on',
  'reminders.pushBlocked': 'Notifications are blocked. Allow them for GrowWatch in your browser or phone settings.',
  'reminders.pushUnsupported': "This browser can't show notifications.",
  'reminders.pushFailed': "Couldn't turn on notifications. Try again.",
  'harvest.subtitleOptional': 'Ratings are optional. They help you remember what worked next season.',
  'harvest.archive': 'Archive',
  'harvest.archiveWithoutRating': 'Archive without rating',
  'harvest.rateTitle': 'Rate {{ name }}',
  'history.rateHarvest': 'Rate harvest',
  'history.restored': '{{ name }} restored',
  'plantCare.modalTitle': 'Care notes',
  'plantCare.sectionTitle': 'Care notes',
  'plantCare.addLink': '+ Add care notes',
  'settings.disablePushTitle': 'Turn off notifications on this device?',
  'settings.disablePushBody': 'Your reminders stay on and still show on Home and in the calendar.',
  'settings.disablePushConfirm': 'Turn off',
};

const DA = {
  'common.back': 'Tilbage',
  'common.delete': 'Slet',
  'common.undo': 'Fortryd',
  'plants.archive': 'Arkivér',
  'plants.deletePermanently': 'Slet permanent',
  'plants.deleteTitle': 'Slet {{ name }} permanent?',
  'plants.deleteBody': 'Dette sletter plantningen og hele dens plejelog. Det kan ikke fortrydes.',
  'plants.archiveInstead': 'Arkivér i stedet',
  'plants.deleting': 'Sletter…',
  'plants.codeCopied': '{{ code }} er kopieret',
  'plants.moreActions': 'Flere handlinger',
  'plantDetail.logAction': 'Registrér pleje',
  'plantDetail.careLog': 'Plejelog',
  'plantDetail.seeAll': 'Se alle ({{ n }})',
  'plantDetail.noEntries': 'Intet registreret endnu.',
  'plantDetail.deleteAction': 'Slet registreringen',
  'plantDetail.deleteEntryTitle': 'Slet denne registrering?',
  'plantDetail.logged.water': 'Vandet',
  'plantDetail.logged.fertilize': 'Gødet',
  'plantDetail.logged.prune': 'Beskåret',
  'plantDetail.logged.harvest': 'Høstet',
  'plantDetail.logged.bloom': 'Blomstring noteret',
  'plantDetail.logged.note': 'Note gemt',
  'plantDetail.summary.fromSeed': 'fra frø',
  'plantDetail.summary.fromSeedlings': 'fra småplanter',
  'plantDetail.summary.planted': 'plantet {{ date }}',
  'plantDetail.summary.week': 'Uge {{ n }} af {{ total }}',
  'reminders.pushOff': 'Notifikationer er slået fra. Påmindelser vises stadig på Hjem og i kalenderen.',
  'reminders.turnOn': 'Slå til',
  'reminders.pushBlocked': 'Notifikationer er blokeret. Tillad dem for GrowWatch i indstillingerne på din browser eller telefon.',
  'reminders.pushUnsupported': 'Denne browser kan ikke vise notifikationer.',
  'reminders.pushFailed': 'Notifikationer kunne ikke slås til. Prøv igen.',
  'harvest.subtitleOptional': 'Vurderinger er valgfrie. De hjælper dig med at huske, hvad der virkede, til næste sæson.',
  'harvest.archive': 'Arkivér',
  'harvest.archiveWithoutRating': 'Arkivér uden vurdering',
  'harvest.rateTitle': 'Vurdér {{ name }}',
  'history.rateHarvest': 'Vurdér høsten',
  'history.restored': '{{ name }} er gendannet',
  'plantCare.modalTitle': 'Plejenoter',
  'plantCare.sectionTitle': 'Plejenoter',
  'plantCare.addLink': '+ Tilføj plejenoter',
  'settings.disablePushTitle': 'Slå notifikationer fra på denne enhed?',
  'settings.disablePushBody': 'Dine påmindelser forbliver slået til og vises stadig på Hjem og i kalenderen.',
  'settings.disablePushConfirm': 'Slå fra',
};

/** Sets a dotted key; creates a missing nested section (e.g. plantDetail.logged) but never a top-level one. */
function set(obj, path, value) {
  const parts = path.split('.');
  if (!obj[parts[0]] || typeof obj[parts[0]] !== 'object') throw new Error(`Missing top-level section "${parts[0]}" for ${path}`);
  let node = obj;
  for (const p of parts.slice(0, -1)) {
    if (node[p] === undefined) node[p] = {};
    if (typeof node[p] !== 'object') throw new Error(`"${p}" is not a section in ${path}`);
    node = node[p];
  }
  node[parts.at(-1)] = value;
}

function apply(file, values) {
  const json = JSON.parse(readFileSync(file, 'utf8'));
  for (const [k, v] of Object.entries(values)) set(json, k, v);
  writeFileSync(file, JSON.stringify(json, null, 2) + '\n', 'utf8');
  console.log(`${file}: ${Object.keys(values).length} keys written`);
}

if (Object.keys(EN).join() !== Object.keys(DA).join()) throw new Error('EN and DA key lists differ');
apply('public/i18n/en.json', EN);
apply('public/i18n/da.json', DA);
```

Run (PowerShell):

```
cd frontend; node "C:\Users\Sergii\AppData\Local\Temp\claude\2ef4e9c37c73bb1b\be477721-f121-48b3-8795-3a80e170a5b9\scratchpad\i18n-pass3b.mjs"
```

Expected:
```
public/i18n/en.json: 44 keys written
public/i18n/da.json: 44 keys written
```

- [ ] **Step 2: Check the two files still have the same key set**

Run: `cd frontend && node -e "const f=(o,p='')=>Object.entries(o).flatMap(([k,v])=>v&&typeof v==='object'?f(v,p+k+'.'):[p+k]);const e=f(require('./public/i18n/en.json')),d=new Set(f(require('./public/i18n/da.json')));console.log(e.length,d.size,e.filter(k=>!d.has(k)))"`
Expected: two equal numbers and `[]`. (The unused-key check runs in Task 19.)

- [ ] **Step 3: Checkpoint**

Run: `cd frontend && npm run build`
Expected: build succeeds (only the known budget and calendar warnings). No commit.

---

### Task 7: Frontend — shared Back, its use sites, and the add flow's back history (TDD for the Back link)

**Files:**
- Create: `frontend/src/app/core/utils/navigation.ts`
- Create: `frontend/src/app/shared/components/back-link/back-link.component.ts`
- Create: `frontend/src/app/shared/components/back-link/back-link.component.spec.ts`
- Rewrite: `frontend/src/app/features/legal/legal-back.component.ts`
- Modify: `frontend/src/app/features/forecast/forecast.component.ts:2, 22, 27-30, 111, 153`
- Modify: `frontend/src/app/features/admin/admin.component.ts:2, 21, 26-29, 178, 197`
- Modify: `frontend/src/app/features/plants/add-planting/add-planting.page.ts`

The plant page gets its Back link and the delete-then-back in Task 16, where the page is rewritten.

- [ ] **Step 1: Write the failing test**

Create `frontend/src/app/shared/components/back-link/back-link.component.spec.ts`:

```ts
import { Component } from '@angular/core';
import { Location } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BackLinkComponent } from './back-link.component';

@Component({
  imports: [BackLinkComponent],
  template: `<app-back-link fallback="/plants" />`,
})
class HostComponent {}

describe('BackLinkComponent', () => {
  let state: { navigationId?: number } | null;
  const location = { getState: () => state, back: vi.fn() };
  const router = { navigateByUrl: vi.fn() };

  beforeEach(async () => {
    state = null;
    location.back.mockClear();
    router.navigateByUrl.mockClear();
    await TestBed.configureTestingModule({
      imports: [
        HostComponent,
        TranslocoTestingModule.forRoot({
          langs: { en: { common: { back: 'Back' } } },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
          preloadLangs: true,
        }),
      ],
      providers: [
        { provide: Location, useValue: location },
        { provide: Router, useValue: router },
      ],
    }).compileComponents();
  });

  const button = () => {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    return fixture.nativeElement.querySelector('button') as HTMLButtonElement;
  };

  it('is labelled Back', () => {
    expect(button().textContent).toContain('Back');
  });

  it('goes back when this tab has navigated inside the app', () => {
    state = { navigationId: 4 };
    button().click();
    expect(location.back).toHaveBeenCalledTimes(1);
    expect(router.navigateByUrl).not.toHaveBeenCalled();
  });

  it('opens the fallback on the first page of the tab', () => {
    state = { navigationId: 1 };
    button().click();
    expect(location.back).not.toHaveBeenCalled();
    expect(router.navigateByUrl).toHaveBeenCalledWith('/plants');
  });

  it('opens the fallback when there is no history state', () => {
    button().click();
    expect(router.navigateByUrl).toHaveBeenCalledWith('/plants');
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run (PowerShell): `cd frontend; npx ng test --watch=false`
Expected: FAIL. The new spec does not compile: `Could not resolve "./back-link.component"`. The other spec files pass.

- [ ] **Step 3: Write the helper and the component**

Create `frontend/src/app/core/utils/navigation.ts`:

```ts
import { Location } from '@angular/common';

/**
 * True when this tab has navigated inside the app before, so
 * Location.back() stays in the app. The router numbers navigations from 1
 * and stores the number in history.state; the first page of a tab (opened
 * from a link, a notification or a reload) has navigationId 1.
 */
export function hasInAppHistory(location: Location): boolean {
  const state = location.getState() as { navigationId?: number } | null;
  return (state?.navigationId ?? 1) > 1;
}
```

Create `frontend/src/app/shared/components/back-link/back-link.component.ts`:

```ts
import { Component, inject, input } from '@angular/core';
import { Location } from '@angular/common';
import { Router } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { hasInAppHistory } from '../../../core/utils/navigation';

/**
 * "‹ Back" to the previous screen. Uses history.back() when this tab has
 * navigated inside the app before; otherwise (a page opened from a link or a
 * notification) it opens `fallback`.
 */
@Component({
  selector: 'app-back-link',
  imports: [TranslocoPipe],
  template: `
    <button type="button" (click)="back()"
            class="min-h-11 inline-flex items-center gap-1 px-2 -ml-2 rounded-lg text-[14px] text-gw-muted hover:text-gw-green-dark transition-colors">
      <span class="text-[18px] leading-none" aria-hidden="true">‹</span>{{ 'common.back' | transloco }}
    </button>
  `,
})
export class BackLinkComponent {
  private location = inject(Location);
  private router = inject(Router);

  /** Route opened when there is no in-app history, e.g. '/plants'. */
  readonly fallback = input.required<string>();

  back() {
    if (hasInAppHistory(this.location)) this.location.back();
    else void this.router.navigateByUrl(this.fallback());
  }
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run (PowerShell): `cd frontend; npx ng test --watch=false`
Expected: PASS, including the 4 new Back link tests.

- [ ] **Step 5: Legal pages use the shared Back**

Replace the whole of `frontend/src/app/features/legal/legal-back.component.ts` with:

```ts
import { Component } from '@angular/core';
import { BackLinkComponent } from '../../shared/components/back-link/back-link.component';

/**
 * Back from a legal page: to the previous screen (e.g. Settings), or to `/`
 * when the page was opened directly; the auth guard then picks Home, Sign in
 * or Create account.
 */
@Component({
  selector: 'app-legal-back',
  imports: [BackLinkComponent],
  template: `<app-back-link fallback="/" />`,
})
export class LegalBackComponent {}
```

- [ ] **Step 6: Forecast**

In `frontend/src/app/features/forecast/forecast.component.ts`:
- Line 2: `import { Router, RouterLink } from '@angular/router';` → `import { RouterLink } from '@angular/router';`
- After line 7 (`import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';`) add `import { BackLinkComponent } from '../../shared/components/back-link/back-link.component';`
- Line 22: `imports: [PageContainerComponent, RouterLink, TranslocoDirective],` → `imports: [PageContainerComponent, RouterLink, TranslocoDirective, BackLinkComponent],`
- Replace lines 27-30:

```html
      <button (click)="back()"
              class="flex items-center gap-1.5 text-[13px] text-gw-muted hover:text-gw-text transition-colors mb-6">
        ‹ {{ t('nav.home') }}
      </button>
```

with:

```html
      <div class="mb-4">
        <app-back-link fallback="/" />
      </div>
```

- Delete line 111 (`  private router = inject(Router);`) and line 153 (`  back() { this.router.navigate(['/']); }`).

- [ ] **Step 7: Admin**

In `frontend/src/app/features/admin/admin.component.ts`:
- Delete line 2 (`import { Router } from '@angular/router';`).
- After line 9 (`import { IconComponent } …`) add `import { BackLinkComponent } from '../../shared/components/back-link/back-link.component';`
- Line 21: `imports: [FormsModule, TranslocoDirective, IconComponent, DialogComponent],` → `imports: [FormsModule, TranslocoDirective, IconComponent, DialogComponent, BackLinkComponent],`
- Replace:

```html
        <div>
          <h1 class="text-[18px] font-medium text-gray-800">{{ t('admin.title') }}</h1>
```

with:

```html
        <div>
          <app-back-link fallback="/" />
          <h1 class="text-[18px] font-medium text-gray-800">{{ t('admin.title') }}</h1>
```

- Delete `  private router = inject(Router);` (line 178) and `  back() { this.router.navigate(['/']); }` (line 197).

- [ ] **Step 8: The add flow leaves no crop picker in back history**

In `frontend/src/app/features/plants/add-planting/add-planting.page.ts`:

Replace lines 1-5:

```ts
import { Component, ElementRef, computed, effect, inject, signal, viewChild } from '@angular/core';
import { Location } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { firstValueFrom } from 'rxjs';
```

with:

```ts
import { Component, ElementRef, computed, effect, inject, signal, viewChild } from '@angular/core';
import { Location } from '@angular/common';
import {
  ActivatedRoute, NavigationCancel, NavigationEnd, NavigationError, NavigationSkipped, Router, RouterLink,
} from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { filter, firstValueFrom } from 'rxjs';
```

After the `planting` import block (ending `} from '../../../core/utils/planting';`) add:

```ts
import { hasInAppHistory } from '../../../core/utils/navigation';
```

Replace the whole `template:` value (from `` template: ` `` to the closing `` `, `` before `})`) with:

```ts
  template: `
    <div class="max-w-lg mx-auto px-4 pt-5 pb-8" *transloco="let t">
      <!-- Hidden while the page steps out of history after saving. -->
      @if (!leaving()) {
        <div class="flex items-center gap-2 mb-3 min-h-11">
          @if (step() === 'details' || !welcome()) {
            <button type="button" (click)="back()" [attr.aria-label]="t('addPlanting.back')"
                    class="w-11 h-11 -ml-2 flex items-center justify-center rounded-xl text-gw-text hover:bg-gray-100">
              <span class="text-2xl leading-none" aria-hidden="true">‹</span>
            </button>
          }
          <p class="text-[12px] text-gw-muted">{{ t('addPlanting.stepOf', { n: step() === 'crop' ? 1 : 2 }) }}</p>
          @if (welcome() && step() === 'crop') {
            <a routerLink="/" class="ml-auto min-h-11 px-2 flex items-center text-[14px] font-medium text-gw-green-dark">
              {{ t('addPlanting.skip') }}
            </a>
          }
        </div>

        @if (step() === 'crop') {
          <h1 #heading tabindex="-1" class="font-h1 text-gw-text mb-4 outline-none">
            {{ welcome() ? t('addPlanting.welcomeTitle') : t('addPlanting.title') }}
          </h1>
          <app-crop-picker [planted]="planted()" (picked)="choose($event)" />
        } @else {
          <h1 #heading tabindex="-1" class="font-h1 text-gw-text mb-4 outline-none">
            <span aria-hidden="true">{{ emoji() }}</span> {{ cropPlural() }}
          </h1>
          <app-planting-details [(form)]="form" [buttonCrop]="buttonCrop()" [saving]="saving()" (add)="save()" />
        }
      }
    </div>
  `,
```

After `  saving = signal(false);` add:

```ts
  /** True after a save, while the page takes its own entries off the history stack. */
  leaving = signal(false);
```

Replace:

```ts
  private cameFromApp = ((this.location.getState() as { navigationId?: number } | null)?.navigationId ?? 1) > 1;
```

with:

```ts
  private cameFromApp = hasInAppHistory(this.location);
```

Replace the last line of `save()`:

```ts
    this.router.navigate(['/plants', plant.id], { replaceUrl: true });
  }
```

with:

```ts
    await this.leaveTo(plant.id);
  }

  /**
   * Opens the new planting so that Back returns to where the add flow
   * started (Home, Plants, …), not to the crop picker. The page's own
   * entries are /plants/new and, on top, ?step=2: step back over ?step=2,
   * wait for that navigation, then replace /plants/new with the planting.
   */
  private async leaveTo(plantId: string) {
    this.leaving.set(true);
    if (this.route.snapshot.queryParamMap.get('step') === '2') {
      const settled = firstValueFrom(this.router.events.pipe(filter(e =>
        e instanceof NavigationEnd || e instanceof NavigationCancel
        || e instanceof NavigationError || e instanceof NavigationSkipped)));
      this.location.historyGo(-1);
      // Never wait forever, e.g. if the browser ignores the history step.
      await Promise.race([settled, new Promise(resolve => setTimeout(resolve, 1000))]);
    }
    await this.router.navigate(['/plants', plantId], { replaceUrl: true });
  }
```

- [ ] **Step 9: Checkpoint**

Run (PowerShell): `cd frontend; npx ng test --watch=false`
Expected: all tests pass.

Run: `cd frontend && npm run build`
Expected: build succeeds. Then:

Run: `cd frontend && grep -rn "router.navigate(\['/'\])\|nav.home') }}" src/app/features/forecast src/app/features/admin`
Expected: no output. No commit.

---

### Task 8: Frontend — `PushService.subscribe()` reports why, Settings says so, and push-off keeps reminders (TDD)

**Files:**
- Rewrite: `frontend/src/app/core/services/push.service.ts`
- Create: `frontend/src/app/core/services/push.service.spec.ts`
- Modify: `frontend/src/app/features/settings/settings.component.ts`
- Modify: `frontend/src/app/features/plants/add-planting/add-planting.page.ts`
- Modify: `frontend/src/app/core/services/reminder.service.ts` (remove `disableAll`)

- [ ] **Step 1: Write the failing tests**

Create `frontend/src/app/core/services/push.service.spec.ts`:

```ts
import { TestBed } from '@angular/core/testing';
import { SwPush } from '@angular/service-worker';
import { Subject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PushService, pushResultMessage } from './push.service';
import { GraphQLClientService } from './graphql-client.service';

describe('PushService', () => {
  let permission: NotificationPermission;
  let swPush: { isEnabled: boolean; subscription: Subject<PushSubscription | null>; requestSubscription: ReturnType<typeof vi.fn>; unsubscribe: ReturnType<typeof vi.fn> };
  let client: { query: ReturnType<typeof vi.fn>; mutate: ReturnType<typeof vi.fn> };

  const create = (isEnabled = true) => {
    swPush = { isEnabled, subscription: new Subject<PushSubscription | null>(), requestSubscription: vi.fn(), unsubscribe: vi.fn() };
    client = {
      query: vi.fn().mockResolvedValue({ data: { vapidPublicKey: 'vapid-key' } }),
      mutate: vi.fn().mockResolvedValue({ data: { subscribeToPush: true } }),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: SwPush, useValue: swPush },
        { provide: GraphQLClientService, useValue: { client } },
      ],
    });
    return TestBed.inject(PushService);
  };

  beforeEach(() => {
    permission = 'default';
    vi.stubGlobal('Notification', { get permission() { return permission; } });
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  it('is unsupported without a service worker, and knows it at once', async () => {
    const push = create(false);
    expect(push.known()).toBe(true);
    expect(await push.subscribe()).toBe('unsupported');
    expect(swPush.requestSubscription).not.toHaveBeenCalled();
  });

  it('is unsupported without the Notification API', async () => {
    vi.stubGlobal('Notification', undefined);
    const push = create();
    expect(await push.subscribe()).toBe('unsupported');
  });

  it('reports blocked without asking when permission is already denied', async () => {
    permission = 'denied';
    const push = create();
    expect(await push.subscribe()).toBe('denied');
    expect(swPush.requestSubscription).not.toHaveBeenCalled();
  });

  it('subscribes, saves the subscription and reports granted', async () => {
    const push = create();
    swPush.requestSubscription.mockResolvedValue({
      toJSON: () => ({ endpoint: 'https://push.example/1', keys: { p256dh: 'p', auth: 'a' } }),
    });
    expect(await push.subscribe()).toBe('granted');
    expect(swPush.requestSubscription).toHaveBeenCalledWith({ serverPublicKey: 'vapid-key' });
    expect(client.mutate.mock.calls[0][0].variables).toEqual({
      subscription: { endpoint: 'https://push.example/1', p256dh: 'p', auth: 'a' },
    });
    expect(push.enabled()).toBe(true);
  });

  it('reports blocked when the user blocks the prompt', async () => {
    const push = create();
    swPush.requestSubscription.mockImplementation(async () => { permission = 'denied'; throw new Error('Permission denied'); });
    expect(await push.subscribe()).toBe('denied');
    expect(push.enabled()).toBe(false);
  });

  it('reports failed when the prompt is dismissed', async () => {
    const push = create();
    swPush.requestSubscription.mockRejectedValue(new Error('dismissed'));
    expect(await push.subscribe()).toBe('failed');
  });

  it('reports failed without a VAPID key', async () => {
    const push = create();
    client.query.mockResolvedValue({ data: { vapidPublicKey: null } });
    expect(await push.subscribe()).toBe('failed');
    expect(swPush.requestSubscription).not.toHaveBeenCalled();
  });

  it('treats the state as unknown until the service worker reports its subscription', () => {
    const push = create();
    expect(push.known()).toBe(false);
    swPush.subscription.next(null);
    expect(push.known()).toBe(true);
    expect(push.enabled()).toBe(false);
  });

  it('maps each result to a message key', () => {
    expect(pushResultMessage('granted')).toBeNull();
    expect(pushResultMessage('denied')).toBe('reminders.pushBlocked');
    expect(pushResultMessage('unsupported')).toBe('reminders.pushUnsupported');
    expect(pushResultMessage('failed')).toBe('reminders.pushFailed');
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run (PowerShell): `cd frontend; npx ng test --watch=false`
Expected: FAIL. `push.service.spec.ts` does not compile (`pushResultMessage` is not exported; `known` does not exist on `PushService`). The other spec files pass.

- [ ] **Step 3: Rewrite the service**

Replace the whole of `frontend/src/app/core/services/push.service.ts` with:

```ts
import { Injectable, inject, signal } from '@angular/core';
import { SwPush } from '@angular/service-worker';
import { ApolloClient, gql } from '@apollo/client/core';
import { GraphQLClientService } from './graphql-client.service';

const VAPID_QUERY = gql`query VapidPublicKey { vapidPublicKey }`;
const SUBSCRIBE = gql`
  mutation SubscribeToPush($subscription: PushSubscriptionInput!) {
    subscribeToPush(subscription: $subscription)
  }
`;
const UNSUBSCRIBE = gql`mutation UnsubscribeFromPush($endpoint: String!) { unsubscribeFromPush(endpoint: $endpoint) }`;

/** Outcome of asking for push notifications. */
export type PushResult = 'granted' | 'denied' | 'unsupported' | 'failed';

const RESULT_MESSAGES: Record<PushResult, string | null> = {
  granted: null,
  denied: 'reminders.pushBlocked',
  unsupported: 'reminders.pushUnsupported',
  failed: 'reminders.pushFailed',
};

/** Translation key to show for a result (null for granted). Used by the plant page and Settings. */
export function pushResultMessage(result: PushResult): string | null {
  return RESULT_MESSAGES[result];
}

@Injectable({ providedIn: 'root' })
export class PushService {
  private swPush = inject(SwPush);
  private client: ApolloClient;
  private cachedVapidKey: string | null = null;

  enabled = signal(false);
  /** False until the service worker has reported its subscription (true at once when push is unsupported). */
  known = signal(false);
  supported = this.swPush.isEnabled;

  constructor(gql: GraphQLClientService) {
    this.client = gql.client;
    // Without a service worker, SwPush.subscription never emits.
    if (!this.swPush.isEnabled) this.known.set(true);
    // Reflect existing subscription state on load
    this.swPush.subscription.subscribe(sub => {
      this.enabled.set(!!sub);
      this.known.set(true);
    });
  }

  /** Returns true if push is supported AND a service worker is registered. */
  isSupported(): boolean {
    return this.swPush.isEnabled;
  }

  /** Warms the VAPID key cache so a later subscribe() can ask for permission straight away. */
  async prepare(): Promise<void> {
    try { await this.getVapidKey(); } catch { /* subscribe() retries */ }
  }

  /**
   * Asks the browser for permission, creates a subscription and posts it to
   * the backend. Call it from the tap itself: browsers ignore a permission
   * request that comes long after the user's action.
   */
  async subscribe(): Promise<PushResult> {
    if (!this.swPush.isEnabled || this.permission() === null) return 'unsupported';
    if (this.permission() === 'denied') return 'denied';
    const vapid = await this.getVapidKey();
    if (!vapid) return 'failed';
    try {
      const sub = await this.swPush.requestSubscription({ serverPublicKey: vapid });
      const json: any = sub.toJSON();
      await this.client.mutate({
        mutation: SUBSCRIBE,
        variables: {
          subscription: {
            endpoint: json.endpoint,
            p256dh: json.keys.p256dh,
            auth: json.keys.auth,
          },
        },
      });
      this.enabled.set(true);
      return 'granted';
    } catch (err) {
      console.error('Push subscribe failed:', err);
      // Blocked in the prompt (or earlier) vs. dismissed / network error.
      return this.permission() === 'denied' ? 'denied' : 'failed';
    }
  }

  async unsubscribe(): Promise<void> {
    if (!this.swPush.isEnabled) return;
    try {
      const sub = await new Promise<PushSubscription | null>(resolve => {
        this.swPush.subscription.subscribe(s => resolve(s));
      });
      const endpoint = sub?.endpoint;
      await this.swPush.unsubscribe();
      if (endpoint) {
        await this.client.mutate({ mutation: UNSUBSCRIBE, variables: { endpoint } });
      }
      this.enabled.set(false);
    } catch (err) {
      console.error('Push unsubscribe failed:', err);
    }
  }

  /** Subscribe to incoming push messages while the app is open. Routes the user to the URL in the payload. */
  onMessages(handler: (data: any) => void): void {
    if (!this.swPush.isEnabled) return;
    this.swPush.messages.subscribe(handler);
  }

  /** Subscribe to clicks on notifications that opened the app from the background. */
  onClicks(handler: (action: { action: string; notification: any }) => void): void {
    if (!this.swPush.isEnabled) return;
    this.swPush.notificationClicks.subscribe(handler);
  }

  /** The browser's notification permission, or null without the Notification API. */
  private permission(): NotificationPermission | null {
    return typeof Notification === 'undefined' ? null : Notification.permission;
  }

  private async getVapidKey(): Promise<string | null> {
    if (this.cachedVapidKey) return this.cachedVapidKey;
    try {
      const r = await this.client.query<{ vapidPublicKey: string | null }>({
        query: VAPID_QUERY,
        fetchPolicy: 'network-only',
      });
      this.cachedVapidKey = r.data?.vapidPublicKey ?? null;
      return this.cachedVapidKey;
    } catch (err) {
      console.error('Failed to fetch VAPID key:', err);
      return null;
    }
  }
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run (PowerShell): `cd frontend; npx ng test --watch=false`
Expected: the 9 `PushService` tests pass. The build of the test bundle may fail on `add-planting.page.ts` and `settings.component.ts` (they still treat the result as a boolean); Steps 5-6 fix them. If the runner stops on those type errors, do Steps 5-6 first and run again.

- [ ] **Step 5: Add flow uses the result**

In `frontend/src/app/features/plants/add-planting/add-planting.page.ts`, replace:

```ts
    const pushReady: Promise<boolean> =
      interval !== null && this.push.isSupported() && !this.push.enabled()
        ? this.push.subscribe()
        : Promise.resolve(this.push.enabled());
```

with:

```ts
    const pushReady: Promise<boolean> =
      interval !== null && this.push.isSupported() && !this.push.enabled()
        ? this.push.subscribe().then(result => result === 'granted')
        : Promise.resolve(this.push.enabled());
```

- [ ] **Step 6: Settings shows the same messages**

In `frontend/src/app/features/settings/settings.component.ts`:

Line 5: `import { PushService } from '../../core/services/push.service';` → `import { PushService, pushResultMessage } from '../../core/services/push.service';`

Replace (the end of the push row and of the Notifications card):

```html
              <div class="absolute top-1 w-4 h-4 rounded-full bg-white transition-all"
                   [class]="push.enabled() ? 'left-5' : 'left-1'"></div>
            </button>
          </div>
        </div>
      </div>
```

with:

```html
              <div class="absolute top-1 w-4 h-4 rounded-full bg-white transition-all"
                   [class]="push.enabled() ? 'left-5' : 'left-1'"></div>
            </button>
          </div>
          <div aria-live="polite">
            @if (pushMessage(); as message) {
              <p class="px-4 pb-4 -mt-1 text-[12px] leading-5 text-gw-red-dark">{{ t(message) }}</p>
            }
          </div>
        </div>
      </div>
```

Replace:

```ts
  pushBusy = signal(false);

  async togglePush() {
    if (this.pushBusy()) return;
    if (this.push.enabled()) {
      // Turning push off also disables reminders — confirm first.
      this.disableConfirmOpen.set(true);
      return;
    }
    this.pushBusy.set(true);
    try {
      const ok = await this.push.subscribe();
      if (!ok) this.toast.error('settings.pushFailed');
    } finally {
      this.pushBusy.set(false);
    }
  }
```

with:

```ts
  pushBusy = signal(false);
  /** Why the last attempt to turn push on did not work (translation key), shown under the switch. */
  pushMessage = signal<string | null>(null);

  async togglePush() {
    if (this.pushBusy()) return;
    if (this.push.enabled()) {
      // Turning push off also disables reminders — confirm first.
      this.disableConfirmOpen.set(true);
      return;
    }
    this.pushBusy.set(true);
    try {
      this.pushMessage.set(pushResultMessage(await this.push.subscribe()));
    } finally {
      this.pushBusy.set(false);
    }
  }
```

Check that `toast` is still used elsewhere in the component: `grep -n "this.toast" frontend/src/app/features/settings/settings.component.ts` must still list other uses (it does: `common.loadFailedBody` and `common.saveFailed`), so the injection stays.

- [ ] **Step 7: Turning push off keeps the reminders**

Reminders work without notifications now, so switching push off in Settings only unsubscribes this device.

In `frontend/src/app/features/settings/settings.component.ts`:

Replace the disable-push dialog's confirm button:

```html
          <button type="button" (click)="confirmDisablePush()" [disabled]="disabling()" class="btn-danger flex-1">
            {{ disabling() ? t('settings.disabling') : t('settings.disablePushConfirm') }}
          </button>
```

with:

```html
          <button type="button" (click)="confirmDisablePush()" [disabled]="disabling()" class="btn-primary flex-1">
            {{ disabling() ? t('settings.disabling') : t('settings.disablePushConfirm') }}
          </button>
```

(The title and body keep their keys; Task 6 gave them the new text: "Turn off notifications on this device?" / "Your reminders stay on and still show on Home and in the calendar.", confirm "Turn off".)

Replace:

```ts
      // Turning push off also disables reminders — confirm first.
      this.disableConfirmOpen.set(true);
```

with:

```ts
      // Confirm first; turning push off only affects this device, reminders stay on.
      this.disableConfirmOpen.set(true);
```

Replace the whole `confirmDisablePush()` method:

```ts
  async confirmDisablePush() {
    this.disabling.set(true);
    try {
      await this.push.unsubscribe();
      await new Promise<void>((resolve, reject) => {
        this.reminders.disableAll().subscribe({ next: () => resolve(), error: reject });
      });
    } catch (err) {
      console.error('Failed to disable push / reset reminders:', err);
      this.toast.error('common.saveFailed');
    } finally {
      this.disabling.set(false);
      this.disableConfirmOpen.set(false);
    }
  }
```

with:

```ts
  /** Unsubscribes this device only. Reminders stay enabled (Home and the calendar still show them). */
  async confirmDisablePush() {
    this.disabling.set(true);
    try {
      await this.push.unsubscribe();
    } finally {
      this.disabling.set(false);
      this.disableConfirmOpen.set(false);
    }
  }
```

(`PushService.unsubscribe()` already catches and logs its own errors.)

Delete the now-unused reminder service from the component: line 13 (`import { ReminderService } from '../../core/services/reminder.service';`) and line 457 (`  private reminders = inject(ReminderService);`). Check: `grep -n "reminders\.\|ReminderService" frontend/src/app/features/settings/settings.component.ts` prints nothing.

In `frontend/src/app/core/services/reminder.service.ts`, delete the constant

```ts
const DISABLE_ALL_REMINDERS = gql`mutation DisableAllReminders { disableAllReminders }`;
```

and the method

```ts
  /** Disable every enabled reminder for the current user. Returns the count modified. */
  disableAll(): Observable<number> {
    return defer(() =>
      this.client.mutate<{ disableAllReminders: number }>({
        mutation: DISABLE_ALL_REMINDERS,
      }).then(r => r.data?.disableAllReminders ?? 0)
    );
  }
```

Check: `grep -rn "disableAll" frontend/src/app` prints nothing. The backend `disableAllReminders` mutation stays (still in the API-surface test); no client calls it now.

- [ ] **Step 8: Checkpoint**

Run (PowerShell): `cd frontend; npx ng test --watch=false`
Expected: all tests pass.

Run: `cd frontend && npm run build`
Expected: build succeeds. `settings.pushFailed` is now unused (deleted in Task 19). No commit.

---

### Task 9: Frontend — summary and care-log helpers (TDD)

**Files:**
- Modify: `frontend/src/app/core/utils/season.ts:1, 30-37`
- Modify: `frontend/src/app/core/utils/planting.ts:8-9`
- Create: `frontend/src/app/core/utils/plant-page.ts`
- Create: `frontend/src/app/core/utils/plant-page.spec.ts`

- [ ] **Step 1: Write the failing tests**

Create `frontend/src/app/core/utils/plant-page.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import dayjs from 'dayjs';
import { CARE_LOG_PAGE, PlantSummaryLabels, buildPlantSummary, mergeCareLog } from './plant-page';
import { formatPlantedDate } from './planting';
import type { GrowthPhase } from './season';
import type { PlantAction, PlantActionType } from '../services/plant-action.service';

const NOW = dayjs('2026-04-22T12:00:00');
const PHASES_EN: Record<GrowthPhase, string> = { seedling: 'Seedling', growing: 'Growing', flowering: 'Flowering', harvest: 'Harvest soon', mature: 'Mature' };
const PHASES_DA: Record<GrowthPhase, string> = { seedling: 'Spire', growing: 'Vækst', flowering: 'Blomstring', harvest: 'Klar til høst', mature: 'Moden' };

const EN: PlantSummaryLabels = {
  count: n => (n === 1 ? '1 plant' : `${n} plants`),
  fromSeed: 'from seed',
  fromSeedlings: 'from seedlings',
  planted: date => `planted ${date}`,
  week: (n, total) => `Week ${n} of ${total}`,
  phase: p => PHASES_EN[p],
  date: d => formatPlantedDate(d, 'en', NOW),
};
const DA: PlantSummaryLabels = {
  count: n => (n === 1 ? '1 plante' : `${n} planter`),
  fromSeed: 'fra frø',
  fromSeedlings: 'fra småplanter',
  planted: date => `plantet ${date}`,
  week: (n, total) => `Uge ${n} af ${total}`,
  phase: p => PHASES_DA[p],
  date: d => formatPlantedDate(d, 'da', NOW),
};

const planting = (extra: Partial<Parameters<typeof buildPlantSummary>[0]> = {}) => ({
  type: 'TOMATO' as const, count: 3, variety: 'Sungold', startedFrom: 'seed' as const,
  plantedDate: new Date('2026-04-01T12:00:00'), ...extra,
});

describe('buildPlantSummary', () => {
  it('joins count, variety, start and planting date', () => {
    expect(buildPlantSummary(planting(), EN, NOW).details).toBe('3 plants · Sungold · from seed · planted 1 Apr');
  });

  it('says "from seedlings" for seedlings and uses the singular count', () => {
    expect(buildPlantSummary(planting({ count: 1, startedFrom: 'seedling' }), EN, NOW).details)
      .toBe('1 plant · Sungold · from seedlings · planted 1 Apr');
  });

  it('leaves out the parts that are not set', () => {
    expect(buildPlantSummary(planting({ variety: null, startedFrom: null }), EN, NOW).details).toBe('3 plants · planted 1 Apr');
    expect(buildPlantSummary(planting({ variety: '   ' }), EN, NOW).details).toBe('3 plants · from seed · planted 1 Apr');
  });

  it('gives the week of the season, the phase and the progress', () => {
    // Planted 3 weeks ago; tomatoes have an 18-week season.
    const s = buildPlantSummary(planting(), EN, NOW);
    expect(s.season).toBe('Week 4 of 18 · Seedling');
    expect(s.progress).toBeCloseTo(3 / 18);
  });

  it('uses the Danish labels', () => {
    const s = buildPlantSummary(planting({ startedFrom: 'seedling' }), DA, NOW);
    expect(s.details).toMatch(/^3 planter · Sungold · fra småplanter · plantet 1\. apr/);
    expect(s.season).toBe('Uge 4 af 18 · Spire');
  });
});

const entry = (id: string, type: PlantActionType, iso: string, note: string | null = null): PlantAction =>
  ({ id, plantId: 'p1', type, note, createdAt: new Date(iso) });

describe('mergeCareLog', () => {
  const log = [
    entry('w1', 'water', '2026-11-01T08:00:00Z'),
    entry('n1', 'note', '2026-11-03T08:00:00Z', 'First flower'),
    entry('f1', 'fertilize', '2026-11-02T08:00:00Z'),
  ];

  it('lists every type, notes included, newest first', () => {
    expect(mergeCareLog(log, CARE_LOG_PAGE).entries.map(a => a.id)).toEqual(['n1', 'f1', 'w1']);
  });

  it('shows 10 and counts the rest', () => {
    const many = Array.from({ length: 12 }, (_, i) => entry(`a${i}`, 'water', `2026-11-${String(i + 1).padStart(2, '0')}T08:00:00Z`));
    const view = mergeCareLog(many, CARE_LOG_PAGE);
    expect(CARE_LOG_PAGE).toBe(10);
    expect(view.entries).toHaveLength(10);
    expect(view.entries[0].id).toBe('a11');
    expect(view.total).toBe(12);
    expect(view.hidden).toBe(2);
  });

  it('shows everything without a limit', () => {
    const view = mergeCareLog(log, null);
    expect(view.entries).toHaveLength(3);
    expect(view.hidden).toBe(0);
  });

  it('does not reorder the list it is given', () => {
    mergeCareLog(log, CARE_LOG_PAGE);
    expect(log.map(a => a.id)).toEqual(['w1', 'n1', 'f1']);
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run (PowerShell): `cd frontend; npx ng test --watch=false`
Expected: FAIL. `plant-page.spec.ts` does not compile: `Could not resolve "./plant-page"`. The other spec files pass.

- [ ] **Step 3: Let `getSeasonInfo` take "now"**

In `frontend/src/app/core/utils/season.ts`, change line 1:

```ts
import dayjs from 'dayjs';
```

to:

```ts
import dayjs, { Dayjs } from 'dayjs';
```

and replace:

```ts
/** Compute season placement for a plant given its planted date and type. */
export function getSeasonInfo(plantedDate: Date, type: PlantType): SeasonInfo {
  const totalWeeks = SEASON_WEEKS[type] ?? 12;
  const weeksElapsed = Math.max(0, dayjs().diff(dayjs(plantedDate), 'week'));
```

with:

```ts
/** Compute season placement for a plant given its planted date and type (`now` is for tests). */
export function getSeasonInfo(plantedDate: Date, type: PlantType, now: Dayjs = dayjs()): SeasonInfo {
  const totalWeeks = SEASON_WEEKS[type] ?? 12;
  const weeksElapsed = Math.max(0, now.diff(dayjs(plantedDate), 'week'));
```

- [ ] **Step 4: Name the default reminder time**

In `frontend/src/app/core/utils/planting.ts`, replace lines 8-9:

```ts
/** Time of day for the first watering reminder. */
export const FIRST_REMINDER_TIME = '08:00';
```

with:

```ts
/** Time of day for new and re-enabled reminders (the backend uses the same default). */
export const DEFAULT_REMINDER_TIME = '08:00';

/** Time of day for the first watering reminder. */
export const FIRST_REMINDER_TIME = DEFAULT_REMINDER_TIME;
```

- [ ] **Step 5: Write the helpers**

Create `frontend/src/app/core/utils/plant-page.ts`:

```ts
import dayjs, { Dayjs } from 'dayjs';
import type { Plant } from '../services/plant.service';
import type { PlantAction } from '../services/plant-action.service';
import { GrowthPhase, getSeasonInfo } from './season';

/** Translated pieces for the summary under the plant page's pinned bar. */
export interface PlantSummaryLabels {
  /** "1 plant" / "3 plants". */
  count: (n: number) => string;
  fromSeed: string;
  fromSeedlings: string;
  /** "planted 1 Apr". */
  planted: (date: string) => string;
  /** "Week 4 of 18". */
  week: (n: number, total: number) => string;
  phase: (phase: GrowthPhase) => string;
  /** Formats the planting date, e.g. with formatPlantedDate(d, lang). */
  date: (d: Date) => string;
}

export interface PlantSummary {
  /** "3 plants · Sungold · from seed · planted 1 Apr" (parts that are not set are left out). */
  details: string;
  /** "Week 4 of 18 · Seedling". */
  season: string;
  /** 0-1, for the progress bar. */
  progress: number;
}

export function buildPlantSummary(
  plant: Pick<Plant, 'type' | 'count' | 'variety' | 'startedFrom' | 'plantedDate'>,
  labels: PlantSummaryLabels,
  now: Dayjs = dayjs(),
): PlantSummary {
  const parts = [labels.count(plant.count)];
  const variety = plant.variety?.trim();
  if (variety) parts.push(variety);
  if (plant.startedFrom === 'seed') parts.push(labels.fromSeed);
  if (plant.startedFrom === 'seedling') parts.push(labels.fromSeedlings);
  parts.push(labels.planted(labels.date(plant.plantedDate)));

  const season = getSeasonInfo(plant.plantedDate, plant.type, now);
  return {
    details: parts.join(' · '),
    season: `${labels.week(season.week, season.totalWeeks)} · ${labels.phase(season.phase)}`,
    progress: season.progress,
  };
}

/** Entries the care log shows before "See all". */
export const CARE_LOG_PAGE = 10;

export interface CareLogView {
  /** The entries to show, newest first. */
  entries: PlantAction[];
  /** All entries. */
  total: number;
  /** Entries behind "See all". */
  hidden: number;
}

/**
 * One care log for every action type, notes included, newest first. `limit`
 * null shows everything. The input array is not changed.
 */
export function mergeCareLog(actions: readonly PlantAction[], limit: number | null): CareLogView {
  const sorted = [...actions].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  const entries = limit === null ? sorted : sorted.slice(0, limit);
  return { entries, total: sorted.length, hidden: sorted.length - entries.length };
}
```

- [ ] **Step 6: Run the tests to verify they pass**

Run (PowerShell): `cd frontend; npx ng test --watch=false`
Expected: PASS, including the 9 new helper tests.

- [ ] **Step 7: Checkpoint**

Run: `cd frontend && npm run build`
Expected: build succeeds. No commit.

---

### Task 10: Frontend — page store: per-tile busy, undo, removal (TDD)

**Files:**
- Create: `frontend/src/app/features/plants/plant-detail/plant-page.store.ts`
- Create: `frontend/src/app/features/plants/plant-detail/plant-page.store.spec.ts`

- [ ] **Step 1: Write the failing tests**

Create `frontend/src/app/features/plants/plant-detail/plant-page.store.spec.ts`:

```ts
import { TestBed } from '@angular/core/testing';
import { Subject, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CARE_LOG_FETCH_LIMIT, PlantPageStore, UNDO_MS } from './plant-page.store';
import { PlantAction, PlantActionService, PlantActionType } from '../../../core/services/plant-action.service';
import { ReminderService } from '../../../core/services/reminder.service';
import { ToastService } from '../../../core/services/toast.service';

const action = (id: string, type: PlantActionType = 'water', iso = '2026-11-28T08:00:00Z'): PlantAction =>
  ({ id, plantId: 'p1', type, note: null, createdAt: new Date(iso) });

describe('PlantPageStore', () => {
  let logResult: Subject<PlantAction>;
  let api: { list: ReturnType<typeof vi.fn>; log: ReturnType<typeof vi.fn>; remove: ReturnType<typeof vi.fn> };
  let reminders: { list: ReturnType<typeof vi.fn> };
  let toast: { error: ReturnType<typeof vi.fn>; success: ReturnType<typeof vi.fn> };
  let store: PlantPageStore;

  /** Finishes the pending log request with `a`. */
  const finishLog = (a: PlantAction) => { logResult.next(a); logResult.complete(); };

  beforeEach(() => {
    logResult = new Subject<PlantAction>();
    api = {
      list: vi.fn(() => of([action('a0', 'prune', '2026-11-20T08:00:00Z')])),
      log: vi.fn(() => logResult),
      remove: vi.fn(() => of(true)),
    };
    reminders = { list: vi.fn(() => of([])) };
    toast = { error: vi.fn(), success: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        PlantPageStore,
        { provide: PlantActionService, useValue: api },
        { provide: ReminderService, useValue: reminders },
        { provide: ToastService, useValue: toast },
      ],
    });
    store = TestBed.inject(PlantPageStore);
    store.load('p1');
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

  it('loads the whole care log and the reminders', () => {
    expect(api.list).toHaveBeenCalledWith('p1', CARE_LOG_FETCH_LIMIT);
    expect(store.actions().map(a => a.id)).toEqual(['a0']);
    expect(reminders.list).toHaveBeenCalledWith('p1');
  });

  it('ignores a second tap on the same tile while the first is saving', () => {
    store.log('water');
    store.log('water');
    expect(api.log).toHaveBeenCalledTimes(1);
    expect(store.busy().has('water')).toBe(true);
    finishLog(action('a1'));
    expect(store.busy().has('water')).toBe(false);
    expect(store.actions().map(a => a.id)).toEqual(['a1', 'a0']);
  });

  it('lets another tile log while one is saving', () => {
    store.log('water');
    store.log('prune');
    expect(api.log).toHaveBeenCalledTimes(2);
  });

  it('frees the tile and shows an error when logging fails', () => {
    api.log.mockReturnValueOnce(throwError(() => new Error('offline')));
    store.log('water');
    expect(store.busy().has('water')).toBe(false);
    expect(toast.error).toHaveBeenCalledWith('common.saveFailed');
  });

  it('shows the undo bar for 5 seconds and refreshes reminders after watering', () => {
    vi.useFakeTimers();
    reminders.list.mockClear();
    store.log('water');
    finishLog(action('a1'));
    expect(store.lastLogged()?.id).toBe('a1');
    expect(reminders.list).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(UNDO_MS);
    expect(store.lastLogged()).toBeNull();
  });

  it('does not refresh reminders after pruning', () => {
    reminders.list.mockClear();
    store.log('prune');
    finishLog(action('a1', 'prune'));
    expect(reminders.list).not.toHaveBeenCalled();
  });

  it('undo deletes the entry and refreshes the reminders', async () => {
    store.log('water');
    finishLog(action('a1'));
    reminders.list.mockClear();
    store.undo();
    expect(store.lastLogged()).toBeNull();
    await vi.waitFor(() => expect(store.actions().map(a => a.id)).toEqual(['a0']));
    expect(api.remove).toHaveBeenCalledWith('a1');
    expect(reminders.list).toHaveBeenCalledTimes(1);
  });

  it('keeps the entry and shows an error when deleting fails', async () => {
    api.remove.mockReturnValue(throwError(() => new Error('offline')));
    expect(await store.removeAction('a0')).toBe(false);
    expect(store.actions().map(a => a.id)).toEqual(['a0']);
    expect(toast.error).toHaveBeenCalledWith('common.deleteFailed');
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run (PowerShell): `cd frontend; npx ng test --watch=false`
Expected: FAIL. The new spec does not compile: `Could not resolve "./plant-page.store"`.

- [ ] **Step 3: Write the store**

Create `frontend/src/app/features/plants/plant-detail/plant-page.store.ts`:

```ts
import { Injectable, inject, signal } from '@angular/core';
import { finalize, firstValueFrom } from 'rxjs';
import { PlantAction, PlantActionService, PlantActionType } from '../../../core/services/plant-action.service';
import { PlantReminder, ReminderService } from '../../../core/services/reminder.service';
import { ToastService } from '../../../core/services/toast.service';

/** How long the "Watered · Undo" bar stays. */
export const UNDO_MS = 5000;
/** Entries fetched for the care log; "See all (n)" counts these. */
export const CARE_LOG_FETCH_LIMIT = 500;

/** Action types with a reminder that the backend resets on log and rolls back on delete. */
const hasReminder = (type: PlantActionType) => type === 'water' || type === 'fertilize' || type === 'note';

/**
 * State of one plant page, shared by its sections. PlantDetailComponent
 * provides it, so each page gets its own: the care log, the reminders, which
 * tiles are saving, the undo bar and the note-sheet request.
 */
@Injectable()
export class PlantPageStore {
  private actionsApi = inject(PlantActionService);
  private remindersApi = inject(ReminderService);
  private toast = inject(ToastService);
  private undoTimer?: ReturnType<typeof setTimeout>;

  readonly plantId = signal<string | null>(null);
  /** The care log, newest first. */
  readonly actions = signal<PlantAction[]>([]);
  readonly reminders = signal<PlantReminder[]>([]);
  /** Tiles with a log request in flight; further taps on them are ignored. */
  readonly busy = signal<ReadonlySet<PlantActionType>>(new Set());
  /** The entry the undo bar is about, for UNDO_MS after it was logged. */
  readonly lastLogged = signal<PlantAction | null>(null);
  /** True while the note sheet should be open (Note tile, or "Mark done" on a note reminder). */
  readonly noteRequested = signal(false);

  load(plantId: string) {
    this.plantId.set(plantId);
    this.actionsApi.list(plantId, CARE_LOG_FETCH_LIMIT).subscribe({
      next: list => this.actions.set(list),
      error: err => console.error('Failed to load the care log:', err),
    });
    this.refreshReminders();
  }

  refreshReminders() {
    const id = this.plantId();
    if (!id) return;
    this.remindersApi.list(id).subscribe({
      next: list => this.reminders.set(list),
      error: err => console.error('Failed to load reminders:', err),
    });
  }

  /** Logs an action now. A second tap on the same tile while the first is saving is ignored. */
  log(type: PlantActionType, note?: string) {
    const id = this.plantId();
    if (!id || this.busy().has(type)) return;
    this.setBusy(type, true);
    this.actionsApi.log(id, type, note).pipe(finalize(() => this.setBusy(type, false))).subscribe({
      next: action => {
        this.actions.update(list => [action, ...list]);
        this.showUndo(action);
        // The backend reset the matching reminder; pull the fresh copy.
        if (hasReminder(type)) this.refreshReminders();
      },
      error: err => {
        console.error('Failed to log action:', err);
        this.toast.error('common.saveFailed');
      },
    });
  }

  /** Deletes the entry shown in the undo bar. */
  undo() {
    const last = this.lastLogged();
    if (!last) return;
    this.hideUndo();
    void this.removeAction(last.id);
  }

  /** Deletes a care-log entry. Resolves false (after showing an error) when that fails. */
  async removeAction(id: string): Promise<boolean> {
    const entry = this.actions().find(a => a.id === id);
    try {
      await firstValueFrom(this.actionsApi.remove(id));
    } catch (err) {
      console.error('Failed to remove action:', err);
      this.toast.error('common.deleteFailed');
      return false;
    }
    this.actions.update(list => list.filter(a => a.id !== id));
    if (this.lastLogged()?.id === id) this.hideUndo();
    // The backend rolled the matching reminder back; pull the fresh copy.
    if (entry && hasReminder(entry.type)) this.refreshReminders();
    return true;
  }

  private showUndo(action: PlantAction) {
    clearTimeout(this.undoTimer);
    this.lastLogged.set(action);
    this.undoTimer = setTimeout(() => this.lastLogged.set(null), UNDO_MS);
  }

  private hideUndo() {
    clearTimeout(this.undoTimer);
    this.lastLogged.set(null);
  }

  private setBusy(type: PlantActionType, on: boolean) {
    this.busy.update(prev => {
      const next = new Set(prev);
      if (on) next.add(type);
      else next.delete(type);
      return next;
    });
  }
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run (PowerShell): `cd frontend; npx ng test --watch=false`
Expected: PASS, including the 8 store tests.

- [ ] **Step 5: Checkpoint**

Run: `cd frontend && npm run build`
Expected: build succeeds (the store is not used by a page yet). No commit.

---

### Task 11: Frontend — Log care section: immediate log, busy tiles, "Watered · Undo"

**Files:**
- Create: `frontend/src/app/features/plants/plant-detail/log-care.component.ts`

The logic (busy, undo, timers) is in `PlantPageStore` and tested in Task 10; this component is markup and wiring.

- [ ] **Step 1: Write the component**

Create `frontend/src/app/features/plants/plant-detail/log-care.component.ts`:

```ts
import { Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import dayjs from 'dayjs';
import { PLANT_ACTIONS, PLANT_ACTION_META } from '../../../core/constants/plant-actions';
import { PlantActionType } from '../../../core/services/plant-action.service';
import { PlantNoteModalComponent } from '../plant-note-modal.component';
import { PlantPageStore } from './plant-page.store';

/**
 * "Log care": six tiles. A tap logs at once (Note opens the note sheet); a
 * tile is ignored while its request is in flight (aria-busy). After a log,
 * an inline bar offers Undo for 5 seconds.
 */
@Component({
  selector: 'app-log-care',
  imports: [TranslocoDirective, PlantNoteModalComponent],
  template: `
    <section class="mb-4" aria-labelledby="log-care-heading" *transloco="let t">
      <h2 id="log-care-heading" class="text-[11px] text-gw-muted mb-2 font-medium uppercase tracking-wide">{{ t('plantDetail.logAction') }}</h2>
      <div class="bg-white shadow-gw-sm rounded-xl p-3">
        <div class="grid grid-cols-3 gap-2">
          @for (a of tiles(); track a.type) {
            <button type="button" (click)="tap(a.type)" [attr.aria-busy]="store.busy().has(a.type)"
                    class="rounded-lg border-[0.5px] py-3 flex flex-col items-center gap-1 transition-colors"
                    [class]="a.highlighted ? a.activeClass : 'border-gray-200 hover:border-gray-300 bg-white'">
              <span class="text-xl leading-none" aria-hidden="true">{{ a.emoji }}</span>
              <span class="text-[12px] font-medium text-gw-text">{{ t(a.labelKey) }}</span>
              <span class="text-[11px] text-gw-muted">{{ a.subtitle }}</span>
            </button>
          }
        </div>
        <div aria-live="polite">
          @if (store.lastLogged(); as last) {
            <div class="mt-3 flex items-center gap-2 rounded-lg bg-gw-green-light/50 pl-3 text-[13px] text-gw-green-dark">
              <span aria-hidden="true">{{ emoji(last.type) }}</span>
              <span>{{ t('plantDetail.logged.' + last.type) }}</span>
              <span aria-hidden="true">·</span>
              <button type="button" (click)="store.undo()" class="min-h-11 px-3 font-medium underline underline-offset-2">
                {{ t('common.undo') }}
              </button>
            </div>
          }
        </div>
      </div>
    </section>

    <app-plant-note-modal [open]="store.noteRequested()"
                          (saved)="saveNote($event)"
                          (cancelled)="store.noteRequested.set(false)" />
  `,
})
export class LogCareComponent {
  readonly store = inject(PlantPageStore);
  private transloco = inject(TranslocoService);
  private lang = toSignal(this.transloco.langChanges$, { initialValue: this.transloco.getActiveLang() });

  /** Tiles with "today / yesterday / 3d / Never" under each; the most recent action is highlighted. */
  readonly tiles = computed(() => {
    this.lang();
    const actions = this.store.actions();
    const subtitle = (type: PlantActionType): string => {
      if (type === 'note') return this.transloco.translate('plantDetail.action.add');
      const last = actions.find(a => a.type === type);
      if (!last) return this.transloco.translate('plantDetail.never');
      const days = dayjs().startOf('day').diff(dayjs(last.createdAt).startOf('day'), 'day');
      if (days <= 0) return this.transloco.translate('plantDetail.today');
      if (days === 1) return this.transloco.translate('plantDetail.yesterday');
      return this.transloco.translate('plantDetail.daysAgoShort', { n: days });
    };
    const mostRecent = actions[0]?.type;
    return PLANT_ACTIONS.map(a => ({ ...a, subtitle: subtitle(a.type), highlighted: a.type === mostRecent }));
  });

  tap(type: PlantActionType) {
    if (type === 'note') {
      this.store.noteRequested.set(true);
      return;
    }
    this.store.log(type);
  }

  saveNote(text: string) {
    this.store.noteRequested.set(false);
    this.store.log('note', text);
  }

  emoji(type: PlantActionType): string {
    return PLANT_ACTION_META[type].emoji;
  }
}
```

- [ ] **Step 2: Checkpoint**

Run: `cd frontend && npm run build`
Expected: build succeeds (the component is wired in by Task 16). No commit.

---

### Task 12: Frontend — Reminders section: always visible, permission in place, 08:00

**Files:**
- Create: `frontend/src/app/features/plants/plant-detail/plant-reminders.component.ts`

- [ ] **Step 1: Write the component**

Create `frontend/src/app/features/plants/plant-detail/plant-reminders.component.ts`:

```ts
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { PLANT_ACTION_META } from '../../../core/constants/plant-actions';
import { PushResult, PushService, pushResultMessage } from '../../../core/services/push.service';
import { PlantReminder, ReminderActionType, ReminderService } from '../../../core/services/reminder.service';
import { ToastService } from '../../../core/services/toast.service';
import { DEFAULT_REMINDER_TIME } from '../../../core/utils/planting';
import { PlantPageStore } from './plant-page.store';

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
const REMINDER_TYPES: ReminderActionType[] = ['water', 'fertilize', 'note'];
/** Interval of a reminder switched on for the first time. */
const DEFAULT_INTERVAL: Record<ReminderActionType, number> = { water: 3, fertilize: 14, note: 7 };

/**
 * Water / fertilize / note reminders. Always shown: reminders also appear on
 * Home and in the calendar, so they work without notifications. When push is
 * off, a status line says so and offers Turn on; switching a reminder on asks
 * for permission in the same tap.
 */
@Component({
  selector: 'app-plant-reminders',
  imports: [FormsModule, TranslocoDirective],
  template: `
    <section class="mb-4" aria-labelledby="reminders-heading" *transloco="let t">
      <h2 id="reminders-heading" class="text-[11px] text-gw-muted mb-2 font-medium uppercase tracking-wide">{{ t('reminders.title') }}</h2>

      @if (showPushStatus()) {
        <div class="mb-2 rounded-xl bg-gw-green-light/40 px-3 py-2 flex items-center gap-3">
          <p class="flex-1 text-[13px] leading-5 text-gw-green-dark"><span aria-hidden="true">🔔</span> {{ t('reminders.pushOff') }}</p>
          @if (push.isSupported()) {
            <button type="button" (click)="turnOnPush()" [disabled]="pushBusy()" class="btn-secondary px-3 shrink-0">
              {{ t('reminders.turnOn') }}
            </button>
          }
        </div>
      }
      <div aria-live="polite">
        @if (pushMessage(); as message) {
          <p class="mb-2 px-1 text-[12px] leading-5 text-gw-red-dark">{{ t(message) }}</p>
        }
      </div>

      <div class="bg-white shadow-gw-sm rounded-xl divide-y divide-gray-100">
        @for (row of rows(); track row.type) {
          <div class="p-3 flex flex-col gap-2" [class.bg-gw-amber-light]="isDue(row.reminder)">
            <div class="flex items-center gap-3">
              <span class="text-lg leading-none" aria-hidden="true">{{ row.emoji }}</span>
              <div class="flex-1 min-w-0">
                <div class="text-[13px] font-medium text-gw-text">{{ t(row.labelKey) }}</div>
                <div class="text-[11px]"
                     [class.text-gw-red-dark]="isDue(row.reminder)"
                     [class.text-gw-muted]="!isDue(row.reminder)">
                  {{ dueLabel(row.reminder) }}
                </div>
              </div>
              <label class="relative inline-flex items-center cursor-pointer">
                <input type="checkbox" class="sr-only peer" [attr.aria-label]="t(row.labelKey)"
                       [checked]="row.reminder?.enabled ?? false"
                       (change)="toggle(row.type)" />
                <div class="w-9 h-5 bg-gray-200 peer-checked:bg-gw-green rounded-full transition-colors after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-transform peer-checked:after:translate-x-4"></div>
              </label>
            </div>
            @if (row.reminder?.enabled) {
              <div class="flex items-center flex-wrap gap-2 pl-8">
                <span class="text-[11px] text-gw-muted">{{ t('reminders.every') }}</span>
                <select [ngModel]="row.reminder!.intervalDays" (ngModelChange)="changeInterval(row.type, $event)"
                        [attr.aria-label]="t('reminders.every')"
                        class="text-[12px] shadow-gw-sm rounded-md px-2 py-1 outline-none focus:border-gw-green transition-colors">
                  @for (days of intervalOptions; track days) {
                    <option [ngValue]="days">{{ t('reminders.dayCount', { n: days }) }}</option>
                  }
                </select>
                <span class="text-[11px] text-gw-muted">{{ t('reminders.atTime') }}</span>
                <!-- Always has a value: an emptied field snaps back to the saved time. -->
                <input type="time" required
                       [value]="row.reminder!.notifyTime ?? defaultTime"
                       (change)="changeTime(row.type, $any($event.target))"
                       [attr.aria-label]="t('reminders.atTime')"
                       class="text-[12px] shadow-gw-sm rounded-md px-2 py-1 outline-none focus:border-gw-green transition-colors" />
                @if (isDue(row.reminder)) {
                  <button type="button" (click)="markDone(row.type)"
                          class="ml-auto text-[12px] font-medium bg-gw-green-dark text-white px-3 min-h-9 rounded-md hover:bg-gw-green transition-colors">
                    {{ t('reminders.markDone') }}
                  </button>
                  <button type="button" (click)="snooze(row.reminder!.id)"
                          class="text-[12px] font-medium text-gw-text shadow-gw-sm px-3 min-h-9 rounded-md hover:bg-gray-50 transition-colors">
                    {{ t('reminders.snooze') }}
                  </button>
                }
              </div>
            }
          </div>
        }
      </div>
    </section>
  `,
})
export class PlantRemindersComponent {
  readonly store = inject(PlantPageStore);
  readonly push = inject(PushService);
  private api = inject(ReminderService);
  private toast = inject(ToastService);
  private transloco = inject(TranslocoService);

  readonly defaultTime = DEFAULT_REMINDER_TIME;
  readonly intervalOptions = [1, 2, 3, 5, 7, 14, 30];
  readonly pushBusy = signal(false);
  /** Message key from the last permission request. */
  private pushResultKey = signal<string | null>(null);

  /** Waits for the service worker to report, so the line does not flash on first paint. */
  readonly showPushStatus = computed(() => this.push.known() && !this.push.enabled());
  readonly pushMessage = computed(() => {
    if (this.push.enabled()) return null;
    return this.push.isSupported() ? this.pushResultKey() : 'reminders.pushUnsupported';
  });

  readonly rows = computed(() => REMINDER_TYPES.map(type => ({
    type,
    emoji: PLANT_ACTION_META[type].emoji,
    labelKey: PLANT_ACTION_META[type].labelKey,
    reminder: this.store.reminders().find(r => r.actionType === type) ?? null,
  })));

  constructor() {
    // Fetch the push key now, so a later tap can open the permission prompt straight away.
    if (this.push.isSupported() && !this.push.enabled()) void this.push.prepare();
  }

  isDue(r: PlantReminder | null): boolean {
    return r ? ReminderService.isDue(r) : false;
  }

  dueLabel(r: PlantReminder | null): string {
    if (!r || !r.enabled) return this.transloco.translate('reminders.off');
    const now = Date.now();
    if (r.snoozedUntil && r.snoozedUntil.getTime() > now) {
      const hrs = Math.max(1, Math.ceil((r.snoozedUntil.getTime() - now) / (60 * 60 * 1000)));
      return this.transloco.translate('reminders.snoozedFor', { hours: hrs });
    }
    const diffMs = r.nextDueAt.getTime() - now;
    const days = Math.round(diffMs / (24 * 60 * 60 * 1000));
    if (diffMs <= 0) return this.transloco.translate('reminders.dueNow');
    if (days === 0) return this.transloco.translate('reminders.dueToday');
    if (days === 1) return this.transloco.translate('reminders.dueTomorrow');
    return this.transloco.translate('reminders.dueInDays', { n: days });
  }

  toggle(type: ReminderActionType) {
    const existing = this.find(type);
    const enabled = !(existing?.enabled ?? false);
    // Ask for notification permission inside this tap: browsers may ignore a
    // request made after the save's network round trip.
    const permission = enabled && this.push.isSupported() && this.push.known() && !this.push.enabled()
      ? this.push.subscribe()
      : null;
    this.save(type, existing?.intervalDays ?? DEFAULT_INTERVAL[type], enabled, existing?.notifyTime ?? DEFAULT_REMINDER_TIME);
    if (permission) void this.showPushResult(permission);
  }

  changeInterval(type: ReminderActionType, days: number) {
    const existing = this.find(type);
    this.save(type, days, true, existing?.notifyTime ?? DEFAULT_REMINDER_TIME);
  }

  changeTime(type: ReminderActionType, input: HTMLInputElement) {
    const existing = this.find(type);
    if (!existing) return;
    const saved = existing.notifyTime ?? DEFAULT_REMINDER_TIME;
    if (!TIME_PATTERN.test(input.value)) {
      input.value = saved;
      return;
    }
    if (input.value === saved) return;
    this.save(type, existing.intervalDays, true, input.value);
  }

  markDone(type: ReminderActionType) {
    // A note needs text, so "Mark done" opens the note sheet.
    if (type === 'note') this.store.noteRequested.set(true);
    else this.store.log(type);
  }

  snooze(id: string) {
    this.api.snooze(id, 24).subscribe({
      next: updated => this.store.reminders.update(list => list.map(r => (r.id === id ? updated : r))),
      error: err => { console.error('Failed to snooze reminder:', err); this.toast.error('common.saveFailed'); },
    });
  }

  turnOnPush() {
    if (this.pushBusy()) return;
    void this.showPushResult(this.push.subscribe());
  }

  private async showPushResult(request: Promise<PushResult>) {
    this.pushBusy.set(true);
    try {
      this.pushResultKey.set(pushResultMessage(await request));
    } finally {
      this.pushBusy.set(false);
    }
  }

  private find(type: ReminderActionType): PlantReminder | undefined {
    return this.store.reminders().find(r => r.actionType === type);
  }

  private save(type: ReminderActionType, intervalDays: number, enabled: boolean, notifyTime: string) {
    const plantId = this.store.plantId();
    if (!plantId) return;
    this.api.set(plantId, type, intervalDays, enabled, notifyTime).subscribe({
      next: updated => this.store.reminders.update(list => [...list.filter(r => r.actionType !== type), updated]),
      error: err => {
        console.error('reminder save failed:', err);
        this.toast.error('common.saveFailed');
        // Pull fresh state so the UI doesn't keep showing an unsaved value.
        this.store.refreshReminders();
      },
    });
  }
}
```

- [ ] **Step 2: Checkpoint**

Run: `cd frontend && npm run build`
Expected: build succeeds. No commit.

---

### Task 13: Frontend — Care log: all entries, See all, confirm before deleting

**Files:**
- Create: `frontend/src/app/features/plants/plant-detail/care-log.component.ts`

- [ ] **Step 1: Write the component**

Create `frontend/src/app/features/plants/plant-detail/care-log.component.ts`:

```ts
import { Component, computed, inject, input, signal } from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import dayjs from 'dayjs';
import { PLANT_ACTION_META } from '../../../core/constants/plant-actions';
import { PlantAction, PlantActionType } from '../../../core/services/plant-action.service';
import { CARE_LOG_PAGE, mergeCareLog } from '../../../core/utils/plant-page';
import { DialogComponent } from '../../../shared/components/dialog/dialog.component';
import { IconComponent } from '../../../shared/components/atoms/icon.component';
import { PlantPageStore } from './plant-page.store';

/**
 * The care log: every entry (notes included, with their text), newest first.
 * Shows 10; "See all (n)" expands in place. Deleting asks first.
 */
@Component({
  selector: 'app-care-log',
  imports: [TranslocoDirective, DialogComponent, IconComponent],
  template: `
    <section class="mb-4" aria-labelledby="care-log-heading" *transloco="let t">
      <h2 id="care-log-heading" class="text-[11px] text-gw-muted mb-2 font-medium uppercase tracking-wide">{{ t('plantDetail.careLog') }}</h2>
      <div class="bg-white shadow-gw-sm rounded-xl divide-y divide-gray-100">
        @if (view().total === 0) {
          <p class="text-[13px] text-gw-muted p-4 text-center">{{ t('plantDetail.noEntries') }}</p>
        }
        @for (a of view().entries; track a.id) {
          <div class="flex items-start gap-3 p-3">
            <div class="w-8 h-8 rounded-full flex items-center justify-center text-base shrink-0"
                 [class]="iconBg(a.type)" aria-hidden="true">{{ emoji(a.type) }}</div>
            <div class="flex-1 min-w-0">
              @if (a.type === 'note') {
                <p class="text-[13px] leading-relaxed text-gw-text whitespace-pre-line break-words">{{ a.note || t('plantDetail.history.note') }}</p>
              } @else {
                <p class="text-[13px] font-medium text-gw-text break-words">{{ label(a) }}</p>
              }
              <p class="text-[11px] text-gw-muted mt-0.5">{{ dateLabel(a.createdAt) }}</p>
            </div>
            @if (!readOnly()) {
              <button type="button" (click)="pending.set(a)"
                      [attr.aria-label]="t('plantDetail.deleteAction')" [title]="t('plantDetail.deleteAction')"
                      class="w-11 h-11 -m-2 flex items-center justify-center text-gw-muted hover:text-gw-red-dark rounded-lg transition-colors shrink-0">
                <app-icon name="trash" class="w-4 h-4" />
              </button>
            }
          </div>
        }
        @if (view().hidden > 0) {
          <button type="button" (click)="expanded.set(true)"
                  class="w-full min-h-11 text-[13px] font-medium text-gw-green-dark hover:bg-gray-50 rounded-b-xl transition-colors">
            {{ t('plantDetail.seeAll', { n: view().total }) }}
          </button>
        }
      </div>
    </section>

    <ng-container *transloco="let t">
      <app-dialog [open]="!!pending()"
                  [title]="t('plantDetail.deleteEntryTitle')"
                  [subtitle]="pending() ? describe(pending()!) : ''"
                  (closed)="cancel()">
        <div dialog-actions class="flex gap-3">
          <button type="button" (click)="cancel()" [disabled]="deleting()" class="btn-secondary flex-1">{{ t('common.cancel') }}</button>
          <button type="button" (click)="confirm()" [disabled]="deleting()" class="btn-danger flex-1">{{ t('common.delete') }}</button>
        </div>
      </app-dialog>
    </ng-container>
  `,
})
export class CareLogComponent {
  private store = inject(PlantPageStore);
  private transloco = inject(TranslocoService);

  /** Archived plantings show the log without delete buttons. */
  readonly readOnly = input(false);
  readonly expanded = signal(false);
  /** The entry waiting for "Delete this entry?". */
  readonly pending = signal<PlantAction | null>(null);
  readonly deleting = signal(false);

  readonly view = computed(() => mergeCareLog(this.store.actions(), this.expanded() ? null : CARE_LOG_PAGE));

  emoji(type: PlantActionType): string {
    return PLANT_ACTION_META[type].emoji;
  }

  iconBg(type: PlantActionType): string {
    return PLANT_ACTION_META[type].iconBg;
  }

  /** "Watered", or "Watered — first line of its note". */
  label(a: PlantAction): string {
    const base = this.transloco.translate(PLANT_ACTION_META[a.type].pastTenseKey ?? 'plantDetail.history.note');
    return a.note ? `${base} — ${a.note.split('\n')[0]}` : base;
  }

  /** "Today · 28 Nov 08:15", "Yesterday · …", or "20 Nov 08:15 · 8 days ago". */
  dateLabel(d: Date): string {
    const day = dayjs(d);
    // Calendar-day diff: "yesterday at 23:00" should read as 1 day, not 0.
    const days = dayjs().startOf('day').diff(day.startOf('day'), 'day');
    const dateStr = day.format('D MMM HH:mm');
    if (days <= 0) return this.transloco.translate('plantDetail.today') + ' · ' + dateStr;
    if (days === 1) return this.transloco.translate('plantDetail.yesterday') + ' · ' + dateStr;
    return dateStr + ' · ' + this.transloco.translate('home.daysAgo', { n: days });
  }

  /** Dialog subtitle: which entry is about to go. */
  describe(a: PlantAction): string {
    const what = a.type === 'note'
      ? (a.note?.split('\n')[0] || this.transloco.translate('plantDetail.history.note'))
      : this.label(a);
    return `${what} · ${this.dateLabel(a.createdAt)}`;
  }

  async confirm() {
    const entry = this.pending();
    if (!entry || this.deleting()) return;
    this.deleting.set(true);
    const removed = await this.store.removeAction(entry.id);
    this.deleting.set(false);
    if (removed) this.pending.set(null);
  }

  cancel() {
    if (this.deleting()) return;
    this.pending.set(null);
  }
}
```

- [ ] **Step 2: Checkpoint**

Run: `cd frontend && npm run build`
Expected: build succeeds. No commit.

---

### Task 14: Frontend — Care notes, the care form without frequencies, and the AI tip section

**Files:**
- Rewrite: `frontend/src/app/features/plants/plant-care-fields.component.ts`
- Create: `frontend/src/app/features/plants/plant-detail/care-notes.component.ts`
- Create: `frontend/src/app/features/plants/plant-detail/smart-tip.component.ts`

- [ ] **Step 1: The care form keeps only amount and fertilizer type**

Replace the whole of `frontend/src/app/features/plants/plant-care-fields.component.ts` with:

```ts
import { Component, ElementRef, effect, input, model, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslocoDirective } from '@jsverse/transloco';
import { PlantCare, WaterAmount } from '../../core/services/plant.service';

/**
 * Care notes: how much water and what fertilizer. The schedule lives in the
 * reminders, so the old "how often" questions are gone from the form; any
 * stored frequency stays in `care` untouched and is saved back as it was.
 */
@Component({
  selector: 'app-plant-care-fields',
  imports: [FormsModule, TranslocoDirective],
  template: `
    <div class="flex flex-col gap-4" *transloco="let t">
      <details [attr.open]="startOpen() ? '' : null" class="shadow-gw-sm rounded-xl">
        <summary #firstSummary class="flex items-center justify-between cursor-pointer px-3.5 py-2.5 text-[12px] font-medium text-gray-700 select-none">
          <span>💧 {{ t('plantCare.waterTitle') }}</span>
          <span class="text-[11px] text-gw-muted">{{ t('plantCare.optional') }}</span>
        </summary>
        <div class="px-3.5 pb-3.5 pt-1 flex flex-col gap-3 border-t border-gray-100">
          <div>
            <label class="block text-[11px] text-gw-muted mb-1.5">{{ t('plantCare.waterAmount') }}</label>
            <div class="grid grid-cols-3 gap-2">
              @for (n of [1, 2, 3]; track n) {
                <button type="button" (click)="setWaterAmount(n)" [attr.aria-pressed]="care().waterAmount === n"
                        class="py-2 rounded-lg border-[0.5px] text-[12px] transition-colors"
                        [class.border-gw-green]="care().waterAmount === n"
                        [class.bg-gw-green-light]="care().waterAmount === n"
                        [class.text-gw-green-dark]="care().waterAmount === n"
                        [class.border-gray-200]="care().waterAmount !== n"
                        [class.text-gray-600]="care().waterAmount !== n">
                  {{ t('plantCare.amount.' + n) }}
                </button>
              }
            </div>
          </div>
        </div>
      </details>

      <details [attr.open]="startOpen() ? '' : null" class="shadow-gw-sm rounded-xl">
        <summary class="flex items-center justify-between cursor-pointer px-3.5 py-2.5 text-[12px] font-medium text-gray-700 select-none">
          <span>🌿 {{ t('plantCare.fertilizerTitle') }}</span>
          <span class="text-[11px] text-gw-muted">{{ t('plantCare.optional') }}</span>
        </summary>
        <div class="px-3.5 pb-3.5 pt-1 flex flex-col gap-3 border-t border-gray-100">
          <div>
            <label for="care-fertilizer-type" class="block text-[11px] text-gw-muted mb-1.5">{{ t('plantCare.fertilizerType') }}</label>
            <input id="care-fertilizer-type" type="text" [ngModel]="care().fertilizerType ?? ''"
                   (ngModelChange)="patch({ fertilizerType: $event })"
                   [placeholder]="t('plantCare.fertilizerTypePlaceholder')"
                   class="w-full shadow-gw-sm rounded-lg px-3 py-2 text-[12px] outline-none focus:border-gw-green transition-colors" />
          </div>
        </div>
      </details>
    </div>
  `,
})
export class PlantCareFieldsComponent {
  care = model<PlantCare>(emptyCare());
  /** Whether the two sections start expanded. */
  startOpen = input(true);
  autofocusFirst = input(false);
  private firstSummary = viewChild<ElementRef<HTMLElement>>('firstSummary');

  constructor() {
    // Covers both orders: before showModal() the attribute picks the focus target; if the dialog is already open, focus it directly.
    effect(() => {
      const el = this.firstSummary()?.nativeElement;
      if (!el || !this.autofocusFirst()) return;
      el.setAttribute('autofocus', '');
      if (el.closest('dialog[open]')) el.focus();
    });
  }

  patch(p: Partial<PlantCare>) {
    this.care.set({ ...this.care(), ...p });
  }

  /** Tapping the selected amount clears it. */
  setWaterAmount(n: number) {
    const w = n as WaterAmount;
    this.patch({ waterAmount: this.care().waterAmount === w ? null : w });
  }
}

export function emptyCare(): PlantCare {
  return {
    waterAmount: null,
    waterFrequency: null,
    waterFrequencyOther: null,
    fertilizerFrequency: null,
    fertilizerFrequencyOther: null,
    fertilizerType: null,
  };
}
```

- [ ] **Step 2: Care notes section**

Create `frontend/src/app/features/plants/plant-detail/care-notes.component.ts`:

```ts
import { Component, computed, input, signal } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { Plant } from '../../../core/services/plant.service';
import { PlantCareModalComponent } from '../plant-care-modal.component';

/** Care notes: water amount and fertilizer type as chips, with Edit; "+ Add care notes" when empty. */
@Component({
  selector: 'app-care-notes',
  imports: [TranslocoDirective, PlantCareModalComponent],
  template: `
    <section class="mb-4" aria-labelledby="care-notes-heading" *transloco="let t">
      <div class="flex items-center justify-between mb-2">
        <h2 id="care-notes-heading" class="text-[11px] text-gw-muted font-medium uppercase tracking-wide">{{ t('plantCare.sectionTitle') }}</h2>
        @if (hasNotes()) {
          <button type="button" (click)="editing.set(true)"
                  class="min-h-11 px-2 -my-3 -mr-2 text-[13px] text-gw-green-dark hover:underline">
            {{ t('common.edit') }}
          </button>
        }
      </div>
      @if (hasNotes()) {
        <div class="bg-white shadow-gw-sm rounded-xl divide-y divide-gray-100">
          @if (waterAmount(); as amount) {
            <div class="flex items-center gap-3 p-3">
              <div class="w-8 h-8 rounded-full bg-blue-50 flex items-center justify-center text-base shrink-0" aria-hidden="true">💧</div>
              <span class="text-[12px] text-gw-text bg-gray-50 shadow-gw-sm rounded-md px-2 py-0.5">{{ t('plantCare.amount.' + amount) }}</span>
            </div>
          }
          @if (fertilizerType(); as fertilizer) {
            <div class="flex items-center gap-3 p-3">
              <div class="w-8 h-8 rounded-full bg-green-50 flex items-center justify-center text-base shrink-0" aria-hidden="true">🌿</div>
              <span class="text-[12px] text-gw-text bg-gray-50 shadow-gw-sm rounded-md px-2 py-0.5 break-words">{{ fertilizer }}</span>
            </div>
          }
        </div>
      } @else {
        <button type="button" (click)="editing.set(true)"
                class="w-full min-h-11 bg-white border-[0.5px] border-dashed border-gray-300 rounded-xl px-3 py-2.5 text-[13px] text-gw-muted hover:border-gw-green/60 hover:text-gw-green-dark transition-colors text-left">
          {{ t('plantCare.addLink') }}
        </button>
      }
    </section>

    <app-plant-care-modal [plant]="editing() ? plant() : null"
                          (saved)="editing.set(false)"
                          (cancelled)="editing.set(false)" />
  `,
})
export class CareNotesComponent {
  readonly plant = input.required<Plant>();
  readonly editing = signal(false);

  readonly waterAmount = computed(() => this.plant().care?.waterAmount ?? null);
  readonly fertilizerType = computed(() => this.plant().care?.fertilizerType?.trim() || null);
  readonly hasNotes = computed(() => this.waterAmount() !== null || this.fertilizerType() !== null);
}
```

- [ ] **Step 3: AI tip section (moved unchanged)**

Create `frontend/src/app/features/plants/plant-detail/smart-tip.component.ts` (the markup and refresh logic are the plant page's lines 119-159 and 705-719, moved as they are):

```ts
import { Component, OnInit, inject, input, signal } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { Plant } from '../../../core/services/plant.service';
import { PlantActionService, SmartTip } from '../../../core/services/plant-action.service';
import { IconComponent } from '../../../shared/components/atoms/icon.component';

/** AI smart tip for one planting (the page renders it for superusers only). */
@Component({
  selector: 'app-plant-smart-tip',
  imports: [TranslocoDirective, IconComponent],
  template: `
    <ng-container *transloco="let t">
      @if (smartTip() || smartTipLoading()) {
        <div class="mb-4">
          <div class="text-[11px] text-gw-muted mb-2 font-medium uppercase tracking-wide">{{ t('plantDetail.recommendations') }}</div>

          <div class="bg-white shadow-gw-sm rounded-xl p-3 flex flex-col gap-3">
            <div class="border-l-2 border-gw-green pl-3 py-1 bg-gw-green-light/40 rounded-r-md">
              <div class="flex items-center justify-between">
                <div class="text-[13px] font-medium text-gw-green-dark flex items-center gap-1.5">
                  <span>✨</span>
                  <span>{{ t('plantDetail.smartTip.title', { name: plant().name }) }}</span>
                </div>
                <div class="flex items-center gap-2 shrink-0">
                  <span class="text-[10px] font-semibold tracking-wide px-1.5 py-0.5 rounded-md bg-gw-green text-white">{{ t('plantDetail.smartTip.beta') }}</span>
                  <button (click)="refreshSmartTip()" [disabled]="smartTipLoading()"
                          class="w-6 h-6 flex items-center justify-center text-gw-green-dark/60 hover:text-gw-green-dark rounded hover:bg-white/60 transition-colors disabled:opacity-40"
                          [title]="t('plantDetail.smartTip.refresh')">
                    <app-icon name="refresh" class="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              @if (smartTip(); as tip) {
                @if (tip.cycle) {
                  <div class="text-[10px] text-gw-green-dark/50 mt-0.5">
                    {{ tip.cycle === 'morning' ? t('home.morningBrief') : t('home.eveningBrief') }}
                  </div>
                }
              }
              <div class="text-[12px] text-gw-green-dark/80 mt-1 leading-relaxed italic">
                @if (smartTipLoading()) {
                  {{ t('plantDetail.smartTip.loading') }}
                } @else if (smartTip(); as tip) {
                  {{ tip.text }}
                } @else {
                  {{ t('plantDetail.smartTip.error') }}
                }
              </div>
            </div>
          </div>
        </div>
      }
    </ng-container>
  `,
})
export class PlantSmartTipComponent implements OnInit {
  private actions = inject(PlantActionService);

  readonly plant = input.required<Plant>();
  readonly smartTip = signal<SmartTip | null>(null);
  readonly smartTipLoading = signal(false);

  ngOnInit() {
    this.actions.getSmartTip(this.plant().id).subscribe({
      next: tip => this.smartTip.set(tip),
      error: err => console.error('Failed to load smart tip:', err),
    });
  }

  refreshSmartTip() {
    const id = this.plant().id;
    this.smartTipLoading.set(true);
    this.actions.regenerateBriefing().subscribe({
      next: () => {
        // Fetch the refreshed per-plant tip
        this.actions.getSmartTip(id).subscribe({
          next: tip => { this.smartTip.set(tip); this.smartTipLoading.set(false); },
          error: () => this.smartTipLoading.set(false),
        });
      },
      error: () => this.smartTipLoading.set(false),
    });
  }
}
```

- [ ] **Step 4: Checkpoint**

Run: `cd frontend && npm run build`
Expected: build succeeds. The old plant page still renders frequency chips from stored data until Task 16. No commit.

---

### Task 15: Frontend — optional harvest ratings: service and dialog

**Files:**
- Modify: `frontend/src/app/core/services/plant.service.ts:65-71, 132-136, 306-317`
- Rewrite: `frontend/src/app/features/plants/harvest-summary-modal.component.ts`
- Modify (keep the build green until Tasks 16 and 18): `frontend/src/app/features/plants/plant-detail.component.ts:774-792`, `frontend/src/app/features/history/history.component.ts:119-121`

- [ ] **Step 1: Service types and calls**

In `frontend/src/app/core/services/plant.service.ts`, replace lines 65-71:

```ts
export interface HarvestSummary {
  taste: number;
  fertility: number;
  recommendation: HarvestRecommendation;
  notes: string | null;
  archivedAt: string;
}
```

with:

```ts
/** Ratings are optional; a summary has at least one field. */
export interface HarvestSummary {
  taste: number | null;
  fertility: number | null;
  recommendation: HarvestRecommendation | null;
  notes: string | null;
  archivedAt: string;
}

/** What archive / rate sends: only the fields that were set. */
export interface HarvestSummaryInput {
  taste?: number;
  fertility?: number;
  recommendation?: HarvestRecommendation;
  notes?: string;
}
```

Replace lines 132-136:

```ts
const ARCHIVE_PLANT_WITH_SUMMARY = gql`
  mutation ArchivePlantWithSummary($id: String!, $summary: HarvestSummaryInput!) {
    archivePlantWithSummary(id: $id, summary: $summary) { ${PLANT_FIELDS} }
  }
`;
```

with:

```ts
const ARCHIVE_PLANT_WITH_SUMMARY = gql`
  mutation ArchivePlantWithSummary($id: String!, $summary: HarvestSummaryInput) {
    archivePlantWithSummary(id: $id, summary: $summary) { ${PLANT_FIELDS} }
  }
`;

const SET_HARVEST_SUMMARY = gql`
  mutation SetHarvestSummary($id: String!, $summary: HarvestSummaryInput!) {
    setHarvestSummary(id: $id, summary: $summary) { ${PLANT_FIELDS} }
  }
`;
```

Replace the `archiveWithSummary` method (lines 306-317) with:

```ts
  /** Archives a planting; `summary` null archives without ratings. */
  archiveWithSummary(id: string, summary: HarvestSummaryInput | null): Observable<Plant> {
    return defer(() =>
      this.client.mutate<{ archivePlantWithSummary: RawPlant }>({
        mutation: ARCHIVE_PLANT_WITH_SUMMARY,
        variables: { id, summary },
      }).then(result => this.replacePlant(id, result.data!.archivePlantWithSummary))
    );
  }

  /** Adds or replaces the ratings of an archived planting ("Rate harvest"). */
  setHarvestSummary(id: string, summary: HarvestSummaryInput): Observable<Plant> {
    return defer(() =>
      this.client.mutate<{ setHarvestSummary: RawPlant }>({
        mutation: SET_HARVEST_SUMMARY,
        variables: { id, summary },
      }).then(result => this.replacePlant(id, result.data!.setHarvestSummary))
    );
  }

  private replacePlant(id: string, raw: RawPlant): Plant {
    const mapped = this.mapPlants([raw])[0];
    this.allPlants.update(ps => ps.map(p => (p.id === id ? mapped : p)));
    return mapped;
  }
```

- [ ] **Step 2: The dialog**

Replace the whole of `frontend/src/app/features/plants/harvest-summary-modal.component.ts` with:

```ts
import { DialogComponent } from '../../shared/components/dialog/dialog.component';
import { Component, computed, effect, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { HarvestRecommendation, HarvestSummaryInput, Plant } from '../../core/services/plant.service';
import { ShareService } from '../../core/services/share.service';

type Rec = HarvestRecommendation;

/** 'archive': archive the planting, ratings optional. 'rate': add ratings to an archived planting later. */
export type HarvestMode = 'archive' | 'rate';

/**
 * Taste, yield, "Grow next season?" and notes, all optional. In archive
 * mode the primary button is Archive and a link offers "Archive without
 * rating"; in rate mode the title is "Rate {name}" and Save needs at least
 * one value. The form starts empty every time it opens.
 */
@Component({
  selector: 'app-harvest-summary-modal',
  imports: [DialogComponent, FormsModule, TranslocoDirective],
  template: `
    <ng-container *transloco="let t">
      <app-dialog [open]="!!plant()" variant="sheet" [returnFocus]="returnFocus()"
                  [title]="plant() ? t(mode() === 'rate' ? 'harvest.rateTitle' : 'harvest.title', { name: plant()!.name }) : ''"
                  [subtitle]="t(mode() === 'rate' ? 'harvest.subtitle' : 'harvest.subtitleOptional')"
                  (closed)="cancel()">
        @if (plant()) {
          <div class="flex flex-col gap-5">
            <div role="group" aria-labelledby="harvest-taste-label">
              <span id="harvest-taste-label" class="block text-[12px] font-medium text-gw-text mb-2">{{ t('harvest.taste') }}</span>
              <div class="flex items-center gap-2">
                @for (n of scale; track n) {
                  <button type="button" (click)="toggleTaste(n)" [attr.aria-pressed]="taste() === n"
                          [attr.aria-label]="t('harvest.tasteScale.' + n)"
                          class="flex-1 min-h-11 rounded-lg border-[0.5px] text-[15px] transition-colors"
                          [class.border-gw-green]="taste() === n"
                          [class.bg-gw-green-light]="taste() === n"
                          [class.border-gray-200]="taste() !== n">
                    {{ n <= taste() ? '★' : '☆' }}
                  </button>
                }
              </div>
              @if (taste()) { <p class="text-[12px] text-gw-muted mt-1">{{ t('harvest.tasteScale.' + taste()) }}</p> }
            </div>

            <div role="group" aria-labelledby="harvest-yield-label">
              <span id="harvest-yield-label" class="block text-[12px] font-medium text-gw-text mb-2">{{ t('harvest.fertility') }}</span>
              <div class="flex items-center gap-2">
                @for (n of scale; track n) {
                  <button type="button" (click)="toggleFertility(n)" [attr.aria-pressed]="fertility() === n"
                          [attr.aria-label]="t('harvest.fertilityScale.' + n)"
                          class="flex-1 min-h-11 rounded-lg border-[0.5px] text-[15px] transition-colors"
                          [class.border-gw-green]="fertility() === n"
                          [class.bg-gw-green-light]="fertility() === n"
                          [class.border-gray-200]="fertility() !== n">
                    {{ n <= fertility() ? '★' : '☆' }}
                  </button>
                }
              </div>
              @if (fertility()) { <p class="text-[12px] text-gw-muted mt-1">{{ t('harvest.fertilityScale.' + fertility()) }}</p> }
            </div>

            <div role="group" aria-labelledby="harvest-rec-label">
              <span id="harvest-rec-label" class="block text-[12px] font-medium text-gw-text mb-2">{{ t('harvest.recommendation') }}</span>
              <div class="grid grid-cols-3 gap-2">
                @for (r of recs; track r) {
                  <button type="button" (click)="toggleRecommendation(r)" [attr.aria-pressed]="recommendation() === r"
                          class="min-h-11 rounded-lg border-[0.5px] text-[13px] font-medium transition-colors"
                          [class.border-gw-green]="recommendation() === r"
                          [class.bg-gw-green-light]="recommendation() === r"
                          [class.text-gw-green-dark]="recommendation() === r"
                          [class.border-gray-200]="recommendation() !== r"
                          [class.text-gray-600]="recommendation() !== r">
                    {{ t('harvest.rec.' + r) }}
                  </button>
                }
              </div>
            </div>

            <div>
              <label for="harvest-notes" class="block text-[12px] font-medium text-gw-text mb-2">{{ t('harvest.notes') }}</label>
              <textarea id="harvest-notes" [ngModel]="notes()" (ngModelChange)="notes.set($event)"
                        rows="3" [placeholder]="t('harvest.notesPlaceholder')"
                        class="w-full shadow-gw-sm rounded-lg px-3 py-2 text-[13px] outline-none focus:border-gw-green transition-colors resize-none"></textarea>
            </div>

            @if (mode() === 'archive') {
              <button type="button" (click)="archiveWithoutRating()" [disabled]="saving()"
                      class="self-start min-h-11 text-[14px] font-medium text-gw-green-dark underline underline-offset-2 disabled:opacity-40">
                {{ t('harvest.archiveWithoutRating') }}
              </button>
            }
          </div>
        }
        <div dialog-actions class="flex gap-3">
          <button type="button" (click)="cancel()" [disabled]="saving()" class="btn-secondary flex-1">{{ t('common.cancel') }}</button>
          <button type="button" (click)="shareSummary()" [disabled]="!canShare()"
                  [title]="t('share.share')" [attr.aria-label]="t('share.share')"
                  class="btn-secondary px-3">📤</button>
          <button type="button" (click)="submit()" [disabled]="saving() || (mode() === 'rate' && !hasAny())" class="btn-primary flex-1">
            {{ saving() ? t('harvest.saving') : t(mode() === 'rate' ? 'common.save' : 'harvest.archive') }}
          </button>
        </div>
      </app-dialog>
    </ng-container>
  `,
})
export class HarvestSummaryModalComponent {
  private shareService = inject(ShareService);
  private transloco = inject(TranslocoService);

  plant = input<Plant | null>(null);
  saving = input<boolean>(false);
  mode = input<HarvestMode>('archive');
  /** Element to focus on close, e.g. the ⋮ button when opened from a menu. */
  returnFocus = input<HTMLElement | null>(null);
  /** The values that were set; null for "Archive without rating" (and for Archive with nothing set). */
  confirmed = output<HarvestSummaryInput | null>();
  cancelled = output<void>();

  taste = signal(0);
  fertility = signal(0);
  recommendation = signal<Rec | null>(null);
  notes = signal('');

  readonly scale = [1, 2, 3, 4, 5];
  readonly recs: Rec[] = ['yes', 'maybe', 'no'];

  readonly hasAny = computed(() =>
    this.taste() > 0 || this.fertility() > 0 || this.recommendation() !== null || this.notes().trim().length > 0);
  /** The share text needs all three ratings. */
  readonly canShare = computed(() => this.taste() > 0 && this.fertility() > 0 && this.recommendation() !== null);

  constructor() {
    // Start empty whenever the dialog opens: after a save, and for another planting.
    let openFor: string | null = null;
    effect(() => {
      const id = this.plant()?.id ?? null;
      if (id && id !== openFor) this.reset();
      openFor = id;
    });
  }

  /** Tapping the selected value again clears it (ratings are optional). */
  toggleTaste(n: number) { this.taste.update(v => (v === n ? 0 : n)); }
  toggleFertility(n: number) { this.fertility.update(v => (v === n ? 0 : n)); }
  toggleRecommendation(r: Rec) { this.recommendation.update(v => (v === r ? null : r)); }

  submit() {
    if (this.saving()) return;
    if (this.mode() === 'rate' && !this.hasAny()) return;
    this.confirmed.emit(this.summary());
  }

  archiveWithoutRating() {
    if (this.saving()) return;
    this.confirmed.emit(null);
  }

  cancel() {
    if (this.saving()) return;
    this.cancelled.emit();
  }

  async shareSummary() {
    const p = this.plant();
    if (!p || !this.canShare()) return;
    const rec = this.recommendation();
    const recLabel = rec ? this.transloco.translate(`harvest.rec.${rec}`) : '';
    const text = this.transloco.translate('share.harvestText', {
      name: p.name,
      taste: this.taste(),
      fertility: this.fertility(),
      rec: recLabel,
    });
    await this.shareService.share({
      title: this.transloco.translate('share.harvestTitle', { name: p.name }),
      text,
    });
  }

  private summary(): HarvestSummaryInput | null {
    const out: HarvestSummaryInput = {};
    if (this.taste() > 0) out.taste = this.taste();
    if (this.fertility() > 0) out.fertility = this.fertility();
    const rec = this.recommendation();
    if (rec) out.recommendation = rec;
    const notes = this.notes().trim();
    if (notes) out.notes = notes;
    return Object.keys(out).length > 0 ? out : null;
  }

  private reset() {
    this.taste.set(0);
    this.fertility.set(0);
    this.recommendation.set(null);
    this.notes.set('');
  }
}
```

- [ ] **Step 3: Keep the old plant page and History compiling**

These two files are rewritten in Tasks 16 and 18; until then they only need to accept the new types.

In `frontend/src/app/features/plants/plant-detail.component.ts`:
- Change line 5 to `import { PlantService, Plant, PlantType, HarvestSummaryInput } from '../../core/services/plant.service';`
- Replace

```ts
  stars(n: number): string {
    return '★'.repeat(Math.max(0, Math.min(5, n))) + '☆'.repeat(Math.max(0, 5 - n));
  }
```

with

```ts
  stars(n: number | null): string {
    const v = Math.max(0, Math.min(5, n ?? 0));
    return '★'.repeat(v) + '☆'.repeat(5 - v);
  }
```

- Replace `  confirmArchive(summary: { taste: number; fertility: number; recommendation: 'yes' | 'maybe' | 'no'; notes?: string }) {` with `  confirmArchive(summary: HarvestSummaryInput | null) {`

In `frontend/src/app/features/history/history.component.ts`, replace

```ts
  stars(n: number): string {
    return '★'.repeat(n) + '☆'.repeat(Math.max(0, 5 - n));
  }
```

with

```ts
  stars(n: number | null): string {
    const v = Math.max(0, Math.min(5, n ?? 0));
    return '★'.repeat(v) + '☆'.repeat(5 - v);
  }
```

- [ ] **Step 4: Checkpoint**

Run (PowerShell): `cd frontend; npx ng test --watch=false`
Expected: all tests pass.

Run: `cd frontend && npm run build`
Expected: build succeeds. No commit.

---

### Task 16: Frontend — the plant page: pinned bar, summary, sections, menus, delete with "Archive instead"

**Files:**
- Rewrite: `frontend/src/app/features/plants/plant-detail.component.ts`

- [ ] **Step 1: Rewrite the page**

Replace the whole of `frontend/src/app/features/plants/plant-detail.component.ts` with:

```ts
import { Component, HostListener, OnInit, computed, inject, signal } from '@angular/core';
import { Location } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { AuthService } from '../../core/services/auth.service';
import { HarvestSummaryInput, Plant, PlantService, PlantType } from '../../core/services/plant.service';
import { ShareService } from '../../core/services/share.service';
import { ToastService } from '../../core/services/toast.service';
import { PLANT_TYPE_STYLE } from '../../core/constants/plant-styles';
import { formatPlantedDate } from '../../core/utils/planting';
import { PlantSummary, buildPlantSummary } from '../../core/utils/plant-page';
import { hasInAppHistory } from '../../core/utils/navigation';
import { BackLinkComponent } from '../../shared/components/back-link/back-link.component';
import { DialogComponent } from '../../shared/components/dialog/dialog.component';
import { IconComponent } from '../../shared/components/atoms/icon.component';
import { LoadErrorComponent } from '../../shared/components/atoms/load-error.component';
import { PlantEditModalComponent } from './plant-edit-modal.component';
import { HarvestMode, HarvestSummaryModalComponent } from './harvest-summary-modal.component';
import { PlantPageStore } from './plant-detail/plant-page.store';
import { LogCareComponent } from './plant-detail/log-care.component';
import { PlantRemindersComponent } from './plant-detail/plant-reminders.component';
import { CareLogComponent } from './plant-detail/care-log.component';
import { CareNotesComponent } from './plant-detail/care-notes.component';
import { PlantSmartTipComponent } from './plant-detail/smart-tip.component';

type Translate = (key: string, params?: Record<string, unknown>) => string;

/**
 * One planting. A slim pinned bar (Back, name, code, ⋮), a summary that
 * scrolls, then Log care, Reminders, Care log, Care notes, the AI tip
 * (superusers) and the archive footer. Archived plantings show the summary,
 * the harvest ratings (or "Rate harvest"), Restore and a read-only care log.
 */
@Component({
  selector: 'app-plant-detail',
  imports: [
    TranslocoDirective, BackLinkComponent, DialogComponent, IconComponent, LoadErrorComponent,
    PlantEditModalComponent, HarvestSummaryModalComponent,
    LogCareComponent, PlantRemindersComponent, CareLogComponent, CareNotesComponent, PlantSmartTipComponent,
  ],
  providers: [PlantPageStore],
  template: `
    <div class="max-w-lg mx-auto px-4 pb-6" *transloco="let t">
      @if (plant(); as p) {

        <!-- Pinned bar -->
        <div class="sticky top-0 z-30 -mx-4 px-3 h-14 flex items-center gap-2 bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/80 border-b border-gray-100">
          <app-back-link fallback="/plants" />
          <span class="text-xl leading-none shrink-0" aria-hidden="true">{{ emoji(p.type) }}</span>
          <h1 class="flex-1 min-w-0 truncate text-[16px] font-semibold text-gw-green-dark">{{ p.name }}</h1>
          @if (p.code) {
            <button type="button" (click)="copyCode(p.code)" [title]="t('plants.copyCode')"
                    class="shrink-0 min-h-11 flex items-center">
              <span class="text-[11px] font-mono font-medium tracking-wider bg-white border-[0.5px] border-gw-green-light text-gw-green-dark px-2 py-0.5 rounded-md">{{ p.code }}</span>
            </button>
          }
          <div class="relative shrink-0">
            <button type="button" (click)="toggleMenu($event)"
                    [attr.aria-label]="t('plants.moreActions')" [attr.aria-expanded]="menuOpen()"
                    class="w-11 h-11 -mr-2 flex items-center justify-center text-gw-muted hover:text-gw-text rounded-lg hover:bg-gray-50 transition-colors">
              <app-icon name="dots-vertical" class="w-4 h-4" />
            </button>
            @if (menuOpen()) {
              <div class="absolute right-0 top-full mt-1 z-50 bg-white rounded-xl w-52 py-1"
                   style="box-shadow: 0 2px 12px rgba(0,0,0,0.08)">
                <button type="button" (click)="startEdit($event)"
                        class="w-full flex items-center gap-3 px-4 py-3 text-[14px] text-gw-text hover:bg-gray-50 transition-colors">
                  <app-icon name="pencil-square" class="w-4 h-4" />
                  {{ t('plants.editPlant') }}
                </button>
                <button type="button" (click)="sharePlant($event)"
                        class="w-full flex items-center gap-3 px-4 py-3 text-[14px] text-gw-text hover:bg-gray-50 transition-colors">
                  <app-icon name="share" class="w-4 h-4" />
                  {{ shareToastKey() ? t(shareToastKey()!) : t('share.share') }}
                </button>
                @if (!p.archived) {
                  <button type="button" (click)="startArchive($event)"
                          class="w-full flex items-center gap-3 px-4 py-3 text-[14px] text-gw-text hover:bg-gray-50 transition-colors">
                    <app-icon name="archive" class="w-4 h-4" />
                    {{ t('plants.archive') }}
                  </button>
                }
                <button type="button" (click)="startDelete($event)"
                        class="w-full flex items-center gap-3 px-4 py-3 text-[14px] text-gw-red-dark hover:bg-gw-red-light transition-colors">
                  <app-icon name="trash-simple" class="w-4 h-4" />
                  {{ t('plants.deletePermanently') }}
                </button>
              </div>
            }
          </div>
        </div>

        <!-- Summary (scrolls with the page) -->
        @let s = summaryFor(p, t);
        <div class="pt-3 mb-4">
          <p class="text-[13px] leading-5 text-gw-text">{{ s.details }}</p>
          <div class="mt-1.5 flex items-center gap-3">
            <p class="text-[12px] text-gw-muted shrink-0">{{ s.season }}</p>
            <div class="flex-1 h-1.5 bg-gray-100 rounded-full overflow-hidden" aria-hidden="true">
              <div class="h-full bg-gw-green rounded-full transition-all" [style.width.%]="s.progress * 100"></div>
            </div>
          </div>
        </div>

        @if (!p.archived) {
          <app-log-care />
          <app-plant-reminders />
          <app-care-log />
          <app-care-notes [plant]="p" />
          @if (auth.isSuperuser()) {
            <app-plant-smart-tip [plant]="p" />
          }

          <!-- Archive footer -->
          <div class="mt-5 border-[0.5px] border-dashed border-gray-300 rounded-xl p-4 flex items-center gap-3">
            <p class="text-[13px] text-gw-muted flex-1 leading-relaxed">{{ t('plantDetail.archive.prompt') }}</p>
            <button type="button" (click)="openHarvest('archive', null)" class="btn-secondary shrink-0">
              {{ t('plantDetail.archive.button') }}
            </button>
          </div>
        } @else {
          @if (p.harvestSummary; as h) {
            <div class="mb-4 bg-white shadow-gw-sm rounded-xl p-4">
              <div class="text-[11px] text-gw-muted mb-3 font-medium uppercase tracking-wide">{{ t('harvest.summaryTitle') }}</div>
              @if (h.taste || h.fertility) {
                <div class="grid grid-cols-2 gap-3 mb-3">
                  @if (h.taste) {
                    <div>
                      <div class="text-[11px] text-gw-muted">{{ t('harvest.taste') }}</div>
                      <div class="text-[14px] text-gw-green-dark font-medium mt-0.5">{{ stars(h.taste) }}</div>
                    </div>
                  }
                  @if (h.fertility) {
                    <div>
                      <div class="text-[11px] text-gw-muted">{{ t('harvest.fertility') }}</div>
                      <div class="text-[14px] text-gw-green-dark font-medium mt-0.5">{{ stars(h.fertility) }}</div>
                    </div>
                  }
                </div>
              }
              @if (h.recommendation) {
                <div class="text-[12px] text-gw-text">
                  <span class="text-gw-muted">{{ t('harvest.recommendation') }}</span>
                  <span class="ml-1 font-medium">{{ t('harvest.rec.' + h.recommendation) }}</span>
                </div>
              }
              @if (h.notes) {
                <p class="mt-2 text-[12px] text-gw-text whitespace-pre-line leading-relaxed">{{ h.notes }}</p>
              }
            </div>
          } @else {
            <button type="button" (click)="openHarvest('rate', null)" class="btn-secondary w-full mb-4">
              {{ t('history.rateHarvest') }}
            </button>
          }
          <div class="mb-4 border-[0.5px] border-dashed border-gray-300 rounded-xl p-4 flex items-center gap-3">
            <p class="text-[13px] text-gw-muted flex-1 leading-relaxed">{{ t('common.archived') }}</p>
            <button type="button" (click)="restore()" [disabled]="restoring()" class="btn-secondary shrink-0">
              {{ t('history.restore') }}
            </button>
          </div>
          <app-care-log [readOnly]="true" />
        }

      } @else {
        <div class="pt-3">
          <app-back-link fallback="/plants" />
          @if (plantService.plantsLoading()) {
            <p class="text-[13px] text-gw-muted text-center py-12">{{ t('common.loading') }}</p>
          } @else if (plantService.plantsError()) {
            <app-load-error (retry)="plantService.reload()" />
          } @else {
            <p class="mt-4 text-[13px] text-gw-muted">{{ t('plants.plantNotFound') }}</p>
          }
        </div>
      }
    </div>

    <app-plant-edit-modal [plant]="editingPlant()" [returnFocus]="menuTrigger()"
                          (saved)="editingPlant.set(null)" (cancelled)="editingPlant.set(null)" />

    <app-harvest-summary-modal [plant]="harvestPlant()" [mode]="harvestMode()" [saving]="harvestSaving()"
                               [returnFocus]="harvestReturnFocus()"
                               (confirmed)="saveHarvest($event)" (cancelled)="closeHarvest()" />

    <ng-container *transloco="let t">
      <app-dialog [open]="deleteOpen() && !!plant()" [returnFocus]="menuTrigger()"
                  [title]="plant() ? t('plants.deleteTitle', { name: plant()!.name }) : ''"
                  [subtitle]="t('plants.deleteBody')"
                  (closed)="cancelDelete()">
        <div dialog-actions class="flex flex-col gap-3">
          @if (plant() && !plant()!.archived) {
            <button type="button" (click)="archiveInstead()" [disabled]="deleting()" class="btn-secondary w-full">
              {{ t('plants.archiveInstead') }}
            </button>
          }
          <div class="flex gap-3">
            <button type="button" (click)="cancelDelete()" [disabled]="deleting()" class="btn-secondary flex-1">{{ t('common.cancel') }}</button>
            <button type="button" (click)="doDelete()" [disabled]="deleting()" class="btn-danger flex-1">
              {{ deleting() ? t('plants.deleting') : t('common.delete') }}
            </button>
          </div>
        </div>
      </app-dialog>
    </ng-container>
  `,
})
export class PlantDetailComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private location = inject(Location);
  private transloco = inject(TranslocoService);
  private share = inject(ShareService);
  private toast = inject(ToastService);
  private store = inject(PlantPageStore);
  plantService = inject(PlantService);
  auth = inject(AuthService);

  readonly plant = computed(() => {
    const id = this.route.snapshot.paramMap.get('id');
    return this.plantService.plants().find(p => p.id === id)
        ?? this.plantService.archivedPlants().find(p => p.id === id)
        ?? null;
  });

  menuOpen = signal(false);
  /** The ⋮ button that opened the menu; dialogs opened from it return focus here. */
  menuTrigger = signal<HTMLElement | null>(null);
  editingPlant = signal<Plant | null>(null);
  /** Share state: "Shared / Copied / Failed" inline in the menu for a moment. */
  shareToastKey = signal<string | null>(null);

  // Harvest dialog: archive (ratings optional) or rate later.
  harvestPlant = signal<Plant | null>(null);
  harvestMode = signal<HarvestMode>('archive');
  harvestSaving = signal(false);
  harvestReturnFocus = signal<HTMLElement | null>(null);

  deleteOpen = signal(false);
  deleting = signal(false);
  restoring = signal(false);

  ngOnInit() {
    const id = this.route.snapshot.paramMap.get('id');
    if (id) this.store.load(id);
  }

  @HostListener('document:click')
  closeMenu() { this.menuOpen.set(false); }

  toggleMenu(e: MouseEvent) {
    e.stopPropagation();
    if (e.currentTarget instanceof HTMLElement) this.menuTrigger.set(e.currentTarget);
    this.menuOpen.update(v => !v);
  }

  /** "3 plants · Sungold · from seed · planted 1 Apr" and "Week 4 of 18 · Seedling". */
  summaryFor(p: Plant, t: Translate): PlantSummary {
    const lang = this.transloco.getActiveLang();
    return buildPlantSummary(p, {
      count: n => (n === 1 ? t('plants.plantCountOne') : t('plants.plantCount', { n })),
      fromSeed: t('plantDetail.summary.fromSeed'),
      fromSeedlings: t('plantDetail.summary.fromSeedlings'),
      planted: date => t('plantDetail.summary.planted', { date }),
      week: (n, total) => t('plantDetail.summary.week', { n, total }),
      phase: phase => t('season.phase.' + phase),
      date: d => formatPlantedDate(d, lang),
    });
  }

  emoji(type: PlantType): string {
    return PLANT_TYPE_STYLE[type]?.emoji ?? '🌿';
  }

  stars(n: number | null): string {
    const v = Math.max(0, Math.min(5, n ?? 0));
    return '★'.repeat(v) + '☆'.repeat(5 - v);
  }

  copyCode(code: string) {
    if (!navigator.clipboard) return;
    navigator.clipboard.writeText(code).then(
      () => this.toast.success('plants.codeCopied', { code }),
      () => { /* non-fatal */ },
    );
  }

  startEdit(e: Event) {
    e.stopPropagation();
    const p = this.plant();
    if (!p) return;
    this.menuOpen.set(false);
    this.editingPlant.set(p);
  }

  async sharePlant(e: Event) {
    e.stopPropagation();
    const p = this.plant();
    if (!p) return;
    const url = typeof window !== 'undefined' ? `${window.location.origin}/plants/${p.id}` : '';
    const outcome = await this.share.share({
      title: this.transloco.translate('share.plantTitle', { name: p.name }),
      text: this.transloco.translate('share.plantText', { name: p.name, type: this.plantService.cropLabel(p) }),
      url,
    });
    this.shareToastKey.set(
      outcome === 'shared' ? 'share.shared'
      : outcome === 'copied' ? 'share.copied'
      : outcome === 'cancelled' ? null
      : 'share.failed'
    );
    if (this.shareToastKey()) setTimeout(() => this.shareToastKey.set(null), 2200);
  }

  // ── Archive / rate ────────────────────────────────────────────────────────

  startArchive(e: Event) {
    e.stopPropagation();
    this.menuOpen.set(false);
    this.openHarvest('archive', this.menuTrigger());
  }

  openHarvest(mode: HarvestMode, returnFocus: HTMLElement | null) {
    const p = this.plant();
    if (!p) return;
    this.harvestMode.set(mode);
    this.harvestReturnFocus.set(returnFocus);
    this.harvestPlant.set(p);
  }

  saveHarvest(summary: HarvestSummaryInput | null) {
    const p = this.harvestPlant();
    if (!p || this.harvestSaving()) return;
    const mode = this.harvestMode();
    if (mode === 'rate' && !summary) return;
    this.harvestSaving.set(true);
    const request = mode === 'rate'
      ? this.plantService.setHarvestSummary(p.id, summary!)
      : this.plantService.archiveWithSummary(p.id, summary);
    request.subscribe({
      next: () => { this.harvestSaving.set(false); this.harvestPlant.set(null); },
      error: err => { console.error('Failed to save the harvest summary:', err); this.harvestSaving.set(false); this.toast.error('common.saveFailed'); },
    });
  }

  closeHarvest() {
    if (this.harvestSaving()) return;
    this.harvestPlant.set(null);
  }

  restore() {
    const p = this.plant();
    if (!p || this.restoring()) return;
    this.restoring.set(true);
    this.plantService.setArchived(p.id, false).subscribe({
      next: () => { this.restoring.set(false); this.toast.success('history.restored', { name: p.name }); },
      error: err => { console.error('Failed to restore plant:', err); this.restoring.set(false); this.toast.error('common.saveFailed'); },
    });
  }

  // ── Delete ────────────────────────────────────────────────────────────────

  startDelete(e: Event) {
    e.stopPropagation();
    this.menuOpen.set(false);
    this.deleteOpen.set(true);
  }

  cancelDelete() {
    if (this.deleting()) return;
    this.deleteOpen.set(false);
  }

  /** "Archive instead": close the delete dialog and open the archive dialog. */
  archiveInstead() {
    if (this.deleting()) return;
    this.deleteOpen.set(false);
    this.openHarvest('archive', this.menuTrigger());
  }

  doDelete() {
    const p = this.plant();
    if (!p || this.deleting()) return;
    this.deleting.set(true);
    this.plantService.remove(p.id).subscribe({
      next: () => {
        this.deleting.set(false);
        this.deleteOpen.set(false);
        // Back to where the planting was opened from; /plants when opened directly.
        if (hasInAppHistory(this.location)) this.location.back();
        else void this.router.navigateByUrl('/plants');
      },
      error: err => {
        console.error('Failed to remove plant:', err);
        this.deleting.set(false);
        this.toast.error('common.deleteFailed');
      },
    });
  }
}
```

- [ ] **Step 2: Checkpoint**

Run (PowerShell): `cd frontend; npx ng test --watch=false`
Expected: all tests pass.

Run: `cd frontend && npm run build`
Expected: build succeeds. Then:

Run: `cd frontend && wc -l src/app/features/plants/plant-detail.component.ts src/app/features/plants/plant-detail/*.ts`
Expected: the page is about 400 lines (down from 843); no section file is over 250 lines. No commit.

---

### Task 17: Frontend — Plants page menu and dialogs; Seed / Seedling in Edit planting

**Files:**
- Modify: `frontend/src/app/features/plants/plants.component.ts`
- Modify: `frontend/src/app/features/plants/plant-edit-modal.component.ts`

- [ ] **Step 1: Plants page imports**

In `frontend/src/app/features/plants/plants.component.ts`:
- Line 6: `import { PlantService, Plant, PlantType } from '../../core/services/plant.service';` → `import { PlantService, Plant, PlantType, HarvestSummaryInput } from '../../core/services/plant.service';`
- After line 8 (`import { QuickLogSheetComponent } from './quick-log-sheet.component';`) add `import { HarvestSummaryModalComponent } from './harvest-summary-modal.component';`
- Line 19: add `HarvestSummaryModalComponent` to the end of the `imports` array.

- [ ] **Step 2: ⋮ button and menu: Edit · Archive · Delete permanently**

Replace:

```html
                <button (click)="$event.stopPropagation(); toggleMenu(plant.id, $event.currentTarget)"
                        class="w-7 h-7 flex items-center justify-center text-gw-muted hover:text-gw-text rounded-lg hover:bg-gray-50 transition-colors">
                  <app-icon name="dots-vertical" class="w-[14px] h-[14px]" />
                </button>
```

with:

```html
                <button type="button" (click)="$event.stopPropagation(); toggleMenu(plant.id, $event.currentTarget)"
                        [attr.aria-label]="t('plants.moreActions')" [attr.aria-expanded]="menuOpenId() === plant.id"
                        class="w-11 h-11 -m-2 flex items-center justify-center text-gw-muted hover:text-gw-text rounded-lg hover:bg-gray-50 transition-colors">
                  <app-icon name="dots-vertical" class="w-4 h-4" />
                </button>
```

Replace the popover (from `<!-- Floating popover -->` to the `}` that closes `@if (menuOpenId() === plant.id) {`):

```html
            <!-- Floating popover -->
            @if (menuOpenId() === plant.id) {
              <div class="absolute right-0 top-full mt-1 z-[50] bg-white rounded-xl shadow-gw-sm w-44 py-1"
                   style="box-shadow: 0 2px 12px rgba(0,0,0,0.08)">
                <button (click)="startEdit(plant)"
                        class="w-full flex items-center gap-3 px-4 py-3 text-[13px] text-gray-700 hover:bg-gray-50 transition-colors">
                  <app-icon name="pencil-square" class="w-[14px] h-[14px]" />
                  {{ t('plants.editPlant') }}
                </button>
                <button (click)="startDelete(plant)"
                        class="w-full flex items-center gap-3 px-4 py-3 text-[13px] text-gw-red-dark hover:bg-gw-red-light transition-colors">
                  <app-icon name="trash-simple" class="w-[14px] h-[14px]" />
                  {{ t('plants.removePlant') }}
                </button>
              </div>
            }
```

with:

```html
            <!-- Floating popover: Edit · Archive · Delete permanently (red, last) -->
            @if (menuOpenId() === plant.id) {
              <div class="absolute right-0 top-full mt-1 z-[50] bg-white rounded-xl shadow-gw-sm w-52 py-1"
                   style="box-shadow: 0 2px 12px rgba(0,0,0,0.08)">
                <button type="button" (click)="startEdit(plant)"
                        class="w-full flex items-center gap-3 px-4 py-3 text-[14px] text-gw-text hover:bg-gray-50 transition-colors">
                  <app-icon name="pencil-square" class="w-4 h-4" />
                  {{ t('plants.editPlant') }}
                </button>
                <button type="button" (click)="startArchive(plant)"
                        class="w-full flex items-center gap-3 px-4 py-3 text-[14px] text-gw-text hover:bg-gray-50 transition-colors">
                  <app-icon name="archive" class="w-4 h-4" />
                  {{ t('plants.archive') }}
                </button>
                <button type="button" (click)="startDelete(plant)"
                        class="w-full flex items-center gap-3 px-4 py-3 text-[14px] text-gw-red-dark hover:bg-gw-red-light transition-colors">
                  <app-icon name="trash-simple" class="w-4 h-4" />
                  {{ t('plants.deletePermanently') }}
                </button>
              </div>
            }
```

- [ ] **Step 3: Archive dialog and the new delete dialog**

Replace:

```html
    <!-- Edit plant modal -->
    <app-plant-edit-modal [plant]="editingPlant()" [returnFocus]="menuTrigger()" (saved)="cancelEdit()" (cancelled)="cancelEdit()" />

    <!-- Delete confirmation -->
    <ng-container *transloco="let t">
      <app-dialog [open]="!!deletePlant()" [returnFocus]="menuTrigger()"
                  [title]="deletePlant() ? t('plants.removeTitle', { name: deletePlant()!.name }) : ''"
                  [subtitle]="deletePlant() ? t('plants.removeBodyPermanent', { name: deletePlant()!.name }) : ''"
                  (closed)="cancelDelete()">
        <div dialog-actions class="flex gap-3">
          <button type="button" (click)="cancelDelete()" [disabled]="deleting()" class="btn-secondary flex-1">{{ t('plants.keepIt') }}</button>
          <button type="button" (click)="doDelete()" [disabled]="deleting()" class="btn-danger flex-1">
            {{ deleting() ? t('plants.removing') : t('common.remove') }}
          </button>
        </div>
      </app-dialog>
    </ng-container>
```

with:

```html
    <!-- Edit plant modal -->
    <app-plant-edit-modal [plant]="editingPlant()" [returnFocus]="menuTrigger()" (saved)="cancelEdit()" (cancelled)="cancelEdit()" />

    <!-- Archive one planting: ratings optional -->
    <app-harvest-summary-modal [plant]="archivingPlant()" mode="archive" [saving]="harvestSaving()"
                               [returnFocus]="menuTrigger()"
                               (confirmed)="saveHarvest($event)" (cancelled)="closeHarvest()" />

    <!-- Delete confirmation -->
    <ng-container *transloco="let t">
      <app-dialog [open]="!!deletePlant()" [returnFocus]="menuTrigger()"
                  [title]="deletePlant() ? t('plants.deleteTitle', { name: deletePlant()!.name }) : ''"
                  [subtitle]="t('plants.deleteBody')"
                  (closed)="cancelDelete()">
        <div dialog-actions class="flex flex-col gap-3">
          <button type="button" (click)="archiveInstead()" [disabled]="deleting()" class="btn-secondary w-full">
            {{ t('plants.archiveInstead') }}
          </button>
          <div class="flex gap-3">
            <button type="button" (click)="cancelDelete()" [disabled]="deleting()" class="btn-secondary flex-1">{{ t('common.cancel') }}</button>
            <button type="button" (click)="doDelete()" [disabled]="deleting()" class="btn-danger flex-1">
              {{ deleting() ? t('plants.deleting') : t('common.delete') }}
            </button>
          </div>
        </div>
      </app-dialog>
    </ng-container>
```

- [ ] **Step 4: Plants page code**

Replace the end of the class:

```ts
  /** Close the remove dialog; ignored while a delete is in flight. */
  cancelDelete() {
    if (this.deleting()) return;
    this.deletePlant.set(null);
  }
}
```

with:

```ts
  /** Close the delete dialog; ignored while a delete is in flight. */
  cancelDelete() {
    if (this.deleting()) return;
    this.deletePlant.set(null);
  }

  // Archive one planting (harvest dialog, ratings optional)
  archivingPlant = signal<Plant | null>(null);
  harvestSaving = signal(false);

  startArchive(plant: Plant) {
    this.archivingPlant.set(plant);
  }

  saveHarvest(summary: HarvestSummaryInput | null) {
    const plant = this.archivingPlant();
    if (!plant || this.harvestSaving()) return;
    this.harvestSaving.set(true);
    this.plantService.archiveWithSummary(plant.id, summary).subscribe({
      next: () => { this.harvestSaving.set(false); this.archivingPlant.set(null); },
      error: err => { console.error('Failed to archive plant:', err); this.harvestSaving.set(false); this.toast.error('common.saveFailed'); },
    });
  }

  closeHarvest() {
    if (this.harvestSaving()) return;
    this.archivingPlant.set(null);
  }

  /** "Archive instead" in the delete dialog: close it and open the archive dialog. */
  archiveInstead() {
    const plant = this.deletePlant();
    if (!plant || this.deleting()) return;
    this.deletePlant.set(null);
    this.archivingPlant.set(plant);
  }
}
```

- [ ] **Step 5: Edit planting gets Seed / Seedling chips**

In `frontend/src/app/features/plants/plant-edit-modal.component.ts`:

Line 7: `import { PlantService, Plant, PlantType, plantInputFrom } from '../../core/services/plant.service';` → `import { PlantService, Plant, PlantType, StartedFrom, plantInputFrom } from '../../core/services/plant.service';`

Replace:

```html
                     [ngModel]="variety()" (ngModelChange)="setVariety($event)"
                     class="w-full shadow-gw-sm rounded-xl px-3.5 py-2.5 text-[13px] outline-none focus:border-gw-green transition-colors" />
            </div>
```

with:

```html
                     [ngModel]="variety()" (ngModelChange)="setVariety($event)"
                     class="w-full shadow-gw-sm rounded-xl px-3.5 py-2.5 text-[13px] outline-none focus:border-gw-green transition-colors" />
            </div>
            <div>
              <span id="edit-started-label" class="block text-[12px] text-gray-500 mb-1.5">{{ t('addPlanting.startedFrom') }}</span>
              <div class="flex gap-2" role="group" aria-labelledby="edit-started-label">
                @for (option of startOptions; track option) {
                  <button type="button" (click)="toggleStartedFrom(option)" [attr.aria-pressed]="startedFrom() === option"
                          class="min-h-11 px-4 rounded-full border text-[14px] transition-colors"
                          [class.border-gw-green-dark]="startedFrom() === option"
                          [class.bg-gw-green-light]="startedFrom() === option"
                          [class.text-gw-green-dark]="startedFrom() === option"
                          [class.border-gray-400]="startedFrom() !== option"
                          [class.text-gw-text]="startedFrom() !== option">
                    {{ t('addPlanting.' + option) }}
                  </button>
                }
              </div>
            </div>
```

Replace:

```ts
  count = signal(1);
  saving = signal(false);
```

with:

```ts
  count = signal(1);
  startedFrom = signal<StartedFrom | null>(null);
  saving = signal(false);

  readonly startOptions: StartedFrom[] = ['seed', 'seedling'];
```

In the constructor's effect, after `        this.count.set(p.count);` add:

```ts
        this.startedFrom.set(p.startedFrom);
```

After `  setVariety(value: string) { this.variety.set(value); this.regenerateName(); }` add:

```ts
  /** Tapping the selected chip clears it (same as the add flow). */
  toggleStartedFrom(option: StartedFrom) {
    this.startedFrom.update(current => (current === option ? null : option));
  }
```

In `save()`, replace:

```ts
      count: this.count(),
    }).subscribe({
```

with:

```ts
      count: this.count(),
      startedFrom: this.startedFrom(),
    }).subscribe({
```

- [ ] **Step 6: Checkpoint**

Run (PowerShell): `cd frontend; npx ng test --watch=false`
Expected: all tests pass.

Run: `cd frontend && npm run build`
Expected: build succeeds.

Run: `cd frontend && grep -rn "removePlant'\|removeTitle\|keepIt\|removeBodyPermanent\|common.remove'" src/app`
Expected: no output. No commit.

---

### Task 18: Frontend — History: Rate harvest, restored toast, the same delete names

**Files:**
- Rewrite: `frontend/src/app/features/history/history.component.ts`

- [ ] **Step 1: Rewrite the page**

Replace the whole of `frontend/src/app/features/history/history.component.ts` with:

```ts
import { Component, computed, inject, signal } from '@angular/core';
import { ToastService } from '../../core/services/toast.service';
import { RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import dayjs from 'dayjs';
import { PlantService, Plant, PlantType, HarvestSummary, HarvestSummaryInput } from '../../core/services/plant.service';
import { PLANT_TYPE_STYLE } from '../../core/constants/plant-styles';
import { groupArchivedPlants, archiveDate } from '../../core/utils/history';
import { EmptyStateComponent } from '../../shared/components/atoms/empty-state.component';
import { IconComponent } from '../../shared/components/atoms/icon.component';
import { PullToRefreshDirective } from '../../shared/directives/pull-to-refresh.directive';
import { DialogComponent } from '../../shared/components/dialog/dialog.component';
import { LoadErrorComponent } from '../../shared/components/atoms/load-error.component';
import { HarvestSummaryModalComponent } from '../plants/harvest-summary-modal.component';

type Translate = (key: string, params?: Record<string, unknown>) => string;

@Component({
  selector: 'app-history',
  imports: [RouterLink, EmptyStateComponent, IconComponent, PullToRefreshDirective, TranslocoDirective, LoadErrorComponent, DialogComponent, HarvestSummaryModalComponent],
  template: `
    <div class="max-w-lg mx-auto px-4 pb-6" gwPullToRefresh (gwPullRefresh)="plantService.reload()" *transloco="let t">

      <div class="sticky top-0 z-30 -mx-4 px-4 pt-5 pb-3 mb-3 bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/70">
        <h1 class="text-[18px] font-medium text-gray-800">{{ t('history.title') }}</h1>
        <p class="text-[11px] text-gw-muted mt-0.5">{{ t('history.subtitle', { n: total() }) }}</p>
      </div>

      @if (plantService.plantsError() && groups().length === 0) {
        <app-load-error (retry)="plantService.reload()" />
      } @else if (!plantService.plantsLoading() && groups().length === 0) {
        <app-empty-state emoji="🗂️" [title]="t('history.emptyTitle')" [subtitle]="t('history.emptySubtitle')" />
      }

      @for (year of groups(); track year.year) {
        <section class="mb-6">
          <h2 class="flex items-baseline gap-2 mb-3">
            <span class="text-[16px] font-semibold text-gray-800">{{ year.year }}</span>
            <span class="text-[11px] text-gw-muted">{{ t('history.plantCount', { n: year.count }) }}</span>
          </h2>
          @for (month of year.months; track month.month) {
            <div class="text-[11px] text-gw-muted mb-2 font-medium uppercase tracking-wide">{{ monthLabel(year.year, month.month) }}</div>
            <div class="flex flex-col gap-2 mb-4">
              @for (plant of month.plants; track plant.id) {
                <div class="bg-white shadow-gw-sm rounded-xl p-3">
                  <div class="flex items-center gap-3">
                    <a [routerLink]="['/plants', plant.id]" class="flex items-center gap-3 flex-1 min-w-0">
                      <div class="w-10 h-10 rounded-full flex items-center justify-center shrink-0 text-lg" [class]="style(plant.type).bg">
                        {{ style(plant.type).emoji }}
                      </div>
                      <div class="flex-1 min-w-0">
                        <div class="text-[14px] font-medium text-gray-900 truncate">
                          {{ plant.name }}
                          @if (plant.code) { <span class="text-[11px] font-mono text-gw-muted ml-1">{{ plant.code }}</span> }
                        </div>
                        <div class="text-[11px] text-gw-muted mt-0.5">
                          {{ plantService.cropLabel(plant) }} · {{ t('history.planted') }} {{ fmt(plant.plantedDate) }} · {{ t('history.archived') }} {{ fmt(archivedOn(plant)) }}
                        </div>
                        @if (plant.harvestSummary; as h) {
                          @if (ratingLine(h, t); as line) {
                            <div class="text-[11px] text-gw-green-dark mt-0.5">{{ line }}</div>
                          }
                        }
                      </div>
                    </a>
                    <button type="button" (click)="restore(plant)" [disabled]="busyId() === plant.id"
                            class="text-[12px] font-medium text-gw-green-dark border-[0.5px] border-gw-green-light px-3 min-h-9 rounded-md hover:bg-gw-green-light/40 transition-colors disabled:opacity-40 shrink-0">
                      {{ t('history.restore') }}
                    </button>
                    <button type="button" (click)="confirmDelete.set(plant)" [attr.aria-label]="t('plants.deletePermanently')"
                            class="w-11 h-11 -mr-1 flex items-center justify-center text-gw-muted hover:text-gw-red-dark rounded-lg hover:bg-gw-red-light transition-colors shrink-0">
                      <app-icon name="trash-simple" class="w-4 h-4" />
                    </button>
                  </div>
                  @if (!plant.harvestSummary) {
                    <button type="button" (click)="ratingPlant.set(plant)"
                            class="mt-1 ml-[52px] min-h-11 text-[13px] font-medium text-gw-green-dark underline underline-offset-2">
                      {{ t('history.rateHarvest') }}
                    </button>
                  }
                </div>
              }
            </div>
          }
        </section>
      }
    </div>

    <!-- Rate harvest (ratings for a planting archived without them) -->
    <app-harvest-summary-modal [plant]="ratingPlant()" mode="rate" [saving]="ratingSaving()"
                               (confirmed)="saveRating($event)" (cancelled)="closeRating()" />

    <ng-container *transloco="let t">
      <app-dialog [open]="!!confirmDelete()"
                  [title]="confirmDelete() ? t('plants.deleteTitle', { name: confirmDelete()!.name }) : ''"
                  [subtitle]="t('plants.deleteBody')"
                  (closed)="cancelDelete()">
        <div dialog-actions class="flex gap-3">
          <button type="button" (click)="cancelDelete()" [disabled]="!!busyId()" class="btn-secondary flex-1">{{ t('common.cancel') }}</button>
          <button type="button" (click)="confirmDeleteNow()" [disabled]="!!busyId()" class="btn-danger flex-1">
            {{ busyId() ? t('plants.deleting') : t('common.delete') }}
          </button>
        </div>
      </app-dialog>
    </ng-container>
  `,
})
export class HistoryComponent {
  plantService = inject(PlantService);
  private transloco = inject(TranslocoService);
  private toast = inject(ToastService);

  groups = computed(() => groupArchivedPlants(this.plantService.archivedPlants()));
  total = computed(() => this.plantService.archivedPlants().length);

  busyId = signal<string | null>(null);
  confirmDelete = signal<Plant | null>(null);
  ratingPlant = signal<Plant | null>(null);
  ratingSaving = signal(false);

  style(type: PlantType) {
    return PLANT_TYPE_STYLE[type] ?? { emoji: '🌿', bg: 'bg-green-50' };
  }

  archivedOn(p: Plant): Date {
    return archiveDate(p);
  }

  fmt(d: Date): string {
    return dayjs(d).format('D MMM YYYY');
  }

  monthLabel(year: number, month: number): string {
    return new Intl.DateTimeFormat(this.transloco.getActiveLang(), { month: 'long' })
      .format(new Date(year, month, 1));
  }

  stars(n: number): string {
    const v = Math.max(0, Math.min(5, n));
    return '★'.repeat(v) + '☆'.repeat(5 - v);
  }

  /** "Taste ★★★★☆ · Yield ★★★☆☆" with only the ratings that were given; '' when neither was. */
  ratingLine(h: HarvestSummary, t: Translate): string {
    const parts: string[] = [];
    if (h.taste) parts.push(`${t('history.taste')} ${this.stars(h.taste)}`);
    if (h.fertility) parts.push(`${t('history.yield')} ${this.stars(h.fertility)}`);
    return parts.join(' · ');
  }

  restore(p: Plant) {
    this.busyId.set(p.id);
    this.plantService.setArchived(p.id, false).subscribe({
      next: () => { this.busyId.set(null); this.toast.success('history.restored', { name: p.name }); },
      error: err => { console.error('Failed to restore plant:', err); this.busyId.set(null); this.toast.error('common.saveFailed'); },
    });
  }

  saveRating(summary: HarvestSummaryInput | null) {
    const p = this.ratingPlant();
    if (!p || !summary || this.ratingSaving()) return;
    this.ratingSaving.set(true);
    this.plantService.setHarvestSummary(p.id, summary).subscribe({
      next: () => { this.ratingSaving.set(false); this.ratingPlant.set(null); },
      error: err => { console.error('Failed to save the harvest summary:', err); this.ratingSaving.set(false); this.toast.error('common.saveFailed'); },
    });
  }

  closeRating() {
    if (this.ratingSaving()) return;
    this.ratingPlant.set(null);
  }

  cancelDelete() {
    if (this.busyId()) return;
    this.confirmDelete.set(null);
  }

  confirmDeleteNow() {
    const p = this.confirmDelete();
    if (p) this.doDelete(p);
  }

  doDelete(p: Plant) {
    this.busyId.set(p.id);
    this.plantService.remove(p.id).subscribe({
      next: () => { this.busyId.set(null); this.confirmDelete.set(null); },
      error: err => { console.error('Failed to delete plant:', err); this.busyId.set(null); this.toast.error('common.deleteFailed'); },
    });
  }
}
```

- [ ] **Step 2: Checkpoint**

Run (PowerShell): `cd frontend; npx ng test --watch=false`
Expected: all tests pass.

Run: `cd frontend && npm run build`
Expected: build succeeds.

Run: `cd frontend && grep -rn "history.delete\(Title\|Body\|Confirm\)\?'" src/app`
Expected: no output. No commit.

---

### Task 19: Translations clean-up, full verification, phone check, audit note

**Files:**
- Modify: `frontend/public/i18n/en.json`, `frontend/public/i18n/da.json`
- Modify: `docs/superpowers/specs/2026-11-26-ux-audit-report.md`

- [ ] **Step 1: Find unused keys**

Run: `cd frontend && node scripts/find-unused-i18n.mjs`
Expected: `Only in en (0)` and `Only in da (0)`. `Unused in code` lists exactly these 11:
- `common.remove`
- `plants.removePlant`
- `plants.removeTitle`
- `plants.keepIt`
- `plants.removeBodyPermanent`
- `plants.age`
- `settings.pushFailed`
- `history.delete`
- `history.deleteTitle`
- `history.deleteBody`
- `history.deleteConfirm`

If the script reports a key not in this list, find out why with `grep -rn "<key>" frontend/src` before deleting it. (`plants.removing` stays: Admin still uses it.)

These keys are now unused too but are never reported, because their prefixes are in `DYNAMIC_PREFIXES` (`plantDetail.`, `reminders.`, `harvest.`, `plantCare.`, `legal.`): `plantDetail.historyTitle`, `plantDetail.diaryTitle`, `plantDetail.seeAllActions`, `plantDetail.archive.unarchive`, `plantDetail.archive.confirmTitle`, `plantDetail.archive.confirmBody`, `plantDetail.archive.confirm`, the 7 `plantDetail.rec.*` keys, `reminders.enablePushHint`, `reminders.openSettings`, `harvest.confirm`, `legal.back`, `plantCare.waterFrequency`, `plantCare.fertilizerFrequency`, `plantCare.freqOtherPlaceholder` and the 5 `plantCare.freq.*` keys. Confirm:

Run: `cd frontend && grep -rnE "plantDetail\.(historyTitle|diaryTitle|seeAllActions|rec\.)|plantDetail\.archive\.(unarchive|confirm)|reminders\.(enablePushHint|openSettings)|harvest\.confirm|legal\.back|plantCare\.(waterFrequency|fertilizerFrequency|freqOtherPlaceholder|freq)" src/app`
Expected: no output.

- [ ] **Step 2: Delete the retired keys from both files**

Create `$SCRATCH\i18n-pass3b-cleanup.mjs`:

```js
// Deletes the keys pass 3B retired. Run from frontend/.
import { readFileSync, writeFileSync } from 'node:fs';

const KEYS = [
  // Reported by find-unused-i18n.mjs
  'common.remove',
  'plants.removePlant', 'plants.removeTitle', 'plants.keepIt', 'plants.removeBodyPermanent', 'plants.age',
  'settings.pushFailed',
  'history.delete', 'history.deleteTitle', 'history.deleteBody', 'history.deleteConfirm',
  // Hidden by DYNAMIC_PREFIXES
  'plantDetail.historyTitle', 'plantDetail.diaryTitle', 'plantDetail.seeAllActions',
  'plantDetail.archive.unarchive', 'plantDetail.archive.confirmTitle', 'plantDetail.archive.confirmBody', 'plantDetail.archive.confirm',
  'plantDetail.rec.waterNeededTitle', 'plantDetail.rec.waterNeededBody', 'plantDetail.rec.waterNeededBodyDry', 'plantDetail.rec.waterNeverBody',
  'plantDetail.rec.fertilizeNeededTitle', 'plantDetail.rec.fertilizeNeededBody', 'plantDetail.rec.fertilizeNeverBody',
  'reminders.enablePushHint', 'reminders.openSettings',
  'harvest.confirm',
  'legal.back',
  'plantCare.waterFrequency', 'plantCare.fertilizerFrequency', 'plantCare.freqOtherPlaceholder',
  'plantCare.freq.once_week', 'plantCare.freq.twice_week', 'plantCare.freq.once_two_weeks', 'plantCare.freq.once_month', 'plantCare.freq.other',
];

/** Deletes a dotted key, then any section it leaves empty. */
function remove(obj, path) {
  const parts = path.split('.');
  const trail = [obj];
  for (const p of parts.slice(0, -1)) {
    const next = trail.at(-1)[p];
    if (!next || typeof next !== 'object') throw new Error(`${path}: section "${p}" not found`);
    trail.push(next);
  }
  const leaf = parts.at(-1);
  if (!(leaf in trail.at(-1))) throw new Error(`${path} not found`);
  delete trail.at(-1)[leaf];
  for (let i = trail.length - 1; i > 0; i--) {
    if (Object.keys(trail[i]).length === 0) delete trail[i - 1][parts[i - 1]];
  }
}

for (const file of ['public/i18n/en.json', 'public/i18n/da.json']) {
  const json = JSON.parse(readFileSync(file, 'utf8'));
  for (const key of KEYS) remove(json, key);
  writeFileSync(file, JSON.stringify(json, null, 2) + '\n', 'utf8');
  console.log(`${file}: ${KEYS.length} keys deleted`);
}
```

Run (PowerShell): `cd frontend; node "C:\Users\Sergii\AppData\Local\Temp\claude\2ef4e9c37c73bb1b\be477721-f121-48b3-8795-3a80e170a5b9\scratchpad\i18n-pass3b-cleanup.mjs"`
Expected: `37 keys deleted` for each file. If Step 1 reported extra keys that you confirmed are unused, add them to `KEYS` first.

Run: `cd frontend && node scripts/find-unused-i18n.mjs`
Expected: `Unused in code (0)`, `Only in en (0)`, `Only in da (0)`.

- [ ] **Step 3: Full test and build run**

Run: `cd backend && npm test && npm run build`
Expected: all tests pass (including `schedule`, `reminders`, `scheduler`, `calendar`, the new `history` and `migration` cases) and the build exits 0.

Run (PowerShell): `cd frontend; npx ng test --watch=false`
Expected: all tests pass (the existing specs plus 4 Back link, 9 PushService, 9 plant-page helper and 8 store tests).

Run: `cd frontend && npm run build`
Expected: build succeeds. Only the known budget and calendar warnings appear.

- [ ] **Step 4: Phone check (controller, with the dev servers running and the backend restarted)**

Use `puppeteer-core` from `$SCRATCH` with Chrome at `C:/Program Files/Google/Chrome/Application/chrome.exe`, viewport 360×740, `isMobile: true`, `hasTouch: true`, against `http://localhost:4200` (API `http://localhost:4000/graphql`). Use **one** throwaway account (two at most): register it through the API as `ux-pass3b-<timestamp>@example.com` with a strong password, and write `{ email, password, token }` to `$SCRATCH\phone3b-acct.json` right after `register` returns. Wrap everything after that in `try { … } finally { … }` and delete the account in `finally` with `mutation($p: String) { deleteMyAccount(password: $p) }` (Bearer token). If the deletion fails, re-run it later from the saved file (unverified accounts can log in). Sign the browser in by setting `growwatch-token`, `growwatch-role`, `growwatch-tier` and `growwatch-has-signed-in` in `localStorage` with `evaluateOnNewDocument`, as in the pass 3A scripts. Seed through the API: `addPlant(name: "Tomatoes · Sungold", type: TOMATO, plantedDate: <21 days ago>, count: 3, variety: "Sungold", startedFrom: seed)` and `setPlantReminder(plantId, actionType: water, intervalDays: 2, enabled: true, notifyTime: "08:00")`. Save screenshots to `$SCRATCH\shots\pass3b-<n>.png`. Record each result:

1. **Log care above the fold.** Open `/plants/<id>` and wait for the care log. `document.querySelectorAll('app-log-care .grid button').length === 6`, and every tile's `getBoundingClientRect().bottom` is at most the top of the bottom nav (`document.querySelector('nav.fixed').getBoundingClientRect().top`), with the page not scrolled.
2. **Water + Undo.** Read the water reminder's `nextDueAt` with `plantReminders(plantId)` and the entry count with `plantActions(plantId)`. Tap the Water tile. Within 2 s, the text of `app-log-care [aria-live]` matches `/Watered\s*·\s*Undo/` and the API shows one more entry. Tap Undo: the entry count is back, the bar is gone, and `nextDueAt` equals the value read before the tap.
3. **Double tap.** In one `evaluate`, call `.click()` on the Water tile twice. After 2 s the API shows exactly one more entry (then tap Undo to clean up).
4. **Notifications off.** With the dev server there is no service worker: the Reminders section is visible, the status line contains "Notifications are off. Reminders still show on Home and in the calendar.", "This browser can't show notifications." is shown instead of Turn on, and the water row's `input[type=time]` has `value === '08:00'`. (Settings' push switch cannot be turned on without a service worker, so the new push-off dialog is checked by reading `confirmDisablePush()` in review: it must not call `disableAllReminders`; `grep -rn "disableAll" frontend/src/app` prints nothing.)
5. **Archive without rating → Rate harvest.** ⋮ (`button[aria-label="More actions"]`) → Archive → the dialog title starts with "Archiving" → tap "Archive without rating". Open `/history`: the planting is listed with a "Rate harvest" button. Tap it: the dialog title is "Rate Tomatoes · Sungold" and has no "Archive without rating". Tap the 4th taste star and Save: the card shows "Taste ★★★★☆" and no "Rate harvest". Tap Restore: a toast "Tomatoes · Sungold restored" appears and the planting leaves History.
6. **Delete → Archive instead.** On the plant page, ⋮ → Delete permanently: the dialog title is "Delete Tomatoes · Sungold permanently?", the body is "This deletes the planting and its whole care log. It can't be undone.", and the buttons read Archive instead, Cancel, Delete. Tap Archive instead: the delete dialog closes and `dialog[open]` now has the archive title. Cancel it (the planting stays active).
7. **Back returns to the opener.** From `/` (Home) tap the planting's link (`a[href="/plants/<id>"]`), then the pinned bar's Back: the URL is `/`. Open `/calendar` (move to the next month if the watering is due there), tap the upcoming watering event for the planting, then Back: the URL is `/calendar`.
8. **Add from Home, system back.** On `/` tap the add-planting link (`a[href="/plants/new"]`), pick Basil, tap the Add button on step 2, and wait for `/plants/<newId>`. `page.goBack()`: the URL is `/`, not `/plants/new`.
9. **Danish.** Switch Settings → Language to Dansk (or call `updateUserSettings(locale: "da")` and reload). On the plant page: the summary line matches `/^3 planter · Sungold · fra frø · plantet /`, the season line matches `/^Uge \d+ af 18 · /`, the Log care heading is "Registrér pleje", the care log heading is "Plejelog", tapping Water shows "Vandet · Fortryd" (tap Fortryd), the ⋮ menu reads Rediger plante · Del · Arkivér · Slet permanent, and the delete dialog reads "Slet Tomatoes · Sungold permanent?" with "Arkivér i stedet", "Annullér", "Slet". Switch back to English.
10. **Edit Seed → Seedling.** ⋮ → Edit plant → tap Seedling (`aria-pressed="true"` on Seedling, `"false"` on Seed) → Save changes: the summary line now contains "from seedlings".

Report any failure with its screenshot before calling the pass done. Confirm the account file's account was deleted (`deleteMyAccount` returned `true`).

- [ ] **Step 5: Audit report note**

In `docs/superpowers/specs/2026-11-26-ux-audit-report.md`, after the pass 3A note (line 41), add a blank line and:

```
> Findings 14, 15, 16, 20, 21, 22, 23, 37, 39 and 40, and the pass 2 leftovers (seed/seedling editable, crop picker out of back history), were addressed by pass 3B ([design](2026-11-28-ux-pass-3b-plant-page-daily-use-design.md), [plan](../plans/2026-11-28-ux-pass-3b-plant-page-daily-use.md); implemented <date>, verified at phone size). The reminder migration (08:00 default, user time zone) must be run on production with `scripts/migrate-plant-journal.ts` after deploy.
```

Replace `<date>` with the day the phone check passed.

- [ ] **Step 6: Checkpoint**

Everything above passes. No commit.

---

## Self-review

**Spec coverage**

| Spec section | Requirement | Task |
|---|---|---|
| Decisions 1, §1.6 | Frequency questions dropped; water amount and fertilizer type as "Care notes"; stored values kept | 14 (form, section), 6 (names), 19 (keys) |
| Decisions 2, §1 | Pinned bar (Back `/plants`, emoji, truncated name, code chip with "Copied" toast, ⋮) | 16, 6 |
| §1.2 | Summary line with omitted parts, plural count, `formatPlantedDate`; week line and progress bar; stats grid and duplicate count removed | 9 (`buildPlantSummary`), 16 |
| §1.3-1.8 | Order: Log care, Reminders, Care log, Care notes, AI tip (superusers), archive footer | 11, 12, 13, 14, 16 |
| §1.5 | One care log with notes and their text, newest first, 10 + "See all (n)", confirm "Delete this entry?", Diary removed | 9 (`mergeCareLog`), 13, 19 |
| §1 archived | Pinned bar, summary, harvest card or Rate harvest, Restore, read-only care log | 16 |
| §1 helpers | `buildPlantSummary` and `mergeCareLog` in `core/utils/plant-page.ts` with tests | 9 |
| §2 | Tap logs at once (Note opens sheet); per-tile busy with `aria-busy`; "{emoji} {label} · Undo" for 5 s with the five `plantDetail.logged.*` labels; Undo deletes and refreshes list and reminders | 10, 11, 6 |
| §2 backend | `removePlantAction` recomputes the matching enabled reminder from the last remaining action (or now) in the user's zone; clears snooze | 2 |
| §3 visibility | Section always rendered; status line with Turn on; switch on → save + `push.subscribe()` in the same tap; inline outcome messages (polite) for granted / blocked / unsupported | 12, 6 |
| §3 | `PushService.subscribe()` returns `'granted' \| 'denied' \| 'unsupported' \| 'failed'`; add-planting and Settings updated; Settings shows the same messages | 8 |
| Review amendment | Settings push-off only unsubscribes this device (no `disableAllReminders`); dialog copy "Turn off notifications on this device? …" with Cancel / Turn off; backend mutation kept, frontend `disableAll()` removed | 6, 8 |
| §3 | No CTA flash: unknown until the subscription has emitted | 8 (`known`), 12 |
| §3 times | 08:00 default for new and re-enabled reminders; the time input always has a value | 12, 9 (`DEFAULT_REMINDER_TIME`), 1 (backend default) |
| §3 times | `computeNextDueAt(interval, from, time, zone)` with Intl offsets, user zone, fallback Copenhagen; all callers pass the zone; snooze relative | 1, 2 |
| §3 migration | New step: 08:00 for enabled reminders without a time; recompute every enabled reminder in its user's zone; honours `--dry-run`; reports counts | 5 |
| §3 archived | `tick()` skips archived; `plantEvents` skips archived and starts projections at a later `snoozedUntil` | 3 |
| §4 menus | Plants page: Edit · Archive · Delete permanently (red, last); plant page adds Share | 16, 17 |
| §4 archive | Optional taste, yield, recommendation, notes; Archive primary; "Archive without rating" link; backend `summary` optional, validation of provided values only, empty summary stored as none; form resets after success and for another planting; bulk archive unchanged | 4, 15, 16, 17 |
| §4 delete | Title, body, Cancel · Archive instead · Delete; Archive instead opens the archive dialog | 16, 17, 6 |
| §4 History | Rate harvest in rate mode ("Rate {name}", no "without rating"); `setHarvestSummary` owner-scoped, keeps `archivedAt`; restored toast | 4, 15, 18 |
| §4 names | Delete / Slet; Archive / Restore (Arkivér / Gendan); Care log / Plejelog; History / Historik; Unarchive, Remove plant, Keep it, Diary retired and their keys deleted | 6, 16, 17, 18, 19 |
| §5 | `BackLinkComponent` (fallback, "Back"/"Tilbage", ‹, `navigationId` rule); `legal-back` wrapper with `/`; used on plant page, Forecast, Admin | 7, 16 |
| §5 | After deleting a planting: back if in-app history, else `/plants` | 16 |
| §5 add flow | No crop picker in back history after save; direct open handled | 7 (see the decision on `go(-1)` + replace) |
| §6 | Seed / Seedling chips in Edit planting, tap selected clears, saves `startedFrom` | 17 |
| §7 backend tests | Zone vs UTC and DST (2026-03-29, 2026-10-25), daily and multi-day; `setPlantReminder` zone and fallback; removal rollback; tick skips archived; `plantEvents` archived + snooze; archive with no / partial summary and validation; `setHarvestSummary`; migration dry run and real run | 1, 2, 3, 4, 5 |
| §7 frontend tests | `buildPlantSummary` (all parts, missing parts, Danish), `mergeCareLog` (ordering, limit, notes), `BackLinkComponent` (with and without history), `PushService.subscribe` mapping | 9, 7, 8 (plus the store in 10) |
| §7 | Translations 0 / 0 / 0 | 19 |
| §7 | Phone check items 1-10 | 19 |
| Also fixed | Reminders hidden when push off; archived plantings pushed and in the calendar; double logging and no feedback; harvest form kept old values; deleting a logged action did not roll the reminder back | 12, 3, 10-11, 15, 2 |

**Placeholder scan:** every code step has the full code, or an exact replacement with the quoted original. Two steps describe instead of repeating code, on purpose: Task 7 Step 6-7 and Task 8 Step 6 delete or change single quoted lines, and Task 19 Step 4 (phone check) is a controller checklist with exact selectors, texts and pass conditions, like pass 3A's. The only fill-in left is `<date>` in the audit note, to be set when the check passes. No "TBD", "similar to Task N" or "add appropriate handling".

**Type and name consistency:** `computeNextDueAt(intervalDays, from, notifyTime?, timeZone = DEFAULT_TIME_ZONE)`, `resolveTimeZone`, `zonedTimeToUtc`, `zoneOffsetMs`, `DEFAULT_NOTIFY_TIME` and `NOTIFY_TIME_PATTERN` are defined in Task 1 and used with those names in Tasks 1, 2, 5. `nextDueFromLastAction(reminderTiming, timeZone, now?)` and `isReminderAction` (Task 1) are used in Tasks 1, 2, 5; `userTimeZone(userId)` in Tasks 1, 2. `cleanHarvestSummary` / `hasHarvestSummary` (Task 4) are only used in `plants/resolvers.ts`. `tick` is exported in Task 3 and imported by its test. On the frontend, `hasInAppHistory` (Task 7) is used by `BackLinkComponent`, the add page and the plant page; `PushResult`, `pushResultMessage` and `PushService.known` (Task 8) are used in Tasks 8 and 12; `buildPlantSummary`, `PlantSummary`, `mergeCareLog`, `CARE_LOG_PAGE` (Task 9) in Tasks 13 and 16; `DEFAULT_REMINDER_TIME` (Task 9) in Task 12; `PlantPageStore` with `plantId`, `actions`, `reminders`, `busy`, `lastLogged`, `noteRequested`, `load`, `log`, `undo`, `removeAction`, `refreshReminders`, `UNDO_MS`, `CARE_LOG_FETCH_LIMIT` (Task 10) in Tasks 11-13 and 16; `HarvestSummaryInput`, `PlantService.archiveWithSummary(id, summary | null)` and `setHarvestSummary(id, summary)` (Task 15) in Tasks 15-18; `HarvestMode` and the modal's `mode`, `returnFocus`, `confirmed: HarvestSummaryInput | null` (Task 15) in Tasks 16-18. Every translation key used in Tasks 7-18 exists after Task 6 or was already present (`addPlanting.*`, `season.phase.*`, `history.restore|taste|yield`, `harvest.subtitle|summaryTitle|…`, `plantDetail.today|yesterday|never|daysAgoShort|action.*|history.*`, `home.daysAgo`, `reminders.*`).
