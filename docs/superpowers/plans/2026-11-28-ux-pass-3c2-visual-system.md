# UX Pass 3C-2: Visual System — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace fixed-pixel text, raw greys and hand-made controls with rem tokens and a four-piece kit, then sweep every screen so text scales, every control is reachable and named, and pages are consistent.

**Architecture:** Tokens and component classes live in `frontend/src/styles.css`. Four standalone components (`app-field` + `gwInput`/`gwCheckbox`, `app-switch`, `app-icon-button`, `app-page-header`) live in `frontend/src/app/shared/components/`. A guard script (`frontend/scripts/check-ui.mjs`) enforces the rules. Screens are swept in six groups.

**Tech Stack:** Angular 21 standalone + signals, Tailwind CSS v4 (`@theme`, `@layer components`), Transloco, Vitest + TestBed.

**Spec:** [docs/superpowers/specs/2026-11-28-ux-pass-3c2-visual-system-design.md](../specs/2026-11-28-ux-pass-3c2-visual-system-design.md) — read it; the tables there are normative.

---

## Ground rules (read first)

- **Never `git commit`** or any git write. Each task ends with a **Checkpoint**: run the checks and report.
- Frontend tests from **PowerShell** only: `cd c:\Users\Sergii\Desktop\growwatch\frontend; npx ng test --watch=false`. Build: `npx ng build` (known warnings: bundle budget ~542 kB, dayjs CommonJS).
- i18n: `node scripts/find-unused-i18n.mjs` must stay 0 / 0 / 0. New keys go into both `public/i18n/en.json` and `da.json`.
- UI guard (from Task 1): `node scripts/check-ui.mjs`. Each sweep task brings its own files to 0 problems; Task 10 brings the whole app to 0.
- **This pass changes look, not behaviour.** Do not change wording, features, layout order or logic. If a swap would change behaviour, stop and report.
- Use the mapping tables in the spec exactly. Summary:
  - sizes: `text-[10px]`/`[11px]`/`[12px]`/`text-xs` → `text-caption`; `[13px]`/`text-sm` → `text-small`; `[14px]` → `text-body`; `[15px]`/`[16px]`/`text-base` → `text-lead`; `[18px]`/`[20px]` → `text-title`; page `h1` → `text-page`; `[24px]`+ non-title → `font-display-md`.
  - greys: `text-gray-700/800/900` → `text-gw-text`; `text-gray-400/500/600` → `text-gw-muted`; `border-gray-100/200`, `divide-gray-100/200` → `border-gw-border`/`divide-gw-border`; `border-gray-300/400` → `border-gw-border-strong`; `bg-gray-50/100/200` → `bg-gw-surface-muted`; `hover:bg-gray-50` → `hover:bg-gw-surface-muted`; `ring-gray-*` → `ring-gw-border-strong`.
  - red: `text-red-*`, `text-gw-red` → `text-gw-red-dark`.
  - radii: cards/dialogs `rounded-2xl`; rows, inputs, buttons `rounded-xl`; chips/switches/avatars `rounded-full`; `rounded-md`/`rounded-lg` only on badges < 24px high.
- Icon-only buttons → `app-icon-button`; text-only link-buttons → `btn-text`; filled/outline buttons → `btn-primary`/`btn-secondary`/`btn-danger`; switches → `app-switch`; form controls → `app-field` + `gwInput` (checkboxes `gwCheckbox`).
- Every interactive element ≥ 44×44 (`min-h-11`, `min-w-11`), visual size may stay smaller via padding.

---

### Task 1: Tokens, button classes, global focus, guard script

**Files:**
- Modify: `frontend/src/styles.css`
- Create: `frontend/scripts/check-ui.mjs`
- Delete: `frontend/src/app/shared/components/page-container/page-container.component.ts` (its only user, Forecast, switches to `.gw-page` in Task 8 — in this task replace `<app-page-container>` in `features/forecast/forecast.component.ts` with `<div class="gw-page">` and drop the import)

- [ ] **Step 1: Tokens.** Inside `@theme` add:

