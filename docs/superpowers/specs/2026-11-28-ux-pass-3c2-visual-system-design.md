# UX Pass 3C-2: Visual System — Design

**Date:** 2026-11-28
**Status:** Approved by the owner (2026-11-28)
**Builds on:** [UX audit report](2026-11-26-ux-audit-report.md); passes 1, 2, 3A, 3B and 3C-1 (last commit a89a6bf). Uses `app-dialog` (3A), `BackLinkComponent` (3B) and `app-loading` (3C-1).

## Goal

Text is readable outdoors and scales with the phone's text-size setting. Every control is easy to hit, has a name and shows its state. Screens share one set of tokens, controls and page layout, so they look like one app and cannot drift apart again. The app keeps its look and layout; this is not a redesign.

## Decisions

| # | Decision |
|---|---|
| 1 | Approach: tokens plus a small kit (field, switch, icon button, page header) and a sweep of every screen. No cards/chips/lists component library. |
| 2 | Type scale in rem; body text 15px, secondary 14px, captions 12px (minimum). |
| 3 | Raw greys are replaced by neutral tokens; a guard script keeps px sizes and raw greys out. |
| 4 | Every interactive element has a 44×44 px hit area (44 px high for full-width rows). |

## Findings closed

28, 29 (remainder), 30, 31, 32, 33, 42, 43.

## Out of scope

Brand colours, screen layouts and order, wording, features, dark mode, a full component library.

## 1. Tokens

All in `frontend/src/styles.css` (`@theme` for Tailwind v4 utilities).

**Type scale** (font-size / line-height):

| Utility | Size | Replaces |
|---|---|---|
| `text-caption` | 0.75rem / 1rem (12px) | `text-[10px]`, `text-[11px]`, `text-[12px]` |
| `text-small` | 0.875rem / 1.25rem (14px) | `text-[13px]` |
| `text-body` | 0.9375rem / 1.375rem (15px) | `text-[14px]` |
| `text-lead` | 1rem / 1.5rem (16px) | `text-[15px]`, `text-[16px]` |
| `text-title` | 1.125rem / 1.625rem (18px) | `text-[18px]`, `text-[20px]` |
| `text-page` | 1.5rem / 2rem (24px) | page titles (`text-[24px]`, `text-[1.75rem]`, the 18/20px `h1`s) |

- The mapping is by size, applied mechanically. `text-sm`/`text-xs`/`text-base` Tailwind defaults in templates are mapped the same way (`text-xs` → caption, `text-sm` → small, `text-base` → lead).
- Existing classes are kept and converted to rem on the same scale: `font-caption` = caption, `font-body` = body, `font-body-lg` = lead, `font-h2` = lead semibold, `font-h1` = title semibold, `font-display-md` = 1.5rem, `font-display-lg` = 2rem.
- The root font size is not set in px anywhere, so the browser/phone setting applies.

**Colour tokens** (new ones marked ★):

| Token | Value | Use |
|---|---|---|
| `gw-text` | #0f172a | primary text (replaces gray-700/800/900) |
| `gw-muted` | #475569 | secondary text and functional icons (replaces gray-400/500/600 text) |
| `gw-subtle` | #94a3b8 | disabled and decorative only |
| `gw-border` | #e2e8f0 | hairlines and dividers (replaces gray-100/200 borders) |
| ★ `gw-border-strong` | #7c8b9e | input and unselected-chip borders, outline buttons (replaces gray-300/400 borders; ≥3:1 on white, parchment and surface-muted — darkened from #8494a7 after review) |
| ★ `gw-surface-muted` | #f1f5f9 | muted backgrounds (replaces bg-gray-50/100/200) |
| `gw-red-dark` | #b91c1c | all red text and danger icons |

`text-red-*` and `text-gw-red` (bright) are not used for text. `btn-secondary` uses `gw-border-strong`.

**Global focus**: one rule, `:where(a, button, input, select, textarea, [tabindex]):focus-visible { outline: 2px solid var(--color-gw-green-dark); outline-offset: 2px; }`; per-component focus styles are removed.

**Radii**: cards and dialogs `rounded-2xl`; rows inside cards, inputs and buttons `rounded-xl`; chips, switches and avatars `rounded-full`. `rounded-md`/`rounded-lg` remain only on inline badges smaller than 24px high.

