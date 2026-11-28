# UX Pass 3B: The Plant Page and Daily Use — Design

**Date:** 2026-11-28
**Status:** Approved by the owner (2026-11-28)
**Builds on:** [UX audit report](2026-11-26-ux-audit-report.md); passes 1, 2 and 3A (commits ca16f55, 0b024ca, 4503f7c). Uses the shared `app-dialog` from 3A.

## Goal

A returning grower opens a planting and logs care without scrolling. They see and control its reminders whether or not notifications are on, and reminders arrive at the time they chose, in their own timezone. They can archive a finished or dead planting without filling in ratings, add ratings later, and never delete something by mistake. Back always returns to where they came from.

## Decisions

| # | Decision |
|---|---|
| 1 | Reminders are the schedule. The care plan's "how often" questions are dropped from the UI; what remains (water amount, fertilizer type) becomes "Care notes". Stored values stay. |
| 2 | Plant page layout: slim pinned bar, scrolling summary, then Log care first (option A). |
| 3 | Archive comes before delete; harvest ratings are optional; "Rate harvest" later from History (option A). |
| 4 | Reminders of archived plantings are skipped (not switched off), so restoring brings them back unchanged. |
| 5 | Reminder times are evaluated in the user's saved timezone, fallback Europe/Copenhagen; default time 08:00. |

## Findings closed

14, 15, 16 (remainder), 20, 21, 22, 23, 37, 39, 40; pass 2 leftovers: variety and seed/seedling shown and editable; add flow no longer leaves the crop picker in back history.

## Also fixed (found while mapping the code)

- Reminders were hidden on the plant page whenever push was off, including reminders created by the add flow.
- Archived plantings still sent push reminders and appeared in the calendar.
- One tap could log an action twice; no feedback after logging.
- The harvest form kept the previous values after an archive.
- Deleting a logged water/fertilize action did not roll back the reminder.

## Out of scope (pass 3C)

Push notification text in Danish; calendar actions (done, add reminder); text sizes and touch targets beyond controls changed here; the shared form-field kit.

## 1. Plant page layout

`frontend/src/app/features/plants/plant-detail.component.ts`, top to bottom:

1. **Pinned bar** (sticky, about 56px): `BackLinkComponent` (fallback `/plants`), emoji, name (single line, truncated), code chip (tap copies; shows a "Copied" toast), ⋮ menu.
2. **Summary** (scrolls with the page):
   - Line: "{count} · {variety} · {from seed|from seedlings} · planted {date}". Parts are omitted when not set. Count uses the existing plural keys; date uses `formatPlantedDate`.
   - Line: "Week {n} of {total} · {phase}" and the progress bar from `getSeasonInfo`.
   - The 3-column stats grid and the duplicate count are removed.
3. **Log care**: the existing 6 tiles (`PLANT_ACTIONS`).
4. **Reminders** (§2).
5. **Care log**: all action types including notes, newest first. Shows 10; a "See all ({n})" button expands in place. Notes show their text. Each row's delete icon opens a confirm dialog ("Delete this entry?", Cancel / Delete). The separate Diary section is removed.
6. **Care notes**: water amount and fertilizer type as chips, with Edit (opens the care modal). Empty state: "+ Add care notes".
7. **AI tip** (superusers only), moved here unchanged.
8. **Archive footer** as today, using the new names (§3).

Archived plantings show: pinned bar, summary, harvest summary card (or "Rate harvest"), Restore, read-only care log (10 + See all).

A pure helper `buildPlantSummary(plant, labels)` and `mergeCareLog(actions, limit)` live in `core/utils/plant-page.ts` with unit tests.

## 2. Logging

- Tapping a tile (except Note) logs immediately.
- While a log request for a tile is in flight, further taps on that tile are ignored (per-tile busy signal; tile shows `aria-busy`).
- On success an inline bar shows "{emoji} {past-tense label} · Undo" for 5 seconds (`plantDetail.logged.water` = "Watered", `.fertilize` "Fertilized", `.prune` "Pruned", `.harvest` "Harvested", `.bloom` "Bloom noted"; Danish equivalents). Undo deletes the action, refreshes the list and the reminders.
- **Backend:** `removePlantAction` for a water or fertilize action recomputes that plant's matching enabled reminder: `nextDueAt` = `computeNextDueAt(interval, from, notifyTime, tz)` where `from` is the `createdAt` of the most recent remaining action of that type for the plant, or the current time if none remains; clears snooze.

## 3. Reminders

**Visibility (findings 14, 15)**
- The Reminders section always renders (water, fertilize, note rows as today).
- When `push.enabled()` is false, a status line on top: "🔔 Notifications are off. Reminders still show on Home and in the calendar." with **Turn on** (calls `push.subscribe()` from the tap).
- Switching a reminder on saves it, then, if push is supported and not enabled, calls `push.subscribe()` from the same tap.
- Outcome messages inline (polite live region): granted → status line disappears; denied/blocked (`Notification.permission === 'denied'`) → "Notifications are blocked. Allow them for GrowWatch in your browser or phone settings."; unsupported → "This browser can't show notifications."
- `PushService.subscribe()` returns `'granted' | 'denied' | 'unsupported' | 'failed'` instead of boolean (callers updated: add-planting, settings). Settings' push switch shows the same messages.
- The CTA flash on first paint is avoided by treating push state as unknown until the service-worker subscription has emitted.