```css
  /* ── Neutral additions (pass 3C-2) ────────────────────────────────────── */
  --color-gw-border-strong: #8494a7;      /* Inputs, unselected chips, outline buttons (≥3:1 on white) */
  --color-gw-surface-muted: #f1f5f9;      /* Muted backgrounds (replaces gray-50/100/200) */

  /* ── Type scale in rem (pass 3C-2): follows the phone's text size ─────── */
  --text-caption: 0.75rem;   --text-caption--line-height: 1rem;
  --text-small: 0.875rem;    --text-small--line-height: 1.25rem;
  --text-body: 0.9375rem;    --text-body--line-height: 1.375rem;
  --text-lead: 1rem;         --text-lead--line-height: 1.5rem;
  --text-title: 1.125rem;    --text-title--line-height: 1.625rem;
  --text-page: 1.5rem;       --text-page--line-height: 2rem;
```

- [ ] **Step 2: Named classes in rem.** Replace the `.font-*` rules with:

```css
.font-display-lg { font-size: 2rem; line-height: 2.5rem; font-weight: 600; letter-spacing: -0.01em; }
.font-display-md { font-size: 1.5rem; line-height: 2rem; font-weight: 600; letter-spacing: -0.005em; }
.font-h1         { font-size: 1.125rem; line-height: 1.625rem; font-weight: 600; }
.font-h2         { font-size: 1rem; line-height: 1.5rem; font-weight: 600; }
.font-body-lg    { font-size: 1rem; line-height: 1.5rem; font-weight: 400; }
.font-body       { font-size: 0.9375rem; line-height: 1.375rem; font-weight: 400; }
.font-caption    { font-size: 0.75rem; line-height: 1rem; font-weight: 400; }
```

  Update the comment block above them to the new sizes.

- [ ] **Step 3: Buttons, focus, pages.** Replace the `@layer components` block with:

```css
@layer components {
  .btn-primary, .btn-secondary, .btn-danger, .btn-text {
    display: inline-flex; align-items: center; justify-content: center; gap: 0.5rem;
    min-height: 2.75rem; border: 1px solid transparent; border-radius: 0.75rem;
    font-size: 0.9375rem; line-height: 1.375rem; font-weight: 500; text-align: center;
    cursor: pointer; transition: background-color 150ms, border-color 150ms, color 150ms;
  }
  .btn-primary, .btn-secondary, .btn-danger { padding: 0 1.25rem; }
  .btn-primary { background-color: var(--color-gw-green-dark); color: #ffffff; }
  .btn-primary:hover:not(:disabled) { background-color: #185530; }
  .btn-secondary { background-color: #ffffff; color: var(--color-gw-text); border-color: var(--color-gw-border-strong); }
  .btn-secondary:hover:not(:disabled) { background-color: var(--color-gw-surface-muted); }
  .btn-danger { background-color: var(--color-gw-red-dark); color: #ffffff; }
  .btn-danger:hover:not(:disabled) { background-color: #991b1b; }
  .btn-text { padding: 0 0.5rem; background: transparent; color: var(--color-gw-green-dark); }
  .btn-text:hover:not(:disabled) { text-decoration: underline; text-underline-offset: 2px; }
  .btn-primary:disabled, .btn-secondary:disabled, .btn-danger:disabled, .btn-text:disabled { opacity: 0.4; cursor: not-allowed; }

  .gw-page { max-width: 32rem; margin-inline: auto; padding: 1.25rem 1rem 1.5rem; }
  .gw-page-wide { max-width: 48rem; margin-inline: auto; padding: 1.25rem 1rem 1.5rem; }
  .gw-auth-page { max-width: 24rem; margin-inline: auto; padding: 2.5rem 1.25rem; }
}

/* One focus ring for every control (pass 3C-2). */
:where(a, button, input, select, textarea, summary, [tabindex]):focus-visible {
  outline: 2px solid var(--color-gw-green-dark);
  outline-offset: 2px;
}
```

  Also change `body`'s `color: #0f172a` to `color: var(--color-gw-text)` and `background` to `var(--color-gw-parchment)`.

