# UX Pass 3C-1: Behaviour and Language — Design

**Date:** 2026-11-28
**Status:** Approved by the owner (2026-11-28)
**Builds on:** [UX audit report](2026-11-26-ux-audit-report.md); passes 1, 2, 3A and 3B (commits ca16f55, 0b024ca, 4503f7c, fafd6f7). Pass 3 part C was split into 3C-1 (this pass: behaviour and language) and 3C-2 (visual system: findings 28–33, 42, 43).

## Goal

The Calendar can be used, not only looked at. The whole app, including dates, errors and push notifications, speaks the grower's language. Reminders keep their local time across daylight saving and when the grower's timezone changes. Saves and loads give clear feedback, and dead code and dead translation keys are gone.

## Decisions

| # | Decision |
|---|---|
| 1 | Calendar: a ✓ Done button on due water and fertilize reminder rows (today or earlier). No "add reminder" and no snooze in the Calendar; reminders are managed on the plant page. |
| 2 | Push text, backend errors and dates follow the user's language. Push fallback is `da` unless the locale is `en`, as for emails. |
| 3 | On a timezone change, enabled reminders keep their local date and time in the new zone. |
| 4 | Successful user-made settings saves show a short "Saved" toast; background syncs stay silent. |

## Findings closed

24, 25 (remainder), 27 (remainder), 38 (remainder), 44, 45, 46 (remainder). Deferred from 3B: push notification text in Danish, calendar actions, calendar DST drift, zone change not re-timing reminders, notes-only harvest summaries, dead code and keys.

## Out of scope (pass 3C-2)

Text sizes in rem, contrast, touch targets, the shared field and switch kit, accessible names for custom controls, icon greys, button and page consistency.

## 1. Calendar

`frontend/src/app/features/calendar/calendar.component.ts`; backend `plantEvents` in `backend/src/modules/plants/resolvers.ts`.

**Done**
- Reminder events (`status: 'upcoming'`) of type `water` or `fertilize` whose `scheduledAt` is today or earlier (local day) show a **✓ Done** button. Note (check-in) rows show none.
- The row is a container holding the plant link and the Done button as siblings (no button inside the link).
- Done calls `PlantService.logAction(plantId, type)` (the existing `logPlantAction`; the backend moves the reminder on). While in flight, that row's Done is disabled with `aria-busy`.
- On success the row is replaced in place by "{emoji} {past-tense} · Undo" for 5 seconds (reuses `plantDetail.logged.*` keys), then the events are reloaded. Undo calls `removePlantAction` (which rolls the reminder back) and reloads. Errors show `common.saveFailed`.

**Upcoming list**
- "Next 7 days" is loaded by its own `plantEvents` request from tomorrow 00:00 to +7 days, independent of the visible week, so paging does not change it.

**Week strip and header (finding 45)**
- Today: ring around the cell and a visually hidden "Today" label; `aria-current="date"`.
- Weekend dates use the normal text colour.
- Completed rows show a ✓ mark; upcoming rows show their time and an outline pill.
- The "Month ▼" button becomes a plain month heading. A **Today** button appears next to the arrows only when the visible week is not the current week; it resets week and selection.

**DST-correct projection (backend)**
- `plantEvents` projects reminder occurrences with a zoned step: each next occurrence is the same local time `intervalDays` days later in the user's zone (`userTimeZone(userId)`), using the helpers in `backend/src/modules/reminders/schedule.ts` (`atLocalTime` and the local-date arithmetic used by `computeNextDueAt`). The first occurrence stays `max(nextDueAt, snoozedUntil)`. Reminders without `notifyTime` keep the fixed 24 h step.

## 2. Language

