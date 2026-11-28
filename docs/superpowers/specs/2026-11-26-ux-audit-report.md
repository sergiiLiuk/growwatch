# GrowWatch UX Audit — Findings Report

**Date:** 2026-11-26
**Branch audited:** `refactor/plant-journal` (uncommitted working tree)
**Part of:** [Business Model and MVP](2026-11-26-business-model-mvp-design.md), sub-project 2

## Summary

The app has a sound structure and a clear visual direction, and it does not need a redesign. It does have problems that would hurt a public launch, and they cluster into six themes:

1. **Failures are silent.** Almost every load and save error is written to the console only; the user sees an empty or unchanged screen.
2. **The path to activation is broken in places.** Nothing leads a new user to a first plant, and setting a first reminder requires a detour that can fail without a message.
3. **Location cannot be set.** Weather silently falls back to Copenhagen and there is no control to change it.
4. **Text is too faint and too small** for older users reading a phone outdoors.
5. **Wording from the sensor version is still visible** ("Monitored", "Close vents", "plant voice").
6. **Every screen is styled by hand.** Only Home uses the design tokens, so buttons, pop-ups and form fields exist in many slightly different versions.

About 130 raw findings were merged into the 46 below. 9 are critical, 22 are serious and 15 are minor.

## Method and limits

