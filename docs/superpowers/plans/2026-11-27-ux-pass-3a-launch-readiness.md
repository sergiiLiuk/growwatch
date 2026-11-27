# UX Pass 3A: Launch Readiness — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A stranger installing GrowWatch lands on Create account, can read every screen (labelled navigation, text at 4.5:1 or better), can use every pop-up with a keyboard or screen reader, meets no sensor-era wording, is never locked out for not verifying their email, and finds an accurate privacy policy, the terms and a contact address from Settings.

**Architecture:** The backend stops blocking unverified logins, takes the sign-up language for the verification email, and briefs on all active plantings. On the frontend, one shared `app-dialog` component on the native `<dialog>` element replaces all 13 hand-made overlays, and three shared button classes go into `styles.css`. A device flag decides whether a signed-out visitor sees Create account or Sign in. The rest is focused edits: nav labels, "Monitored" removal, Google consent text, Settings Help & legal, legal-page Back, self-hosted fonts, the Plants header, and one scripted contrast sweep at the end.

**Tech Stack:** Angular 21 standalone components with signals, Tailwind CSS v4, Transloco, Apollo Client, dayjs; Node, Apollo Server, Mongoose; Vitest on both sides (jsdom on the frontend).

**Source:** [Pass 3A design](../specs/2026-11-27-ux-pass-3a-launch-readiness-design.md). Closes audit findings 6, 7, 8, 9, 10, 19, 34, 35, 36, 41; parts of 22, 27, 29; the pass 2 leftover "Plants header wraps at 360px".

---

## Rules for this plan

- **No git commits.** The repository owner commits manually. Each task ends with a checkpoint (tests and build), not a commit. Do not run any git command that changes the repository.
- **i18n:** every new or changed key goes into both `frontend/public/i18n/en.json` and `frontend/public/i18n/da.json` with identical key sets. All new and changed keys are written in Task 2, so later tasks can use them. `node scripts/find-unused-i18n.mjs` (run from `frontend`) is run only in Task 12, because keys added in Task 2 stay unused until later tasks.
- **Dates:** use `dayjs` for any date work. (This pass adds none.)
- **Frontend tests must be run from PowerShell**, not Git Bash (path casing breaks Vitest there): `cd frontend; npx ng test --watch=false`.
- **Backend tests:** `cd backend && npm test`.
- **Builds:** `cd backend && npm run build` and `cd frontend && npm run build`.
- **Dev servers** may already be running on :4200 (frontend) and :4000 (backend). Tasks must not start or stop them. The backend dev server is `ts-node` without watch, so backend changes are only live after a restart; the controller handles restarts before any manual check.
- Line numbers refer to the working tree on branch `refactor/plant-journal` as of 2026-11-27. If a line has moved, search for the quoted code. When a step says "replace the block from X to Y", X and Y are quoted lines that are still present after earlier tasks.
- Scratch scripts in this plan live in the session scratchpad `C:\Users\Sergii\AppData\Local\Temp\claude\2ef4e9c37c73bb1b\be477721-f121-48b3-8795-3a80e170a5b9\scratchpad` (called `$SCRATCH` below). They are tools, not part of the repository.

## Decisions made while planning

- **The dialog element is always rendered; `open` drives it.** `app-dialog` contains one static `<dialog>`. An `effect` calls `showModal()` when `open` is true and `close()` when it is false. Parents put content that needs a non-null value inside `@if` in the dialog body (for example `@if (plant()) { … }`), and pass `''` for the title while the value is null.
- **Close requests only.** Escape (the `cancel` event, default prevented), the ✕ button and a backdrop tap emit `closed`; the dialog never closes itself. Every parent's close handler returns early while it is saving.
- **The browser can still force a close.** Chrome lets a second Escape without user activation close a modal even when `cancel` is prevented. The component listens for the native `close` event: if it fires while `open` is still true, it restores focus and emits `closed`, so the parent's state follows.
- **Backdrop tap = mousedown and click both on the `<dialog>` element.** A drag that starts inside the panel (for example selecting text) and ends on the backdrop does not close.
- **`title` input without a tooltip.** The input is named `title` as the spec says; the host binds `[attr.title]` to `null` so the host element never gets a native tooltip.
- **The ✕ label is translated with `TranslocoPipe`** (`common.close`, new key), so no parent has to pass it.
- **Confirmation dialogs lose their round icon.** The dialog renders the heading itself, and the body text goes into `subtitle`, which is the `aria-describedby` target.
- **Toasts move into the top layer.** A modal `<dialog>` sits above every `z-index`, so a "save failed" toast raised while a dialog is open would be hidden. The toast layer becomes a `popover="manual"` element and is re-shown each time the toast list changes, which puts it above an open dialog. Without popover support it stays as it is today.
- **Settings "Delete account" becomes a centred dialog** (spec table), not a sheet.
- **Only Plants gets a new "permanent" key.** `plants.removeBody` does not say the deletion is permanent, so `plants.removeBodyPermanent` replaces it. `history.deleteBody` already ends "This can't be undone.", so no `history.deleteBodyPermanent` is added. `admin.deleteConfirmBody` uses the spec's exact text.
- **`HAS_SIGNED_IN` is set inside `AuthService`:** after a successful `login`/`register` (in `authMutation`), after `loginWithGoogle`, and in the constructor when a still-valid token is restored. The last one makes existing installs count as "signed in before", so a current user who signs out after the update sees Sign in, not Create account.
- **`AuthService.register` reads the active language itself** (injects `TranslocoService`) and sends it as `locale`.
- **Legal pages detect in-app history with `Location.getState().navigationId`.** The Angular router numbers navigations from 1; a value above 1 means this tab has navigated inside the app before, so `Location.back()` is safe. Otherwise Back goes to `/login`. The Back control is a `<button>`, in a small shared `LegalBackComponent`.
- **GSI helper signature:** `renderGsiButtonWhenReady(root: HTMLElement, selector: string, opts)`. The root scopes the query to the calling component.
- **The Google consent sentence lives in a small `GoogleConsentComponent`.** It translates `auth.googleConsent` with the markers `[[terms]]` and `[[privacy]]` as parameter values, splits on them, and renders the two parts as `routerLink` anchors labelled with the existing `auth.consentTerms` / `auth.consentPrivacy`.
- **Register's "Already have an account? Sign in" moves to the top** of the form card (removed from the bottom).
- **Register still shows backend error text that is not an `auth.*` key as is** (for example "An account with that email already exists", in English in the Danish UI). This is left for pass 3C (finding 27); only the fallback uses `auth.registerFailed`.
- **Admin delete dialog keeps the spec's wording** ("…keeps their plantings"), even though it does not say "permanent".
- **Back from a legal page lands on Settings' Preferences tab**, not Account (the tab is component state). Accepted.
- **The Google Identity Services script leaves `index.html`.** `loadGsiScript()` in `gsi-helper.ts` injects it once, on demand, from `renderGsiButtonWhenReady`. Only Sign in and Create account contact Google, which matches decision 5. The privacy text says exactly this.
- **The Danish nav label stays "Indstillinger"**, and the mobile label is `block max-w-full truncate`, so it can never overflow its tab. The phone check records whether it truncates.
- **The privacy policy also lists reminders and harvest summaries** under "Data we collect".
- **The login page's resend branch goes, and so does `AuthService.resendVerificationByEmail`.** The backend `resendVerificationEmail` mutation stays (the API-surface test lists it).
- **`[confirm before launch]` stays as the same English literal in the Danish policy too**, so one search finds both.
- **The privacy policy keeps its "DNS: Porkbun via Cloudflare" line.** The spec's list does not mention it, and "keep everything else" applies.
- **Plants header order:** Select, Quick log, + Add planting (primary rightmost, matching the dialog footer rule).
- **Contrast sweep runs last (Task 11), as a script over `frontend/src/app/**/*.ts` (spec files excluded).** It changes every unprefixed `text-gray-400`, `text-gray-300`, `text-gw-subtle` (to `text-gw-muted`) and `text-gw-red`, `text-red-500`, `text-red-600` (to `text-gw-red-dark`), including `[class.text-…]` bindings and class strings in expressions. Anything with a variant prefix (`hover:`, `placeholder:`, `disabled:`, …) is untouched. New markup written in Tasks 3–10 already uses `text-gw-muted`/`text-gw-red-dark`.
- **CLAUDE.md's storage-key list also loses `growwatch-onboarded`**, which pass 2 removed from `storage-keys.ts` but left in the doc.
- **About shows `0.1.0`** (plain text).

## File structure

| File | Change | Responsibility |
|---|---|---|
| `backend/src/modules/auth/typeDefs.ts` | modify | `register(…, locale: String)` |
| `backend/src/modules/auth/resolvers.ts` | modify | `login` allows unverified; `register` passes the locale |
| `backend/src/services/smartTip.ts` | modify | Briefing selects all active plantings |
| `backend/test/auth.test.ts` | create | Unverified login; register locale |
| `backend/test/ai.test.ts` | modify | Paused plantings are briefed |
| `frontend/package.json`, `frontend/package-lock.json` | modify | `@fontsource-variable/inter` |
| `frontend/src/styles.css` | modify | Font import and family; `btn-primary`, `btn-secondary`, `btn-danger` |
| `frontend/src/index.html` | modify | Remove Google Fonts links (Task 2) and the GSI script (Task 8) |
| `frontend/public/i18n/en.json`, `da.json` | modify | New, rewritten and deleted keys; privacy and terms text |
| `frontend/src/app/shared/components/dialog/dialog.component.ts` | create | Shared native dialog |
| `frontend/src/app/shared/components/dialog/dialog.component.spec.ts` | create | Dialog tests |
| `frontend/src/app/shared/components/atoms/toast.component.ts` | modify | Toast layer in the top layer |
| `frontend/src/app/features/plants/plant-edit-modal.component.ts` | modify | Uses `app-dialog` (sheet) |
| `frontend/src/app/features/plants/plant-care-modal.component.ts` | modify | Uses `app-dialog` (sheet) |
| `frontend/src/app/features/plants/plant-note-modal.component.ts` | modify | Uses `app-dialog` (sheet) |
| `frontend/src/app/features/plants/harvest-summary-modal.component.ts` | modify | Uses `app-dialog` (sheet) |
| `frontend/src/app/features/plants/quick-log-sheet.component.ts` | modify | Uses `app-dialog` (sheet); all active plantings |
| `frontend/src/app/features/plants/plants.component.ts` | modify | Remove/Archive dialogs; no Monitored; header |
| `frontend/src/app/features/plants/plant-detail.component.ts` | modify | Remove dialog; no Monitored |
| `frontend/src/app/features/history/history.component.ts` | modify | Delete dialog |
| `frontend/src/app/features/settings/settings.component.ts` | modify | Two dialogs; Debug superuser-only; About; Help & legal |
| `frontend/src/app/features/admin/admin.component.ts` | modify | Two dialogs |
| `frontend/src/app/shared/components/shell/shell.component.ts` | rewrite | Labelled, translated nav; `aria-current` |
| `frontend/src/app/core/services/plant.service.ts` | modify | Remove `setMonitored` |
| `frontend/src/app/features/home/home.component.ts` | modify | No status line; verify banner with address |
| `frontend/src/app/core/constants/storage-keys.ts` | modify | `HAS_SIGNED_IN` |
| `frontend/src/app/core/guards/auth.guard.ts` | modify | `/register` or `/login` |
| `frontend/src/app/core/guards/auth.guard.spec.ts` | create | Guard tests |
| `frontend/src/app/core/services/auth.service.ts` | modify | Flag; register locale; drop `resendVerificationByEmail` |
| `frontend/src/app/features/auth/gsi-helper.ts` | modify | `loadGsiScript` (on-demand script), `renderGsiButtonWhenReady` |
| `frontend/src/app/features/auth/google-consent.component.ts` | create | Consent sentence with real links |
| `frontend/src/app/features/auth/login.component.ts` | rewrite | No resend branch; consent; shared helper; 14px link |
| `frontend/src/app/features/auth/register.component.ts` | rewrite | Top Sign in link; consent; helper; error keys |
| `frontend/src/app/features/legal/legal-back.component.ts` | create | Back button |
| `frontend/src/app/features/legal/privacy.component.ts`, `terms.component.ts` | modify | Use `app-legal-back` |
| `CLAUDE.md` | modify | Storage-key list |
| `docs/superpowers/specs/2026-11-26-ux-audit-report.md` | modify | Pass 3A note |

---

### Task 1: Backend — sign-in without verification, sign-up language, briefing on all active plantings

**Files:**
- Modify: `backend/src/modules/auth/typeDefs.ts:19`
- Modify: `backend/src/modules/auth/resolvers.ts:46-66, 120-137, 155-181`
- Modify: `backend/src/services/smartTip.ts:138`
- Create: `backend/test/auth.test.ts`
- Modify: `backend/test/ai.test.ts`

- [ ] **Step 1: Write the failing auth tests**

Create `backend/test/auth.test.ts`:

```ts
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { exec } from './helpers';
import { User } from '../src/models';
import { hashPassword } from '../src/auth';

// Replace only the verification sender; everything else in the module stays real.
vi.mock('../src/services/emailSender', async (importOriginal) => {
    const actual = await importOriginal<typeof import('../src/services/emailSender')>();
    return { ...actual, sendEmailVerificationEmail: vi.fn(async () => undefined) };
});

import { sendEmailVerificationEmail } from '../src/services/emailSender';

const LOGIN = `mutation($email: String!, $password: String!) {
  login(email: $email, password: $password) { token email emailVerified }
}`;
const REGISTER = `mutation($email: String!, $password: String!, $locale: String) {
  register(email: $email, password: $password, locale: $locale) { token emailVerified }
}`;

const sender = vi.mocked(sendEmailVerificationEmail);

describe('sign-in and sign-up (pass 3A)', () => {
    beforeEach(() => sender.mockClear());

    it('lets an unverified user log in', async () => {
        await User.create({
            email: 'new@test.dk', passwordHash: await hashPassword('secret123'),
            role: 'user', subscriptionTier: 'free', emailVerified: false,
        });
        const res = await exec(LOGIN, { email: 'new@test.dk', password: 'secret123' });
        expect(res.errors).toBeUndefined();
        expect(res.data.login).toMatchObject({ email: 'new@test.dk', emailVerified: false });
        expect(typeof res.data.login.token).toBe('string');
    });

    it('sends the verification email in the sign-up language', async () => {
        const res = await exec(REGISTER, { email: 'en@test.dk', password: 'secret123', locale: 'en' });
        expect(res.errors).toBeUndefined();
        expect(res.data.register.emailVerified).toBe(false);
        // The email is sent without blocking the mutation, so wait for it.
        await vi.waitFor(() => expect(sender).toHaveBeenCalledTimes(1));
        expect(sender.mock.calls[0][0]).toBe('en@test.dk');
        expect(sender.mock.calls[0][2]).toBe('en');
    });

    it('falls back to Danish without a locale', async () => {
        const res = await exec(REGISTER, { email: 'da@test.dk', password: 'secret123' });
        expect(res.errors).toBeUndefined();
        await vi.waitFor(() => expect(sender).toHaveBeenCalledTimes(1));
        expect(sender.mock.calls[0][2]).toBe('da');
    });

    it('falls back to Danish for an unsupported locale', async () => {
        const res = await exec(REGISTER, { email: 'de@test.dk', password: 'secret123', locale: 'de' });
        expect(res.errors).toBeUndefined();
        await vi.waitFor(() => expect(sender).toHaveBeenCalledTimes(1));
        expect(sender.mock.calls[0][2]).toBe('da');
    });
});
```

- [ ] **Step 2: Write the failing briefing test**

In `backend/test/ai.test.ts`, inside `describe('AI features', …)`, after the test `'builds a sensor-free context with care plan and due reminders for superusers'`, add:

```ts
    it('briefs on paused plantings and leaves out archived ones', async () => {
        const s = await createUser('s@test.dk', 'superuser');
        const paused = (await exec(
            `mutation { addPlant(name: "Basil", type: BASIL, plantedDate: "2026-04-01", count: 1) { id } }`, {}, s,
        )).data.addPlant.id;
        await exec(`mutation($id: String!) { setPlantMonitored(id: $id, monitored: false) { id } }`, { id: paused }, s);
        const archived = (await exec(
            `mutation { addPlant(name: "Old mint", type: MINT, plantedDate: "2026-03-01", count: 1) { id } }`, {}, s,
        )).data.addPlant.id;
        await exec(`mutation($id: String!) { setPlantArchived(id: $id, archived: true) { id } }`, { id: archived }, s);

        const res = await exec(`mutation { regenerateBriefing { overview } }`, {}, s);
        expect(res.errors).toBeUndefined();
        expect(provider.last!.plants.map(p => p.name)).toEqual(['Basil']);
    });
```

- [ ] **Step 3: Run the tests to verify they fail**

Run: `cd backend && npx vitest run test/auth.test.ts test/ai.test.ts`
Expected: FAIL.
- `lets an unverified user log in` fails with error `auth.emailNotVerified`.
- The three register tests fail with `Unknown argument "locale" on field "Mutation.register"`.
- The new briefing test fails: `expected [] to deeply equal [ 'Basil' ]`.
- The two existing AI tests still pass.

- [ ] **Step 4: Add the `locale` argument**

In `backend/src/modules/auth/typeDefs.ts`, change line 19 to:

```graphql
    register(email: String!, password: String!, locale: String): AuthPayload!
```

- [ ] **Step 5: Stop blocking unverified logins**

In `backend/src/modules/auth/resolvers.ts`, delete these lines from the `login` resolver (lines 57-62):

```ts
            // Block login until the email has been verified. The frontend
            // catches this key and offers an inline "resend verification"
            // button (calls resendVerificationEmail which doesn't require auth).
            if (!user.emailVerified) {
                throw new Error('auth.emailNotVerified');
            }
```

In the `resendVerificationEmail` resolver, replace the comment (lines 122-124):

```ts
            // Unauthenticated — needed because users who can't log in (because
            // they're unverified) need a way to get the email re-sent. Always
            // returns true so this can't be used to enumerate accounts.
```

with:

```ts
            // Unauthenticated re-send by address. The app now uses the signed-in
            // requestEmailVerification; this stays for API compatibility. Always
            // returns true so this can't be used to enumerate accounts.
```

- [ ] **Step 6: Pass the sign-up language to the verification email**

In the `register` resolver, change the signature line (line 155) to:

```ts
        register: async (_: any, { email, password, locale }: { email: string; password: string; locale?: string | null }, ctx: Ctx) => {
```

and replace:

```ts
            // Fire the verification email — best effort, don't block signup on failure.
            issueVerificationEmail(userId, doc.email, 'da').catch(err =>
```

with:

```ts
            // Fire the verification email in the sign-up language ('en' or 'da';
            // anything else falls back to 'da'). Best effort; don't block signup.
            const emailLocale: EmailLocale = locale === 'en' ? 'en' : 'da';
            issueVerificationEmail(userId, doc.email, emailLocale).catch(err =>
```

- [ ] **Step 7: Brief on all active plantings**

In `backend/src/services/smartTip.ts`, change line 138 to:

```ts
        const plants = await Plant.find({ userId, archived: { $ne: true } }).sort({ createdAt: 1 }).lean();
```

- [ ] **Step 8: Run the tests to verify they pass**

Run: `cd backend && npm test`
Expected: PASS. All files pass, including the 4 tests in `auth.test.ts` and the 3 in `ai.test.ts`. `schema-fields.test.ts` still passes (no mutation was added or removed).

- [ ] **Step 9: Checkpoint**

Run: `cd backend && npm run build`
Expected: exits 0 with no TypeScript errors. The running backend dev server needs a restart before manual checks (controller). No commit.

---

### Task 2: Frontend — translation keys, button classes, self-hosted fonts

**Files:**
- Modify: `frontend/package.json`, `frontend/package-lock.json` (via npm)
- Modify: `frontend/src/styles.css`
- Modify: `frontend/src/index.html:13-15`
- Modify: `frontend/public/i18n/en.json`, `frontend/public/i18n/da.json`

- [ ] **Step 1: Install the font package**

Run: `cd frontend && npm install @fontsource-variable/inter`
Expected: exits 0; `package.json` gains `"@fontsource-variable/inter"` under `dependencies`.

- [ ] **Step 2: Import the font and set the family**

In `frontend/src/styles.css`, change line 1 from:

```css
@import 'tailwindcss';
```

to:

```css
@import 'tailwindcss';
/* Self-hosted Inter (variable). No request goes to Google Fonts. */
@import '@fontsource-variable/inter';
```

Replace lines 52-53:

```css
  /* Inter is the primary type per the guide; SF Pro and system fonts as fallbacks */
  font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'SF Pro Display', 'Segoe UI', system-ui, sans-serif;
```

with:

```css
  /* Inter (self-hosted variable font) per the guide; system fonts as fallback */
  font-family: 'Inter Variable', 'Inter', system-ui, sans-serif;
```

- [ ] **Step 3: Add the shared button classes**

Append to the end of `frontend/src/styles.css`:

```css
/* ──────────────────────────────────────────────────────────────────────────
   Buttons (pass 3A). At least 44px tall. Contrast of each pair:
   btn-primary   white on gw-green-dark  ≈ 6.5:1
   btn-secondary gw-text on white        ≈ 17:1 (border slate-300)
   btn-danger    white on gw-red-dark    ≈ 6.5:1
   Utilities (w-full, flex-1, px-3, …) still override these, because Tailwind
   puts utilities after components.
   ────────────────────────────────────────────────────────────────────────── */
@layer components {
  .btn-primary,
  .btn-secondary,
  .btn-danger {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.5rem;
    min-height: 44px;
    padding: 0 1.25rem;
    border: 1px solid transparent;
    border-radius: 0.75rem;
    font-size: 14px;
    line-height: 20px;
    font-weight: 500;
    text-align: center;
    cursor: pointer;
    transition: background-color 150ms, border-color 150ms, color 150ms;
  }
  .btn-primary { background-color: var(--color-gw-green-dark); color: #ffffff; }
  .btn-primary:hover:not(:disabled) { background-color: #185530; }
  .btn-secondary { background-color: #ffffff; color: var(--color-gw-text); border-color: #cbd5e1; }
  .btn-secondary:hover:not(:disabled) { background-color: #f8fafc; }
  .btn-danger { background-color: var(--color-gw-red-dark); color: #ffffff; }
  .btn-danger:hover:not(:disabled) { background-color: #991b1b; }
  .btn-primary:disabled,
  .btn-secondary:disabled,
  .btn-danger:disabled { opacity: 0.4; cursor: not-allowed; }
  .btn-primary:focus-visible,
  .btn-secondary:focus-visible,
  .btn-danger:focus-visible { outline: 2px solid var(--color-gw-green); outline-offset: 2px; }
}
```

- [ ] **Step 4: Remove the Google Fonts lines**

In `frontend/src/index.html`, delete lines 13-15:

```html
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap" rel="stylesheet">
```

Leave the Google Identity Services `<script>` for now; Task 8 removes it and loads it on demand.

- [ ] **Step 5: Write all new and changed translation keys**

These are the keys this pass adds or rewrites. English:

```json
{
  "nav.calendar": "Calendar",
  "nav.history": "History",
  "nav.settings": "Settings",
  "nav.admin": "Admin",
  "common.close": "Close",
  "legal.back": "Back",
  "privacy.lastUpdated": "27 November 2026",
  "terms.lastUpdated": "27 November 2026",
  "plants.removeBodyPermanent": "This permanently deletes {{ name }}, its care log and reminders. This can't be undone.",
  "auth.fillAllFields": "Please fill in all fields.",
  "auth.acceptTermsRequired": "Please accept the Terms and Privacy Policy to continue.",
  "auth.passwordTooShort": "Password must be at least 8 characters.",
  "auth.passwordsDontMatch": "Passwords don't match.",
  "auth.registerFailed": "Couldn't create your account. Please try again.",
  "auth.googleConsent": "By continuing with Google you accept the {{terms}} and {{privacy}}.",
  "home.verifyEmailHintAddress": "Confirm your email: we sent a link to {{ email }}.",
  "settings.helpLegal": "Help & legal",
  "settings.privacyPolicy": "Privacy policy",
  "settings.terms": "Terms",
  "settings.contact": "Contact",
  "forecast.action.frost": "→ Cover or bring in cold-sensitive plants tonight (tomatoes, peppers, basil).",
  "forecast.action.heat": "→ Water early in the morning and give young plants some shade.",
  "forecast.action.wind": "→ Stake tall plants and move pots out of the wind.",
  "forecast.risk.heatWarn": "Highs of {{ max }}°C will stress most crops.",
  "forecast.risk.windSevere": "Severe wind forecast at {{ wind }} m/s — can snap stems and knock over pots.",
  "settings.deleteAccountDescription": "Permanently remove your account and all your plantings, care log, reminders and settings. This can't be undone.",
  "admin.deleteConfirmBody": "This removes the user account but keeps their plantings.",
  "quickLog.allSelectedHint": "All plantings selected. Tap to deselect."
}
```

Danish:

```json
{
  "nav.calendar": "Kalender",
  "nav.history": "Historik",
  "nav.settings": "Indstillinger",
  "nav.admin": "Admin",
  "common.close": "Luk",
  "legal.back": "Tilbage",
  "privacy.lastUpdated": "27. november 2026",
  "terms.lastUpdated": "27. november 2026",
  "plants.removeBodyPermanent": "Dette sletter {{ name }} permanent sammen med plejelog og påmindelser. Det kan ikke fortrydes.",
  "auth.fillAllFields": "Udfyld alle felter.",
  "auth.acceptTermsRequired": "Accepter brugervilkårene og privatlivspolitikken for at fortsætte.",
  "auth.passwordTooShort": "Adgangskoden skal være på mindst 8 tegn.",
  "auth.passwordsDontMatch": "Adgangskoderne er ikke ens.",
  "auth.registerFailed": "Kunne ikke oprette din konto. Prøv igen.",
  "auth.googleConsent": "Ved at fortsætte med Google accepterer du {{terms}} og {{privacy}}.",
  "home.verifyEmailHintAddress": "Bekræft din e-mail: vi har sendt et link til {{ email }}.",
  "settings.helpLegal": "Hjælp og jura",
  "settings.privacyPolicy": "Privatlivspolitik",
  "settings.terms": "Vilkår",
  "settings.contact": "Kontakt",
  "forecast.action.frost": "→ Dæk kuldefølsomme planter til, eller tag dem ind i nat (tomater, peberfrugt, basilikum).",
  "forecast.action.heat": "→ Vand tidligt om morgenen, og giv unge planter lidt skygge.",
  "forecast.action.wind": "→ Bind høje planter op, og flyt potter i læ.",
  "forecast.risk.heatWarn": "Temperaturer op til {{ max }}°C vil stresse de fleste afgrøder.",
  "forecast.risk.windSevere": "Alvorlig vind forventet på {{ wind }} m/s — kan knække stængler og vælte potter.",
  "settings.deleteAccountDescription": "Fjern permanent din konto og alle dine plantninger, din plejelog, dine påmindelser og indstillinger. Det kan ikke fortrydes.",
  "admin.deleteConfirmBody": "Dette fjerner brugerkontoen, men beholder deres plantninger.",
  "quickLog.allSelectedHint": "Alle plantninger er valgt. Tryk for at fravælge."
}
```

`privacy.body` and `terms.body` are rewritten too (full text in the script below). Changes against the current text:
- Data we collect: Account gains "display name (optional)"; Plants gains "crop name, variety, seed or seedling"; new bullets for reminders (action, interval, time) and harvest summaries (ratings and notes); the location bullet is replaced with the spec's wording.
- Lawful basis: "location storage (you enter it)" becomes "location (you choose to set it)".
- Where it's stored: the spec's nine entries, plus the existing DNS line. The Google entry says what actually happens after Task 8: the sign-in and sign-up pages load Google's button, and Google shares name and email only if the user signs in with Google.
- Your rights: Access and Portability point to the JSON download in Settings → Account.
- Terms: the stray comma after "Weather forecasts" goes (English only; the Danish text has none).

The two JSON files round-trip exactly through `JSON.stringify(obj, null, 2) + '\n'` (checked on 2026-11-27), so a script can write them without reformatting anything. Create `$SCRATCH\i18n-pass3a.mjs`:

```js
// Pass 3A translation keys. Run from frontend/: node <path>/i18n-pass3a.mjs
import { readFileSync, writeFileSync } from 'node:fs';

const EN = {
  'nav.calendar': 'Calendar',
  'nav.history': 'History',
  'nav.settings': 'Settings',
  'nav.admin': 'Admin',
  'common.close': 'Close',
  'legal.back': 'Back',
  'privacy.lastUpdated': '27 November 2026',
  'terms.lastUpdated': '27 November 2026',
  'plants.removeBodyPermanent': "This permanently deletes {{ name }}, its care log and reminders. This can't be undone.",
  'auth.fillAllFields': 'Please fill in all fields.',
  'auth.acceptTermsRequired': 'Please accept the Terms and Privacy Policy to continue.',
  'auth.passwordTooShort': 'Password must be at least 8 characters.',
  'auth.passwordsDontMatch': "Passwords don't match.",
  'auth.registerFailed': "Couldn't create your account. Please try again.",
  'auth.googleConsent': 'By continuing with Google you accept the {{terms}} and {{privacy}}.',
  'home.verifyEmailHintAddress': 'Confirm your email: we sent a link to {{ email }}.',
  'settings.helpLegal': 'Help & legal',
  'settings.privacyPolicy': 'Privacy policy',
  'settings.terms': 'Terms',
  'settings.contact': 'Contact',
  'forecast.action.frost': '→ Cover or bring in cold-sensitive plants tonight (tomatoes, peppers, basil).',
  'forecast.action.heat': '→ Water early in the morning and give young plants some shade.',
  'forecast.action.wind': '→ Stake tall plants and move pots out of the wind.',
  'forecast.risk.heatWarn': 'Highs of {{ max }}°C will stress most crops.',
  'forecast.risk.windSevere': 'Severe wind forecast at {{ wind }} m/s — can snap stems and knock over pots.',
  'settings.deleteAccountDescription': "Permanently remove your account and all your plantings, care log, reminders and settings. This can't be undone.",
  'admin.deleteConfirmBody': 'This removes the user account but keeps their plantings.',
  'quickLog.allSelectedHint': 'All plantings selected. Tap to deselect.',
  'privacy.body': `GrowWatch is a plant journal app operated by SL, a solo developer based in Denmark. This policy explains what data we collect, why, how long we keep it, and your rights under EU GDPR.

1. Data we collect
• Account: email address, display name (optional), and a one-way hashed password. Email is also used to send verification links and password resets.
• Plants you add: name, type, crop name, variety, seed or seedling, planting date, count, custom code, and your action log (water, fertilize, prune, notes, etc.).
• Reminders you set: action, interval and time.
• Harvest summaries when you archive a planting: ratings and notes.
• Optional location: latitude and longitude, saved when you choose a town or use your device's location (Settings or Home); used only for local weather and frost/heat/wind warnings.
• Settings: notification preferences, locale.
• Push subscriptions: technical endpoint + keys issued by your browser, used to deliver push notifications. No personal content beyond what the notification itself contains.

2. Why we process it (lawful basis)
• Contract performance (GDPR Art. 6(1)(b)) — running the app you signed up for.
• Legitimate interest (Art. 6(1)(f)) — security logging, abuse prevention, transactional email delivery.
• Consent (Art. 6(1)(a)) — push notifications (you opt in in Settings), location (you choose to set it).

3. Where it's stored
• Primary database: MongoDB Atlas, AWS Stockholm, Sweden (EU).
• Backend hosting: Railway, region [confirm before launch].
• Website and API proxy: Vercel.
• Email delivery: Resend (EU/Ireland region).
• AI smart tips (selected accounts only): Anthropic (Claude API).
• Weather data: Open-Meteo (coordinates only).
• Town names: OpenStreetMap Nominatim (coordinates, to show your town's name).
• Google: the sign-in and sign-up pages load Google's sign-in button; if you use Sign in with Google, Google shares your name and email address with us.
• Push notifications: your browser maker's push service (only if you turn on notifications).
• DNS: Porkbun via Cloudflare.

4. How long
• Account data is kept until you delete your account, after which it is permanently erased — including all plants, actions, reminders, settings, push subscriptions, and tokens.
• Password-reset and email-verification tokens expire automatically (1 hour and 24 hours respectively).

5. Your rights
• Access: see your data in-app, or download a JSON file of your data from Settings → Account.
• Rectification: edit plants, settings, and email from the app.
• Erasure: delete your account from Settings → Danger zone (irrevocable).
• Portability: download a JSON file of your data from Settings → Account.
• Object/restrict: stop using the app, disable push, or contact us.
• Lodge a complaint: Datatilsynet (datatilsynet.dk) is the Danish data protection authority.

6. Children
GrowWatch is not intended for children under 13. If you are under 13, please do not sign up.

7. Security
Transport is HTTPS only. Passwords are hashed with bcrypt. Reset and verification tokens are stored as SHA-256 hashes. Database storage is encrypted at rest by MongoDB Atlas.

8. Contact
Questions or data requests: sergiiliuk@gmail.com.

9. Changes
We'll update the date at the top when this policy changes. Significant changes are notified by email.`,
};

const DA = {
  'nav.calendar': 'Kalender',
  'nav.history': 'Historik',
  'nav.settings': 'Indstillinger',
  'nav.admin': 'Admin',
  'common.close': 'Luk',
  'legal.back': 'Tilbage',
  'privacy.lastUpdated': '27. november 2026',
  'terms.lastUpdated': '27. november 2026',
  'plants.removeBodyPermanent': 'Dette sletter {{ name }} permanent sammen med plejelog og påmindelser. Det kan ikke fortrydes.',
  'auth.fillAllFields': 'Udfyld alle felter.',
  'auth.acceptTermsRequired': 'Accepter brugervilkårene og privatlivspolitikken for at fortsætte.',
  'auth.passwordTooShort': 'Adgangskoden skal være på mindst 8 tegn.',
  'auth.passwordsDontMatch': 'Adgangskoderne er ikke ens.',
  'auth.registerFailed': 'Kunne ikke oprette din konto. Prøv igen.',
  'auth.googleConsent': 'Ved at fortsætte med Google accepterer du {{terms}} og {{privacy}}.',
  'home.verifyEmailHintAddress': 'Bekræft din e-mail: vi har sendt et link til {{ email }}.',
  'settings.helpLegal': 'Hjælp og jura',
  'settings.privacyPolicy': 'Privatlivspolitik',
  'settings.terms': 'Vilkår',
  'settings.contact': 'Kontakt',
  'forecast.action.frost': '→ Dæk kuldefølsomme planter til, eller tag dem ind i nat (tomater, peberfrugt, basilikum).',
  'forecast.action.heat': '→ Vand tidligt om morgenen, og giv unge planter lidt skygge.',
  'forecast.action.wind': '→ Bind høje planter op, og flyt potter i læ.',
  'forecast.risk.heatWarn': 'Temperaturer op til {{ max }}°C vil stresse de fleste afgrøder.',
  'forecast.risk.windSevere': 'Alvorlig vind forventet på {{ wind }} m/s — kan knække stængler og vælte potter.',
  'settings.deleteAccountDescription': 'Fjern permanent din konto og alle dine plantninger, din plejelog, dine påmindelser og indstillinger. Det kan ikke fortrydes.',
  'admin.deleteConfirmBody': 'Dette fjerner brugerkontoen, men beholder deres plantninger.',
  'quickLog.allSelectedHint': 'Alle plantninger er valgt. Tryk for at fravælge.',
  'privacy.body': `GrowWatch er en plantedagbogs-app drevet af SL, en soloudvikler baseret i Danmark. Denne politik forklarer hvilke data vi indsamler, hvorfor, hvor længe vi gemmer dem, og dine rettigheder under EU GDPR.

1. Data vi indsamler
• Konto: e-mailadresse, visningsnavn (valgfrit) og en envejs-hashet adgangskode. E-mailen bruges også til at sende bekræftelseslinks og nulstilling af adgangskode.
• Planter du tilføjer: navn, type, afgrødenavn, sort, frø eller småplante, plantedato, antal, brugerkode og din handlingslog (vanding, gødning, beskæring, noter osv.).
• Påmindelser du opretter: handling, interval og tidspunkt.
• Høstopsummeringer, når du arkiverer en plantning: vurderinger og noter.
• Valgfri placering: bredde- og længdegrad, gemt når du vælger en by eller bruger din enheds placering (Indstillinger eller Hjem); bruges kun til lokalt vejr og advarsler om frost, hede og vind.
• Indstillinger: notifikationspræferencer, sprog.
• Push-abonnementer: teknisk endpoint + nøgler udstedt af din browser, bruges til at levere push-notifikationer.

2. Hvorfor vi behandler det (lovligt grundlag)
• Aftaleopfyldelse (GDPR Art. 6(1)(b)) — at drive den app, du tilmeldte dig.
• Legitim interesse (Art. 6(1)(f)) — sikkerhedslogning, misbrugsforebyggelse, levering af transaktions-e-mails.
• Samtykke (Art. 6(1)(a)) — push-notifikationer (du tilvælger i Indstillinger), placering (du vælger selv at angive den).

3. Hvor det opbevares
• Primær database: MongoDB Atlas, AWS Stockholm, Sverige (EU).
• Backend-hosting: Railway, region [confirm before launch].
• Website og API-proxy: Vercel.
• E-maillevering: Resend (EU/Irland-region).
• AI-smarte tips (kun for udvalgte konti): Anthropic (Claude API).
• Vejrdata: Open-Meteo (kun koordinater).
• Bynavne: OpenStreetMap Nominatim (koordinater, for at vise navnet på din by).
• Google: log ind- og opret konto-siderne indlæser Googles login-knap; hvis du bruger Log ind med Google, deler Google dit navn og din e-mailadresse med os.
• Push-notifikationer: din browserproducents push-tjeneste (kun hvis du slår notifikationer til).
• DNS: Porkbun via Cloudflare.

4. Hvor længe
• Kontodata gemmes indtil du sletter din konto, hvorefter de slettes permanent — inklusive alle planter, handlinger, påmindelser, indstillinger, push-abonnementer og tokens.
• Tokens til adgangskode-nulstilling og e-mail-bekræftelse udløber automatisk (henholdsvis 1 time og 24 timer).

5. Dine rettigheder
• Indsigt: se dine data i appen, eller download en JSON-fil med dine data fra Indstillinger → Konto.
• Berigtigelse: rediger planter, indstillinger og e-mail fra appen.
• Sletning: slet din konto fra Indstillinger → Farezone (uigenkaldelig).
• Dataportabilitet: download en JSON-fil med dine data fra Indstillinger → Konto.
• Indsigelse/begrænsning: stop med at bruge appen, deaktiver push, eller kontakt os.
• Klage: Datatilsynet (datatilsynet.dk) er den danske databeskyttelsesmyndighed.

6. Børn
GrowWatch er ikke beregnet til børn under 13 år. Hvis du er under 13, skal du ikke oprette en konto.

7. Sikkerhed
Transport er kun HTTPS. Adgangskoder hashes med bcrypt. Nulstillings- og bekræftelsestokens gemmes som SHA-256-hashes. Databaselagring er krypteret i hvile af MongoDB Atlas.

8. Kontakt
Spørgsmål eller dataanmodninger: sergiiliuk@gmail.com.

9. Ændringer
Vi opdaterer datoen øverst, når denne politik ændres. Væsentlige ændringer meddeles via e-mail.`,
};