**Frontend**
- New `core/services/language.service.ts`: an effect on Transloco's active language calls `dayjs.locale(lang)` (imports `dayjs/locale/da`) and sets `document.documentElement.lang`. Created at app start (`provideAppInitializer` or injected in the root component).
- Weather code labels: `weather.service.ts` returns `labelKey` (`weather.code.clear`, `.mainlyClear`, `.partlyCloudy`, `.overcast`, `.fog`, `.drizzle`, `.rain`, `.snow`, `.rainShowers`, `.snowShowers`, `.thunder`) instead of English text; templates translate it.
- Literal English in `forgot-password` and `reset-password` (and any other literal found in `features/auth`) moves to keys.
- New `core/utils/error-key.ts`: `errorKey(err, fallback = 'common.genericError')` returns the error message when it is a backend error key (`auth.`, `account.`, `plant.`, `reminder.`, `ai.` followed by a name), otherwise `fallback`. The screen translates the result. Used wherever a backend error message is shown: login, register, forgot and reset password, verify email, settings account actions.

**Backend**
- User-triggerable errors throw translation keys (existing pattern: `auth.*`, `account.*`). New keys:

| Today | Key |
|---|---|
| Plant not found | `plant.notFound` |
| Plant not archived | `plant.notArchived` |
| Reminder not found | `reminder.notFound` |
| Password must be at least 8 characters | `auth.passwordTooShort` |
| A user / An account with that email already exists | `auth.emailTaken` |
| Please enter a valid email address / Email required | `auth.invalidEmail` |
| This reset/verification link has expired | `auth.linkExpired` |
| This reset/verification link has already been used | `auth.linkUsed` |
| Invalid or expired reset/verification link; token is required | `auth.linkInvalid` |
| Interval must be a whole number between 1 and 365 days | `reminder.invalidInterval` |
| notifyTime must be in HH:mm 24-hour format | `reminder.invalidTime` |
| Please wait {n}s before refreshing again | `ai.refreshTooSoon` |

  Admin-only and internal errors (tiers, roles, superusers, `Unauthorized`, `Invalid date range`) stay English. Backend tests asserting old messages are updated.
- Push copy moves to `backend/src/services/pushCopy.ts`: `pushCopy(actionType, plantName, locale)` returns `{ title, body }` in `en` or `da`:
  - en: "💧 Time to water: {name}" / "Time to water {name}. Tap to open."; fertilize "🌱 Time to fertilize"; note "📝 Check-in due: {name}" / "Check in on {name} and add a note. Tap to open."
  - da: "💧 Tid til at vande: {name}" / "Tid til at vande {name}. Tryk for at åbne."; "🌱 Tid til at gøde"; "📝 Tid til et tjek: {name}" / "Tjek {name} og skriv en note. Tryk for at åbne."
  - The scheduler loads `UserSettings.locale` once per user in a tick.
- Locale kept current: on settings load, when the stored `locale` is null, the frontend saves the active language silently (same pattern as the timezone sync).

**Home weather card (finding 38)**
- The three tiles become **Rain today** · **Tonight** · **Wind** (humidity and pressure are dropped). Rain today is today's `precipitation_sum` in mm. Tonight is the coming night's low, which falls in the early hours of tomorrow: tomorrow's daily `temperature_2m_min` (index 1). The Home weather fetch adds `daily=precipitation_sum,temperature_2m_min`. The forecast advice text is unchanged (already rewritten in 3A).

## 3. Reminders follow a timezone change

- New `backend/src/modules/reminders/retime.ts`: `retimeReminders(userId, oldZone, newZone)`. For each enabled reminder of the user with a valid `notifyTime` (archived plantings included): take the local date of `nextDueAt` in `oldZone`, set `nextDueAt = atLocalTime(date, notifyTime, newZone)`. Snooze unchanged. Writes only rows whose value changed. Returns the count.
- `updateUserSettings` calls it after saving when `timezone` changed to a different valid zone (old zone = previous stored value, fallback Europe/Copenhagen). Failures are logged and do not fail the settings save.
- The 3B migration's "keep date, move time" step is refactored to share the per-reminder computation (`retimeOne(reminder, fromZone, toZone)`), keeping its tests green.
- A reminder that becomes due immediately is correct (it is that time locally); the scheduler's 24 h cooldown prevents duplicate pushes.