- [ ] **Step 4: Guard script** `frontend/scripts/check-ui.mjs`:

```js
// UI guard (pass 3C-2): fails on fixed px/rem text sizes, raw greys, bright red
// text, images without alt, clicks on non-interactive elements and icon-only
// buttons without an accessible name. Usage: node scripts/check-ui.mjs [files…]
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const RULES = [
  [/\btext-\[[0-9.]+(px|rem)\]/g, 'fixed text size: use text-caption/small/body/lead/title/page'],
  [/\b(?:text|bg|border|divide|ring|placeholder|from|to)-gray-\d+/g, 'raw grey: use gw-text/gw-muted/gw-border/gw-border-strong/gw-surface-muted'],
  [/\btext-red-\d+|\btext-gw-red(?![-\w])/g, 'red text: use text-gw-red-dark'],
  [/<img\b(?![^>]*\balt=)[^>]*>/g, 'img without alt'],
  [/<(div|span|li|p|img)\b[^>]*\(click\)=/g, '(click) on a non-interactive element: use a button or link'],
  [/<button\b(?![^>]*aria-label)[^>]*>\s*<app-icon\b[^>]*\/>\s*<\/button>/g, 'icon-only button without aria-label: use app-icon-button'],
];

const files = process.argv.slice(2).length
  ? process.argv.slice(2).map(f => join(process.cwd(), f))
  : (function walk(dir, out = []) {
      for (const name of readdirSync(dir)) {
        const p = join(dir, name);
        if (statSync(p).isDirectory()) walk(p, out);
        else if (/\.(ts|html)$/.test(name) && !name.endsWith('.spec.ts')) out.push(p);
      }
      return out;
    })(join(root, 'src'));

let problems = 0;
for (const file of files) {
  const text = readFileSync(file, 'utf8');
  for (const [re, msg] of RULES) {
    for (const m of text.matchAll(re)) {
      const line = text.slice(0, m.index).split('\n').length;
      console.log(`${relative(root, file)}:${line}  ${msg}  [${m[0].slice(0, 60)}]`);
      problems++;
    }
  }
}
console.log(`\n${problems} problem(s)`);
process.exit(problems ? 1 : 0);
```

- [ ] **Step 5: Verify.** `node scripts/check-ui.mjs` runs and lists the existing problems (several hundred — expected now). `node scripts/check-ui.mjs src/styles.css` → 0. Tests and build pass.
- [ ] **Step 6: Checkpoint.** Report the total problem count; do not commit.

---

### Task 2: `app-field`, `gwInput`, `gwCheckbox`

**Files:**
- Create: `frontend/src/app/shared/components/field/field.component.ts`, `field/input.directive.ts`, `field/field.component.spec.ts`

- [ ] **Step 1: Failing test** `field.component.spec.ts`:

```ts
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { beforeEach, describe, expect, it } from 'vitest';
import { FieldComponent } from './field.component';
import { InputDirective } from './input.directive';

@Component({
  imports: [FieldComponent, InputDirective],
  template: `<app-field label="f.name" hint="f.hint" [error]="error()"><input gwInput /></app-field>`,
})
class Host { error = signal<string | null>(null); }

describe('FieldComponent', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Host, TranslocoTestingModule.forRoot({
        langs: { en: { f: { name: 'Name', hint: 'Your name', bad: 'Too short' } } },
        translocoConfig: { availableLangs: ['en'], defaultLang: 'en' }, preloadLangs: true,
      })],
    }).compileComponents();
  });

  it('ties the label, hint and error to the control', () => {
    const f = TestBed.createComponent(Host);
    f.detectChanges();
    const el: HTMLElement = f.nativeElement;
    const input = el.querySelector('input')!;
    const label = el.querySelector('label')!;
    expect(label.textContent).toContain('Name');
    expect(label.getAttribute('for')).toBe(input.id);
    expect(input.id).toMatch(/^gw-field-\d+$/);
    expect(input.getAttribute('aria-describedby')).toBe(`${input.id}-hint`);
    expect(input.getAttribute('aria-invalid')).toBeNull();

    f.componentInstance.error.set('f.bad');
    f.detectChanges();
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(input.getAttribute('aria-describedby')).toBe(`${input.id}-hint ${input.id}-error`);
    const err = el.querySelector('[role="alert"]')!;
    expect(err.textContent).toContain('Too short');
    expect(err.id).toBe(`${input.id}-error`);
  });
});
```

