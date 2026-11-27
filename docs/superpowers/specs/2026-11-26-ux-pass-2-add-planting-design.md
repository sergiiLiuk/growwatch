# UX Pass 2: Crop-First "Add a Planting" and the Activation Path — Design

**Date:** 2026-11-26
**Status:** Approved by the owner (2026-11-27)
**Builds on:**
- [Plant model review](2026-11-26-plant-model-review.md): recommendations R1–R4
- [UX audit report](2026-11-26-ux-audit-report.md): findings 5, 11, 12, 13, 16, 17, 18
- [Business model and MVP](2026-11-26-business-model-mvp-design.md): activation = sign-up, first plant, first care action, first reminder

Mockups from the brainstorming session are in `.superpowers/brainstorm/2509-1795725937/content/` (`add-flow-approach.html`, `home-next-step.html`).

## Goal

Shorten the path from sign-up to "first planting added and first reminder set" from roughly 9 screens and 25 taps to 3 screens and about 4 taps, and make every later planting use the same quick flow. An entry in GrowWatch becomes a **planting**: a crop (optionally a variety), how many plants, when, and whether started from seed or seedling.

## Decisions

| # | Decision |
|---|---|
| 1 | Scope: plantings wording, crop-first add flow, "Other" crop, first reminder inside the flow, first-run path, Home next-step card. |
| 2 | The add flow is a page with two full-screen steps (crop, then details), used for both the first planting and later ones. The add-plant bottom sheet is removed. |
| 3 | Data: add `OTHER` crop type with free-text `cropName`; add optional `variety` and `startedFrom`. `name` stays required in the API and is filled in by the app. No data migration. |
| 4 | The crop can be changed when editing a planting. |
| 5 | The first reminder uses the existing reminder system (water, chosen interval, 08:00). Notifications are best-effort; the reminder is saved either way. |
| 6 | New accounts with no plantings go straight to the add flow after sign-up. The three onboarding slides are removed. |
| 7 | Home shows a next-step card when there are no plantings or no reminders, instead of "You're all caught up". |
| 8 | Navigation and page titles keep the word "Plants". Sensor-era wording ("Monitored") is left for pass 3. |

## Out of scope

- Plant page restructure, and replacing the care plan with reminders on the plant page (pass 3).
- Reminder times evaluated in the user's timezone (audit finding 37, pass 3). Until then 08:00 is server time.
- Email-verification wording (finding 10, pass 3).
- Location/beds, progress based on seed or seedling, harvest amounts (after the user test).
- Requesting notification permission anywhere except the add flow (the plant page keeps its current behaviour until pass 3).

## 1. Data model

### Plant

| Field | Change |
|---|---|
| `type` | Enum gains `OTHER`. |
| `cropName` | New, optional string, max 40 characters. Required when `type` is `OTHER`, ignored (stored as null) otherwise. |
| `variety` | New, optional string, max 40 characters. |
| `startedFrom` | New, optional enum `seed` or `seedling`. |
| `name` | Still required by the API. The app sends a generated display name (see below). Existing plantings keep their stored name. |
| `createdAt` | Now returned by the API (already stored), so the crop picker can put recent crops first and Home can name the most recently added planting. |
| `code` | Unchanged rule: 3-letter prefix of the type plus a sequence. `OTHER` gives `OTH-01`, `OTH-02`. Changing the crop on edit keeps the existing code. |

Backend changes are in `backend/src/plantTypes.ts`, `backend/src/models.ts` and `backend/src/modules/plants/{typeDefs,resolvers}.ts`:
- `addPlant` and `updatePlant` accept `cropName`, `variety` and `startedFrom`.
- `OTHER` with an empty or missing `cropName` is rejected with `plant.cropNameRequired`.
- `updatePlant` already takes `type`; the resolver must accept a changed type.
- Trim `cropName` and `variety`; store empty strings as null.

### Display name

Generated in the app from the crop label in the user's current language:

| Input | Display name |
|---|---|
| Tomato, variety "Sungold" | `Tomatoes · Sungold` |
| Tomato, no variety | `Tomatoes` |
| Other, crop "Carrot", variety "Nantes" | `Carrot · Nantes` |
| Other, crop "Carrot" | `Carrot` |

Crop labels for display names use a new plural translation set (`cropPlural.TOMATO` = "Tomatoes" / "Tomater"), so the existing singular `plantTypes.*` labels stay as they are for the type itself. `OTHER` uses `cropName` as typed.

Lists keep showing the stored `name`. For new plantings that is the generated display name; plantings created before pass 2 keep the name the user typed.

### First reminder

Step 2's "Remind me to water" choice maps to the existing `setReminder(plantId, 'water', intervalDays, enabled: true, notifyTime: '08:00')`:

| Choice | `intervalDays` |
|---|---|
| Daily | 1 |
| Every 2 days (default) | 2 |
| Twice a week | 3 |
| Weekly | 7 |
| Off | no reminder created |

The add-plant care plan ("How often", "How much water") is not part of the new flow. Existing care-plan data stays and remains editable on the plant page.

## 2. Screens and flow

### `/plants/new` — two steps

**Step 1: "What are you growing?"**
- Search box filtering crops by translated label.
- Grid of crop tiles (emoji + label). Crops the user has planted before come first, in order of most recent; the rest follow in the existing type-group order; "Other…" is last.
- Tapping a crop goes to step 2.
- Tapping "Other…" shows a text field "What crop?" in place; "Continue" goes to step 2 and is disabled until a name is entered (hint: "Name your crop").

**Step 2: details** (title: crop emoji and plural label, e.g. "🍅 Tomatoes")
- Variety: optional text, placeholder "e.g. Sungold".
- How many plants: stepper, default 1, minimum 1. Hint: "Plants of the same kind, planted together".
- Planted on: date, default today.
- Started from: two chips, Seed / Seedling, none selected by default; tapping the selected one clears it.
- Remind me to water: chips Daily / Every 2 days / Twice a week / Weekly / Off, default Every 2 days.
- Primary button: "Add tomatoes" (crop name in the button).

**Navigation within the flow**
- Back from step 2 returns to step 1 with the crop still chosen.
- Back from step 1 returns to where the user came from (`Location.back()`, falling back to `/plants`).
- Opening `/plants/new` at step 2 without a crop (e.g. after a refresh) shows step 1.

**After "Add"**
1. Save the planting (`addPlant`).
2. If a reminder was chosen: save it (`setReminder`). Then, if notifications are not on and the browser supports them, request permission (`PushService.subscribe()`); this runs directly from the user's tap.
3. Navigate to the new planting's page and show a success toast:
   - reminder set, notifications on: "Tomatoes added. Next watering: Saturday 08:00"
   - reminder set, notifications off or refused: "Tomatoes added. Reminders will show in the app."
   - no reminder: "Tomatoes added."

### Entry points

| From | To |
|---|---|
| Plants page "+ Add planting" | `/plants/new` |
| Plants page empty state | New primary button "Add your first planting" → `/plants/new` |
| Home next-step card | `/plants/new` |
| After sign-up (email or Google), account has no plantings | `/plants/new?welcome=1` |

With `?welcome=1`, step 1's heading is "Welcome! What are you growing?" and a "Skip for now" link goes to Home. Existing users signing in are not redirected.

### Edit planting

The existing edit sheet gains the crop (same crop list as a select, plus "Other" with a name field) and variety. Saving regenerates the display name only when the crop or variety changed, so a name a user typed before pass 2 is not overwritten by an unrelated edit.

### Removed

- The add-plant sheet in `plants.component.ts` and its form state.
- `features/onboarding/onboarding.component.ts`, its use on Home, `hasOnboarded`/`resetOnboarding` and the `growwatch-onboarded` storage key, and the `onboarding.*` translation keys.
- The `plants.countHint` ("plant voice") key.

### Code layout