| Method | Scope |
|---|---|
| Heuristic evaluation (Nielsen's ten heuristics) | All screens, in three parts |
| Cognitive walkthrough and flow mapping | Six first-time-user tasks, sign-up to archiving a harvest |
| Accessibility check | WCAG 2.2 level AA, with computed contrast ratios |
| Consistency review | Tokens, type, buttons, forms, pop-ups, wording |

All evaluation was done phone-first, by reading code. **Nothing was rendered**, so layout findings are estimates and are marked *(check on phone)*. No usability testing with real users was done. The findings marked **Verified** were re-checked against the code after the evaluation.

Severity follows Nielsen's scale: **4** critical, fix before launch; **3** serious, fix before launch where possible; **2** minor.

Paths are relative to the repository root. `FE` means `frontend/src/app`.

## Critical findings (severity 4)

> Findings 1–5 were addressed by the [pass 1 plan](../plans/2026-11-26-ux-pass-1-blockers.md) (implemented 2026-11-26, verified at phone size). Findings 6–9 remain.
>
> Findings 5, 11, 12, 13, 16, 17 and 18 were addressed by pass 2 ([design](2026-11-26-ux-pass-2-add-planting-design.md), [plan](../plans/2026-11-27-ux-pass-2-add-planting.md); implemented 2026-11-27, verified at phone size).

> Findings 6, 7, 8, 9, 10, 19, 34, 35, 36 and 41, and parts of 22, 27 and 29, were addressed by pass 3A ([design](2026-11-27-ux-pass-3a-launch-readiness-design.md), [plan](../plans/2026-11-27-ux-pass-3a-launch-readiness.md); implemented 2026-11-27, verified at phone size). The privacy policy's Railway region is still marked `[confirm before launch]`.

> Findings 14, 15, 16, 20, 21, 22, 23, 37, 39 and 40 were addressed by pass 3B ([design](2026-11-28-ux-pass-3b-plant-page-daily-use-design.md), [plan](../plans/2026-11-28-ux-pass-3b-plant-page-daily-use.md); implemented 2026-11-28, verified at phone size).
>
> Findings 24, 44 and 45 and the rest of 25, 26, 27, 38 and 46 were addressed by pass 3C-1, behaviour and language ([design](2026-11-28-ux-pass-3c1-behaviour-language-design.md), [plan](../plans/2026-11-28-ux-pass-3c1-behaviour-language.md); implemented 2026-11-28, verified at phone size).
>
> Findings 28, 29, 30, 31, 32, 33, 42 and 43 were addressed by pass 3C-2, visual system ([design](2026-11-28-ux-pass-3c2-visual-system-design.md), [plan](../plans/2026-11-28-ux-pass-3c2-visual-system.md); implemented 2026-11-28, verified at phone size at 100% and 130% text size). All audit findings are now addressed; `node scripts/check-ui.mjs` guards the visual rules.

| # | Finding | Evidence | Fix |
|---|---|---|---|
| 1 | **Google sign-in users cannot delete their account.** Deletion always checks a password; Google accounts are created with an empty one. This also breaks the promise on the privacy page. **Verified.** | `backend/src/modules/account/resolvers.ts:68-80`; `backend/src/index.ts:125`; `FE/features/settings/settings.component.ts:318-335` | For accounts without a password, confirm by typing the email address or by a fresh Google sign-in. |
| 2 | **Location cannot be set or changed.** If the location prompt is denied or unavailable, the app uses Copenhagen, labels it as real and caches it. No screen has a location control. Frost warnings can be for the wrong place indefinitely. **Verified.** | `FE/core/services/weather.service.ts:50-66, 93-104`; no control in `FE/features/settings/settings.component.ts` | Add "Garden location" to Settings (city search and "use my location"). Show "Location not set" instead of a default. Show the place name on Forecast. |
| 3 | **Failed saves show nothing.** Add, edit, archive, restore and delete of plants, logging an action, reminder changes and settings saves only log to the console. **Verified for add plant.** | `FE/features/plants/plants.component.ts:440, 485, 522`; `FE/features/plants/plant-detail.component.ts:646-658, 692-699, 820`; `FE/features/history/history.component.ts:127-146`; `FE/core/services/user-settings.service.ts:237-239` | One shared error message pattern (inline line or toast) used by every mutation; keep the entered data. |
| 4 | **Failed loads look like empty accounts.** If plants fail to load, Home and Plants say "Add your first plant". Calendar says "All clear". **Verified for plants.** | `FE/core/services/plant.service.ts:183-189`; `FE/features/home/home.component.ts:178-192`; `FE/features/calendar/calendar.component.ts:300-303` | Add a load-error state with "Try again"; send the user to sign-in when the session has expired. |
| 5 | **The add-plant sheet probably does not fit a phone screen.** It has no maximum height or scrolling, and two care-plan panels are open by default. The name and type fields may be unreachable. **Code verified; effect to check on phone.** | `FE/features/plants/plants.component.ts:244-247`; `FE/features/plants/plant-care-fields.component.ts:14, 61`; compare `FE/features/plants/harvest-summary-modal.component.ts:16` | Add maximum height and scrolling to the add, edit and care sheets; collapse the care panels by default. |
| 6 | **Secondary text fails contrast.** The grey used for most secondary text is 2.6:1 on white (4.5:1 required), about 120 uses, often at 11px: field labels, dates, the plant type line. | `FE/features/plants/plants.component.ts:29, 159, 256`; `FE/features/plants/plant-detail.component.ts:31, 116, 320` | Replace `text-gray-400` and `gw-subtle` text with `gw-muted` (7.6:1). |
| 7 | **Bottom navigation has no labels.** Five icons with no text and no accessible name; a screen reader says only "link". History uses an archive icon. **Verified.** | `FE/shared/components/shell/shell.component.ts:73-88` | Show the translated label under each icon; mark the active tab. |
| 8 | **Pop-ups are not dialogs.** None of the 14 overlays moves focus in, traps it, closes on Escape or announces itself. None has a close button. | `FE/features/plants/plants.component.ts:219-247, 318-322`; `FE/features/plants/plant-edit-modal.component.ts:12-15`; `FE/features/settings/settings.component.ts:313-315` | One shared dialog component used by all 14. |
| 9 | **Sensor-era wording is shown to users.** "Monitored", "all monitored", "Pause monitoring"; "Used to personalise the plant voice"; forecast advice "Close vents", "Secure loose panels", "closed greenhouse or polytunnel"; account deletion text mentions "reading" and "tip". | `frontend/public/i18n/en.json:57, 157-165, 174, 434-442`; `FE/features/plants/plants.component.ts:31, 165` | Rewrite for a general garden journal in both languages; compute or drop the "all monitored" header. |

## Serious findings (severity 3)

### Activation path

| # | Finding | Evidence | Fix |
|---|---|---|---|
| 10 | **Unverified users are locked out at the next password sign-in**, and the session token lasts 7 days. The Home banner does not show the address or the consequence. **Verified** (token renewal not checked). | `backend/src/modules/auth/resolvers.ts:57-62`; `backend/src/auth.ts:19`; `FE/features/home/home.component.ts:53-66` | Either allow unverified sign-in, or state the address and deadline after sign-up and in the banner. |
| 11 | **"Add a plant" on Home does not open the form.** It opens the Plants page, whose empty state has no button; the real button is small and top-right. | `FE/features/home/home.component.ts:186-189, 232-237`; `FE/features/plants/plants.component.ts:47-51, 129-132` | Open the add sheet directly; put a primary button in the empty state. |
| 12 | **The add-plant form is long and strict.** Three required fields, the date starts empty, the submit button is disabled with no hint which field is missing. | `FE/features/plants/plants.component.ts:254-298, 398, 449-453` | Default the date to today and the name to the type; mark required fields; move the care plan out of the add flow. |
| 13 | **The crop list is closed.** 22 types, no "Other", and the type cannot be changed later. Carrots, potatoes, beans, onions and flowers cannot be added. **Verified.** | `FE/core/services/plant.service.ts:9-14`; `FE/features/plants/plant-edit-modal.component.ts:31-41` | Add "Other / not listed" and allow type changes. Needs a backend change too. |
| 14 | **Reminders are hidden until push is on.** The plant page shows only a link to Settings, with no explanation of the permission and no way back. **Verified.** | `FE/features/plants/plant-detail.component.ts:223-287` | Always show the reminder rows; ask for notification permission in place on the first toggle. |
| 15 | **Turning on push can fail without a message.** The result of the permission request is discarded. **Verified.** | `FE/features/settings/settings.component.ts:442-449`; `FE/core/services/push.service.ts:35-58` | Show a message for denied, blocked or failed, with steps to allow notifications in phone settings. |
| 16 | **"How often" in the care plan looks like a schedule but creates no reminder**, and has no daily option. | `FE/features/plants/plant-care-fields.component.ts:6, 37-50`; `FE/features/plants/plant-detail.component.ts:702-709` | Pre-fill the reminder from the care plan, or merge the two. Add "every day". |
| 17 | **Home says "You're all caught up" when no reminders exist**, and also while reminders are loading or failed to load. | `FE/features/home/home.component.ts:135-149, 366, 418` | Show a next-step card ("Set a watering reminder for …") when the user has no reminders. |
| 18 | **Onboarding is passive.** Three slides end on Home; the location prompt fires underneath with no explanation. | `FE/features/onboarding/onboarding.component.ts:23-70`; `FE/features/home/home.component.ts:31-33, 422-425` | End on "Add my first plant"; ask for location from an explicit weather-warnings step. |
| 19 | **First launch shows Sign in**; sign-up is a 12px link. | `FE/core/guards/auth.guard.ts:8-9`; `FE/features/auth/login.component.ts:106-109` | Give "Create account" equal weight, or send new devices to the landing page or registration. |

### Everyday use

| # | Finding | Evidence | Fix |
|---|---|---|---|
| 20 | **Logging an action gives weak feedback.** One tap logs with no confirmation and no undo; a double tap logs twice. The quick-log sheet already has the right pattern. | `FE/features/plants/plant-detail.component.ts:295-301, 630-653` | Show "Watered · Undo" and ignore repeat taps while saving. |
| 21 | **The plant page puts logging below the fold.** A tall pinned card, then Care plan and Reminders, come before "Log action". *(check on phone)* | `FE/features/plants/plant-detail.component.ts:72, 182, 225, 290` | Pin only a slim name bar; move "Log action" to the top. |
| 22 | **Deleting is easier to find than archiving.** Both ⋮ menus offer "Remove plant" (permanent) and no Archive; the dialog does not say it cannot be undone. | `FE/features/plants/plants.component.ts:179-193, 326-339`; `FE/features/plants/plant-detail.component.ts:43-62, 445-458` | Add Archive to both menus; make the delete dialog say "permanently" and offer "Archive instead". |
| 23 | **Archiving from the plant page forces three ratings.** A plant that died cannot be archived without a taste score. Bulk archive skips ratings with no way to add them later. | `FE/features/plants/harvest-summary-modal.component.ts:88-92, 124`; `FE/features/plants/plants.component.ts:429-441` | Make ratings optional with "Skip"; offer "Rate harvest" in History. |
| 24 | **The Calendar can only be looked at.** No "done", "add reminder" or "log care" for a day. The "Next 7 days" list is wrong after paging to another week. | `FE/features/calendar/calendar.component.ts:134-155, 280-299` | Add a Done action and an Add-reminder button; load the upcoming list from today's date. |
| 25 | **Settings save without confirmation and keep rejected values on screen.** | `FE/core/services/user-settings.service.ts:146-156, 237-239` | Roll back on failure; show a short saved or failed message. |
| 26 | **History restore and delete fail silently**, and a successful restore gives no confirmation. | `FE/features/history/history.component.ts:127-146` | Error line in the dialog; "Restored · Undo" on success. |
| 27 | **Languages are mixed.** dayjs never gets a locale, so its month and weekday names are always English. Registration errors, weather labels and some backend errors are hard-coded English. The verification email is always sent in Danish. The page language attribute stays "en". **dayjs and lang verified.** | `FE/features/calendar/calendar.component.ts:330-355`; `FE/features/auth/register.component.ts:164-195`; `FE/core/services/weather.service.ts:26-38`; `backend/src/modules/auth/resolvers.ts:176`; `frontend/src/index.html:2` | Set the dayjs locale and the page language with the app language; move the strings to the translation files; pass the locale to registration. |

### Readability, touch and forms

| # | Finding | Evidence | Fix |
|---|---|---|---|
| 28 | **Text is too small.** About 120 uses of 10–11px text for real content; sizes are in pixels, so the phone's font-size setting does not scale them. | `FE/features/home/home.component.ts:92-100, 217`; `FE/features/plants/plant-detail.component.ts:300` | Minimum 12px for captions and 14–16px for body, in rem. |
| 29 | **Primary buttons and error text are just under the contrast threshold.** White on the main green is 4.25:1; red error text is 3.8:1. | `FE/features/plants/plants.component.ts:43, 296`; `FE/features/auth/login.component.ts:76` | Use `gw-green-dark` for buttons (6.5:1) and `gw-red-dark` for red text (6.5:1). |
| 30 | **Many touch targets are too small.** Reminder switch 36×20, password eye 18×18, trash icons 24, card menu 28, text-only 11px buttons. | `FE/features/plants/plant-detail.component.ts:243-248, 322-323`; `FE/features/auth/login.component.ts:68-71` | Minimum 44×44 hit area on every control. |
| 31 | **Form fields are not tied to their labels**, and about 20 inputs show no visible focus. | `FE/features/plants/plants.component.ts:62-64, 256-279`; `FE/features/auth/login.component.ts:44-67` | One shared field component with label, border and focus ring. |
| 32 | **Icon-only buttons and custom controls have no accessible name or state.** Switches, star ratings, steppers, menus, the plant card (a clickable `div`). Errors and confirmations are not announced. | `FE/features/settings/settings.component.ts:64-69`; `FE/features/plants/plants.component.ts:143-151, 167-170`; `FE/features/plants/harvest-summary-modal.component.ts:30-38` | Add labels, roles and state; make the plant card a link; announce errors and status. |
| 33 | **Functional icons are nearly invisible.** Pale grey icons at 1.5:1 for delete and menu buttons. | `FE/features/plants/plant-detail.component.ts:323, 345`; `FE/features/history/history.component.ts:62` | Use a grey of at least 4.5:1 for functional icons. |

### Launch polish

| # | Finding | Evidence | Fix |
|---|---|---|---|
| 34 | **A Debug section is shown to every user**, and About says "0.1.0 MVP". **Verified.** | `FE/features/settings/settings.component.ts:214, 238-269` | Show Debug to superusers only; drop "MVP". |
| 35 | **The privacy page does not match the app.** It says location is "saved in Settings" (no such control) and that export is "by email" (there is a button). Its list of where data is stored should be checked against the real hosting. **Text verified.** | `frontend/public/i18n/en.json:9` | Correct it as part of the planned privacy update. |
| 36 | **Google sign-up skips the terms checkbox**, and the Google button may fail to appear on Register. *(check on phone)* | `FE/features/auth/register.component.ts:137-161` vs `FE/features/auth/login.component.ts:143-157` | Add consent text by the Google button; reuse the login screen's button-loading logic. |
| 37 | **Reminder time is ambiguous.** A blank time fires at whatever time the reminder was enabled; a set time is interpreted in the server's timezone. Matters for users outside Denmark's timezone. **Comment in code verified.** | `backend/src/modules/reminders/schedule.ts:1-10`; `FE/features/plants/plant-detail.component.ts:261-264` | Default to 08:00 and evaluate in the user's timezone. |
| 38 | **Forecast advice assumes a greenhouse**, and the Home weather card shows air pressure instead of rain or the overnight low. | `frontend/public/i18n/en.json:433-442`; `FE/features/home/home.component.ts:89-101` | Rewrite the advice for all growers; show rain and tonight's low. |
| 39 | **The same action has different names.** Remove and Delete; Unarchive and Restore; "History" means the care log on the plant page and archived plants in the navigation; Archive and Harvest are tangled. | `frontend/public/i18n/en.json:32-35, 166, 178-180, 231-285, 482-491` | Delete for permanent, Archive and Restore for reversible; "Care log" on the plant page. |
| 40 | **Back links are fixed routes.** The plant page always returns to "My plants", even when opened from Calendar, Home or History. | `FE/features/plants/plant-detail.component.ts:30-33, 546`; `FE/features/forecast/forecast.component.ts:27-30` | Shared back button that goes to the previous screen. |
| 41 | **No links to Privacy, Terms, help or contact in Settings.** | `FE/features/settings/settings.component.ts:273-310` | Add rows in the Account tab. |

## Minor findings (severity 2)

These can wait for the later redesign unless the related screen is being changed anyway.

| # | Finding |
|---|---|
| 42 | Styling is hand-written per screen: about 9 primary, 8 secondary and 6 destructive button styles; 14 pop-ups in 3 layouts with different button order; 3 switch implementations; 12 pixel text sizes; raw greys used about 458 times against 41 uses of the neutral tokens. |
| 43 | Page titles, card corners, sticky headers and page widths differ between screens; only Forecast uses the shared page container. |
| 44 | Loading is shown four different ways; the plant page shows "Plant not found" while loading; several screens have no loading indicator. |
| 45 | Calendar details: the "▼" by the month jumps to this week instead of opening a picker; today is not marked; done and upcoming differ only by dot colour; weekend dates are red. |
| 46 | Smaller items: deleting a log entry has no undo; quick-log undo lasts 5 seconds and the sheet has no close button; the history list on the plant page is capped at 5 with no "see all"; "1 days" and "1 plants" plurals; Water is highlighted red; onboarding's "seen" flag is per device; dead atoms, tokens, icons and translation keys remain, and the translation check hides dead keys because whole namespaces are listed as dynamic. |

## What works well and should be kept

- **Quick-log sheet:** pick an action, plants preselected, a button that says what it will do, and a success banner with Undo. The model for the rest of the app.
- **One-tap logging** with "last done" captions on the plant page.
- **Sign-in errors:** specific, translated, with an inline resend action.
- **Home "Needs attention" card:** names the action, the plant and how overdue it is.
- **Weather warnings and forecast cards:** plain language, each risk paired with an action.
- **Confirm dialogs for deleting a plant and bulk archive:** named, verb-labelled, large targets.
- **Archive framing:** "Season over? Archive and keep the history", reversible.
- **Phone-suited calendar week strip** and plant list tools (search, type chips, pull-to-refresh).
- **Technical basics:** zoom is not blocked, nearly all controls are real buttons and links, sign-in fields have correct types and autocomplete, the design tokens themselves have good contrast.

## Recommended approach to the fixes

### Three shared building blocks

Most findings repeat across screens. Building these three first removes the repetition:

1. **Dialog and button set.** One pop-up shell (title, close, fixed button order, focus handling) and four button variants. Addresses findings 8, 22, 29, 30 and 42.
2. **Form field kit.** One field component with label, visible border, focus ring and error line, plus one switch. Addresses findings 12, 31, 32 and part of 3.
3. **Page layout and feedback.** One page header with title and back button, one loading state, one error state, one toast. Addresses findings 3, 4, 20, 25, 26, 40, 43 and 44.

A colour and size pass in `frontend/src/styles.css` plus a search-and-replace addresses findings 6, 28, 29 and 33.

### A shorter path to activation

Today, sign-up to "first plant added and first reminder set" takes roughly 9 screens and 25 taps. A realistic target is 4 screens and 8–9 taps:

1. **Create account.** Then: "We sent a link to x@y."
2. **"What are you growing?"** replaces the three slides: type chips prefill the name, the date defaults to today, a count stepper.
3. **"Remind me to water {name}"**: every 2 days at 08:00, prefilled, one button that requests notification permission in place and reports failure.
4. **Land on the plant page** with "Water" as the first control and a one-line card to turn on frost warnings (location, with manual city entry).

This addresses findings 11 to 19.

## Phone-view check (added after the audit)

The local app was run in headless Chrome at 360×740 with a throwaway account (deleted afterwards). This is a browser at phone size, not a physical phone.

| Item | Result |
|---|---|
| Add-plant sheet (finding 5) | **Confirmed, and it blocks adding a plant.** The sheet is 1020px tall in a 740px screen and does not scroll. Its top is 279px above the screen: the name field and the type selector are unreachable, and the submit button stays disabled without them. It would overflow any screen shorter than about 1020px. |
| Pinned card on the plant page (finding 21) | Partly confirmed. The card is 228px tall and stays pinned. The first row of "Log action" (Water, Fertilize, Prune) is visible without scrolling; the second row is cut by the navigation bar. |
| Plants header | The three buttons fit, but "Quick log" and "+ Add plant" wrap to two lines and the subtitle wraps under the title. |
| History row | Confirmed. The details line wraps to three lines and the plant code is truncated to one letter. "1 archived plants" and "1 plants" are shown. |
| Home with location denied (finding 2) | Confirmed. The weather card shows "Copenhagen" as if it were the user's location. |
| Home wording (findings 9, 17) | Confirmed. "Close vents tonight" is shown, and "You're all caught up" appears with no reminders set. |
| Water highlighted red | Confirmed. |
| Google button on Register (finding 36) | Not testable locally, because Google sign-in is not configured in the local environment. |

Still to check on a physical phone: readability of small grey text outdoors, and the Google button on Register in production.

## Computed contrast (main pairs)

| Pair | Ratio | Required | Result |
|---|---|---|---|
| Body text on page background | 17.0 | 4.5 | Pass |
| `gw-muted` on white | 7.6 | 4.5 | Pass |
| `gray-500` on white | 4.8 | 4.5 | Pass |
| `gray-400` on white (most secondary text) | 2.6 | 4.5 | Fail |
| `gw-subtle` on white | 2.6 | 4.5 | Fail |
| `gray-300` icons on white | 1.5 | 3.0 | Fail |
| White on `gw-green` (primary button) | 4.25 | 4.5 | Fail |
| White on `gw-green-dark` | 6.5 | 4.5 | Pass |
| `gw-red` on white (error text) | 3.8 | 4.5 | Fail |
| `gw-red-dark` on white | 6.5 | 4.5 | Pass |
| `gw-amber-dark` on amber-light | 4.5 | 4.5 | Pass, no margin |
| Chip and input borders on white | 1.2 | 3.0 | Fail |
