# UX Pass 3A: Launch Readiness — Design

**Date:** 2026-11-27
**Status:** Approved by the owner (2026-11-27)
**Builds on:** [UX audit report](2026-11-26-ux-audit-report.md); passes 1 and 2 (commits ca16f55, 0b024ca)

Pass 3 was split into three passes. **3A (this document)** fixes what a new user from the Play Store meets first, plus legal and trust issues. **3B** covers the plant page and daily use (findings 14, 15, 20–23, 37, 39, 40). **3C** covers consistency and polish (findings 24–33, 38, 42–46).

## Goal

A stranger installing the app sees a sign-up screen first. They can read every screen, including labelled navigation and text that passes contrast. They can use every pop-up with a keyboard or screen reader. They meet no sensor-era wording. They are never locked out for not verifying their email. They can find the privacy policy, terms and contact from Settings, and that policy is accurate.

## Decisions

| # | Decision |
|---|---|
| 1 | Unverified accounts can always sign in; verification is a reminder only (finding 10). |
| 2 | A device that has never signed in opens Create account; later visits open Sign in (finding 19). |
| 3 | "Monitored" is removed from the app; the database field stays, unused (finding 9). |
| 4 | One shared dialog component built on the native `<dialog>` element replaces all hand-made overlays (finding 8). |
| 5 | Fonts are self-hosted; Google is contacted only by people who choose Google sign-in. |
| 6 | Hosting facts for the privacy policy: MongoDB Atlas, AWS Stockholm (eu-north-1), confirmed in the Atlas console. Railway region unknown: marked `[confirm before launch]`. |

## Findings closed

6, 7, 8, 9, 10, 19, 34, 35, 36, 41; parts of 22 (delete wording), 27 (register strings, verification email language) and 29 (button and error colours); the pass 2 leftover "Plants header wraps at 360px".

## Out of scope

- Archive in the ⋮ menus and optional harvest ratings (finding 22–23, pass 3B).
- Text sizes, touch targets beyond the dialog and nav, form-field kit (findings 28, 30–33, pass 3C).
- Removing the `monitored` field and `setPlantMonitored` from the backend.
- Changing the Railway region.

## 1. Shared dialog

New `frontend/src/app/shared/components/dialog/dialog.component.ts`, selector `app-dialog`.

| API | Meaning |
|---|---|
| `open` (input, boolean) | Calls `showModal()` when it becomes true and `close()` when it becomes false. |
| `title` (input, string, required) | Rendered as the dialog heading and used for `aria-labelledby`. |
| `subtitle` (input, string, optional) | Rendered under the title and used for `aria-describedby`. |
| `variant` (input, `'sheet'` or `'center'`, default `'center'`) | `sheet` is a bottom sheet with a drag handle on screens under 640px and a centred card above. `center` is always a centred card. |
| `closed` (output) | Emitted on Escape, ✕ button or backdrop tap. The parent decides whether to close, by setting `open` to false. |
| content | Default slot for the body; `[dialog-actions]` slot for the footer. |

**Behaviour**
- Escape is intercepted through the `cancel` event. Its default is prevented, `closed` is emitted, and the parent decides. A dialog that is saving can ignore the request.
- A tap on the backdrop is a click whose target is the `<dialog>` element itself.
- When the dialog closes, focus returns to the element that had focus before it opened.
- Body scroll lock comes from the native modal. Content scrolls inside, with max height 90dvh.

**Footer**
- The secondary button is on the left and the primary on the right. Every button is at least 44px tall.
- Shared button classes go in `styles.css`:
  - `btn-primary`: `gw-green-dark` background, white text
  - `btn-secondary`: white with border
  - `btn-danger`: `gw-red-dark` background
- Each of these meets 4.5:1 or better.

**Overlays moved to it (13).** Each keeps its own state signals and logic; only the outer markup changes. Cancel moves to the left where the primary was first.

| File | Dialog | Variant |
|---|---|---|
| plant-edit-modal | Edit planting | sheet |
| plant-care-modal | Care plan | sheet |
| plant-note-modal | Add note | sheet |
| harvest-summary-modal | Harvest summary | sheet |
| quick-log-sheet | Quick log (gains a ✕) | sheet |
| plants.component | Remove planting; Archive selected | center |
| plant-detail.component | Remove planting | center |
| history.component | Delete archived planting | center |
| settings.component | Delete account; Disable push | center |
| admin.component | Add/edit user; Delete user | sheet; center |