**Buttons** (`@layer components`): `btn-primary`, `btn-secondary`, `btn-danger` (min-height 2.75rem, `text-body`, `rounded-xl`) and new `btn-text` (min-height 2.75rem, padding-inline 0.5rem, `text-body`, `gw-green-dark`, underline on hover/focus). Every button in the app uses one of the four, or `app-icon-button`.

## 2. Kit

All under `frontend/src/app/shared/components/`, standalone, signal inputs.

**`app-field`** (`field/field.component.ts`) + **`gwInput`** directive (`field/input.directive.ts`)
- Inputs: `label` (translation key, required), `hint` (key, optional), `error` (key or null), `required` (boolean).
- Content: exactly one `input`, `select` or `textarea` carrying `gwInput`.
- Generates a unique id; renders `<label [for]="id">`; the directive sets the control's `id`, `aria-describedby` (hint and error ids), `aria-invalid` and `aria-required`.
- Error line: `text-small text-gw-red-dark`, `role="alert"`.
- `gwCheckbox` (same file): 1.25rem box, `accent-color: gw-green-dark`, used for the register consent and the Plants selection checkboxes.
- `gwInput` host classes: full width, min-height 2.75rem, `rounded-xl`, `border border-gw-border-strong`, `bg-white`, `text-body text-gw-text`, placeholder `gw-muted`, red border when invalid. Works with `ngModel`, reactive forms and plain bindings.
- Inline exceptions that keep their own layout but still use `gwInput` and a real `<label>`: the reminder time and interval controls, the add-flow count stepper value.

**`app-switch`** (`switch/switch.component.ts`)
- Controlled (changed after review): `checked = input<boolean>()` and `toggled = output<boolean>()` (the requested new value); the parent owns the state, sets it optimistically and reverts on failure. Inputs `label` (key), `labelParams`, `description` (key, optional), `descriptionParams`, `describedBy` (extra ids), `disabled`, `busy`.
- Renders `<button type="button" role="switch" [attr.aria-checked]>` containing the visible label and a 44×24 track; whole row is the hit area (min-height 2.75rem).
- Click and Space/Enter toggle (native button behaviour); `aria-busy` when busy; disabled blocks toggling.
- Replaces the switches in Settings, plant reminders and the quick-log sheet. The register consent control is not a switch: it becomes a native `<input type="checkbox" gwCheckbox>` (44×44 hit area via its label) with its label text and the Terms/Privacy links beside it, so the links stay clickable.

**`app-icon-button`** (`icon-button/icon-button.component.ts`)
- Inputs: `icon` (name for `app-icon`, or projected content for emoji/text glyphs), `label` (key, required → `aria-label`), `variant: 'default' | 'danger'`, `expanded` (boolean | null → `aria-expanded`), `haspopup` (`'menu' | null`), `pressed` (boolean | null → `aria-pressed`), `controls` (→ `aria-controls`), `labelParams`, `ariaDisabled` (announced as unavailable but still clickable, for clamping steppers), `disabled`. A public `focus()` focuses the inner button (consumers hold `viewChild<IconButtonComponent>`).
- Always a 2.75rem × 2.75rem button, `rounded-xl`, icon `gw-muted`; danger → hover/focus `gw-red-dark` on `gw-red-light`.
- No custom output: consumers use `(click)` on `<app-icon-button>`; the inner button is the only focusable element.

**`app-page-header`** (`page-header/page-header.component.ts`)
- Inputs: `title` (already-translated string), `subtitle` (optional string), `backFallback` (route; shows `app-back-link` when set).
- Slot: `[actions]` for buttons on the right.
- Renders `<header>` with `<h1 class="text-page font-semibold text-gw-text">`.

## 3. Touch targets and accessible controls