- [ ] **Step 2: Run** — FAIL (modules missing).

- [ ] **Step 3: Implement** `input.directive.ts`:

```ts
import { Directive, ElementRef, inject, signal } from '@angular/core';

let nextId = 1;

/** Marks the control inside <app-field>; app-field drives its id and ARIA. One look for every input/select/textarea. */
@Directive({
  selector: 'input[gwInput], select[gwInput], textarea[gwInput]',
  host: {
    '[id]': 'id()',
    '[attr.aria-describedby]': 'describedBy()',
    '[attr.aria-invalid]': 'invalid() ? "true" : null',
    '[attr.aria-required]': 'required() ? "true" : null',
    class: 'w-full min-h-11 px-3 py-2 rounded-xl border bg-white text-body text-gw-text placeholder:text-gw-muted disabled:opacity-50',
    '[class.border-gw-border-strong]': '!invalid()',
    '[class.border-gw-red-dark]': 'invalid()',
  },
})
export class InputDirective {
  readonly el = inject<ElementRef<HTMLInputElement>>(ElementRef);
  readonly id = signal(this.el.nativeElement.id || `gw-field-${nextId++}`);
  readonly describedBy = signal<string | null>(null);
  readonly invalid = signal(false);
  readonly required = signal(false);
}

/** A native checkbox with the app's colour; pair it with a <label>. */
@Directive({
  selector: 'input[type=checkbox][gwCheckbox]',
  host: { class: 'w-5 h-5 shrink-0 accent-gw-green-dark cursor-pointer' },
})
export class CheckboxDirective {}
```

  `field.component.ts`:

```ts
import { Component, computed, contentChild, effect, input } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { InputDirective } from './input.directive';

/** Label, control, hint and error as one unit; wires for/id/aria-describedby/aria-invalid. */
@Component({
  selector: 'app-field',
  imports: [TranslocoDirective],
  template: `
    <div class="flex flex-col gap-1.5" *transloco="let t">
      <label [attr.for]="control()?.id()" class="text-small font-medium text-gw-text">
        {{ t(label()) }}@if (required()) {<span aria-hidden="true"> *</span>}
      </label>
      <ng-content />
      @if (hint()) { <p [id]="hintId()" class="text-caption text-gw-muted">{{ t(hint()!) }}</p> }
      @if (error()) { <p [id]="errorId()" role="alert" class="text-small text-gw-red-dark">{{ t(error()!) }}</p> }
    </div>
  `,
})
export class FieldComponent {
  label = input.required<string>();
  hint = input<string | null>(null);
  error = input<string | null>(null);
  required = input(false);

  protected control = contentChild(InputDirective);
  protected hintId = computed(() => `${this.control()?.id()}-hint`);
  protected errorId = computed(() => `${this.control()?.id()}-error`);

  constructor() {
    effect(() => {
      const c = this.control();
      if (!c) return;
      const ids = [this.hint() ? this.hintId() : null, this.error() ? this.errorId() : null].filter(Boolean);
      c.describedBy.set(ids.length ? ids.join(' ') : null);
      c.invalid.set(!!this.error());
      c.required.set(this.required());
    });
  }
}
```

  If the test shows the effect hasn't flushed after `detectChanges()`, call `f.detectChanges()` twice or `await f.whenStable()` in the test — keep the assertions.

- [ ] **Step 4: Run** — PASS.
- [ ] **Step 5: Checkpoint** — tests, build. Report; do not commit.

---

### Task 3: `app-switch`, `app-icon-button`, `app-page-header`

**Files:**
- Create: `frontend/src/app/shared/components/switch/switch.component.ts` (+ `.spec.ts`), `icon-button/icon-button.component.ts` (+ `.spec.ts`), `page-header/page-header.component.ts`