Each remove or delete dialog says the deletion is permanent. New keys `plants.removeBodyPermanent` and `history.deleteBodyPermanent` are added if the current text doesn't say so.

The floating "Archive N" bar and the ⋮ popover menus are not dialogs and stay as they are.

## 2. Navigation labels

`shell.component.ts`:
- **Mobile bottom bar:** each icon has its label underneath (12px, `gw-muted`, green when active). Each link has `aria-current="page"` when active.
- **Desktop rail:** each link has an `aria-label` and keeps its `title` tooltip.
- **Labels:** they come from translation keys, not hard-coded English. New keys: `nav.calendar`, `nav.history`, `nav.settings`, `nav.admin` (existing: `nav.home`, `nav.plants`, `nav.logout`).

## 3. Contrast

- Across `frontend/src/app`, text uses of `text-gray-400` (124), `text-gray-300` (6) and `text-gw-subtle` (3) become `text-gw-muted`. `placeholder:` and `disabled:` variants and non-text uses (borders, backgrounds, icons in a disabled state) are left as they are.
- Red error text (`text-gw-red`, `text-red-500`, `text-red-600`) becomes `text-gw-red-dark`.

## 4. "Monitored" and wording

**Removed from the frontend**
- **Labels:** the card badge "Monitored"/"Paused", the Home strip status line, and the "· all monitored" header text.
- **Menus and styling:** the "Pause/Resume monitoring" menu items (Plants and plant page), and the plant page's paused styling and "Monitoring is paused" line.
- **Code:** `PlantService.setMonitored`.
- **Behaviour change:** Quick log's targets are all active plantings, so its `p.monitored` filter goes.

**Backend:** `smartTip.ts` selects active plantings (`archived ≠ true`) without the `monitored` filter. The field, mutation and tests stay.

**Rewritten keys (en; da equivalents written to match)**

| Key | New English |
|---|---|
| `forecast.action.frost` | → Cover or bring in cold-sensitive plants tonight (tomatoes, peppers, basil). |
| `forecast.action.heat` | → Water early in the morning and give young plants some shade. |
| `forecast.action.wind` | → Stake tall plants and move pots out of the wind. |
| `forecast.risk.heatWarn` | Highs of {{ max }}°C will stress most crops. |
| `forecast.risk.windSevere` | Keep the existing first part; replace "high risk of structural damage" with "can snap stems and knock over pots". |
| `settings.deleteAccountDescription` | Permanently remove your account and all your plantings, care log, reminders and settings. This can't be undone. |
| `admin.deleteConfirmBody` | This removes the user account but keeps their plantings. |
| `quickLog.allSelectedHint` | All plantings selected. Tap to deselect. |

The register page's hard-coded errors move to keys:
- `auth.fillAllFields`
- `auth.acceptTermsRequired`
- `auth.passwordTooShort`
- `auth.passwordsDontMatch`

The fallback "Registration failed" uses `auth.registerFailed` and "Google sign-in failed" uses `auth.googleFailed`.

Keys left unused by these changes are deleted. The `monitoring` keys are among them.

## 5. Sign-up and sign-in

**Verification as a reminder (finding 10)**
- **Backend:** `login` no longer throws `auth.emailNotVerified`. `register` gains an optional `locale: String` argument ('en' or 'da', anything else falls back to 'da'), passed to `issueVerificationEmail`.
- **Frontend:**
  - `AuthService.register` sends the active language.
  - The login page's "not verified / resend" branch and its keys are removed.
  - The Home banner reads `home.verifyEmailHintAddress` = "Confirm your email: we sent a link to {{ email }}." with the existing "Send again".

**First launch (finding 19)**
- **Device flag:** new key `STORAGE_KEYS.HAS_SIGNED_IN = 'growwatch-has-signed-in'`. It is set to `'1'` after every successful login, register and Google sign-in. Logout and account deletion do not clear it: it describes the device, not the account.
- **Guard:** `auth.guard.ts` sends a signed-out visitor to `/login` when the flag is set, and to `/register` otherwise.
- **Register page:** "Already have an account? **Sign in**" at the top, 14px.
- **Login page:** the "New to GrowWatch? **Create account**" link becomes 14px.
- **Docs:** the `CLAUDE.md` storage-key list gains the new key.