- **44×44** on every interactive element. Chips: `min-h-11 px-3`. Text buttons: `btn-text`. Calendar week cells, filter chips, the Today button, harvest stars, steppers, the password eye, code chip, ⋮, trash, close: all at least 44×44. Visual size may stay smaller using padding or negative margins.
- **Plant card** (Plants page): the card body is an `<a [routerLink]>`; ⋮ and the selection checkbox are siblings outside the link.
- **Harvest stars**: `role="radiogroup"` with `aria-labelledby` the field label; each star `role="radio"`, `aria-checked`, `aria-label` "{n} of 5: {scale label}" (keys `harvest.tasteScale.*`/`fertilityScale.*`), roving tabindex, Arrow keys move, tapping the selected star clears it.
- **Steppers** (add flow, edit sheet): `app-icon-button` "Fewer plants" / "More plants"; value in `<output aria-live="polite">`.
- **Menus** (⋮ on Plants and plant page, Plants sort): trigger `haspopup="menu"` + `expanded` + `controls`; container `role="menu"` with the shared `gwMenu` directive (focus first item on open, Arrow Up/Down with wrap, Home/End, Tab closes); items `role="menuitem"` (sort: `menuitemradio` + `aria-checked`); Escape closes; focus returns to the trigger.
- **Toggle chips** (crop picker, filters, seed/seedling, care-note chips): `aria-pressed`. **Settings tabs**: `role="tablist"`, `role="tab"`, `aria-selected`, `aria-controls`, Arrow keys.
- **Password eye**: `app-icon-button` with a constant `label` "Show password" and `pressed` (per the ARIA toggle-button guidance; changed after review).
- **Add flow step change**: the step heading is in a polite live region.
- New keys as needed (en + da), e.g. `common.showPassword`, `common.fewer`, `common.more`, `harvest.starLabel`.

## 4. Pages

- `.gw-page` (`max-w-lg mx-auto px-4 pb-6`) on Home, Plants, plant page, add flow, Calendar, History, Forecast, Settings; `.gw-page-wide` (`max-w-3xl`) on Admin.
- Every in-shell page starts with `app-page-header`, except: Home (greeting header restyled with the same tokens), the plant page (its 3B pinned bar, restyled), and the add flow (its step header, restyled). Calendar keeps its sticky week strip; no other page is sticky.
- Auth pages (login, register, forgot/reset password, verify email) share `.gw-auth-page` (centered column, `max-w-sm`; the GrowWatch wordmark at `text-page`). Privacy and terms use `.gw-page` (32rem, about 65 characters per line) because they are long text (changed after review). Settings keeps only its tab bar sticky.

## 5. Guard script

New `frontend/scripts/check-ui.mjs`, run like the i18n check (`node scripts/check-ui.mjs`), scanning `src/**/*.ts` and `.html` (not specs). It reports and exits non-zero on:
- `text-[<n>px]` or `text-[<n>rem]` arbitrary sizes;
- `(text|bg|border|divide|ring|placeholder)-gray-<n>`, `text-red-<n>`, `text-gw-red\b` (not `-dark`/`-light`);
- `<img` without `alt`;
- `(click)` on `div`, `span`, `li`, `p`, `img`;
- a `<button` whose content is only an `<app-icon …>` and that has no `aria-label`/`[attr.aria-label]`.

Target: 0 problems.

## 6. Testing

**Unit (Vitest, `@angular/core/testing` TestBed)**
- `app-field`: label `for` = control id; `aria-describedby` includes hint and error ids; `aria-invalid` toggles with `error`.
- `app-switch`: click toggles `checked` and `aria-checked`; disabled does not toggle.
- `app-icon-button`: `aria-label` from `label`; `aria-expanded`/`aria-pressed` reflect inputs.
- Star rating: ArrowRight increases, tapping the selected star clears.

**Guards**: `check-ui.mjs` 0 problems; i18n 0 / 0 / 0.

**Phone check** (360×740, and again with the root font size at 130%; throwaway account saved to a file and deleted afterwards). Screens: Home, Plants, plant page, add flow, Calendar, History, Forecast, Settings, Login, Register. For each:
1. No horizontal overflow (`document.documentElement.scrollWidth <= clientWidth`).
2. No visible text below 12px computed size.
3. Every visible `a, button, input, select, textarea, [role=switch], [role=radio], [role=tab]` has a bounding box ≥ 44×44 (full-width rows ≥ 44 high), allowing elements inside a larger hit target.
4. Every input/select/textarea has an accessible name (label or aria-label).
5. Screenshots saved for the owner (before and after).