- [ ] **Step 1: Failing tests.**

`switch.component.spec.ts`:

```ts
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { beforeEach, describe, expect, it } from 'vitest';
import { SwitchComponent } from './switch.component';

@Component({
  imports: [SwitchComponent],
  template: `<app-switch label="s.on" [(checked)]="on" [disabled]="disabled()" />`,
})
class Host { on = signal(false); disabled = signal(false); }

describe('SwitchComponent', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Host, TranslocoTestingModule.forRoot({
        langs: { en: { s: { on: 'Reminders' } } },
        translocoConfig: { availableLangs: ['en'], defaultLang: 'en' }, preloadLangs: true,
      })],
    }).compileComponents();
  });

  it('toggles on click and reflects aria-checked', () => {
    const f = TestBed.createComponent(Host);
    f.detectChanges();
    const btn: HTMLButtonElement = f.nativeElement.querySelector('[role="switch"]');
    expect(btn.getAttribute('aria-checked')).toBe('false');
    expect(btn.textContent).toContain('Reminders');
    btn.click(); f.detectChanges();
    expect(f.componentInstance.on()).toBe(true);
    expect(btn.getAttribute('aria-checked')).toBe('true');
  });

  it('does not toggle when disabled', () => {
    const f = TestBed.createComponent(Host);
    f.componentInstance.disabled.set(true);
    f.detectChanges();
    f.nativeElement.querySelector('[role="switch"]').click(); f.detectChanges();
    expect(f.componentInstance.on()).toBe(false);
  });
});
```

`icon-button.component.spec.ts`:

```ts
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { beforeEach, describe, expect, it } from 'vitest';
import { IconButtonComponent } from './icon-button.component';

@Component({
  imports: [IconButtonComponent],
  template: `<app-icon-button icon="dots-vertical" label="b.more" haspopup="menu" [expanded]="open()" />`,
})
class Host { open = signal(false); }

describe('IconButtonComponent', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Host, TranslocoTestingModule.forRoot({
        langs: { en: { b: { more: 'More actions' } } },
        translocoConfig: { availableLangs: ['en'], defaultLang: 'en' }, preloadLangs: true,
      })],
    }).compileComponents();
  });

  it('names the button and reflects state', () => {
    const f = TestBed.createComponent(Host);
    f.detectChanges();
    const btn: HTMLButtonElement = f.nativeElement.querySelector('button');
    expect(btn.getAttribute('aria-label')).toBe('More actions');
    expect(btn.getAttribute('aria-haspopup')).toBe('menu');
    expect(btn.getAttribute('aria-expanded')).toBe('false');
    expect(btn.className).toContain('min-w-11');
    f.componentInstance.open.set(true); f.detectChanges();
    expect(btn.getAttribute('aria-expanded')).toBe('true');
  });
});
```

- [ ] **Step 2: Run** — FAIL.

- [ ] **Step 3: Implement.**

`switch.component.ts`:

```ts
import { Component, input, model } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';

/** The one switch: a full-width row button with role=switch and a 44×24 track. */
@Component({
  selector: 'app-switch',
  imports: [TranslocoDirective],
  template: `
    <button type="button" role="switch" *transloco="let t"
            [attr.aria-checked]="checked()" [attr.aria-busy]="busy() || null" [disabled]="disabled()"
            (click)="toggle()"
            class="w-full min-h-11 flex items-center gap-3 text-left rounded-xl disabled:opacity-50 disabled:cursor-not-allowed">
      <span class="flex-1 min-w-0">
        <span class="block text-body text-gw-text">{{ t(label()) }}</span>
        @if (description()) { <span class="block text-caption text-gw-muted mt-0.5">{{ t(description()!) }}</span> }
      </span>
      <span aria-hidden="true" class="relative w-11 h-6 rounded-full shrink-0 transition-colors"
            [class.bg-gw-green-dark]="checked()" [class.bg-gw-border-strong]="!checked()">
        <span class="absolute top-0.5 w-5 h-5 rounded-full bg-white shadow-gw-sm transition-transform"
              [class.translate-x-5]="checked()" [class.translate-x-0.5]="!checked()"></span>
      </span>
    </button>
  `,
})
export class SwitchComponent {
  checked = model(false);
  label = input.required<string>();
  description = input<string | null>(null);
  disabled = input(false);
  busy = input(false);

  toggle() {
    if (this.disabled() || this.busy()) return;
    this.checked.set(!this.checked());
  }
}
```

  Consumers that save on change use `(checkedChange)="save($event)"` with `[checked]="value()"` (one-way in, event out) so a failed save can revert.