function set(obj, path, value) {
  const parts = path.split('.');
  let node = obj;
  for (const p of parts.slice(0, -1)) {
    if (!node[p] || typeof node[p] !== 'object') throw new Error(`Missing section "${p}" for ${path}`);
    node = node[p];
  }
  node[parts.at(-1)] = value;
}

function apply(file, values, fixTerms) {
  const json = JSON.parse(readFileSync(file, 'utf8'));
  for (const [k, v] of Object.entries(values)) set(json, k, v);
  if (fixTerms) {
    const before = 'Weather forecasts, and AI care tips may be wrong';
    if (!json.terms.body.includes(before)) throw new Error('terms.body: expected text not found');
    json.terms.body = json.terms.body.replace(before, 'Weather forecasts and AI care tips may be wrong');
  }
  writeFileSync(file, JSON.stringify(json, null, 2) + '\n', 'utf8');
  console.log(`${file}: ${Object.keys(values).length} keys written${fixTerms ? ' + terms comma fix' : ''}`);
}

apply('public/i18n/en.json', EN, true);
apply('public/i18n/da.json', DA, false);
```

Run (PowerShell):

```
cd frontend; node "C:\Users\Sergii\AppData\Local\Temp\claude\2ef4e9c37c73bb1b\be477721-f121-48b3-8795-3a80e170a5b9\scratchpad\i18n-pass3a.mjs"
```

Expected:
```
public/i18n/en.json: 29 keys written + terms comma fix
public/i18n/da.json: 29 keys written
```

- [ ] **Step 6: Check the two files still have the same key set**

Run: `cd frontend && node -e "const f=(o,p='')=>Object.entries(o).flatMap(([k,v])=>v&&typeof v==='object'?f(v,p+k+'.'):[p+k]);const e=f(require('./public/i18n/en.json')),d=new Set(f(require('./public/i18n/da.json')));console.log(e.length,d.size,e.filter(k=>!d.has(k)))"`
Expected: two equal numbers and `[]`. (The full unused-key check runs in Task 12.)

- [ ] **Step 7: Checkpoint**

Run: `cd frontend && npm run build`
Expected: build succeeds (only the known budget and calendar warnings). Then:

Run: `cd frontend && ls dist/smart-green-house/browser/media | grep -i inter`
Expected: at least one `inter-…-wght-normal….woff2` file. If there is none, the `@import` did not resolve the font URLs: remove the `@import '@fontsource-variable/inter';` line from `styles.css`, add `"node_modules/@fontsource-variable/inter/index.css"` before `"src/styles.css"` in the `styles` array of `angular.json` (build options, line 27), and build again.

Run: `cd frontend && grep -c "fonts.googleapis" src/index.html`
Expected: `0`. No commit.

---

### Task 3: Frontend — shared dialog component (TDD) and toasts above dialogs

**Files:**
- Create: `frontend/src/app/shared/components/dialog/dialog.component.spec.ts`
- Create: `frontend/src/app/shared/components/dialog/dialog.component.ts`
- Modify: `frontend/src/app/shared/components/atoms/toast.component.ts`

Test environment: the Angular unit-test builder runs Vitest with jsdom 28 (no zone.js). jsdom has `HTMLDialogElement` with a working `open` property, but no `showModal()` or `close()`, so the spec adds them to the prototype for the duration of the file.

- [ ] **Step 1: Write the failing tests**

Create `frontend/src/app/shared/components/dialog/dialog.component.spec.ts`:

```ts
import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DialogComponent } from './dialog.component';

@Component({
  imports: [DialogComponent],
  template: `
    <button id="opener" type="button">Open</button>
    <app-dialog [open]="open()" title="Remove tomato?" subtitle="This can't be undone." (closed)="onClosed()">
      <p id="inside">Body text</p>
      <div dialog-actions><button id="confirm" type="button">Remove</button></div>
    </app-dialog>
  `,
})
class HostComponent {
  open = signal(false);
  closedCount = 0;
  onClosed() { this.closedCount++; }
}

// jsdom implements HTMLDialogElement and its `open` attribute, but not
// showModal()/close(). Minimal stand-ins: they toggle `open`, and close()
// fires the `close` event like a browser does.
const proto = HTMLDialogElement.prototype as any;
const original = { showModal: proto.showModal, close: proto.close };