| File | Responsibility |
|---|---|
| `plant.service.ts` (`PLANT_TYPE_OPTIONS`) and `plant-styles.ts` | Crop catalogue (type, group, emoji). `OTHER` gets a style but is not in the options list; the picker always adds it last |
| `core/utils/planting.ts` (new) | Pure functions: `displayName`, `sortCropsForPicker`, `reminderIntervalFor`, `homeNextStep` |
| `features/plants/add-planting/add-planting.page.ts` (new) | Route component: step state, form state, save sequence |
| `features/plants/add-planting/crop-picker.component.ts` (new) | Step 1 UI |
| `features/plants/add-planting/planting-details.component.ts` (new) | Step 2 UI |
| `plant.service.ts` | `add`/`update` accept the new fields |

## 3. Home

Home's status card chooses one of four states (logic in `homeNextStep`):

| State | Condition | Card |
|---|---|---|
| No plantings | no active plantings | "Add your first planting" with button "What are you growing?" → `/plants/new` |
| No reminders | plantings exist, none has an enabled reminder | "Set a watering reminder" naming the most recently added planting, button "Set reminder" → that planting's page |
| All caught up | reminders exist, none due today | Existing card, plus "Next: water {name} on {day}" for the soonest reminder |
| Needs attention | reminders due today or overdue | Existing card, unchanged |

While plantings or reminders are still loading, no status card is shown (no false "all caught up").

## 4. Wording

| Where | Before | After |
|---|---|---|
| Plant card title | free-typed name | display name (`Tomatoes · Sungold`) |
| Plant card details | `Tomato · 7 months old · ×6` | `6 plants · planted 1 Apr` |
| Add button | `+ Add plant` | `+ Add planting` |
| Count hint | "Used to personalise the plant voice" | "Plants of the same kind, planted together" |
| Navigation, page titles | Plants / My plants | unchanged |

All new strings are added to both `en.json` and `da.json`; `find-unused-i18n.mjs` must report 0/0/0.

## 5. Errors

| Situation | Behaviour |
|---|---|
| Saving the planting fails | Error toast (pass 1 pattern); stay on step 2 with all choices kept |
| Planting saved, reminder fails | Navigate to the planting; toast "Tomatoes added, but the reminder couldn't be set. You can set it on this page." |
| Notification permission refused or unsupported | Planting and reminder saved; toast says reminders will show in the app |
| "Other…" with empty name | Continue disabled with hint |
| Server receives `OTHER` without `cropName` | `plant.cropNameRequired` |
| Crop list fails to render a recent crop that no longer exists in the catalogue | Ignored; catalogue order is used |

## 6. Testing

**Backend (Vitest):**
- `addPlant` with `variety`, `startedFrom`, and with `OTHER` + `cropName`; fields returned by `plants`.
- `OTHER` without `cropName` rejected; `cropName` ignored for non-`OTHER` types.
- `updatePlant` can change the type; the code is kept.
- A planting created without the new fields still loads.
- `OTHER` code is `OTH-01`.

**Frontend unit tests:**
- `displayName` for each row of the display-name table.
- `sortCropsForPicker`: recent crops first, most recent first, `OTHER` last, search filter on translated labels.
- `reminderIntervalFor` for each choice.
- `homeNextStep` for each of the four states and the loading case.

**Phone-size check (360×740, throwaway account, deleted afterwards):**
- Register → lands on step 1 with the welcome heading → tap Tomato → step 2 → Add → lands on the planting page; reminder saved with interval 2.
- "Skip for now" → Home shows "Add your first planting".
- "Other…" → "Carrot" → Add → card shows "Carrot", code `OTH-01`.
- Both steps fit without page overflow, including with the keyboard open on the variety field.
- Danish: step headings, chips and Home cards translated.
- Edit a planting's crop from Tomato to Pepper; display name updates.

**Translations:** 0 unused, 0 only-in-en, 0 only-in-da.

## Audit findings closed by this pass

5 (add sheet overflow, now removed), 11 (Home "Add" did not open a form), 12 (long, strict add form), 13 (closed crop list, type locked), 16 (care-plan frequency created no reminder: replaced in the add flow), 17 (false "all caught up"), 18 (passive onboarding).