`icon-button.component.ts`:

```ts
import { Component, input } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { IconComponent, IconName } from '../atoms/icon.component';

/** Icon-only button: always 44×44 and always named. Project content instead of `icon` for an emoji or glyph. */
@Component({
  selector: 'app-icon-button',
  imports: [TranslocoDirective, IconComponent],
  host: { class: 'inline-flex' },
  template: `
    <button type="button" *transloco="let t"
            [attr.aria-label]="t(label())" [attr.aria-expanded]="expanded()" [attr.aria-haspopup]="haspopup()"
            [attr.aria-pressed]="pressed()" [disabled]="disabled()"
            class="min-w-11 min-h-11 inline-flex items-center justify-center rounded-xl text-gw-muted transition-colors disabled:opacity-40"
            [class.hover:bg-gw-surface-muted]="variant() === 'default'"
            [class.hover:text-gw-text]="variant() === 'default'"
            [class.hover:bg-gw-red-light]="variant() === 'danger'"
            [class.hover:text-gw-red-dark]="variant() === 'danger'">
      @if (icon(); as name) { <app-icon [name]="name" class="w-5 h-5" /> } @else { <ng-content /> }
    </button>
  `,
})
export class IconButtonComponent {
  icon = input<IconName | null>(null);
  label = input.required<string>();
  variant = input<'default' | 'danger'>('default');
  expanded = input<boolean | null>(null);
  haspopup = input<'menu' | null>(null);
  pressed = input<boolean | null>(null);
  disabled = input(false);
}
```

  Note: Angular class bindings with `:` in the name (`[class.hover:bg-…]`) are valid but Tailwind must see the full class name in source — it does, as literal text. If the build drops them, switch to a `computed` returning a class string.

`page-header.component.ts`:

```ts
import { Component, input } from '@angular/core';
import { BackLinkComponent } from '../back-link/back-link.component';

/** Page title row: optional Back, h1, optional subtitle, actions on the right. */
@Component({
  selector: 'app-page-header',
  imports: [BackLinkComponent],
  template: `
    <header class="mb-4">
      @if (backFallback(); as fb) { <div class="-ml-2 mb-1"><app-back-link [fallback]="fb" /></div> }
      <div class="flex items-start justify-between gap-3">
        <div class="min-w-0">
          <h1 class="text-page font-semibold text-gw-text">{{ title() }}</h1>
          @if (subtitle()) { <p class="text-small text-gw-muted mt-0.5">{{ subtitle() }}</p> }
        </div>
        <div class="flex items-center gap-1 shrink-0"><ng-content select="[actions]" /></div>
      </div>
    </header>
  `,
})
export class PageHeaderComponent {
  title = input.required<string>();
  subtitle = input<string | null>(null);
  backFallback = input<string | null>(null);
}
```

  Check `BackLinkComponent`'s input name (`fallback`) before wiring.

- [ ] **Step 4: Run** — PASS.
- [ ] **Step 5: Checkpoint** — tests, build, `node scripts/check-ui.mjs src/app/shared/components/field src/app/shared/components/switch src/app/shared/components/icon-button src/app/shared/components/page-header` → 0 (pass the actual .ts file paths). Report; do not commit.

---

### Tasks 4–9: Screen sweeps

Each sweep task applies the Ground-rules mapping and the kit to its files, then:

- [ ] every file in the group passes `node scripts/check-ui.mjs <files>` (0 problems);
- [ ] tests, build and the i18n check pass;
- [ ] new translation keys (accessible names) are added in en and da;
- [ ] report: files changed, problems before → after, any place where a swap was not mechanical and what was decided.