describe('DialogComponent', () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;
  let dialog: HTMLDialogElement;
  const q = <T extends Element>(sel: string) => fixture.nativeElement.querySelector(sel) as T;

  beforeAll(() => {
    proto.showModal = function (this: HTMLDialogElement) { this.setAttribute('open', ''); };
    proto.close = function (this: HTMLDialogElement) {
      if (!this.hasAttribute('open')) return;
      this.removeAttribute('open');
      this.dispatchEvent(new Event('close'));
    };
  });
  afterAll(() => {
    proto.showModal = original.showModal;
    proto.close = original.close;
  });

  async function render() {
    fixture.detectChanges();
    await fixture.whenStable();
  }

  async function setOpen(value: boolean) {
    host.open.set(value);
    await render();
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [
        HostComponent,
        TranslocoTestingModule.forRoot({
          langs: { en: { common: { close: 'Close' } } },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
          preloadLangs: true,
        }),
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
    // Focus only works on attached elements.
    document.body.appendChild(fixture.nativeElement);
    await render();
    dialog = q<HTMLDialogElement>('dialog');
  });

  it('opens when open becomes true and is labelled by its title and subtitle', async () => {
    expect(dialog.open).toBe(false);
    await setOpen(true);
    expect(dialog.open).toBe(true);
    const labelId = dialog.getAttribute('aria-labelledby')!;
    expect(q(`#${labelId}`).textContent!.trim()).toBe('Remove tomato?');
    const descId = dialog.getAttribute('aria-describedby')!;
    expect(q(`#${descId}`).textContent!.trim()).toBe("This can't be undone.");
  });

  it('closes when open becomes false', async () => {
    await setOpen(true);
    await setOpen(false);
    expect(dialog.open).toBe(false);
    expect(host.closedCount).toBe(0);
  });

  it('emits closed on Escape and does not close by itself', async () => {
    await setOpen(true);
    const cancel = new Event('cancel', { cancelable: true });
    dialog.dispatchEvent(cancel);
    expect(cancel.defaultPrevented).toBe(true);
    expect(host.closedCount).toBe(1);
    expect(dialog.open).toBe(true);
  });

  it('emits closed on a backdrop click', async () => {
    await setOpen(true);
    dialog.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    dialog.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(host.closedCount).toBe(1);
    expect(dialog.open).toBe(true);
  });

  it('does not emit closed for clicks inside', async () => {
    await setOpen(true);
    const inside = q<HTMLElement>('#inside');
    inside.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    inside.click();
    q<HTMLButtonElement>('#confirm').click();
    expect(host.closedCount).toBe(0);
  });

  it('does not emit closed when a drag starts inside and ends on the backdrop', async () => {
    await setOpen(true);
    q<HTMLElement>('#inside').dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    dialog.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(host.closedCount).toBe(0);
  });

  it('emits closed from the labelled close button', async () => {
    await setOpen(true);
    const close = q<HTMLButtonElement>('button[aria-label="Close"]');
    expect(close).toBeTruthy();
    close.click();
    expect(host.closedCount).toBe(1);
  });

  it('returns focus to the element that had it before opening', async () => {
    const opener = q<HTMLButtonElement>('#opener');
    opener.focus();
    await setOpen(true);
    q<HTMLButtonElement>('#confirm').focus();
    await setOpen(false);
    expect(document.activeElement).toBe(opener);
  });

  it('reports a close forced by the browser', async () => {
    await setOpen(true);
    dialog.close();
    expect(host.closedCount).toBe(1);
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run (PowerShell): `cd frontend; npx ng test --watch=false`
Expected: FAIL. The new spec does not compile: `Cannot find module './dialog.component'` (or "Could not resolve"). The other spec files pass.

- [ ] **Step 3: Write the component**

Create `frontend/src/app/shared/components/dialog/dialog.component.ts`:

```ts
import { Component, ElementRef, OnDestroy, effect, input, output, viewChild } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { IconComponent } from '../atoms/icon.component';

let nextDialogId = 0;

/**
 * Shared modal dialog built on the native <dialog> element (showModal), so
 * focus is trapped, the page behind is inert and scroll-locked, and Escape is
 * a close request.
 *
 * The parent owns the open state. Escape, the ✕ button and a backdrop tap only
 * emit `closed`; the parent sets `open` to false, or ignores the request while
 * it is saving. Body content goes in the default slot, footer buttons in an
 * element with the `dialog-actions` attribute (secondary first, primary last).
 */
@Component({
  selector: 'app-dialog',
  imports: [TranslocoPipe, IconComponent],
  // `title` is an input; drop the native attribute so the host shows no tooltip.
  host: { '[attr.title]': 'null' },
  styles: [`
    :host { display: contents; }
    dialog {
      padding: 0;
      border: 0;
      background: transparent;
      color: inherit;
      width: calc(100% - 2rem);
      max-width: 24rem;
      max-height: 90dvh;
      overflow: visible;
    }
    dialog.sheet { max-width: 28rem; }
    dialog::backdrop { background: rgb(15 23 42 / 0.45); }
    .panel {
      display: flex;
      flex-direction: column;
      max-height: 90dvh;
      background: #ffffff;
      border-radius: 1rem;
      box-shadow: 0 12px 24px rgba(15, 23, 42, 0.1);
      overflow: hidden;
    }
    .handle { display: none; }
    .body {
      flex: 1 1 auto;
      min-height: 0;
      overflow-y: auto;
      overscroll-behavior: contain;
      padding: 1rem 1.25rem 0;
    }
    .body:has(+ .footer:empty) { padding-bottom: 1.25rem; }
    .footer { padding: 1.25rem; }
    .body:empty, .footer:empty { display: none; }
    @media (max-width: 639.98px) {
      dialog.sheet { width: 100%; max-width: 100%; margin: auto 0 0; }
      dialog.sheet .panel { border-radius: 1rem 1rem 0 0; padding-bottom: env(safe-area-inset-bottom); }
      dialog.sheet .handle {
        display: block;
        width: 2.5rem;
        height: 0.25rem;
        margin: 0.75rem auto 0;
        border-radius: 9999px;
        background: #e2e8f0;
      }
    }
  `],
  template: `
    <dialog #dialog
            [class.sheet]="variant() === 'sheet'"
            [attr.aria-labelledby]="titleId"
            [attr.aria-describedby]="subtitle() ? subtitleId : null"
            (cancel)="onCancel($event)"
            (close)="onNativeClose()"
            (mousedown)="onMouseDown($event)"
            (click)="onClick($event)">
      <div class="panel">
        @if (variant() === 'sheet') {
          <div class="handle" aria-hidden="true"></div>
        }
        <header class="flex items-start gap-2 pl-5 pr-2 pt-3">
          <div class="flex-1 min-w-0 pt-2">
            <h2 [id]="titleId" class="text-[16px] leading-6 font-semibold text-gw-text">{{ title() }}</h2>
            @if (subtitle()) {
              <p [id]="subtitleId" class="mt-1 text-[13px] leading-5 text-gw-muted">{{ subtitle() }}</p>
            }
          </div>
          <button type="button" (click)="requestClose()" [attr.aria-label]="'common.close' | transloco"
                  class="shrink-0 w-11 h-11 flex items-center justify-center rounded-full text-gw-muted hover:bg-gw-parchment hover:text-gw-text transition-colors">
            <app-icon name="x" class="w-5 h-5" />
          </button>
        </header>
        <div class="body"><ng-content /></div>
        <div class="footer"><ng-content select="[dialog-actions]" /></div>
      </div>
    </dialog>
  `,
})
export class DialogComponent implements OnDestroy {
  readonly open = input(false);
  readonly title = input.required<string>();
  readonly subtitle = input<string | null | undefined>(undefined);
  readonly variant = input<'sheet' | 'center'>('center');
  readonly closed = output<void>();

  private readonly uid = ++nextDialogId;
  readonly titleId = `gw-dialog-${this.uid}-title`;
  readonly subtitleId = `gw-dialog-${this.uid}-subtitle`;

  private readonly dialogRef = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private returnFocusTo: HTMLElement | null = null;
  private pressStartedOnBackdrop = false;

  constructor() {
    effect(() => {
      const shouldOpen = this.open();
      const el = this.dialogRef().nativeElement;
      if (shouldOpen) this.show(el);
      else this.hide(el);
    });
  }

  ngOnDestroy() {
    this.hide(this.dialogRef().nativeElement);
  }

  requestClose() {
    this.closed.emit();
  }

  /** Escape: never close by ourselves; ask the parent. */
  onCancel(event: Event) {
    event.preventDefault();
    this.closed.emit();
  }

  onMouseDown(event: MouseEvent) {
    this.pressStartedOnBackdrop = event.target === this.dialogRef().nativeElement;
  }

  /** A click whose target is the <dialog> itself landed on the backdrop. */
  onClick(event: MouseEvent) {
    const onBackdrop = event.target === this.dialogRef().nativeElement;
    if (onBackdrop && this.pressStartedOnBackdrop) this.closed.emit();
    this.pressStartedOnBackdrop = false;
  }

  /**
   * The browser can close a modal on its own (for example a second Escape
   * with no user activation). If that happens while the parent still has it
   * open, tell the parent so its state follows.
   */
  onNativeClose() {
    if (this.open()) {
      this.restoreFocus();
      this.closed.emit();
    }
  }

  private show(el: HTMLDialogElement) {
    if (el.open) return;
    const active = document.activeElement;
    this.returnFocusTo = active instanceof HTMLElement && active !== document.body ? active : null;
    el.showModal();
  }

  private hide(el: HTMLDialogElement) {
    if (el.open) el.close();
    this.restoreFocus();
  }

  private restoreFocus() {
    const target = this.returnFocusTo;
    this.returnFocusTo = null;
    if (target?.isConnected) target.focus();
  }
}
```

If the first test fails with `NG0951` (required query read before it resolved), change the `effect(` call in the constructor to `afterRenderEffect(` (import it from `@angular/core`) and run the tests again.

- [ ] **Step 4: Run the tests to verify they pass**

Run (PowerShell): `cd frontend; npx ng test --watch=false`
Expected: PASS, including the 9 `DialogComponent` tests.

- [ ] **Step 5: Show toasts above open dialogs**

Replace `frontend/src/app/shared/components/atoms/toast.component.ts` with:

```ts
import { Component, ElementRef, effect, inject, viewChild } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { ToastService } from '../../../core/services/toast.service';

/**
 * Toast layer. A modal <dialog> sits in the browser's top layer, above every
 * z-index, so the layer is a manual popover and is re-shown whenever the list
 * changes. Re-showing puts it on top of an open dialog. Where popovers are not
 * supported it behaves as a plain fixed element.
 */
@Component({
  selector: 'app-toasts',
  imports: [TranslocoDirective],
  template: `
    <div #layer popover="manual"
         class="fixed inset-x-0 top-auto bottom-20 lg:bottom-6 z-[80] m-0 w-auto h-auto max-w-none max-h-none border-0 bg-transparent py-0 px-4 overflow-visible flex flex-col items-center gap-2 pointer-events-none"
         *transloco="let t">
      @for (toast of toasts.toasts(); track toast.id) {
        <div [attr.role]="toast.kind === 'error' ? 'alert' : 'status'"
             class="pointer-events-auto w-full max-w-md rounded-xl shadow-gw-md px-4 py-3 flex items-start gap-3 text-[14px] text-white"
             [class.bg-gw-red-dark]="toast.kind === 'error'"
             [class.bg-gw-green-dark]="toast.kind === 'success'">
          <span aria-hidden="true">{{ toast.kind === 'error' ? '⚠️' : '✓' }}</span>
          <span class="flex-1">{{ t(toast.key, toast.params) }}</span>
          <button type="button" (click)="toasts.dismiss(toast.id)"
                  [attr.aria-label]="t('common.dismiss')"
                  class="min-w-11 min-h-11 -m-2 flex items-center justify-center text-white/90 hover:text-white">✕</button>
        </div>
      }
    </div>
  `,
})
export class ToastComponent {
  toasts = inject(ToastService);
  private layer = viewChild<ElementRef<HTMLElement>>('layer');

  constructor() {
    effect(() => {
      const count = this.toasts.toasts().length;
      const el = this.layer()?.nativeElement;
      if (!el || typeof el.showPopover !== 'function') return;
      if (el.matches(':popover-open')) el.hidePopover();
      if (count > 0) el.showPopover();
    });
  }
}
```

- [ ] **Step 6: Checkpoint**

Run (PowerShell): `cd frontend; npx ng test --watch=false`
Expected: all tests pass.

Run: `cd frontend && npm run build`
Expected: build succeeds. No commit.

---

### Task 4: Frontend — move the plants-area overlays to `app-dialog`

**Files:**
- Modify: `frontend/src/app/features/plants/plant-edit-modal.component.ts`
- Modify: `frontend/src/app/features/plants/plant-care-modal.component.ts`
- Modify: `frontend/src/app/features/plants/plant-note-modal.component.ts`
- Modify: `frontend/src/app/features/plants/harvest-summary-modal.component.ts`
- Modify: `frontend/src/app/features/plants/quick-log-sheet.component.ts`
- Modify: `frontend/src/app/features/plants/plants.component.ts`
- Modify: `frontend/src/app/features/plants/plant-detail.component.ts`

Each component keeps its state signals and logic. In every file below: add `import { DialogComponent } from '../../shared/components/dialog/dialog.component';` and add `DialogComponent` to the component's `imports` array.

- [ ] **Step 1: Edit planting (sheet)**

In `plant-edit-modal.component.ts`, replace the whole `template` value (lines 12-90) with:

```ts
  template: `
    <ng-container *transloco="let t">
      <app-dialog [open]="!!plant()" variant="sheet"
                  [title]="t('plants.editPlant')"
                  [subtitle]="plant() ? t('plants.editPlantSubtitle', { name: plant()!.name }) : ''"
                  (closed)="cancel()">
        @if (plant()) {
          <div class="flex flex-col gap-4">
            <div>
              <label for="edit-crop" class="block text-[12px] text-gray-500 mb-1.5">{{ t('plants.crop') }}</label>
              <select id="edit-crop" [ngModel]="type()" (ngModelChange)="setType($event)"
                      class="w-full shadow-gw-sm rounded-xl px-3.5 py-2.5 text-[13px] outline-none focus:border-gw-green transition-colors bg-white">
                @for (group of typeGroups; track group.name) {
                  <optgroup [label]="t('plantTypeGroups.' + group.name)">
                    @for (opt of group.options; track opt.value) {
                      <option [value]="opt.value">{{ t('plantTypes.' + opt.value) }}</option>
                    }
                  </optgroup>
                }
                <option value="OTHER">{{ t('plantTypes.OTHER') }}</option>
              </select>
            </div>
            @if (type() === 'OTHER') {
              <div>
                <label for="edit-crop-name" class="block text-[12px] text-gray-500 mb-1.5">{{ t('plants.cropName') }}</label>
                <input id="edit-crop-name" type="text" [maxlength]="maxText" [attr.aria-describedby]="cropName().trim() ? null : 'edit-crop-name-hint'"
                       [ngModel]="cropName()" (ngModelChange)="setCropName($event)"
                       class="w-full shadow-gw-sm rounded-xl px-3.5 py-2.5 text-[13px] outline-none focus:border-gw-green transition-colors" />
                @if (!cropName().trim()) {
                  <p id="edit-crop-name-hint" class="text-[12px] text-gray-500 mt-1">{{ t('addPlanting.otherHint') }}</p>
                }
              </div>
            }
            <div>
              <label for="edit-variety" class="block text-[12px] text-gray-500 mb-1.5">{{ t('plants.variety') }}</label>
              <input id="edit-variety" type="text" [maxlength]="maxText" [placeholder]="t('addPlanting.varietyPlaceholder')"
                     [ngModel]="variety()" (ngModelChange)="setVariety($event)"
                     class="w-full shadow-gw-sm rounded-xl px-3.5 py-2.5 text-[13px] outline-none focus:border-gw-green transition-colors" />
            </div>
            <div>
              <label for="edit-name" class="block text-[12px] text-gray-500 mb-1.5">{{ t('plants.plantName') }}</label>
              <input id="edit-name" type="text" [ngModel]="name()" (ngModelChange)="name.set($event)"
                     class="w-full shadow-gw-sm rounded-xl px-3.5 py-2.5 text-[13px] outline-none focus:border-gw-green transition-colors" />
            </div>
            <div>
              <label for="edit-date" class="block text-[12px] text-gray-500 mb-1.5">{{ t('plants.plantingDate') }}</label>
              <input id="edit-date" type="date" [ngModel]="date()" (ngModelChange)="date.set($event ?? '')"
                     class="w-full shadow-gw-sm rounded-xl px-3.5 py-2.5 text-[13px] outline-none focus:border-gw-green transition-colors" />
            </div>
            <div>
              <span class="block text-[12px] text-gray-500 mb-1.5">{{ t('plants.howMany') }}</span>
              <div class="flex items-center gap-3">
                <button type="button" (click)="count.update(n => n > 1 ? n - 1 : 1)" [attr.aria-label]="t('addPlanting.fewer')"
                        class="w-10 h-10 rounded-xl shadow-gw-sm text-gray-600 text-lg hover:bg-gray-50 transition-colors flex items-center justify-center">−</button>
                <span class="flex-1 text-center text-[15px] font-medium text-gray-800">{{ count() }}</span>
                <button type="button" (click)="count.update(n => n + 1)" [attr.aria-label]="t('addPlanting.more')"
                        class="w-10 h-10 rounded-xl shadow-gw-sm text-gray-600 text-lg hover:bg-gray-50 transition-colors flex items-center justify-center">+</button>
              </div>
            </div>
          </div>
        }
        <div dialog-actions class="flex gap-3">
          <button type="button" (click)="cancel()" class="btn-secondary flex-1">{{ t('common.cancel') }}</button>
          <button type="button" (click)="save()" [disabled]="!canSave() || saving()" class="btn-primary flex-1">
            {{ saving() ? t('plants.saving') : t('plants.saveChanges') }}
          </button>
        </div>
      </app-dialog>
    </ng-container>
  `,
```

Replace `cancel()` (lines 165-168) with:

```ts
  cancel() {
    if (this.saving()) return;
    this.cancelled.emit();
  }
```

- [ ] **Step 2: Care plan (sheet)**

In `plant-care-modal.component.ts`, replace the `template` value (lines 10-40) with:

```ts
  template: `
    <ng-container *transloco="let t">
      <app-dialog [open]="!!plant()" variant="sheet"
                  [title]="t('plantCare.modalTitle')"
                  [subtitle]="plant() ? t('plantCare.modalSubtitle', { name: plant()!.name }) : ''"
                  (closed)="cancel()">
        @if (plant()) {
          <app-plant-care-fields [(care)]="care" />
        }
        <div dialog-actions class="flex gap-3">
          <button type="button" (click)="cancel()" class="btn-secondary flex-1">{{ t('common.cancel') }}</button>
          <button type="button" (click)="save()" [disabled]="saving()" class="btn-primary flex-1">
            {{ saving() ? t('plants.saving') : t('common.save') }}
          </button>
        </div>
      </app-dialog>
    </ng-container>
  `,
```

Replace `cancel()` (lines 74-77) with:

```ts
  cancel() {
    if (this.saving()) return;
    this.cancelled.emit();
  }
```

- [ ] **Step 3: Add note (sheet)**

In `plant-note-modal.component.ts`, replace the `template` value (lines 8-30) with:

```ts
  template: `
    <ng-container *transloco="let t">
      <app-dialog [open]="open" variant="sheet" [title]="t('plantDetail.note.title')" (closed)="cancel()">
        <textarea [(ngModel)]="text" rows="4"
                  [attr.aria-label]="t('plantDetail.note.title')"
                  [placeholder]="t('plantDetail.note.placeholder')"
                  class="w-full text-[14px] text-gray-800 shadow-gw-sm rounded-lg p-3 outline-none focus:border-gw-green resize-none"></textarea>
        <div dialog-actions class="flex gap-3">
          <button type="button" (click)="cancel()" class="btn-secondary flex-1">{{ t('plantDetail.note.cancel') }}</button>
          <button type="button" (click)="save()" [disabled]="!text.trim()" class="btn-primary flex-1">{{ t('plantDetail.note.save') }}</button>
        </div>
      </app-dialog>
    </ng-container>
  `,
```

The class logic stays unchanged.

- [ ] **Step 4: Harvest summary (sheet)**

In `harvest-summary-modal.component.ts`, replace the `template` value (lines 12-109) with:

```ts
  template: `
    <ng-container *transloco="let t">
      <app-dialog [open]="!!plant()" variant="sheet"
                  [title]="plant() ? t('harvest.title', { name: plant()!.name }) : ''"
                  [subtitle]="t('harvest.subtitle')"
                  (closed)="cancel()">
        @if (plant()) {
          <div class="flex flex-col gap-5">
            <!-- Taste -->
            <div>
              <label class="block text-[12px] font-medium text-gray-700 mb-2">{{ t('harvest.taste') }}</label>
              <div class="flex items-center gap-2">
                @for (n of [1,2,3,4,5]; track n) {
                  <button type="button" (click)="taste.set(n)"
                          class="flex-1 py-2.5 rounded-lg border-[0.5px] text-[15px] transition-colors"
                          [class.border-gw-green]="taste() === n"
                          [class.bg-gw-green-light]="taste() === n"
                          [class.border-gray-200]="taste() !== n">
                    {{ n <= taste() ? '★' : '☆' }}
                  </button>
                }
              </div>
              @if (taste()) { <p class="text-[11px] text-gw-muted mt-1">{{ t('harvest.tasteScale.' + taste()) }}</p> }
            </div>

            <!-- Fertility / yield -->
            <div>
              <label class="block text-[12px] font-medium text-gray-700 mb-2">{{ t('harvest.fertility') }}</label>
              <div class="flex items-center gap-2">
                @for (n of [1,2,3,4,5]; track n) {
                  <button type="button" (click)="fertility.set(n)"
                          class="flex-1 py-2.5 rounded-lg border-[0.5px] text-[15px] transition-colors"
                          [class.border-gw-green]="fertility() === n"
                          [class.bg-gw-green-light]="fertility() === n"
                          [class.border-gray-200]="fertility() !== n">
                    {{ n <= fertility() ? '★' : '☆' }}
                  </button>
                }
              </div>
              @if (fertility()) { <p class="text-[11px] text-gw-muted mt-1">{{ t('harvest.fertilityScale.' + fertility()) }}</p> }
            </div>

            <!-- Recommendation -->
            <div>
              <label class="block text-[12px] font-medium text-gray-700 mb-2">{{ t('harvest.recommendation') }}</label>
              <div class="grid grid-cols-3 gap-2">
                @for (r of recs; track r) {
                  <button type="button" (click)="recommendation.set(r)"
                          class="py-2.5 rounded-lg border-[0.5px] text-[12px] font-medium transition-colors"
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

            <!-- Notes -->
            <div>
              <label class="block text-[12px] font-medium text-gray-700 mb-2">{{ t('harvest.notes') }}</label>
              <textarea [ngModel]="notes()" (ngModelChange)="notes.set($event)"
                        rows="3"
                        [placeholder]="t('harvest.notesPlaceholder')"
                        class="w-full shadow-gw-sm rounded-lg px-3 py-2 text-[12px] outline-none focus:border-gw-green transition-colors resize-none"></textarea>
            </div>
          </div>
        }
        <div dialog-actions class="flex gap-3">
          <button type="button" (click)="cancel()" class="btn-secondary flex-1">{{ t('common.cancel') }}</button>
          <button type="button" (click)="shareSummary()" [disabled]="!canSubmit()"
                  [title]="t('share.share')" [attr.aria-label]="t('share.share')"
                  class="btn-secondary px-3">📤</button>
          <button type="button" (click)="submit()" [disabled]="!canSubmit() || saving()" class="btn-primary flex-1">
            {{ saving() ? t('harvest.saving') : t('harvest.confirm') }}
          </button>
        </div>
      </app-dialog>
    </ng-container>
  `,
```

In `cancel()` (line 156), add as its first line:

```ts
    if (this.saving()) return;
```

- [ ] **Step 5: Quick log (sheet, gains a ✕)**

In `quick-log-sheet.component.ts`, replace the `template` value (lines 14-103) with:

```ts
  template: `
    <ng-container *transloco="let t">
      <app-dialog [open]="open()" variant="sheet" [title]="t('quickLog.title')" (closed)="close()">
        @if (lastLogged(); as last) {
          <div class="mb-3 flex items-center gap-3 bg-gw-green-light/40 border border-gw-green-light text-gw-green-dark rounded-xl px-3 py-2 text-[12px]">
            <span class="flex-1">✓ {{ t('quickLog.toast', { verb: t(actionMetaFor(last.type).labelKey), n: last.actionIds.length }) }}</span>
            <button type="button" (click)="undoLast()"
                    class="text-[11px] font-medium hover:underline">{{ t('quickLog.undo') }}</button>
          </div>
        }

        @if (!selectedAction()) {
          <!-- Step 1: pick action -->
          <p class="text-[12px] text-gray-500 mb-4">{{ t('quickLog.pickAction') }}</p>
          <div class="grid grid-cols-3 gap-2">
            @for (a of actions; track a.type) {
              <button type="button" (click)="pickAction(a.type)"
                      class="rounded-lg shadow-gw-sm hover:border-gw-green py-3 flex flex-col items-center gap-1 transition-colors">
                <span class="text-xl leading-none">{{ a.emoji }}</span>
                <span class="text-[11px] font-medium text-gray-700">{{ t(a.labelKey) }}</span>
              </button>
            }
          </div>
        } @else {
          <!-- Step 2: select plants -->
          <div class="flex items-center justify-between mb-3">
            <div class="flex items-center gap-2 text-[13px] text-gray-700">
              <span class="text-lg">{{ selectedActionMeta().emoji }}</span>
              <span class="font-medium">{{ t(selectedActionMeta().labelKey) }}</span>
            </div>
            <button type="button" (click)="resetAction()"
                    class="text-[11px] text-gw-muted hover:text-gray-600 transition-colors">
              {{ t('common.cancel') }}
            </button>
          </div>

          <p class="text-[11px] text-gw-muted mb-2">{{ t('quickLog.allSelectedHint') }}</p>

          <div class="flex gap-2 mb-3 text-[11px]">
            <button type="button" (click)="selectAll()"
                    class="text-gw-green-dark font-medium hover:underline">{{ t('quickLog.selectAll') }}</button>
            <span class="text-gw-muted">·</span>
            <button type="button" (click)="clearAll()"
                    class="text-gray-500 hover:underline">{{ t('quickLog.clear') }}</button>
          </div>

          <div class="shadow-gw-sm rounded-xl divide-y divide-gray-100 max-h-[260px] overflow-y-auto">
            @for (p of availablePlants(); track p.id) {
              <label class="flex items-center gap-3 px-3 py-2.5 cursor-pointer hover:bg-gray-50 transition-colors">
                <input type="checkbox"
                       [checked]="isSelected(p.id)"
                       (change)="toggle(p.id)"
                       class="w-4 h-4 accent-gw-green" />
                <span class="text-base">{{ getEmoji(p.type) }}</span>
                <span class="flex-1 text-[13px] text-gray-800 truncate">{{ p.name }}</span>
                @if (p.code) {
                  <span class="text-[10px] text-gw-muted font-mono shrink-0">{{ p.code }}</span>
                }
              </label>
            }
          </div>

          @if (selectedAction() === 'note') {
            <textarea [(ngModel)]="noteText"
                      [placeholder]="t('quickLog.notePlaceholder')"
                      rows="3"
                      class="w-full mt-3 shadow-gw-sm rounded-xl px-3 py-2 text-[13px] outline-none focus:border-gw-green transition-colors resize-none"></textarea>
            <p class="text-[10px] text-gw-muted mt-1">{{ t('quickLog.noteHint') }}</p>
          }
        }

        @if (selectedAction()) {
          <div dialog-actions>
            <button type="button" (click)="confirm()"
                    [disabled]="selectedCount() === 0 || saving()"
                    class="btn-primary w-full">
              {{ saving()
                  ? t('quickLog.logging')
                  : (selectedCount() === 1
                      ? t('quickLog.logForOne', { action: t(selectedActionMeta().labelKey) })
                      : t('quickLog.logForN', { action: t(selectedActionMeta().labelKey), n: selectedCount() })) }}
            </button>
          </div>
        }
      </app-dialog>
    </ng-container>
  `,
```

Replace `close()` (lines 203-205) with:

```ts
  close() {
    if (this.saving()) return;
    this.closed.emit();
  }
```

- [ ] **Step 6: Plants page — Archive selected and Remove planting (center)**

In `plants.component.ts`, replace the block from `@if (confirmArchiveOpen()) {` (line 227) through its closing `}` (line 248) with:

```html
    <ng-container *transloco="let t">
      <app-dialog [open]="confirmArchiveOpen()"
                  [title]="t('plants.archiveConfirmTitle', { n: selectedIds().size })"
                  [subtitle]="t('plants.archiveConfirmBody')"
                  (closed)="cancelArchive()">
        <div dialog-actions class="flex gap-3">
          <button type="button" (click)="cancelArchive()" class="btn-secondary flex-1">{{ t('common.cancel') }}</button>
          <button type="button" (click)="archiveSelected()" [disabled]="archiving()" class="btn-primary flex-1">
            {{ archiving() ? t('plants.archiving') : t('plants.archiveConfirm') }}
          </button>
        </div>
      </app-dialog>
    </ng-container>
```

Replace the block from `<!-- Delete confirmation modal -->` (line 257) through the closing `}` of `@if (deletePlant()) {` (line 283) with:

```html
    <!-- Delete confirmation -->
    <ng-container *transloco="let t">
      <app-dialog [open]="!!deletePlant()"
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

In the class, after `archiveSelected() { … }`, add:

```ts
  cancelArchive() {
    if (this.archiving()) return;
    this.confirmArchiveOpen.set(false);
  }
```

Replace `doDelete()` and `cancelDelete()` (lines 426-440) with:

```ts
  doDelete() {
    const plant = this.deletePlant();
    if (!plant) return;
    this.deleting.set(true);
    this.plantService.remove(plant.id)
      .subscribe({
        next: () => { this.deleting.set(false); this.deletePlant.set(null); },
        error: err => { console.error('Failed to remove plant:', err); this.deleting.set(false); this.toast.error('common.deleteFailed'); },
      });
  }

  cancelDelete() {
    if (this.deleting()) return;
    this.deletePlant.set(null);
  }
```

- [ ] **Step 7: Plant page — Remove planting (center)**

In `plant-detail.component.ts`, replace the block from `<!-- Delete confirmation -->` (line 442) through the closing `}` of `@if (deleteOpen() && plant(); as p) {` (line 468) with:

```html
    <!-- Delete confirmation -->
    <ng-container *transloco="let t">
      <app-dialog [open]="deleteOpen() && !!plant()"
                  [title]="plant() ? t('plants.removeTitle', { name: plant()!.name }) : ''"
                  [subtitle]="plant() ? t('plants.removeBodyPermanent', { name: plant()!.name }) : ''"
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

`cancelDelete()` already returns while deleting; no class change.

- [ ] **Step 8: Checkpoint**

Run (PowerShell): `cd frontend; npx ng test --watch=false`
Expected: all tests pass.

Run: `cd frontend && npm run build`
Expected: build succeeds with no new warnings.

Run: `cd frontend && grep -c "fixed inset-0" src/app/features/plants/*.ts`
Expected: every file reports `0`. No commit.

---

### Task 5: Frontend — move the History, Settings and Admin overlays to `app-dialog`

**Files:**
- Modify: `frontend/src/app/features/history/history.component.ts`
- Modify: `frontend/src/app/features/settings/settings.component.ts`
- Modify: `frontend/src/app/features/admin/admin.component.ts`

In each file add `import { DialogComponent } from '../../shared/components/dialog/dialog.component';` and add `DialogComponent` to `imports`.

- [ ] **Step 1: History — Delete archived planting (center)**

In `history.component.ts`, replace the block from `@if (confirmDelete(); as p) {` (line 77) through its closing `}` (line 97) with:

```html
    <ng-container *transloco="let t">
      <app-dialog [open]="!!confirmDelete()"
                  [title]="confirmDelete() ? t('history.deleteTitle', { name: confirmDelete()!.name }) : ''"
                  [subtitle]="t('history.deleteBody')"
                  (closed)="cancelDelete()">
        <div dialog-actions class="flex gap-3">
          <button type="button" (click)="cancelDelete()" [disabled]="!!busyId()" class="btn-secondary flex-1">{{ t('common.cancel') }}</button>
          <button type="button" (click)="confirmDeleteNow()" [disabled]="!!busyId()" class="btn-danger flex-1">{{ t('history.deleteConfirm') }}</button>
        </div>
      </app-dialog>
    </ng-container>
```

In the class, after `cancelDelete() { … }`, add:

```ts
  confirmDeleteNow() {
    const p = this.confirmDelete();
    if (p) this.doDelete(p);
  }
```

- [ ] **Step 2: Settings — Delete account and Disable push (center)**

These dialogs sit inside the page's root `*transloco` block, so `t` is already in scope. In `settings.component.ts`, replace the block from `@if (deleteAccountOpen()) {` (line 367) through the closing `}` of `@if (disableConfirmOpen()) {` (line 427) with:

```html
      <app-dialog [open]="deleteAccountOpen()" [title]="t('settings.deleteAccountTitle')" (closed)="cancelDeleteAccount()">
        @if (accountTypeError()) {
          <app-load-error (retry)="loadAccountType()" />
        } @else if (hasPassword() === null) {
          <p class="text-[13px] text-gray-600 py-4">{{ t('common.loading') }}</p>
        } @else if (hasPassword() === true) {
          <p class="text-[13px] text-gray-600 leading-relaxed mb-4">{{ t('settings.deleteAccountBody') }}</p>
          <label for="delete-confirm" class="block text-[12px] font-medium text-gray-700 mb-1.5">{{ t('settings.confirmPassword') }}</label>
          <input id="delete-confirm" type="password"
                 [(ngModel)]="deleteConfirm"
                 autocomplete="current-password"
                 class="w-full px-3 py-2 rounded-lg border border-gray-400 text-[14px] outline-none focus:border-gw-red-dark focus:ring-2 focus:ring-red-200 transition-colors mb-1" />
        } @else {
          <p class="text-[13px] text-gray-600 leading-relaxed mb-4">{{ t('settings.deleteAccountBodyNoPassword') }}</p>
          <label for="delete-confirm" class="block text-[12px] font-medium text-gray-700 mb-1.5">{{ t('settings.confirmEmail') }}</label>
          <input id="delete-confirm" type="email" inputmode="email"
                 [(ngModel)]="deleteConfirm"
                 [placeholder]="auth.user()?.email ?? ''"
                 autocomplete="off" autocapitalize="off"
                 class="w-full px-3 py-2 rounded-lg border border-gray-400 text-[14px] outline-none focus:border-gw-red-dark focus:ring-2 focus:ring-red-200 transition-colors mb-1" />
        }
        @if (deleteError()) {
          <p class="text-[12px] text-gw-red-dark mt-2">{{ deleteError() }}</p>
        }
        <div dialog-actions class="flex gap-3">
          <button type="button" (click)="cancelDeleteAccount()" [disabled]="deleting()" class="btn-secondary flex-1">
            {{ t('settings.cancel') }}
          </button>
          <button type="button" (click)="confirmDeleteAccount()"
                  [disabled]="deleting() || !deleteConfirm || hasPassword() === null || accountTypeError()"
                  class="btn-danger flex-1">
            {{ deleting() ? t('settings.deletingAccount') : t('settings.confirmDeleteAccount') }}
          </button>
        </div>
      </app-dialog>

      <app-dialog [open]="disableConfirmOpen()" [title]="t('settings.disablePushTitle')" [subtitle]="t('settings.disablePushBody')"
                  (closed)="cancelDisablePush()">
        <div dialog-actions class="flex gap-3">
          <button type="button" (click)="cancelDisablePush()" [disabled]="disabling()" class="btn-secondary flex-1">
            {{ t('settings.cancel') }}
          </button>
          <button type="button" (click)="confirmDisablePush()" [disabled]="disabling()" class="btn-danger flex-1">
            {{ disabling() ? t('settings.disabling') : t('settings.disablePushConfirm') }}
          </button>
        </div>
      </app-dialog>
```

Change `cancelDisablePush()` (around line 619) to:

```ts
  cancelDisablePush() {
    if (this.disabling()) return;
    this.disableConfirmOpen.set(false);
  }
```

(`cancelDeleteAccount()` already returns while deleting.)

- [ ] **Step 3: Admin — Add/edit user (sheet) and Delete user (center)**

In `admin.component.ts`, replace the block from `<!-- Add / Edit modal -->` (line 104) through the closing `}` of `@if (deletingUser(); as d) {` (line 190) with:

```html
    <ng-container *transloco="let t">
      <!-- Add / Edit -->
      <app-dialog [open]="formOpen()" variant="sheet"
                  [title]="form().id ? t('admin.editUser') : t('admin.addUser')"
                  (closed)="closeForm()">
        <div class="flex flex-col gap-3">
          <label class="block">
            <span class="text-[11px] text-gw-muted">{{ t('admin.emailHeader') }}</span>
            <input type="email" [ngModel]="form().email" (ngModelChange)="updateForm({ email: $event })"
                   class="w-full mt-1 text-[14px] text-gray-800 shadow-gw-sm rounded-lg px-3 py-2 outline-none focus:border-gw-green transition-colors" />
          </label>

          @if (!form().id) {
            <label class="block">
              <span class="text-[11px] text-gw-muted">{{ t('admin.password') }}</span>
              <input type="password" [ngModel]="form().password" (ngModelChange)="updateForm({ password: $event })"
                     autocomplete="new-password"
                     class="w-full mt-1 text-[14px] text-gray-800 shadow-gw-sm rounded-lg px-3 py-2 outline-none focus:border-gw-green transition-colors" />
              <span class="text-[10px] text-gw-muted mt-0.5 block">{{ t('admin.passwordHint') }}</span>
            </label>
          }

          <label class="block">
            <span class="text-[11px] text-gw-muted">{{ t('admin.roleHeader') }}</span>
            <select [ngModel]="form().role" (ngModelChange)="onRoleChange($event)"
                    class="w-full mt-1 text-[14px] text-gray-800 shadow-gw-sm rounded-lg px-3 py-2 outline-none focus:border-gw-green transition-colors">
              <option value="user">user</option>
              <option value="demo">demo</option>
              <option value="superuser">superuser</option>
            </select>
            @if (form().role === 'demo') {
              <span class="text-[10px] text-gw-muted mt-0.5 block">{{ t('admin.demoAccountHint') }}</span>
            }
          </label>
        </div>

        @if (formError()) {
          <div class="mt-3 p-2 rounded-md bg-red-50 border border-red-200 text-[11px] text-red-700">
            {{ formError() }}
          </div>
        }

        <div dialog-actions class="flex gap-3">
          <button type="button" (click)="closeForm()" class="btn-secondary flex-1">{{ t('common.cancel') }}</button>
          <button type="button" (click)="submitForm()" [disabled]="saving()" class="btn-primary flex-1">
            {{ saving() ? t('plants.saving') : t('common.save') }}
          </button>
        </div>
      </app-dialog>

      <!-- Delete confirmation -->
      <app-dialog [open]="!!deletingUser()"
                  [title]="deletingUser() ? t('admin.deleteConfirmTitle', { email: deletingUser()!.email }) : ''"
                  [subtitle]="t('admin.deleteConfirmBody')"
                  (closed)="cancelDelete()">
        @if (formError()) {
          <div class="p-2 rounded-md bg-red-50 border border-red-200 text-[11px] text-red-700">
            {{ formError() }}
          </div>
        }
        <div dialog-actions class="flex gap-3">
          <button type="button" (click)="cancelDelete()" class="btn-secondary flex-1">{{ t('common.cancel') }}</button>
          <button type="button" (click)="doDelete()" [disabled]="saving()" class="btn-danger flex-1">
            {{ saving() ? t('plants.removing') : t('admin.delete') }}
          </button>
        </div>
      </app-dialog>
    </ng-container>
```

Replace `closeForm()` and `cancelDelete()` with:

```ts
  closeForm() {
    if (this.saving()) return;
    this.formOpen.set(false);
    this.formError.set(null);
  }
```

```ts
  cancelDelete() {
    if (this.saving()) return;
    this.deletingUser.set(null);
    this.formError.set(null);
  }
```

(`submitForm` sets `saving` to false before it calls `closeForm()`, and `doDelete` clears `deletingUser` itself, so both success paths still close.)

- [ ] **Step 4: Checkpoint**

Run: `cd frontend && grep -rc "fixed inset-0" src/app | grep -v ":0"`
Expected: no output (no hand-made overlay left anywhere in `src/app`).

Run (PowerShell): `cd frontend; npx ng test --watch=false`
Expected: all tests pass.

Run: `cd frontend && npm run build`
Expected: build succeeds. No commit.

---

### Task 6: Frontend — labelled, translated navigation

**Files:**
- Modify (rewrite): `frontend/src/app/shared/components/shell/shell.component.ts`

- [ ] **Step 1: Rewrite the shell**

Replace `frontend/src/app/shared/components/shell/shell.component.ts` with:

```ts
import { Component, OnInit, computed, inject } from '@angular/core';
import { Router, RouterOutlet, RouterLink, RouterLinkActive } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { AuthService } from '../../../core/services/auth.service';
import { PushService } from '../../../core/services/push.service';
import { IconComponent } from '../atoms/icon.component';
import { ToastComponent } from '../atoms/toast.component';

interface NavItem {
  path: string;
  labelKey: string;
  icon: 'home' | 'plants' | 'calendar' | 'archive' | 'admin' | 'settings';
}

const MAIN_ITEMS: NavItem[] = [
  { path: '/',         labelKey: 'nav.home',     icon: 'home' },
  { path: '/plants',   labelKey: 'nav.plants',   icon: 'plants' },
  { path: '/calendar', labelKey: 'nav.calendar', icon: 'calendar' },
  { path: '/history',  labelKey: 'nav.history',  icon: 'archive' },
];
const ADMIN_ITEM: NavItem = { path: '/admin', labelKey: 'nav.admin', icon: 'admin' };
const SETTINGS_ITEM: NavItem = { path: '/settings', labelKey: 'nav.settings', icon: 'settings' };

@Component({
  selector: 'app-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, IconComponent, ToastComponent, TranslocoDirective],
  template: `
    <div class="flex h-dvh bg-gw-parchment overflow-hidden" *transloco="let t">

      <!-- Desktop sidebar — icon-only rail; each link is named for screen readers -->
      <aside class="hidden lg:flex flex-col w-16 bg-gw-parchment border-r border-gw-border shrink-0">

        <!-- Logo -->
        <div class="flex items-center justify-center py-4 shrink-0">
          <a routerLink="/" [title]="t('nav.home')" [attr.aria-label]="t('nav.home')"
             class="w-8 h-8 rounded-lg bg-gw-green-light flex items-center justify-center hover:bg-gw-green-light/60 transition-colors text-gw-green-dark">
            <app-icon name="logo" class="w-4 h-4" strokeWidth="1.8" />
          </a>
        </div>

        <!-- Nav -->
        <nav class="flex flex-col items-center gap-1 px-2 flex-1">
          @for (item of mainItems; track item.path) {
            <a [routerLink]="item.path" [title]="t(item.labelKey)" [attr.aria-label]="t(item.labelKey)"
               routerLinkActive="" #rla="routerLinkActive" ariaCurrentWhenActive="page"
               [routerLinkActiveOptions]="{exact: item.path === '/'}"
               [class.bg-gw-green-light]="rla.isActive"
               [class.text-gw-green-dark]="rla.isActive"
               [class.text-gw-muted]="!rla.isActive"
               class="w-10 h-10 flex items-center justify-center rounded-xl hover:bg-gw-surface hover:text-gray-600 transition-colors">
              <app-icon [name]="item.icon" class="w-[22px] h-[22px]" />
            </a>
          }
        </nav>

        <!-- Admin (superuser only) + Settings + Logout -->
        <div class="flex flex-col items-center gap-1 px-2 pb-5">
          @for (item of railFooterItems(); track item.path) {
            <a [routerLink]="item.path" [title]="t(item.labelKey)" [attr.aria-label]="t(item.labelKey)"
               routerLinkActive="" #frla="routerLinkActive" ariaCurrentWhenActive="page"
               [class.bg-gw-green-light]="frla.isActive"
               [class.text-gw-green-dark]="frla.isActive"
               [class.text-gw-muted]="!frla.isActive"
               class="w-10 h-10 flex items-center justify-center rounded-xl hover:bg-gw-surface hover:text-gray-600 transition-colors">
              <app-icon [name]="item.icon" class="w-[22px] h-[22px]" />
            </a>
          }
          <button type="button" (click)="logout()" [title]="t('nav.logout')" [attr.aria-label]="t('nav.logout')"
                  class="w-10 h-10 flex items-center justify-center rounded-xl text-gw-muted hover:bg-gw-surface hover:text-red-500 transition-colors">
            <app-icon name="logout" class="w-[22px] h-[22px]" />
          </button>
        </div>

      </aside>

      <!-- Main content -->
      <main class="flex-1 overflow-y-auto pb-20 lg:pb-0">
        <router-outlet />
      </main>
      <app-toasts />

      <!-- Mobile bottom nav — icon with its label underneath -->
      <nav class="lg:hidden fixed bottom-0 inset-x-0 bg-gw-surface/95 backdrop-blur-sm border-t border-gw-border flex z-50">
        @for (item of mobileItems(); track item.path) {
          <a [routerLink]="item.path"
             routerLinkActive="" #mrla="routerLinkActive" ariaCurrentWhenActive="page"
             [routerLinkActiveOptions]="{exact: item.path === '/'}"
             [class.text-gw-green-dark]="mrla.isActive"
             [class.text-gw-muted]="!mrla.isActive"
             class="flex-1 min-w-0 flex flex-col items-center justify-center gap-0.5 pt-1.5 pb-2 transition-colors">
            <span class="w-12 h-8 flex items-center justify-center rounded-full transition-colors"
                  [class.bg-gw-green-light]="mrla.isActive">
              <app-icon [name]="item.icon" class="w-[22px] h-[22px]" />
            </span>
            <span class="block max-w-full truncate px-0.5 text-[12px] leading-4" [class.font-semibold]="mrla.isActive">{{ t(item.labelKey) }}</span>
          </a>
        }
      </nav>

    </div>
  `,
})
export class ShellComponent implements OnInit {
  private auth = inject(AuthService);
  private push = inject(PushService);
  private router = inject(Router);

  readonly mainItems = MAIN_ITEMS;

  /** Desktop rail footer: Admin for superusers, then Settings. */
  readonly railFooterItems = computed<NavItem[]>(() =>
    this.auth.isSuperuser() ? [ADMIN_ITEM, SETTINGS_ITEM] : [SETTINGS_ITEM]);

  /** Mobile bottom nav: Admin goes before Settings for superusers. */
  readonly mobileItems = computed<NavItem[]>(() => [...MAIN_ITEMS, ...this.railFooterItems()]);

  ngOnInit() {
    // Route push notification clicks to the plant page that triggered them.
    this.push.onClicks(({ notification }) => {
      const data = (notification as any)?.data;
      if (data?.url) {
        this.router.navigateByUrl(data.url);
      }
    });
  }

  logout() {
    this.auth.logout();
  }
}
```

- [ ] **Step 2: Checkpoint**

Run (PowerShell): `cd frontend; npx ng test --watch=false`
Expected: all tests pass.

Run: `cd frontend && npm run build`
Expected: build succeeds. No commit.

---

### Task 7: Frontend — remove "Monitored"

**Files:**
- Modify: `frontend/src/app/features/plants/plants.component.ts`
- Modify: `frontend/src/app/features/plants/plant-detail.component.ts`
- Modify: `frontend/src/app/features/home/home.component.ts`
- Modify: `frontend/src/app/features/plants/quick-log-sheet.component.ts`
- Modify: `frontend/src/app/core/services/plant.service.ts`

The wording keys were already rewritten in Task 2. The `monitored` field stays in the `Plant` type and in `PLANT_FIELDS`; only its UI and `setMonitored` go.

- [ ] **Step 1: Plants page**

In `plants.component.ts`:

Delete line 32:

```html
            @if (plants().length > 0) { · {{ t('plants.allMonitored') }} }
```

Delete the badge (lines 174-175):

```html
                <app-status-badge [label]="plant.monitored ? t('plants.monitored') : t('plants.paused')"
                                  [variant]="plant.monitored ? 'green' : 'gray'" />
```

Delete the menu item (lines 193-197):

```html
                <button (click)="toggleMonitored(plant)"
                        class="w-full flex items-center gap-3 px-4 py-3 text-[13px] text-gray-700 hover:bg-gray-50 transition-colors">
                  <app-icon [name]="plant.monitored ? 'pause' : 'play'" class="w-[14px] h-[14px]" />
                  {{ plant.monitored ? t('plants.pauseMonitoring') : t('plants.resumeMonitoring') }}
                </button>
```

Delete the method (lines 416-420):

```ts
  toggleMonitored(plant: Plant) {
    this.plantService.setMonitored(plant.id, !plant.monitored).subscribe({
      error: err => { console.error('Failed to update plant:', err); this.toast.error('common.saveFailed'); },
    });
  }
```

Remove `StatusBadgeComponent` from the `imports` array and delete its import line (`import { StatusBadgeComponent } from '../../shared/components/atoms/status-badge.component';`); nothing else in the file uses it.

- [ ] **Step 2: Plant page**

In `plant-detail.component.ts`:

Delete the menu item (lines 50-54):

```html
                <button (click)="toggleMonitored($event)"
                        class="w-full flex items-center gap-3 px-4 py-3 text-[13px] text-gray-700 hover:bg-gray-50 transition-colors">
                  <app-icon [name]="plant()!.monitored ? 'pause' : 'play'" class="w-[14px] h-[14px]" />
                  {{ plant()!.monitored ? t('plants.pauseMonitoring') : t('plants.resumeMonitoring') }}
                </button>
```

Replace the start of the plant card, from `<div class="sticky top-0 z-30 rounded-2xl p-5 mb-4 shadow-sm transition-colors"` (line 74) through the two closing `</div>` lines that end the name column and the icon row, just before the blank line and `<!-- Stats -->` (lines 74-112), with:

```html
        <div class="sticky top-0 z-30 rounded-2xl p-5 mb-4 shadow-sm bg-gw-green-light">
          <div class="flex items-center gap-4 mb-5">
            <div class="w-16 h-16 rounded-full bg-white flex items-center justify-center text-3xl shrink-0">
              {{ getEmoji(p.type) }}
            </div>
            <div class="flex-1 min-w-0">
              <div class="flex items-center gap-2 flex-wrap">
                <h1 class="text-[20px] font-semibold leading-tight text-gw-green-dark">
                  {{ p.name }}
                </h1>
                @if (p.code) {
                  <button (click)="copyCode(p.code)"
                          [title]="t('plants.copyCode')"
                          class="text-[11px] font-mono font-medium tracking-wider bg-white border-[0.5px] border-gw-green-light text-gw-green-dark px-2 py-0.5 rounded-md hover:bg-gw-green-light/40 transition-colors cursor-pointer">
                    {{ p.code }}
                  </button>
                }
              </div>
              <p class="text-[13px] mt-0.5 text-gw-green-dark/70">
                {{ plantService.cropLabel(p) }} · {{ p.count === 1 ? t('plants.plantCountOne') : t('plants.plantCount', { n: p.count }) }}
              </p>
            </div>
          </div>
```

(The `<!-- Stats -->` grid and the card's closing `</div>` that follow are unchanged.)

Delete the method `toggleMonitored(e: Event) { … }` (lines 601-609).

Remove `StatusBadgeComponent` from the `imports` array and delete its import line; the paused badge was its only use in this file.

- [ ] **Step 3: Home plants strip**

In `home.component.ts`, delete the status line (lines 250-254):

```html
              <span class="inline-flex items-center gap-1.5 text-[11px]"
                    [class.text-gw-green-dark]="plant.monitored" [class.text-gw-muted]="!plant.monitored">
                <span class="w-1.5 h-1.5 rounded-full" [class.bg-gw-green]="plant.monitored" [class.bg-gw-subtle]="!plant.monitored"></span>
                {{ plant.monitored ? t('plants.monitored') : t('plants.paused') }}
              </span>
```

- [ ] **Step 4: Quick log targets all active plantings**

In `quick-log-sheet.component.ts`, replace lines 143-146:

```ts
  /** Only monitored, non-archived plants are batch-targetable. */
  availablePlants = computed(() =>
    this.plants().filter(p => !p.archived && p.monitored)
  );
```

with:

```ts
  /** Every active (non-archived) planting is batch-targetable. */
  availablePlants = computed(() =>
    this.plants().filter(p => !p.archived)
  );
```

- [ ] **Step 5: Remove `PlantService.setMonitored`**

In `plant.service.ts`, delete the `SET_MONITORED` constant (lines 98-102):

```ts
const SET_MONITORED = gql`
  mutation SetPlantMonitored($id: String!, $monitored: Boolean!) {
    setPlantMonitored(id: $id, monitored: $monitored) { ${PLANT_FIELDS} }
  }
`;
```

and the method `setMonitored(id: string, monitored: boolean): Observable<Plant> { … }` (lines 337-349).

- [ ] **Step 6: Verify nothing still uses the removed code**

Run: `cd frontend && grep -rn "setMonitored\|toggleMonitored\|plants.monitored\|plants.paused\|monitoringPaused\|allMonitored\|pauseMonitoring\|resumeMonitoring\|\.monitored" src/app`
Expected: only `plant.service.ts` lines for the `monitored: boolean;` field, `PLANT_FIELDS`, the raw type and `monitored: p.monitored ?? true` in `mapPlants`.

- [ ] **Step 7: Checkpoint**

Run (PowerShell): `cd frontend; npx ng test --watch=false`
Expected: all tests pass.

Run: `cd frontend && npm run build`
Expected: build succeeds. No commit.

---

### Task 8: Frontend — first launch, verification as a reminder, Google consent and on-demand Google script (TDD for the guard)

**Files:**
- Modify: `frontend/src/app/core/constants/storage-keys.ts`
- Create: `frontend/src/app/core/guards/auth.guard.spec.ts`
- Modify: `frontend/src/app/core/guards/auth.guard.ts`
- Modify: `frontend/src/app/core/services/auth.service.ts`
- Modify: `frontend/src/app/features/auth/gsi-helper.ts`
- Modify: `frontend/src/index.html:16-17` (remove the GSI script)
- Create: `frontend/src/app/features/auth/google-consent.component.ts`
- Modify (rewrite): `frontend/src/app/features/auth/login.component.ts`
- Modify (rewrite): `frontend/src/app/features/auth/register.component.ts`
- Modify: `frontend/src/app/features/home/home.component.ts:43-57`

- [ ] **Step 1: Add the device flag key**

Replace `frontend/src/app/core/constants/storage-keys.ts` with:

```ts
export const STORAGE_KEYS = {
  TOKEN: 'growwatch-token',
  TIER: 'growwatch-tier',
  ROLE: 'growwatch-role',
  LOCATION: 'growwatch-location',
  SETTINGS: 'growwatch-settings',
  DEBUG: 'growwatch-show-debug',
  /** Set to '1' once anyone has signed in on this device. Never cleared. */
  HAS_SIGNED_IN: 'growwatch-has-signed-in',
} as const;
```

- [ ] **Step 2: Write the failing guard tests**

Create `frontend/src/app/core/guards/auth.guard.spec.ts`:

```ts
import { TestBed } from '@angular/core/testing';
import { Router, UrlTree, provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it } from 'vitest';
import { authGuard } from './auth.guard';
import { AuthService } from '../services/auth.service';
import { STORAGE_KEYS } from '../constants/storage-keys';

describe('authGuard', () => {
  let signedIn: boolean;

  beforeEach(() => {
    localStorage.clear();
    signedIn = false;
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { isAuthenticated: () => signedIn } },
      ],
    });
  });

  const run = () => TestBed.runInInjectionContext(() => authGuard({} as any, {} as any));
  const url = (result: unknown) => TestBed.inject(Router).serializeUrl(result as UrlTree);

  it('lets a signed-in user through', () => {
    signedIn = true;
    expect(run()).toBe(true);
  });

  it('sends a device that has never signed in to /register', () => {
    expect(url(run())).toBe('/register');
  });

  it('sends a device that has signed in before to /login', () => {
    localStorage.setItem(STORAGE_KEYS.HAS_SIGNED_IN, '1');
    expect(url(run())).toBe('/login');
  });
});
```

- [ ] **Step 3: Run the tests to verify they fail**

Run (PowerShell): `cd frontend; npx ng test --watch=false`
Expected: FAIL in `auth.guard.spec.ts`: `sends a device that has never signed in to /register` expects `/register` but gets `/login`. The other two guard tests pass.

- [ ] **Step 4: Update the guard**

Replace `frontend/src/app/core/guards/auth.guard.ts` with:

```ts
import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../services/auth.service';
import { STORAGE_KEYS } from '../constants/storage-keys';

/**
 * Signed-out visitors go to Sign in if this device has signed in before,
 * otherwise to Create account (a first launch from the store).
 */
export const authGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  if (auth.isAuthenticated()) return true;
  return router.createUrlTree([hasSignedInOnThisDevice() ? '/login' : '/register']);
};

function hasSignedInOnThisDevice(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEYS.HAS_SIGNED_IN) === '1';
  } catch {
    return false;
  }
}
```

- [ ] **Step 5: Run the tests to verify they pass**

Run (PowerShell): `cd frontend; npx ng test --watch=false`
Expected: PASS, including the 3 guard tests.

- [ ] **Step 6: AuthService — flag, sign-up language, no resend-by-email**

In `frontend/src/app/core/services/auth.service.ts`:

Add the import after line 2:

```ts
import { TranslocoService } from '@jsverse/transloco';
```

After `private router = inject(Router);` (line 33) add:

```ts
  private transloco = inject(TranslocoService);
```

In the constructor, directly after `if (payload.exp * 1000 > Date.now()) {` (line 46), add:

```ts
          // A restored session means this device has signed in before.
          markSignedInOnDevice();
```

Replace `register()` (lines 86-94) with:

```ts
  async register(email: string, password: string): Promise<void> {
    await this.authMutation(
      `mutation Register($email: String!, $password: String!, $locale: String) {
        register(email: $email, password: $password, locale: $locale) { token email role userId subscriptionTier emailVerified }
      }`,
      // The verification email goes out in the language the user signed up in.
      { email, password, locale: this.transloco.getActiveLang() },
      'register',
    );
  }
```

In `loginWithGoogle()`, after `localStorage.setItem(ROLE_KEY, userRole);` (line 115) add:

```ts
    markSignedInOnDevice();
```

Delete `resendVerificationByEmail()` and its comment (lines 150-157):

```ts
  /** Unauthenticated — used by the login screen when the user gets
   *  'auth.emailNotVerified' and needs the verification email re-sent. */
  async resendVerificationByEmail(email: string): Promise<void> {
    await this.plainMutation(
      `mutation ResendVerificationEmail($email: String!) { resendVerificationEmail(email: $email) }`,
      { email },
    );
  }
```

In `authMutation()`, after `localStorage.setItem(ROLE_KEY, userRole);` (line 251) add:

```ts
    markSignedInOnDevice();
```

At the end of the file, after the class, add:

```ts
/** Device flag for the first-launch decision in authGuard. Logout and account deletion keep it. */
function markSignedInOnDevice(): void {
  try {
    localStorage.setItem(STORAGE_KEYS.HAS_SIGNED_IN, '1');
  } catch {
    // Storage unavailable (private mode): first launch shows Create account again.
  }
}
```

- [ ] **Step 7: Load Google's script only on the auth pages, and share the rendering helper**

In `frontend/src/index.html`, delete the GSI script and its comment (lines 16-17 before Task 2; lines 13-14 after it):

```html
  <!-- Google Identity Services (loaded once; used by login + register pages). Safe to keep when client id is unset. -->
  <script src="https://accounts.google.com/gsi/client" async defer></script>
```

In `frontend/src/app/features/auth/gsi-helper.ts`, replace the header comment (lines 1-5):

```ts
/**
 * Tiny wrapper around the Google Identity Services button. The GSI script is
 * loaded once from index.html with `async defer`, so on the first auth-page
 * visit it may not be ready yet — we poll until `google.accounts.id` exists.
 */
```

with:

```ts
/**
 * Tiny wrapper around the Google Identity Services button. The GSI script is
 * not in index.html: loadGsiScript() injects it on demand, so only the
 * Sign in and Create account pages contact Google. Even after `onload`,
 * `google.accounts.id` can appear a moment later, so we still poll for it.
 */
```

Then, after `declare const google: any;` (line 6), add:

```ts

const GSI_SRC = 'https://accounts.google.com/gsi/client';
let gsiScript: Promise<void> | null = null;

/**
 * Inject the GSI script once. Resolves when it has loaded; rejects if it
 * fails (the next call then tries again).
 */
export function loadGsiScript(): Promise<void> {
  if (typeof google !== 'undefined' && google?.accounts?.id) return Promise.resolve();
  if (gsiScript) return gsiScript;
  gsiScript = new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = GSI_SRC;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      gsiScript = null;
      script.remove();
      reject(new Error('Google Identity Services failed to load'));
    };
    document.head.appendChild(script);
  });
  return gsiScript;
}
```

Append after `renderGsiButton` (after its closing `}`):

```ts
/**
 * Load the GSI script, wait for the host element to appear under `root` (it
 * may sit inside an `@if` or `*transloco` view that renders after
 * AfterViewInit), then render the button into it. Throws if the script fails,
 * the host never appears, or GSI fails to render.
 */
export async function renderGsiButtonWhenReady(
  root: HTMLElement,
  selector: string,
  opts: Omit<GsiOptions, 'element'>,
): Promise<void> {
  await loadGsiScript();
  let element: HTMLElement | null = null;
  for (let i = 0; i < 30; i++) {
    element = root.querySelector<HTMLElement>(selector);
    if (element) break;
    await new Promise(r => setTimeout(r, 100));
  }
  if (!element) throw new Error(`GSI host "${selector}" not found`);
  await renderGsiButton({ ...opts, element });
}
```

(`renderGsiButton` still calls `waitForGsi()` first, which covers the short gap between `onload` and `google.accounts.id`. When there is no Google client id, the login and register pages never call the helper, so no page loads the script.)

- [ ] **Step 8: Google consent sentence**

Create `frontend/src/app/features/auth/google-consent.component.ts`:

```ts
import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';

const TERMS = '[[terms]]';
const PRIVACY = '[[privacy]]';

/**
 * "By continuing with Google you accept the Terms and Privacy Policy." The
 * sentence is translated with marker values for {{terms}} and {{privacy}},
 * then split so the two names render as real links.
 */
@Component({
  selector: 'app-google-consent',
  imports: [RouterLink, TranslocoDirective],
  template: `
    <p class="text-[12px] leading-relaxed text-gw-muted text-center" *transloco="let t">
      @for (part of parts(t('auth.googleConsent', { terms: TERMS, privacy: PRIVACY })); track $index) {
        @if (part === TERMS) {
          <a routerLink="/terms" class="text-gw-green-dark font-medium underline">{{ t('auth.consentTerms') }}</a>
        } @else if (part === PRIVACY) {
          <a routerLink="/privacy" class="text-gw-green-dark font-medium underline">{{ t('auth.consentPrivacy') }}</a>
        } @else {
          {{ part }}
        }
      }
    </p>
  `,
})
export class GoogleConsentComponent {
  readonly TERMS = TERMS;
  readonly PRIVACY = PRIVACY;

  parts(text: string): string[] {
    return text.split(/(\[\[terms\]\]|\[\[privacy\]\])/).filter(part => part !== '');
  }
}
```

- [ ] **Step 9: Login page**

Replace `frontend/src/app/features/auth/login.component.ts` with:

```ts
import { AfterViewInit, Component, ElementRef, signal, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { AuthService, GOOGLE_CLIENT_ID } from '../../core/services/auth.service';
import { IconComponent } from '../../shared/components/atoms/icon.component';
import { isGsiEnvironmentSupported, renderGsiButtonWhenReady } from './gsi-helper';
import { GoogleConsentComponent } from './google-consent.component';

@Component({
  selector: 'app-login',
  imports: [FormsModule, RouterLink, IconComponent, TranslocoDirective, GoogleConsentComponent],
  template: `
    <div class="min-h-screen bg-gw-parchment flex flex-col items-center justify-center px-6" *transloco="let t">

      <!-- Logo + branding -->
      <div class="flex flex-col items-center mb-10">
        <img src="/icons/icon-192x192.png" alt="GrowWatch" class="w-20 h-20 rounded-2xl shadow-sm mb-5" />
        <h1 class="text-[1.75rem] tracking-tight">
          <span class="font-bold text-gw-green-dark">Grow</span><span class="font-normal text-gray-500">Watch</span>
        </h1>
        <p class="text-gray-400 text-sm mt-1">{{ t('auth.tagline') }}</p>
      </div>

      <!-- Form card -->
      <form (ngSubmit)="signIn()"
            class="w-full max-w-sm bg-gw-surface rounded-2xl p-8 shadow-sm border border-gw-border/50">

        @if (googleEnabled) {
          <div class="mb-5 flex flex-col items-center gap-3">
            <div class="gsi-host flex justify-center"></div>
            @if (googleError()) {
              <p class="text-[12px] text-red-500">{{ t('auth.googleFailed') }}</p>
            }
            <app-google-consent />
            <div class="w-full flex items-center gap-3 text-[11px] text-gray-400 uppercase tracking-wider">
              <span class="flex-1 h-px bg-gw-border"></span>
              {{ t('auth.or') }}
              <span class="flex-1 h-px bg-gw-border"></span>
            </div>
          </div>
        }

        <!-- Email -->
        <div class="mb-5">
          <label class="block text-sm font-medium text-gray-700 mb-1.5">{{ t('auth.email') }}</label>
          <input
            type="email"
            inputmode="email"
            autocomplete="email"
            [(ngModel)]="email"
            name="email"
            [placeholder]="t('auth.emailPlaceholder')"
            class="w-full px-4 py-3 rounded-xl shadow-gw-sm bg-white text-gray-800 placeholder-gray-400 text-sm focus:outline-none focus:ring-2 focus:ring-gw-green/30 focus:border-gw-green transition-colors"
          />
        </div>

        <!-- Password -->
        <div class="mb-7">
          <label class="block text-sm font-medium text-gray-700 mb-1.5">{{ t('auth.password') }}</label>
          <div class="relative">
            <input
              [type]="showPassword() ? 'text' : 'password'"
              autocomplete="current-password"
              [(ngModel)]="password"
              name="password"
              [placeholder]="t('auth.passwordPlaceholder')"
              class="w-full px-4 py-3 pr-11 rounded-xl shadow-gw-sm bg-white text-gray-800 placeholder-gray-400 text-sm focus:outline-none focus:ring-2 focus:ring-gw-green/30 focus:border-gw-green transition-colors"
            />
            <button type="button" (click)="showPassword.set(!showPassword())"
                    class="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 transition-colors">
              <app-icon [name]="showPassword() ? 'eye-off' : 'eye'" class="w-[18px] h-[18px]" strokeWidth="1.8" />
            </button>
          </div>
        </div>

        @if (error()) {
          <p class="text-sm text-red-500 mb-4 text-center">{{ error() }}</p>
        }

        <div class="text-right -mt-4 mb-5">
          <a routerLink="/forgot-password" class="text-[12px] text-gw-green-dark hover:underline">{{ t('auth.forgotPassword') }}</a>
        </div>

        <!-- Sign in button -->
        <button
          type="submit"
          [disabled]="loading()"
          class="w-full py-3.5 rounded-xl bg-gw-green text-white font-semibold text-base hover:bg-gw-green-dark transition-colors disabled:opacity-40 disabled:cursor-not-allowed">
          {{ loading() ? t('auth.signingIn') : t('auth.signIn') }}
        </button>

        <p class="text-[14px] text-gray-500 text-center mt-5">
          {{ t('auth.noAccount') }}
          <a routerLink="/register" class="text-gw-green-dark font-semibold hover:underline">{{ t('auth.createAccount') }}</a>
        </p>
      </form>
    </div>
  `,
})
export class LoginComponent implements AfterViewInit {
  private auth = inject(AuthService);
  private router = inject(Router);
  private transloco = inject(TranslocoService);
  private host = inject(ElementRef<HTMLElement>);

  email = '';
  password = '';
  showPassword = signal(false);
  error = signal('');
  loading = signal(false);

  // Google sign-in — gated on both client id presence and the browser/PWA
  // actually supporting GSI/FedCM.
  readonly googleEnabled = !!GOOGLE_CLIENT_ID && isGsiEnvironmentSupported();
  googleError = signal(false);

  async ngAfterViewInit() {
    if (!this.googleEnabled) return;
    try {
      await renderGsiButtonWhenReady(this.host.nativeElement as HTMLElement, '.gsi-host', {
        clientId: GOOGLE_CLIENT_ID,
        text: 'signin_with',
        onCredential: credential => this.handleGoogleCredential(credential),
      });
    } catch {
      this.googleError.set(true);
    }
  }

  private async handleGoogleCredential(credential: string) {
    this.error.set('');
    this.loading.set(true);
    try {
      const { isNewUser } = await this.auth.loginWithGoogle(credential);
      if (isNewUser) this.router.navigate(['/plants/new'], { queryParams: { welcome: 1 } });
      else this.router.navigate(['/']);
    } catch (err: any) {
      const msg = String(err?.message ?? '');
      const key = msg.startsWith('auth.') ? msg : 'auth.googleFailed';
      this.error.set(this.transloco.translate(key));
    } finally {
      this.loading.set(false);
    }
  }

  async signIn() {
    if (!this.email || !this.password) return;
    this.error.set('');
    this.loading.set(true);
    try {
      await this.auth.login(this.email, this.password);
      this.router.navigate(['/']);
    } catch (err: any) {
      const msg = String(err?.message ?? '');
      const key = msg.startsWith('auth.') ? msg : 'auth.loginFailed';
      this.error.set(this.transloco.translate(key));
    } finally {
      this.loading.set(false);
    }
  }
}
```

(The `text-gray-400`/`text-red-500` classes kept here are changed by the contrast script in Task 11.)

- [ ] **Step 10: Register page**

Replace `frontend/src/app/features/auth/register.component.ts` with:

```ts
import { AfterViewInit, Component, ElementRef, signal, inject, computed } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { AuthService, GOOGLE_CLIENT_ID } from '../../core/services/auth.service';
import { IconComponent } from '../../shared/components/atoms/icon.component';
import { isGsiEnvironmentSupported, renderGsiButtonWhenReady } from './gsi-helper';
import { GoogleConsentComponent } from './google-consent.component';

@Component({
  selector: 'app-register',
  imports: [FormsModule, RouterLink, IconComponent, TranslocoDirective, GoogleConsentComponent],
  template: `
    <div class="min-h-screen bg-gw-parchment flex flex-col items-center justify-center px-6 py-10" *transloco="let t">

      <div class="flex flex-col items-center mb-8">
        <img src="/icons/icon-192x192.png" alt="GrowWatch" class="w-20 h-20 rounded-2xl shadow-sm mb-5" />
        <h1 class="text-[1.75rem] tracking-tight">
          <span class="font-bold text-gw-green-dark">Grow</span><span class="font-normal text-gray-500">Watch</span>
        </h1>
        <p class="text-gray-400 text-sm mt-1">{{ t('auth.registerTagline') }}</p>
      </div>

      <form (ngSubmit)="submit()" autocomplete="on"
            class="w-full max-w-sm bg-gw-surface rounded-2xl p-8 shadow-sm border border-gw-border/50">

        <p class="text-[14px] text-gray-500 text-center mb-5">
          {{ t('auth.haveAccount') }}
          <a routerLink="/login" class="text-gw-green-dark font-semibold hover:underline">{{ t('auth.signIn') }}</a>
        </p>

        @if (googleEnabled) {
          <div class="mb-5 flex flex-col items-center gap-3">
            <div class="gsi-host flex justify-center"></div>
            @if (googleError()) {
              <p class="text-[12px] text-red-500">{{ t('auth.googleFailed') }}</p>
            }
            <app-google-consent />
            <div class="w-full flex items-center gap-3 text-[11px] text-gray-400 uppercase tracking-wider">
              <span class="flex-1 h-px bg-gw-border"></span>
              {{ t('auth.or') }}
              <span class="flex-1 h-px bg-gw-border"></span>
            </div>
          </div>
        }

        <div class="mb-5">
          <label class="block text-sm font-medium text-gray-700 mb-1.5">{{ t('auth.email') }}</label>
          <input
            type="email"
            inputmode="email"
            autocomplete="email"
            [(ngModel)]="email"
            name="email"
            [placeholder]="t('auth.emailPlaceholder')"
            class="w-full px-4 py-3 rounded-xl shadow-gw-sm bg-white text-gray-800 placeholder-gray-400 text-sm focus:outline-none focus:ring-2 focus:ring-gw-green/30 focus:border-gw-green transition-colors"
          />
        </div>

        <div class="mb-5">
          <label class="block text-sm font-medium text-gray-700 mb-1.5">{{ t('auth.password') }}</label>
          <div class="relative">
            <input
              [type]="showPassword() ? 'text' : 'password'"
              autocomplete="new-password"
              [(ngModel)]="password"
              name="password"
              [placeholder]="t('auth.passwordPlaceholder')"
              class="w-full px-4 py-3 pr-11 rounded-xl shadow-gw-sm bg-white text-gray-800 placeholder-gray-400 text-sm focus:outline-none focus:ring-2 focus:ring-gw-green/30 focus:border-gw-green transition-colors"
            />
            <button type="button" (click)="showPassword.set(!showPassword())"
                    class="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 transition-colors">
              <app-icon [name]="showPassword() ? 'eye-off' : 'eye'" class="w-[18px] h-[18px]" strokeWidth="1.8" />
            </button>
          </div>
          <p class="text-[11px] text-gray-400 mt-1.5">{{ t('auth.passwordHint') }}</p>
        </div>

        <div class="mb-6">
          <label class="block text-sm font-medium text-gray-700 mb-1.5">{{ t('auth.confirmPassword') }}</label>
          <input
            [type]="showPassword() ? 'text' : 'password'"
            autocomplete="new-password"
            [(ngModel)]="confirm"
            name="confirm"
            [placeholder]="t('auth.confirmPlaceholder')"
            class="w-full px-4 py-3 rounded-xl shadow-gw-sm bg-white text-gray-800 placeholder-gray-400 text-sm focus:outline-none focus:ring-2 focus:ring-gw-green/30 focus:border-gw-green transition-colors"
          />
        </div>

        <!-- GDPR: explicit consent to terms + privacy policy. Required to submit. -->
        <label class="flex items-start gap-2 mb-5 cursor-pointer">
          <input type="checkbox" [(ngModel)]="acceptedTerms" name="acceptedTerms"
                 class="mt-0.5 w-4 h-4 accent-gw-green shrink-0" />
          <span class="text-[12px] text-gray-600 leading-relaxed">
            {{ t('auth.consentPrefix') }}
            <a routerLink="/terms" target="_blank" class="text-gw-green-dark font-medium hover:underline">{{ t('auth.consentTerms') }}</a>
            {{ t('auth.consentAnd') }}
            <a routerLink="/privacy" target="_blank" class="text-gw-green-dark font-medium hover:underline">{{ t('auth.consentPrivacy') }}</a>.
          </span>
        </label>

        @if (error()) {
          <p class="text-sm text-red-500 mb-4 text-center">{{ error() }}</p>
        }

        <button
          type="submit"
          [disabled]="loading() || !canSubmit()"
          class="w-full py-3.5 rounded-xl bg-gw-green text-white font-semibold text-base hover:bg-gw-green-dark transition-colors disabled:opacity-40 disabled:cursor-not-allowed">
          {{ loading() ? t('auth.creating') : t('auth.createAccount') }}
        </button>
      </form>
    </div>
  `,
})
export class RegisterComponent implements AfterViewInit {
  private auth = inject(AuthService);
  private router = inject(Router);
  private host = inject(ElementRef<HTMLElement>);
  private transloco = inject(TranslocoService);

  email = '';
  password = '';
  confirm = '';
  acceptedTerms = false;
  showPassword = signal(false);
  error = signal('');
  loading = signal(false);

  // Google sign-in — gated on both client id presence and the browser/PWA
  // actually supporting GSI/FedCM.
  readonly googleEnabled = !!GOOGLE_CLIENT_ID && isGsiEnvironmentSupported();
  googleError = signal(false);

  canSubmit = computed(() => true);

  async ngAfterViewInit() {
    if (!this.googleEnabled) return;
    try {
      await renderGsiButtonWhenReady(this.host.nativeElement as HTMLElement, '.gsi-host', {
        clientId: GOOGLE_CLIENT_ID,
        text: 'signup_with',
        onCredential: credential => this.handleGoogleCredential(credential),
      });
    } catch {
      this.googleError.set(true);
    }
  }

  private async handleGoogleCredential(credential: string) {
    this.error.set('');
    this.loading.set(true);
    try {
      const { isNewUser } = await this.auth.loginWithGoogle(credential);
      if (isNewUser) this.router.navigate(['/plants/new'], { queryParams: { welcome: 1 } });
      else this.router.navigate(['/']);
    } catch (err: any) {
      const msg = String(err?.message ?? '');
      this.error.set(this.transloco.translate(msg.startsWith('auth.') ? msg : 'auth.googleFailed'));
    } finally {
      this.loading.set(false);
    }
  }

  async submit() {
    const email = this.email.trim();
    if (!email || !this.password || !this.confirm) {
      this.error.set(this.transloco.translate('auth.fillAllFields'));
      return;
    }
    if (!this.acceptedTerms) {
      this.error.set(this.transloco.translate('auth.acceptTermsRequired'));
      return;
    }
    if (this.password.length < 8) {
      this.error.set(this.transloco.translate('auth.passwordTooShort'));
      return;
    }
    if (this.password !== this.confirm) {
      this.error.set(this.transloco.translate('auth.passwordsDontMatch'));
      return;
    }
    this.error.set('');
    this.loading.set(true);
    try {
      await this.auth.register(email, this.password);
      // A brand-new account has no plantings: start with the add flow.
      this.router.navigate(['/plants/new'], { queryParams: { welcome: 1 } });
    } catch (err: any) {
      const msg = String(err?.message ?? '');
      if (msg.startsWith('auth.')) this.error.set(this.transloco.translate(msg));
      else this.error.set(msg || this.transloco.translate('auth.registerFailed'));
    } finally {
      this.loading.set(false);
    }
  }
}
```

- [ ] **Step 11: Home verification banner names the address**

In `home.component.ts`, replace line 48:

```html
            @else { {{ t('home.verifyEmailHint') }} }
```

with:

```html
            @else { {{ t('home.verifyEmailHintAddress', { email: auth.user()?.email ?? '' }) }} }
```

and on line 46 add `min-w-0 break-words` to the span's classes, giving:

```html
          <span class="font-caption text-amber-800 flex-1 min-w-0 break-words">
```

(`auth` is already a public field of `HomeComponent`; the "Send again" button is unchanged.)

- [ ] **Step 12: Verify the removed branch is gone**

Run: `cd frontend && grep -rn "resendVerificationByEmail\|emailNotVerified\|showResendVerification\|console.log('\[GSI\]" src/app`
Expected: no output.

Run: `cd frontend && grep -c "accounts.google.com" src/index.html`
Expected: `0`.

- [ ] **Step 13: Checkpoint**

Run (PowerShell): `cd frontend; npx ng test --watch=false`
Expected: all tests pass.

Run: `cd frontend && npm run build`
Expected: build succeeds. No commit.

---

### Task 9: Frontend — Settings (Debug, About, Help & legal) and legal-page Back

**Files:**
- Modify: `frontend/src/app/features/settings/settings.component.ts`
- Create: `frontend/src/app/features/legal/legal-back.component.ts`
- Modify: `frontend/src/app/features/legal/privacy.component.ts`
- Modify: `frontend/src/app/features/legal/terms.component.ts`

The privacy and terms text was written in Task 2.

- [ ] **Step 1: About shows 0.1.0**

In `settings.component.ts`, change line 268:

```html
            <div class="text-[13px] text-gray-800">0.1.0 MVP</div>
```

to:

```html
            <div class="text-[13px] text-gray-800">0.1.0</div>
```

- [ ] **Step 2: Help & legal card**

Directly after the closing `</div>` of the About block (line 271, the line before `<!-- Account -->`), insert:

```html

      <!-- Help & legal -->
      <div class="mt-5">
        <div class="text-[11px] text-gw-muted mb-2 font-medium uppercase tracking-wide">{{ t('settings.helpLegal') }}</div>
        <div class="bg-white shadow-gw-sm rounded-xl overflow-hidden">
          <a routerLink="/privacy"
             class="flex items-center gap-3 p-4 min-h-11 border-b border-gray-100 hover:bg-gray-50 transition-colors">
            <span class="flex-1 text-[14px] text-gray-800">{{ t('settings.privacyPolicy') }}</span>
            <app-icon name="chevron-right" class="w-4 h-4 text-gw-muted" />
          </a>
          <a routerLink="/terms"
             class="flex items-center gap-3 p-4 min-h-11 border-b border-gray-100 hover:bg-gray-50 transition-colors">
            <span class="flex-1 text-[14px] text-gray-800">{{ t('settings.terms') }}</span>
            <app-icon name="chevron-right" class="w-4 h-4 text-gw-muted" />
          </a>
          <a href="mailto:sergiiliuk@gmail.com"
             class="flex items-center gap-3 p-4 min-h-11 hover:bg-gray-50 transition-colors">
            <span class="flex-1 text-[14px] text-gray-800">{{ t('settings.contact') }}</span>
            <span class="text-[13px] text-gw-muted truncate">sergiiliuk&#64;gmail.com</span>
          </a>
        </div>
      </div>
```

(The address is the one already published in `privacy.body`. `&#64;` is `@`, which Angular templates do not allow as a bare character.)

Add `RouterLink` to the component: `import { RouterLink } from '@angular/router';` and add `RouterLink` to `imports`.

- [ ] **Step 3: Debug only for superusers**

Wrap the Debug block, from `<!-- Debug info (temporary) -->` (line 292) through its outer closing `</div>` (line 323, followed by a blank line and the `}` that ends `@if (activeTab() === 'prefs') {`), in a superuser check, giving:

```html
      @if (activeTab() === 'prefs') {
      @if (auth.isSuperuser()) {
      <!-- Debug info (superusers only) -->
      <div class="mt-5">
        …existing Debug markup, unchanged…
      </div>
      }
      }
```

Only two lines are added: `@if (auth.isSuperuser()) {` after `@if (activeTab() === 'prefs') {`, and a closing `}` after the Debug block's last `</div>`. The comment changes from "(temporary)" to "(superusers only)".

- [ ] **Step 4: Legal Back button**

Create `frontend/src/app/features/legal/legal-back.component.ts`:

```ts
import { Component, inject } from '@angular/core';
import { Location } from '@angular/common';
import { Router } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';

/**
 * Back from a legal page. The router numbers navigations from 1, so a
 * navigationId above 1 means this tab came here from inside the app (for
 * example Settings) and history.back() returns there. A tab opened straight
 * on the page goes to sign-in instead.
 */
@Component({
  selector: 'app-legal-back',
  imports: [TranslocoDirective],
  template: `
    <button type="button" (click)="back()" *transloco="let t"
            class="min-h-11 inline-flex items-center gap-1 text-[14px] text-gw-muted hover:text-gw-green-dark transition-colors">
      ← {{ t('legal.back') }}
    </button>
  `,
})
export class LegalBackComponent {
  private location = inject(Location);
  private router = inject(Router);

  back() {
    const state = this.location.getState() as { navigationId?: number } | null;
    if ((state?.navigationId ?? 1) > 1) this.location.back();
    else this.router.navigateByUrl('/login');
  }
}
```

- [ ] **Step 5: Use it on both legal pages**

Replace `frontend/src/app/features/legal/privacy.component.ts` with:

```ts
import { Component } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { LegalBackComponent } from './legal-back.component';

@Component({
  selector: 'app-privacy',
  imports: [TranslocoDirective, LegalBackComponent],
  template: `
    <div class="min-h-screen bg-gw-parchment py-10 px-6" *transloco="let t">
      <div class="max-w-2xl mx-auto">
        <app-legal-back />
        <h1 class="text-[24px] font-bold text-gw-green-dark mt-4 mb-2">{{ t('privacy.title') }}</h1>
        <p class="text-[12px] text-gw-muted mb-6">{{ t('legal.lastUpdated') }} {{ t('privacy.lastUpdated') }}</p>
        <article class="bg-white border border-gw-border/40 rounded-2xl p-6 sm:p-8 text-[14px] leading-relaxed text-gray-700 whitespace-pre-line">{{ t('privacy.body') }}</article>
      </div>
    </div>
  `,
})
export class PrivacyComponent {}
```

Replace `frontend/src/app/features/legal/terms.component.ts` with:

```ts
import { Component } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { LegalBackComponent } from './legal-back.component';

@Component({
  selector: 'app-terms',
  imports: [TranslocoDirective, LegalBackComponent],
  template: `
    <div class="min-h-screen bg-gw-parchment py-10 px-6" *transloco="let t">
      <div class="max-w-2xl mx-auto">
        <app-legal-back />
        <h1 class="text-[24px] font-bold text-gw-green-dark mt-4 mb-2">{{ t('terms.title') }}</h1>
        <p class="text-[12px] text-gw-muted mb-6">{{ t('legal.lastUpdated') }} {{ t('terms.lastUpdated') }}</p>
        <article class="bg-white border border-gw-border/40 rounded-2xl p-6 sm:p-8 text-[14px] leading-relaxed text-gray-700 whitespace-pre-line">{{ t('terms.body') }}</article>
      </div>
    </div>
  `,
})
export class TermsComponent {}
```

- [ ] **Step 6: Checkpoint**

Run (PowerShell): `cd frontend; npx ng test --watch=false`
Expected: all tests pass.

Run: `cd frontend && npm run build`
Expected: build succeeds. No commit.

---

### Task 10: Frontend — Plants header fits at 360px

**Files:**
- Modify: `frontend/src/app/features/plants/plants.component.ts:26-53`

- [ ] **Step 1: Replace the header**

In `plants.component.ts`, replace everything from `<!-- Header -->` up to (not including) `<!-- Search + sort -->` with:

```html
      <!-- Header: title full width; actions below it under 640px -->
      <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
        <div class="min-w-0">
          <h1 class="text-[18px] font-medium text-gray-800">{{ t('plants.myPlants') }}</h1>
          <p class="text-[11px] text-gw-muted mt-0.5">
            {{ plants().length === 1 ? t('plants.plantCountOne') : t('plants.plantCount', { n: plants().length }) }}
          </p>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          @if (plants().length > 0) {
            <button type="button" (click)="toggleSelectMode()" class="btn-secondary whitespace-nowrap">
              {{ selectMode() ? t('common.cancel') : t('plants.select') }}
            </button>
            <button type="button" (click)="quickLogOpen.set(true)" class="btn-secondary whitespace-nowrap">
              {{ t('quickLog.button') }}
            </button>
          }
          <a routerLink="/plants/new" class="btn-primary whitespace-nowrap">
            {{ t('plants.addPlantingButton') }}
          </a>
        </div>
      </div>

```

- [ ] **Step 2: Checkpoint**

Run: `cd frontend && npm run build`
Expected: build succeeds. No commit.

---

### Task 11: Frontend — contrast sweep

**Files:**
- Modify: any `frontend/src/app/**/*.ts` (not `*.spec.ts`) that still uses the low-contrast classes

- [ ] **Step 1: Create the sweep script**

Create `$SCRATCH\contrast-pass3a.mjs`:

```js
// Pass 3A contrast sweep. Run from frontend/.
//   node <path>/contrast-pass3a.mjs --check   report only
//   node <path>/contrast-pass3a.mjs           rewrite files
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const MAP = {
  'gray-400': 'gw-muted',
  'gray-300': 'gw-muted',
  'gw-subtle': 'gw-muted',
  'gw-red': 'gw-red-dark',
  'red-500': 'gw-red-dark',
  'red-600': 'gw-red-dark',
};
// Not preceded by a word character, '-', '/' or ':' — so variant-prefixed
// classes (hover:, placeholder:, disabled:, focus:, …) and longer class names
// are skipped. Not followed by a word character or '-' — so text-gw-red-dark,
// text-gw-red-light, text-gray-4000 and the like never match. '[class.' and
// quotes before the class are allowed, so bindings and expressions match.
const RE = /(?<![\w:\/-])text-(gray-400|gray-300|gw-subtle|gw-red|red-500|red-600)(?![\w-])/g;

const check = process.argv.includes('--check');
const files = [];
const walk = dir => {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else if (name.endsWith('.ts') && !name.endsWith('.spec.ts')) files.push(p);
  }
};
walk('src/app');

const totals = Object.fromEntries(Object.keys(MAP).map(k => [k, 0]));
for (const file of files) {
  const src = readFileSync(file, 'utf8');
  let changed = 0;
  const out = src.replace(RE, (_m, cls) => { totals[cls]++; changed++; return `text-${MAP[cls]}`; });
  if (changed) {
    console.log(`${String(changed).padStart(3)}  ${file}`);
    if (!check) writeFileSync(file, out, 'utf8');
  }
}
const sum = Object.values(totals).reduce((a, b) => a + b, 0);
console.log(totals, `total ${sum}`, check ? '(check only)' : '(rewritten)');
```

- [ ] **Step 2: Dry run**

Run (PowerShell): `cd frontend; node "C:\Users\Sergii\AppData\Local\Temp\claude\2ef4e9c37c73bb1b\be477721-f121-48b3-8795-3a80e170a5b9\scratchpad\contrast-pass3a.mjs" --check`
Expected: a list of files and totals. Before this pass the counts were `gray-400: 124, gray-300: 6, gw-subtle: 3, gw-red: 13, red-500: 9, red-600: 1`. Tasks 4–10 removed some (dialog icons, the shell, the Monitored line, the plants header) and wrote new markup with `text-gw-muted`, so expect somewhat lower numbers, roughly 100–115 for `gray-400`. No file under `*.spec.ts` appears.

- [ ] **Step 3: Rewrite**

Run (PowerShell): `cd frontend; node "C:\Users\Sergii\AppData\Local\Temp\claude\2ef4e9c37c73bb1b\be477721-f121-48b3-8795-3a80e170a5b9\scratchpad\contrast-pass3a.mjs"`
Expected: the same file list and totals, marked `(rewritten)`.

- [ ] **Step 4: Verify**

Run (PowerShell): `cd frontend; node "C:\Users\Sergii\AppData\Local\Temp\claude\2ef4e9c37c73bb1b\be477721-f121-48b3-8795-3a80e170a5b9\scratchpad\contrast-pass3a.mjs" --check`
Expected: no file lines and `total 0 (check only)`.

Run: `cd frontend && grep -rnE "(placeholder|disabled|hover):text-(gray-400|gray-300|gw-subtle|gw-red|red-500)" src/app | wc -l`
Expected: the same number as before the rewrite (variants untouched; 5 `hover:` uses as of 2026-11-27, plus any added by this pass).

Run: `cd frontend && grep -rn "text-gw-red-dark-dark\|text-gw-muted-" src/app | wc -l`
Expected: `0` (no double replacement).

- [ ] **Step 5: Checkpoint**

Run (PowerShell): `cd frontend; npx ng test --watch=false`
Expected: all tests pass.

Run: `cd frontend && npm run build`
Expected: build succeeds. No commit.

---

### Task 12: Translations clean-up, docs, full verification and phone check

**Files:**
- Modify: `frontend/public/i18n/en.json`, `frontend/public/i18n/da.json`
- Modify: `CLAUDE.md`
- Modify: `docs/superpowers/specs/2026-11-26-ux-audit-report.md`

- [ ] **Step 1: Find unused keys**

Run: `cd frontend && node scripts/find-unused-i18n.mjs`
Expected: `Only in en (0)` and `Only in da (0)`. `Unused in code` should list exactly:
- `plants.monitored`
- `plants.paused`
- `plants.monitoringPaused`
- `plants.allMonitored`
- `plants.pauseMonitoring`
- `plants.resumeMonitoring`
- `plants.removeBody`
- `home.verifyEmailHint`

If the script reports a key not in this list, find out why with `grep -rn "<key>" frontend/src` before deleting it.

Three more keys are now unused but are never reported, because `auth.` is in `DYNAMIC_PREFIXES` (backend error codes): `auth.emailNotVerified`, `auth.resendVerification`, `auth.verificationResent`. Confirm with `cd frontend && grep -rn "emailNotVerified\|resendVerification'\|verificationResent" src/app` (expected: no output).

- [ ] **Step 2: Delete the unused keys from both files**

Create `$SCRATCH\i18n-pass3a-cleanup.mjs`:

```js
// Deletes the keys pass 3A left unused. Run from frontend/.
import { readFileSync, writeFileSync } from 'node:fs';

const KEYS = [
  'plants.monitored', 'plants.paused', 'plants.monitoringPaused', 'plants.allMonitored',
  'plants.pauseMonitoring', 'plants.resumeMonitoring', 'plants.removeBody',
  'home.verifyEmailHint',
  'auth.emailNotVerified', 'auth.resendVerification', 'auth.verificationResent',
];

for (const file of ['public/i18n/en.json', 'public/i18n/da.json']) {
  const json = JSON.parse(readFileSync(file, 'utf8'));
  for (const key of KEYS) {
    const [section, name] = key.split('.');
    if (!(name in (json[section] ?? {}))) throw new Error(`${file}: ${key} not found`);
    delete json[section][name];
  }
  writeFileSync(file, JSON.stringify(json, null, 2) + '\n', 'utf8');
  console.log(`${file}: ${KEYS.length} keys deleted`);
}
```

Run (PowerShell): `cd frontend; node "C:\Users\Sergii\AppData\Local\Temp\claude\2ef4e9c37c73bb1b\be477721-f121-48b3-8795-3a80e170a5b9\scratchpad\i18n-pass3a-cleanup.mjs"`
Expected: `11 keys deleted` for each file. If Step 1 reported extra keys that you confirmed are unused, add them to `KEYS` first.

Run: `cd frontend && node scripts/find-unused-i18n.mjs`
Expected: `Unused in code (0)`, `Only in en (0)`, `Only in da (0)`.

- [ ] **Step 3: CLAUDE.md storage keys**

In `CLAUDE.md`, replace the line:

```
**`localStorage` keys** (see [frontend/src/app/core/constants/storage-keys.ts](frontend/src/app/core/constants/storage-keys.ts)): `growwatch-token`, `growwatch-tier`, `growwatch-role`, `growwatch-location`, `growwatch-settings`, `growwatch-show-debug`, `growwatch-onboarded`.
```

with:

```
**`localStorage` keys** (see [frontend/src/app/core/constants/storage-keys.ts](frontend/src/app/core/constants/storage-keys.ts)): `growwatch-token`, `growwatch-tier`, `growwatch-role`, `growwatch-location`, `growwatch-settings`, `growwatch-show-debug`, `growwatch-has-signed-in` (device flag: set after any sign-in, never cleared; the auth guard sends signed-out visitors to `/login` when set, else `/register`).
```

- [ ] **Step 4: Full test and build run**

Run: `cd backend && npm test && npm run build`
Expected: all tests pass and the build exits 0.

Run (PowerShell): `cd frontend; npx ng test --watch=false`
Expected: all tests pass (the existing specs plus 9 dialog and 3 guard tests).

Run: `cd frontend && npm run build`
Expected: build succeeds. Only the known budget and calendar warnings appear.

- [ ] **Step 5: Phone check (controller, with the dev servers running and the backend restarted)**

Use `puppeteer-core` from `$SCRATCH` (run `npm i puppeteer-core` there if it is missing) with the installed Chrome, viewport 360×740, `isMobile: true`, `hasTouch: true`, against `http://localhost:4200`. Start every run with a new empty `userDataDir` in `$SCRATCH` (a fresh profile). Register throwaway accounts named `ux-pass3a-<timestamp>@example.com` through the UI and delete each at the end through Settings → Delete account (the `deleteMyAccount` mutation). Save screenshots to `$SCRATCH\shots\`. Record each result:

1. **First launch.** Open `/`. The URL becomes `/register`, and "Already have an account? Sign in" is at the top of the card. Register, then sign out (Settings → Account → Log out). Open `/` again: the URL becomes `/login`. Check `localStorage.getItem('growwatch-has-signed-in') === '1'`.
2. **Nav labels.** On Home, each bottom-nav link has visible text (Home, Plants, Calendar, History, Settings). `document.querySelector('nav a[aria-current="page"]')` is the Home link; after tapping Plants it is the Plants link. No label overflows its tab: each label's `getBoundingClientRect()` lies inside its link's. As a normal user (5 tabs) at 360px, record for each label, in English and in Danish, whether it is truncated (`scrollWidth > clientWidth`); in particular, whether "Indstillinger" is.
3. **Dialogs.** Add a planting first. For each dialog a normal user can reach — Edit planting, Care plan, Add note, Harvest summary (plant page → archive), Quick log, Remove planting (Plants ⋮ and plant page ⋮), Archive selected (Select → tick → Archive N), Delete archived planting (History), Delete account (Settings; open and cancel), Disable push (only if push can be turned on in the headless profile; otherwise record "not reachable") — record:
   - it opens (`dialog.open === true`);
   - pressing Tab 15 times keeps `dialog.contains(document.activeElement)` true every time;
   - Escape closes it (`dialog.open === false`), and focus is back on the button that opened it (`document.activeElement === opener`);
   - reopened, tapping ✕ (`button[aria-label="Close"]`) closes it, and focus returns the same way.
4. **No sensor wording.** On Home, Plants, the plant page, Forecast and Settings, `document.body.innerText` does not match `/\b(monitored|monitoring|vents|greenhouse)\b/i`. In Danish it also does not match `/overvåg/i`.
5. **Plants header.** On `/plants` with at least one planting, each header button has a single line (`getBoundingClientRect().height <= 46`), and `document.documentElement.scrollWidth <= innerWidth`. Repeat in Danish.
6. **Help & legal.** Settings → Account → Privacy policy opens `/privacy`; Back returns to `/settings`. Same for Terms → `/terms`. Contact has `href="mailto:sergiiliuk@gmail.com"`. Opening `/privacy` in a new tab and tapping Back goes to `/login`. Report that the privacy text contains `[confirm before launch]` (expected; the launch checklist must clear it).
7. **Third-party requests.** Record every request URL with `page.on('request')`, per page, across all the pages above. On no page does any URL contain `fonts.googleapis.com` or `fonts.gstatic.com`, and `document.fonts.check('16px "Inter Variable"')` is true. In a fresh profile that opens a signed-in session directly (sign in, then reload `/`), Home, Plants and Settings make no request to `accounts.google.com`. Requests to `accounts.google.com` are expected only after `/login` or `/register` has been opened, and only when a Google client id is configured.
8. **Danish.** Switch Settings → Language to Dansk. Bottom nav reads Hjem, Planter, Kalender, Historik, Indstillinger; the Remove planting dialog title, body and buttons are Danish, and the ✕ has `aria-label="Luk"`; the Help & legal card reads Hjælp og jura / Privatlivspolitik / Vilkår / Kontakt; the privacy page Back reads "← Tilbage".
9. **Contrast.** In the page, for a sample of changed elements (a plant card's meta line on `/plants`, a date line on `/history`, a section heading on `/settings`, an inactive bottom-nav label, the register page's password hint, an error message after submitting an empty register form), compute the contrast of `getComputedStyle(el).color` against the first non-transparent `background-color` walking up from the element, using the WCAG relative-luminance formula. Each is at least 4.5:1.
10. **Unverified sign-in.** On a fresh unverified throwaway account: Home shows "Confirm your email: we sent a link to <address>." with "Send again". Sign out, sign in with the same email and password: it succeeds and lands on `/`.

Report any failure with its screenshot before calling the pass done.

- [ ] **Step 6: Audit report note**

In `docs/superpowers/specs/2026-11-26-ux-audit-report.md`, after the pass 2 note (line 39), add a blank line and:

```
> Findings 6, 7, 8, 9, 10, 19, 34, 35, 36 and 41, and parts of 22, 27 and 29, were addressed by pass 3A ([design](2026-11-27-ux-pass-3a-launch-readiness-design.md), [plan](../plans/2026-11-27-ux-pass-3a-launch-readiness.md); implemented 2026-11-27, verified at phone size). The privacy policy's Railway region is still marked `[confirm before launch]`.
```

- [ ] **Step 7: Checkpoint**

Everything above passes. No commit.

---

## Self-review

**Spec coverage**

| Spec section | Requirement | Task |
|---|---|---|
| Decisions 1 | Unverified accounts can sign in | 1 (backend), 8 (login branch removed) |
| Decisions 2 | Never-signed-in device opens Create account | 8 |
| Decisions 3 | "Monitored" removed; field stays | 7 (frontend), 1 (briefing filter) |
| Decisions 4, §1 | Shared native dialog: API, Escape via `cancel`, backdrop, focus return, 90dvh scroll, footer order, 44px | 3 |
| §1 | `btn-primary` / `btn-secondary` / `btn-danger` in `styles.css`, ≥ 4.5:1 | 2 |
| §1 | 13 overlays moved (edit, care, note, harvest, quick log + ✕, plants ×2, plant page, history, settings ×2, admin ×2) with the listed variants | 4, 5 |
| §1 | Remove/delete dialogs say permanent (`plants.removeBodyPermanent`; history already does) | 2, 4, 5 |
| §1 | Archive bar and ⋮ menus unchanged | 4 (not touched) |
| §2 | Mobile labels 12px, green when active, `aria-current`; desktop `aria-label` + `title`; translated keys | 2, 6 |
| §3 | `text-gray-400` / `-300` / `gw-subtle` → `gw-muted`; red text → `gw-red-dark`; variants untouched | 11 |
| §4 | Badge, Home status line, "all monitored", menu items, paused styling, `setMonitored`, Quick log filter | 7 |
| §4 | `smartTip.ts` without `monitored` filter | 1 |
| §4 | Rewritten keys (forecast ×5, deleteAccountDescription, admin, quickLog) | 2 |
| §4 | Register error keys, `auth.registerFailed`, `auth.googleFailed` | 2, 8 |
| §4 | Unused keys deleted, including the monitoring keys | 12 |
| §5 | `login` no longer throws; `register(locale)` with 'da' fallback | 1 |
| §5 | `AuthService.register` sends the language; login resend branch and keys removed; Home banner with address | 2, 8, 12 |
| §5 | `HAS_SIGNED_IN` set after login, register, Google; not cleared; guard; register top link 14px; login link 14px; CLAUDE.md | 8, 12 |
| §5 | Google consent under both buttons with real links; Register uses the shared polling helper `renderGsiButtonWhenReady`; no `console.log` | 8 |
| §6 | Debug superuser-only; About `0.1.0`; Help & legal card (privacy, terms, mailto) | 9 |
| §6 | Legal Back: "Back", `Location.back()` or `/login` | 2, 9 |
| §6 | Privacy text changes and date; terms comma and date; `[confirm before launch]` | 2 |
| Decisions 5, §7 | Self-hosted Inter, Google Fonts lines removed, font-family | 2 |
| Decisions 5 | Google contacted only from the auth pages: GSI script loaded on demand | 8 |
| §8 | Plants header: full-width title, `flex-col sm:flex-row`, primary/secondary, `whitespace-nowrap`, `flex-wrap` | 10 |
| §9 backend | Unverified login; register locale 'en'/'da' with sender spy; briefing includes `monitored: false` | 1 |
| §9 frontend | Dialog: opens, Escape, backdrop, inside click, focus return; guard redirects | 3, 8 |
| §9 | `find-unused-i18n.mjs` 0/0/0 | 12 |
| §9 | Phone check items 1–10 | 12 |

**Placeholder scan:** every code step contains the full code or an exact deletion/replacement with the quoted original. The two places that describe an edit instead of repeating markup are deliberate: Task 9 Step 3 adds two lines around an unchanged block (both lines given), and Task 11 is a script with its exact regex, exclusions and verification counts. No "TBD", "similar to", or "add appropriate handling".

**Type and name consistency:** `DialogComponent` (selector `app-dialog`; inputs `open`, `title`, `subtitle`, `variant`; output `closed`; slot `[dialog-actions]`) is used with those names in Tasks 4–5. `STORAGE_KEYS.HAS_SIGNED_IN` is defined in Task 8 Step 1 and used by the guard, its spec and `AuthService`. `renderGsiButtonWhenReady(root, selector, opts)` is defined in Task 8 Step 7 and called with that order in Steps 9–10. `GoogleConsentComponent` (`app-google-consent`) and `LegalBackComponent` (`app-legal-back`) are created before use. Every translation key used in Tasks 3–10 exists after Task 2 (`common.close`, `nav.*`, `plants.removeBodyPermanent`, `auth.*`, `home.verifyEmailHintAddress`, `settings.helpLegal|privacyPolicy|terms|contact`, `legal.back`).