**Google consent and button (finding 36)**
- Under the Google button on Register and on Login: `auth.googleConsent` = "By continuing with Google you accept the {{terms}} and {{privacy}}." The two links open `/terms` and `/privacy`. The template renders the sentence in parts so the links are real anchors.
- The Register page renders the Google button through the same polling helper Login uses. The helper moves into `gsi-helper.ts` as `renderGsiButtonWhenReady(host selector, options)`. Remove `console.log` noise in that path.

## 6. Settings and legal pages

- **Debug section:** shown only when `auth.isSuperuser()`.
- **About:** shows `0.1.0`.
- **Account tab:** a new card, "Help & legal" (`settings.helpLegal`), with rows:
  - Privacy policy → `/privacy` (`settings.privacyPolicy`)
  - Terms → `/terms` (`settings.terms`)
  - Contact → `mailto:` the contact address already published in `privacy.body` (`settings.contact`)
- **Legal pages:** the back link reads `legal.back` = "Back". It calls `Location.back()` when there is in-app history, otherwise it navigates to `/login`.

**Privacy text changes** (`privacy.body`, en and da; `privacy.lastUpdated` = 27 November 2026 / 27. november 2026):
- **Data we collect:**
  - Add "display name (optional)".
  - Location becomes "latitude and longitude, saved when you choose a town or use your device's location (Settings or Home); used only for local weather and frost/heat/wind warnings".
  - Plants: add "crop name, variety, seed or seedling".
- **Lawful basis:** location consent reads "location (you choose to set it)".
- **Where it's stored:**
  - MongoDB Atlas, AWS Stockholm, Sweden (EU)
  - Railway (backend hosting), region **[confirm before launch]**
  - Vercel (website and API proxy)
  - Resend (EU/Ireland)
  - Anthropic (selected accounts only)
  - Open-Meteo (coordinates only)
  - OpenStreetMap Nominatim (coordinates, to show your town's name)
  - Google (only if you use "Sign in with Google")
  - your browser maker's push service (only if you turn on notifications)
- **Your rights:** Access and Portability read "download a JSON file of your data from Settings → Account".

**Terms text:** "Weather forecasts and AI care tips may be wrong." (remove the stray comma), and `terms.lastUpdated` updated.

The `[confirm before launch]` marker is intentional. The phone check reports it and the launch checklist must clear it.

## 7. Fonts

- Add the dependency `@fontsource-variable/inter` and `@import` it in `styles.css`.
- Remove the three Google Fonts lines from `index.html`.
- The `font-family` declaration uses `'Inter Variable', 'Inter', system-ui, sans-serif`.

## 8. Plants header

The title block takes the full width. The actions row sits below it under 640px (`flex-col sm:flex-row`). In that row:
- "+ Add planting" is `btn-primary`.
- Quick log and Select are `btn-secondary`.
- All three are `whitespace-nowrap`, and the row is `flex-wrap`.

## 9. Testing

**Backend (Vitest)**
- An unverified user can log in.
- `register` with `locale: 'en'` passes 'en' to the verification email (spy on the sender); without `locale`, it passes 'da'.
- Briefings include plantings with `monitored: false`.

**Frontend unit (Vitest)**
- `DialogComponent`:
  - opens on `open = true`
  - Escape emits `closed` and does not close by itself
  - a backdrop click emits `closed`
  - a click inside doesn't
  - focus returns to the opener after close
- `authGuard`: redirects to `/register` without the flag and to `/login` with it.

**Translations:** `find-unused-i18n.mjs` reports 0/0/0.

**Phone check (360×740, throwaway accounts, deleted afterwards)**
1. A fresh browser profile opens `/register`. After sign-out, `/login`.
2. The bottom nav shows labels. The active tab has `aria-current`.
3. Each dialog reachable by a normal user opens, traps Tab focus, closes on Escape and on ✕, and returns focus.
4. No text "Monitored", "monitoring", "vents" or "greenhouse" in the DOM of Home, Plants, plant page, Forecast or Settings.
5. Plants header: no button wraps its text, and there is no horizontal overflow.
6. Settings → Help & legal links open the right pages. Back returns to Settings.
7. No network request to `fonts.googleapis.com` or `fonts.gstatic.com`.
8. Danish: nav labels, dialogs and legal links are translated.
9. Computed contrast of a sample of changed text elements is at least 4.5:1.
10. An unverified account can sign out and sign in again.