Specific requirements per group:

### Task 4: Shared atoms and shell
Files: `shared/components/shell/shell.component.ts`, `shared/components/dialog/dialog.component.ts`, `shared/components/back-link/back-link.component.ts`, `shared/components/atoms/*.ts` (empty-state, load-error, toast, toast-list, forecast-strip, loading), `core/constants/plant-styles.ts`, `core/constants/plant-actions.ts`.
- Dialog: title `text-title`, body `text-body`, close button → `app-icon-button` (`icon="x"`, label `common.close`); `rounded-2xl`.
- Shell nav items ≥ 44 high; labels `text-caption` minimum.
- Back link ≥ 44×44 hit area.

### Task 5: Auth and legal pages
Files: `features/auth/{login,register,forgot-password,reset-password,verify-email,google-consent}.component.ts`, `features/legal/{privacy,terms,legal-back}.component.ts`.
- Outer wrapper → `.gw-auth-page`; title `text-page font-semibold text-gw-green-dark`.
- Every input → `app-field` + `gwInput` (labels keep their current keys).
- Password eye → `app-icon-button` with `icon` eye/eye-off, label `common.showPassword`/`common.hidePassword` (new keys: en "Show password"/"Hide password", da "Vis adgangskode"/"Skjul adgangskode"), `[pressed]`.
- Register consent → native `<input type="checkbox" gwCheckbox>` inside a `<label class="flex items-start gap-3 min-h-11">` with the text and links; links stay clickable.
- Error lines use `text-gw-red-dark` and `role="alert"`.

### Task 6: Settings
File: `features/settings/settings.component.ts` (largest file, ~144 problems).
- Page → `.gw-page` + `app-page-header` (title from the existing settings title key).
- Tabs: `role="tablist"`, each `role="tab"`, `aria-selected`, `aria-controls` → panel `id` with `role="tabpanel"`; Left/Right arrow keys move between tabs; min-h-11.
- All switches → `app-switch` (`[checked]` + `(checkedChange)` to the existing save handlers).
- All inputs/selects (name, thresholds, tip times, location search, delete-account password) → `app-field` + `gwInput`.
- Buttons → the four classes; icon-only → `app-icon-button`.

### Task 7: Plants list, add flow and planting modals
Files: `features/plants/plants.component.ts`, `features/plants/add-planting/{add-planting.page,crop-picker.component,planting-details.component}.ts`, `features/plants/{plant-edit-modal,plant-note-modal,harvest-summary-modal,quick-log-sheet,plant-care-fields}.component.ts`, `core/utils/planting.ts` (if it holds class strings).
- Plant card: the card body becomes `<a [routerLink]="['/plants', plant.id]">`; ⋮ (`app-icon-button` `haspopup="menu"` `[expanded]`) and the select checkbox (`gwCheckbox` with an aria-label "Select {name}" — key `plants.selectPlant`, en "Select {{ name }}", da "Vælg {{ name }}") are siblings outside the link. No nested interactive elements.
- Menus: container `role="menu"`, items `role="menuitem"`, Escape closes (keep existing focus return).
- Toggle chips (crop picker, seed/seedling, filters, care-note chips): `aria-pressed`, `min-h-11`, `rounded-full`, unselected border `gw-border-strong`.
- Steppers: `app-icon-button` with labels `common.fewer`/`common.more` (en "Fewer plants"/"More plants", da "Færre planter"/"Flere planter"); value in `<output aria-live="polite">`.
- Harvest stars: `role="radiogroup"` `aria-labelledby` the field label; each star `role="radio"`, `aria-checked`, `aria-label` from new key `harvest.starLabel` (en "{{ n }} of 5: {{ label }}", da "{{ n }} af 5: {{ label }}") with `harvest.tasteScale.<n>` / `fertilityScale.<n>`; roving tabindex (selected star or first star tabbable); ArrowRight/ArrowUp +1, ArrowLeft/ArrowDown −1; tapping the selected star clears. Add a unit test for the star behaviour (extract a small `StarRatingComponent` in `features/plants/star-rating.component.ts` if the modal makes testing hard).
- Add-flow step heading wrapped in `aria-live="polite"`.
- All inputs → `app-field` + `gwInput`; quick-log switch → `app-switch`.