## 4. Feedback, loading, small items, cleanup

**Settings saved (finding 25)**
- `UserSettingsService.persist` on success with `silent === false` calls `toast.success('common.saved')`. The toast service already shows an identical message only once while it is visible, so quick successive changes give one toast.

**Loading (finding 44)**
- New `shared/components/atoms/loading.component.ts` (`app-loading`): spinner + label (default `common.loading`), `role="status"`, appears after 200 ms.
- Used on Home, Plants, plant page, Calendar, History, Forecast and Admin wherever data is awaited, replacing ad-hoc loading text. `app-load-error` stays for failures.

**Small items (finding 46 remainder)**
- `core/utils/plural.ts`: `pluralKey(key, n)` returns `{key}One` when `n === 1`, else `key` (the existing `plants.plantCountOne` / `calendar.eventCountOne` convention). Every count string without a singular gets a `{key}One` sibling in en and da: `history.subtitle`, `history.plantCount`, `plants.archiveConfirmTitle`, `reminders.dayCount`, `reminders.dueInDays`, `quickLog.logForN`, `quickLog.toast`, `home.needsAttentionBody`, `home.todayCount`; "(s)"/"(r)" forms are removed. Callers use `t(pluralKey(key, n), { n })`. `find-unused-i18n.mjs` counts `{key}One` as used when `key` is used.
- Water action colour: blue (`gw-blue` family) instead of red in `PLANT_ACTION_META`.
- History: the summary also shows "Grow next season: {answer}" when a recommendation was given, and the notes (two lines at most) when present, so a summary without ratings is visible.

**Cleanup**
- Delete `PlantService.getAgeLabel` / `getAgeShort` and the `age.*` keys.
- Delete `shared/components/atoms/today-card.component.ts` and the `reminders.alert*` keys.
- Remove the `disableAllReminders` mutation (typeDefs, resolver, tests).
- `scripts/find-unused-i18n.mjs`: also scans `backend/src` (so backend error keys count as used and `auth.`/`account.` leave `DYNAMIC_PREFIXES`); replace namespace-wide entries in `DYNAMIC_PREFIXES` with the real dynamic prefixes; delete the dead keys this reveals. The check reports 0 unused / 0 only-in-en / 0 only-in-da.

## 5. Testing

**Backend (Vitest)**
- `plantEvents`: daily 08:00 reminder in Europe/Copenhagen projected across the last Sunday of October stays 08:00 local; legacy row uses 24 h step.
- `pushCopy`: en and da for each action; scheduler sends the user's locale, fallback da.
- Error keys: a sample per area (plant not found, password too short, email taken, expired link).
- `retimeReminders`: Copenhagen → Lisbon keeps 08:00 local on the same date; unchanged zone writes nothing; legacy row untouched; target date on a DST change; `updateUserSettings` calls it only on a real change.
- `disableAllReminders` removed from the schema (schema-fields test).

**Frontend unit (Vitest)**
- `pluralKey` (1 and other counts).
- `errorKey` (known key, unknown message, network error, custom fallback).
- Weather code → label key.
- `LanguageService` sets the dayjs locale and `lang` on language change.
- Calendar: upcoming list unchanged after `nextWeek()`; Done visible only on due water/fertilize rows.

**Translations:** 0 / 0 / 0 with the narrowed prefixes.

**Phone check (360×740, throwaway account saved to a file and deleted afterwards)**
1. Calendar: Done on a due water reminder shows "Watered · Undo"; Undo restores the reminder.
2. Page to next week: "Next 7 days" is unchanged; Today button appears and returns.
3. Today is marked; weekend dates are not red.
4. Danish: calendar month and weekday names in Danish, `html[lang=da]`, Home weather card shows rain and tonight's low.
5. A settings change shows "Saved".
6. One planting reads "1 plant" / "1 plante".
7. Forgot password with an invalid address shows the Danish error.