**Times (finding 37)**
- Default time for new and re-enabled reminders: 08:00. The time input always has a value; clearing it is not offered.
- Backend `computeNextDueAt(intervalDays, from, notifyTime, timeZone)` evaluates HH:mm in `timeZone` (IANA). `timeZone` comes from the user's `UserSettings.timezone`, fallback `Europe/Copenhagen`. Implementation uses `Intl.DateTimeFormat` offset arithmetic (no new dependency) in `backend/src/modules/reminders/schedule.ts`.
- All callers pass the user's zone: `setPlantReminder`, `logPlantAction`, `removePlantAction`, snooze stays relative.
- **Migration** (new step in `backend/src/migrations/plantJournal.ts`, run by `scripts/migrate-plant-journal.ts`, honours `--dry-run`): enabled reminders with a missing or invalid `notifyTime` get `08:00`; every enabled reminder keeps its current due **date** and is moved to its time in the user's zone (changed after review: recomputing from the last action would have shifted live schedules and was not idempotent). Writes only changed rows; re-running changes nothing. Reports counts.

**Archived plantings**
- Scheduler `tick()` skips reminders whose plant is archived.
- `plantEvents` (calendar) skips archived plants and starts projections at `snoozedUntil` when it is later than `nextDueAt`.
- Home already skips archived plantings.

## 4. Archive, delete and names

**⋮ menus** (Plants page and plant page): Edit · Share (plant page) · Archive · Delete permanently (red, last).

**Archive (harvest summary dialog)**
- Taste, yield and "Grow next season?" are optional; notes optional.
- Footer: **Archive** (primary). Body footer link: **Archive without rating**.
- Backend `archivePlantWithSummary`: `summary` becomes optional; each field optional; validation only on provided values. A summary with no fields is stored as none.
- The form resets after success and when the dialog opens for a different planting.
- Bulk archive unchanged.

**Delete dialog**: title "Delete {name} permanently?", body "This deletes the planting and its whole care log. It can't be undone.", buttons Cancel · Archive instead · Delete. Archive instead closes it and opens the archive dialog.

**History page**
- Archived plantings without a summary show **Rate harvest**, opening the same form in rate mode (title "Rate {name}", no "without rating" link). New mutation `setHarvestSummary(id: String!, summary: HarvestSummaryInput!): Plant!` (owner-scoped; keeps `archivedAt`).
- Restore shows a success toast "{name} restored".

**Names (finding 39)**, en and da:

| Concept | English | Danish |
|---|---|---|
| Permanent removal | Delete / "Delete {name} permanently?" | Slet / "Slet {name} permanent?" |
| Reversible | Archive / Restore | Arkivér / Gendan |
| Plant page log | Care log | Plejelog |
| Nav + archived page | History (unchanged) | Historik |

"Unarchive", "Remove plant", "Keep it" and the "Diary" heading are retired; unused keys deleted.

## 5. Back navigation and the add flow

- New `shared/components/back-link/back-link.component.ts`: input `fallback` (route string), label "Back"/"Tilbage" with ‹. Click: `Location.back()` when `navigationId > 1`, else `router.navigateByUrl(fallback)`. `legal-back` becomes a wrapper using fallback `/`.
- Used on the plant page (`/plants`), Forecast (`/`), Admin (`/`).
- After deleting a planting: go back if in-app history exists, else `/plants`.
- **Add flow:** after save, the page computes how many of its own entries are on the stack (1 for step 1 only, 2 with `?step=2`), calls `history.go(-n)`, then on the resulting navigation end navigates to `/plants/:id` (push). If the page was opened directly (no in-app history), it keeps today's `replaceUrl` behaviour.

## 6. Edit planting

The edit sheet gains Seed / Seedling chips (same component pattern as the add flow; tapping the selected one clears it). Saving sends `startedFrom`.

## 7. Testing

**Backend (Vitest)**
- `computeNextDueAt` in Europe/Copenhagen vs UTC, across the DST change (last Sunday of March/October), daily and multi-day.
- `setPlantReminder` uses the user's timezone; fallback when unset.
- `removePlantAction` of a water action recomputes the reminder from the previous water action.
- Scheduler `tick()` skips archived plantings; `plantEvents` excludes archived and respects snooze.
- `archivePlantWithSummary` with no summary and with partial fields; validation of provided values.
- `setHarvestSummary` (owner-scoped, keeps archivedAt).
- Migration step: dry-run counts, then real run sets 08:00 and recomputes.

**Frontend unit (Vitest)**
- `buildPlantSummary` (all parts, missing parts, Danish labels).
- `mergeCareLog` (ordering, limit, notes included).
- `BackLinkComponent` with and without history.
- `PushService.subscribe` result mapping (stub permission states).

**Translations:** 0 unused / 0 only-in-en / 0 only-in-da.

**Phone check (360×740, throwaway accounts saved to a file and deleted afterwards)**
1. Plant page: the Log care tiles are visible without scrolling.
2. Tap Water: "Watered · Undo" appears; Undo removes the entry and restores the reminder's due date.
3. Double-tap Water quickly: one entry.
4. Notifications off: Reminders section visible with the status line; reminder time shows 08:00.
5. ⋮ → Archive → Archive without rating → planting in History with Rate harvest → rate → summary shown.
6. ⋮ → Delete permanently → Archive instead → archive dialog opens.
7. Open a planting from Home and from Calendar; Back returns there.
8. Add a planting from Home; system back from the new planting returns to Home.
9. Danish: summary line, logged bar, menus, dialogs, Care log heading.
10. Edit planting: change Seed → Seedling; summary updates.