### Task 8: Plant page, Calendar, History, Forecast
Files: `features/plants/plant-detail.component.ts`, `features/plants/plant-detail/{log-care,plant-reminders,care-log,care-notes,smart-tip}.component.ts`, `features/calendar/calendar.component.ts`, `features/history/history.component.ts`, `features/forecast/forecast.component.ts`.
- Plant page pinned bar: restyle to tokens; code chip ≥ 44 high; ⋮ → `app-icon-button`.
- Reminders: switches → `app-switch`; interval select and time input use `gwInput` with real `<label>`s (inline layout kept).
- Care log trash → `app-icon-button` `variant="danger"` (label existing delete key).
- Calendar: `.gw-page`; week cells ≥ 44 high; filter chips `aria-pressed`, `min-h-11`; arrows and Today ≥ 44; header via tokens (sticky strip kept).
- History, Forecast: `.gw-page` + `app-page-header`; Forecast back link via `backFallback="/"`; History trash → `app-icon-button` danger.

### Task 9: Home and Admin
Files: `features/home/home.component.ts`, `features/admin/admin.component.ts`.
- Home: `.gw-page`; greeting stays the page's `h1` (now `text-page`); weather tiles: values `font-h2`, labels `text-caption`.
- Admin: `.gw-page-wide` + `app-page-header` (`backFallback="/"`); table text `text-small` minimum; inputs → `app-field`; icon buttons → `app-icon-button`.

---

### Task 10: Whole-app guard, cleanup, final checks

- [ ] `node scripts/check-ui.mjs` (whole app) → **0 problems**. Fix stragglers.
- [ ] `grep -rn "focus:ring\|focus:outline\|focus-visible:" frontend/src/app` — remove per-component focus styles now covered by the global rule (keep `focus:outline-none` only where a component draws its own equivalent ring — there should be none).
- [ ] `grep -rnE "rounded-(md|lg)\b" frontend/src/app` — each remaining one is a badge < 24px high; otherwise fix.
- [ ] Tests, build, i18n 0/0/0, check-ui 0.
- [ ] Checkpoint; do not commit.

### Task 11: Phone check

- [ ] Restart the backend dev server only if backend code changed (it should not have).
- [ ] Headless Chrome (puppeteer-core in the scratchpad; Chrome at `C:/Program Files/Google/Chrome/Application/chrome.exe`), 360×740, `isMobile`. Throwaway account saved to a file immediately; deleted with `deleteMyAccount(password:)` in a `finally`; never mint tokens. Set a location that is NOT 55.68/12.57 (that is the app's ignored legacy fallback) — use Aarhus 56.15/10.21. Add one planting with a water reminder so lists are not empty.
- [ ] For each screen (Home, Plants, plant page, `/plants/new`, Calendar, History, Forecast, Settings, Login, Register), at root font size 100% and again at 130% (`document.documentElement.style.fontSize = '130%'`):
  1. `document.documentElement.scrollWidth <= document.documentElement.clientWidth`.
  2. No visible text node whose element has computed `font-size` < 12px (at 100%).
  3. Every visible `a, button, input, select, textarea, [role=switch], [role=radio], [role=tab], [role=menuitem]` has `getBoundingClientRect()` ≥ 44×44, or ≥ 44 high when wider than 200px; report offenders with their text/aria-label.
  4. Every visible `input, select, textarea` has an accessible name (associated `<label>`, `aria-label` or `aria-labelledby`).
  5. Screenshot to `scratchpad/shots/3c2-<screen>-<100|130>.png`.
- [ ] Add the pass note to `docs/superpowers/specs/2026-11-26-ux-audit-report.md` (findings 28–33, 42, 43 addressed by pass 3C-2).
- [ ] Checkpoint with the results table; do not commit.
