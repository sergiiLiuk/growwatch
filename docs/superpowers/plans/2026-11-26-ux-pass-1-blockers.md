# UX Pass 1: Blockers and Silent Failures — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix the launch-blocking findings 1–5 of the UX audit: account deletion for Google users, the add-plant sheet that does not fit a phone, silent save failures, load failures shown as empty accounts, and the missing location setting.

**Architecture:** Three small shared pieces are added first (a toast service with its component, a load-error component, a pure location helper), then each screen is wired to them. The backend changes only in the account module. No visual redesign; existing styling conventions are kept.

**Tech Stack:** Angular 21 standalone components with signals, Tailwind CSS v4, Transloco, Apollo Client; Node, Apollo Server, Mongoose; Vitest on both sides.

**Source:** [UX audit report](../specs/2026-11-26-ux-audit-report.md), findings 1–5, plus the silent-failure parts of findings 15, 25 and 26.

## Rules for this plan

- **No git commits.** The repository owner commits manually. Each task ends with a checkpoint (tests and build), not a commit.
- **i18n:** every new key goes into both `frontend/public/i18n/en.json` and `frontend/public/i18n/da.json`. All keys for this plan are added in Task 1 so later tasks can use them.
- **Dates:** use `dayjs`, not native `Date`, in any new frontend date code.
- **Frontend tests must be run from PowerShell**, not Git Bash (path casing breaks Vitest there): `cd frontend; npx ng test --watch=false`.
- Backend tests: `cd backend && npm test`.
- Line numbers refer to the working tree on branch `refactor/plant-journal` as of 2026-11-26. If a line has moved, search for the quoted code.

## Out of scope (later passes)

- Redirecting to sign-in when the session has expired.
- Requesting notification permission in place on the plant page (finding 14).
- Contrast, text size, touch targets, wording, shared dialog component.
- Undo for logged actions.

## File structure

| File | Responsibility | Task |
|---|---|---|
| `frontend/public/i18n/en.json`, `da.json` | New translation keys | 1 |
| `frontend/src/app/core/services/toast.service.ts` (new) | Queue of short status messages | 2 |
| `frontend/src/app/core/services/toast.service.spec.ts` (new) | Tests for the queue | 2 |
| `frontend/src/app/shared/components/atoms/toast.component.ts` (new) | Renders the queue | 2 |
| `frontend/src/app/shared/components/shell/shell.component.ts` | Hosts the toast component | 2 |
| `frontend/src/app/shared/components/atoms/load-error.component.ts` (new) | "Couldn't load, try again" block | 3 |
| `frontend/src/app/core/services/plant.service.ts` | `plantsError` signal | 3 |
| `frontend/src/app/features/{home,plants,history,calendar}/…` | Show load errors | 3 |
| `frontend/src/app/features/plants/*.ts`, `history.component.ts` | Toast on failed saves | 4 |
| `frontend/src/app/core/services/user-settings.service.ts`, `settings.component.ts` | Roll back failed settings saves; push failure message | 5 |
| `frontend/src/app/features/plants/{plants,plant-edit-modal,plant-care-modal,plant-care-fields}.component.ts` | Sheets fit the screen | 6 |
| `backend/src/modules/account/{typeDefs,resolvers}.ts`, `backend/test/account.test.ts` (new) | Deletion without a password | 7 |
| `frontend/src/app/core/services/auth.service.ts`, `settings.component.ts` | Deletion dialog for both account kinds | 8 |
| `frontend/src/app/core/utils/location.ts` (new), `location.spec.ts` (new) | Pure location helpers | 9 |
| `frontend/src/app/core/services/weather.service.ts` | No silent fallback; set location | 9 |
| `frontend/src/app/features/{home,forecast,settings}/…` | Location prompts and setting | 10 |

---

### Task 1: Translation keys

**Files:**
- Modify: `frontend/public/i18n/en.json`
- Modify: `frontend/public/i18n/da.json`

- [ ] **Step 1: Add the English keys**

Merge these into the existing objects in `en.json` (add to the existing `common`, `settings`, `account`, `home` and `forecast` objects; do not create duplicates of the objects):

```json
{
  "common": {
    "saveFailed": "Couldn't save. Check your connection and try again.",
    "deleteFailed": "Couldn't delete. Check your connection and try again.",
    "loadFailedTitle": "Couldn't load your data",
    "loadFailedBody": "Check your connection and try again.",
    "retry": "Try again",
    "loading": "Loading…",
    "dismiss": "Dismiss"
  },
  "settings": {
    "confirmEmail": "Type your email address to confirm",
    "deleteAccountBodyNoPassword": "All your plants, action history, reminders and settings will be permanently erased. Type your email address to confirm.",
    "pushFailed": "Couldn't turn on notifications. Allow notifications for GrowWatch in your phone's settings, then try again.",
    "location": "Garden location",
    "locationNotSet": "Not set",
    "locationHint": "Used for weather and for frost, heat and wind warnings.",
    "useMyLocation": "Use my location",
    "locating": "Finding your location…",
    "locationDenied": "Location access was blocked. Search for your town instead.",
    "citySearchPlaceholder": "Search for a town or city",
    "citySearch": "Search",
    "cityNoResults": "No places found."
  },
  "account": {
    "emailMismatch": "That doesn't match your account's email address."
  },
  "home": {
    "locationMissingTitle": "Set your garden location",
    "locationMissingBody": "We need it to show local weather and to warn you before frost or heat.",
    "chooseCity": "Choose a town"
  },
  "forecast": {
    "locationFor": "Forecast for {{city}}",
    "changeLocation": "Change",
    "locationMissing": "Set your garden location in Settings to see the forecast."
  }
}
```

- [ ] **Step 2: Add the Danish keys**

Merge the same keys into `da.json`:

```json
{
  "common": {
    "saveFailed": "Kunne ikke gemme. Tjek din forbindelse, og prøv igen.",
    "deleteFailed": "Kunne ikke slette. Tjek din forbindelse, og prøv igen.",
    "loadFailedTitle": "Kunne ikke hente dine data",
    "loadFailedBody": "Tjek din forbindelse, og prøv igen.",
    "retry": "Prøv igen",
    "loading": "Indlæser…",
    "dismiss": "Luk"
  },
  "settings": {
    "confirmEmail": "Skriv din e-mailadresse for at bekræfte",
    "deleteAccountBodyNoPassword": "Alle dine planter, handlingshistorik, påmindelser og indstillinger slettes permanent. Skriv din e-mailadresse for at bekræfte.",
    "pushFailed": "Kunne ikke slå notifikationer til. Tillad notifikationer for GrowWatch i telefonens indstillinger, og prøv igen.",
    "location": "Havens placering",
    "locationNotSet": "Ikke angivet",
    "locationHint": "Bruges til vejr og til varsler om frost, varme og vind.",
    "useMyLocation": "Brug min placering",
    "locating": "Finder din placering…",
    "locationDenied": "Adgang til placering blev blokeret. Søg efter din by i stedet.",
    "citySearchPlaceholder": "Søg efter en by",
    "citySearch": "Søg",
    "cityNoResults": "Ingen steder fundet."
  },
  "account": {
    "emailMismatch": "Det matcher ikke din kontos e-mailadresse."
  },
  "home": {
    "locationMissingTitle": "Angiv havens placering",
    "locationMissingBody": "Vi skal bruge den til at vise lokalt vejr og advare dig før frost eller varme.",
    "chooseCity": "Vælg en by"
  },
  "forecast": {
    "locationFor": "Prognose for {{city}}",
    "changeLocation": "Skift",
    "locationMissing": "Angiv havens placering i Indstillinger for at se prognosen."
  }
}
```

- [ ] **Step 3: Verify both files parse and have identical key sets**

Run: `cd frontend && node scripts/find-unused-i18n.mjs`
Expected: `Only in en (0)` and `Only in da (0)`. `Unused in code` will list the new keys until later tasks use them; that is expected at this point and must be 0 by Task 11.

---

### Task 2: Toast service and component

**Files:**
- Create: `frontend/src/app/core/services/toast.service.ts`
- Create: `frontend/src/app/core/services/toast.service.spec.ts`
- Create: `frontend/src/app/shared/components/atoms/toast.component.ts`
- Modify: `frontend/src/app/shared/components/shell/shell.component.ts`

- [ ] **Step 1: Write the failing test**

Create `frontend/src/app/core/services/toast.service.spec.ts`:

```ts
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastService } from './toast.service';

describe('ToastService', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('adds an error toast with its translation key', () => {
    const svc = new ToastService();
    svc.error('common.saveFailed');
    expect(svc.toasts().map(t => [t.kind, t.key])).toEqual([['error', 'common.saveFailed']]);
  });

  it('removes a toast after its timeout', () => {
    const svc = new ToastService();
    svc.success('common.save');
    vi.advanceTimersByTime(3999);
    expect(svc.toasts().length).toBe(1);
    vi.advanceTimersByTime(1);
    expect(svc.toasts().length).toBe(0);
  });

  it('keeps errors on screen longer than successes', () => {
    const svc = new ToastService();
    svc.error('common.saveFailed');
    vi.advanceTimersByTime(4000);
    expect(svc.toasts().length).toBe(1);
    vi.advanceTimersByTime(3000);
    expect(svc.toasts().length).toBe(0);
  });

  it('does not stack the same message twice', () => {
    const svc = new ToastService();
    svc.error('common.saveFailed');
    svc.error('common.saveFailed');
    expect(svc.toasts().length).toBe(1);
  });

  it('dismisses a toast by id', () => {
    const svc = new ToastService();
    svc.error('common.saveFailed');
    svc.dismiss(svc.toasts()[0].id);
    expect(svc.toasts().length).toBe(0);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run (PowerShell): `cd frontend; npx ng test --watch=false`
Expected: FAIL, cannot resolve `./toast.service`.

- [ ] **Step 3: Write the service**

Create `frontend/src/app/core/services/toast.service.ts`:

```ts
import { Injectable, signal } from '@angular/core';

export type ToastKind = 'error' | 'success';

export interface Toast {
  id: number;
  kind: ToastKind;
  /** Transloco key; the component translates it. */
  key: string;
  params?: Record<string, unknown>;
}

const SUCCESS_MS = 4000;
const ERROR_MS = 7000;

/** Short status messages shown above the bottom navigation. */
@Injectable({ providedIn: 'root' })
export class ToastService {
  private nextId = 1;
  private readonly list = signal<Toast[]>([]);
  readonly toasts = this.list.asReadonly();

  error(key: string, params?: Record<string, unknown>) { this.push('error', key, params, ERROR_MS); }
  success(key: string, params?: Record<string, unknown>) { this.push('success', key, params, SUCCESS_MS); }

  dismiss(id: number) {
    this.list.update(l => l.filter(t => t.id !== id));
  }

  private push(kind: ToastKind, key: string, params: Record<string, unknown> | undefined, ms: number) {
    if (this.list().some(t => t.kind === kind && t.key === key)) return;
    const id = this.nextId++;
    this.list.update(l => [...l, { id, kind, key, params }]);
    setTimeout(() => this.dismiss(id), ms);
  }
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run (PowerShell): `cd frontend; npx ng test --watch=false`
Expected: PASS, including the 5 new tests.

- [ ] **Step 5: Write the component**

Create `frontend/src/app/shared/components/atoms/toast.component.ts`:

```ts
import { Component, inject } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { ToastService } from '../../../core/services/toast.service';

@Component({
  selector: 'app-toasts',
  imports: [TranslocoDirective],
  template: `
    <div class="fixed inset-x-0 bottom-20 lg:bottom-6 z-[80] flex flex-col items-center gap-2 px-4 pointer-events-none"
         aria-live="assertive" *transloco="let t">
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
}
```

- [ ] **Step 6: Host it in the shell**

In `frontend/src/app/shared/components/shell/shell.component.ts`:

Add the import after the `IconComponent` import:

```ts
import { ToastComponent } from '../atoms/toast.component';
```

Change the `imports` array:

```ts
  imports: [RouterOutlet, RouterLink, RouterLinkActive, IconComponent, ToastComponent],
```

In the template, directly after the closing `</main>` tag, add:

```html
      <app-toasts />
```

- [ ] **Step 7: Checkpoint**

Run: `cd frontend && npm run build`
Expected: build succeeds with no new errors.

---

### Task 3: Load failures are shown as errors, not empty accounts

**Files:**
- Create: `frontend/src/app/shared/components/atoms/load-error.component.ts`
- Modify: `frontend/src/app/core/services/plant.service.ts:183-189`
- Modify: `frontend/src/app/features/home/home.component.ts`
- Modify: `frontend/src/app/features/plants/plants.component.ts`
- Modify: `frontend/src/app/features/history/history.component.ts`
- Modify: `frontend/src/app/features/plants/plant-detail.component.ts:416-418`
- Modify: `frontend/src/app/features/calendar/calendar.component.ts`

- [ ] **Step 1: Create the load-error component**

Create `frontend/src/app/shared/components/atoms/load-error.component.ts`:

```ts
import { Component, output } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';

/** Shown in place of a list when loading it failed. */
@Component({
  selector: 'app-load-error',
  imports: [TranslocoDirective],
  template: `
    <div class="text-center py-12" role="alert" *transloco="let t">
      <div class="text-4xl mb-3" aria-hidden="true">⚠️</div>
      <p class="text-[14px] font-medium text-gray-800">{{ t('common.loadFailedTitle') }}</p>
      <p class="text-[13px] text-gray-600 mt-1">{{ t('common.loadFailedBody') }}</p>
      <button type="button" (click)="retry.emit()"
              class="mt-4 min-h-11 px-5 rounded-xl bg-gw-green-dark text-white text-[14px] font-medium hover:opacity-90 transition-opacity">
        {{ t('common.retry') }}
      </button>
    </div>
  `,
})
export class LoadErrorComponent {
  retry = output<void>();
}
```

- [ ] **Step 2: Track load failure in PlantService**

In `frontend/src/app/core/services/plant.service.ts`, directly below `plantsLoading = signal(true);` add:

```ts
  /** True when the last attempt to load the plant list failed. */
  plantsError = signal(false);
```

Replace the whole `loadPlants` method with:

```ts
  private loadPlants() {
    this.plantsLoading.set(true);
    this.client
      .query<{ plants: RawPlant[] }>({ query: PLANTS_QUERY_ALL, fetchPolicy: 'network-only' })
      .then(result => {
        this.allPlants.set(this.mapPlants(result.data?.plants ?? []));
        this.plantsError.set(false);
      })
      .catch(err => {
        console.error('Failed to load plants:', err);
        this.plantsError.set(true);
      })
      .finally(() => this.plantsLoading.set(false));
  }
```

- [ ] **Step 3: Home**

In `frontend/src/app/features/home/home.component.ts`:

Add the import and add `LoadErrorComponent` to the component's `imports` array:

```ts
import { LoadErrorComponent } from '../../shared/components/atoms/load-error.component';
```

Below `plantsLoading = this.plantService.plantsLoading;` add:

```ts
  plantsError = this.plantService.plantsError;
```

In the template, replace this line (the start of the "add your first plant" card):

```html
      } @else if (!plantsLoading()) {
        <div class="bg-white shadow-gw-sm rounded-2xl p-5 mb-5 flex items-start gap-4">
```

with:

```html
      } @else if (plantsError()) {
        <app-load-error (retry)="reload()" />
      } @else if (!plantsLoading()) {
        <div class="bg-white shadow-gw-sm rounded-2xl p-5 mb-5 flex items-start gap-4">
```

- [ ] **Step 4: Plants list**

In `frontend/src/app/features/plants/plants.component.ts`:

Add the import and add `LoadErrorComponent` to `imports`:

```ts
import { LoadErrorComponent } from '../../shared/components/atoms/load-error.component';
```

In the class, next to the existing `plantsLoading` field, add:

```ts
  plantsError = this.plantService.plantsError;
```

Replace the empty-state block:

```html
      @if (!plantsLoading() && plants().length === 0) {
        <app-empty-state emoji="🌱" [title]="t('plants.noPlantsYet')"
                         [subtitle]="t('plants.noPlantsSubtitle')" />
      }
```

with:

```html
      @if (plantsError() && plants().length === 0) {
        <app-load-error (retry)="plantService.reload()" />
      } @else if (!plantsLoading() && plants().length === 0) {
        <app-empty-state emoji="🌱" [title]="t('plants.noPlantsYet')"
                         [subtitle]="t('plants.noPlantsSubtitle')" />
      }
```

- [ ] **Step 5: History**

In `frontend/src/app/features/history/history.component.ts`:

Add the import and add `LoadErrorComponent` to `imports`:

```ts
import { LoadErrorComponent } from '../../shared/components/atoms/load-error.component';
```

Replace:

```html
      @if (!plantService.plantsLoading() && groups().length === 0) {
        <app-empty-state emoji="🗂️" [title]="t('history.emptyTitle')" [subtitle]="t('history.emptySubtitle')" />
      }
```

with:

```html
      @if (plantService.plantsError() && groups().length === 0) {
        <app-load-error (retry)="plantService.reload()" />
      } @else if (!plantService.plantsLoading() && groups().length === 0) {
        <app-empty-state emoji="🗂️" [title]="t('history.emptyTitle')" [subtitle]="t('history.emptySubtitle')" />
      }
```

- [ ] **Step 6: Plant detail no longer says "not found" while loading**

In `frontend/src/app/features/plants/plant-detail.component.ts`:

Add the import and add `LoadErrorComponent` to `imports`:

```ts
import { LoadErrorComponent } from '../../shared/components/atoms/load-error.component';
```

Replace:

```html
      } @else {
        <p class="text-[13px] text-gray-400">{{ t('plants.plantNotFound') }}</p>
      }
```

with:

```html
      } @else if (plantService.plantsLoading()) {
        <p class="text-[13px] text-gray-600 text-center py-12">{{ t('common.loading') }}</p>
      } @else if (plantService.plantsError()) {
        <app-load-error (retry)="plantService.reload()" />
      } @else {
        <p class="text-[13px] text-gray-600">{{ t('plants.plantNotFound') }}</p>
      }
```

- [ ] **Step 7: Calendar**

In `frontend/src/app/features/calendar/calendar.component.ts`:

Add the import and add `LoadErrorComponent` to `imports`:

```ts
import { LoadErrorComponent } from '../../shared/components/atoms/load-error.component';
```

Next to the existing `loading` signal add:

```ts
  loadError = signal(false);
```

Replace the `load` method's subscribe call:

```ts
    this.eventService.list(from, to).subscribe({
      next: list => { this.events.set(list); this.loading.set(false); },
      error: err => { console.error('Failed to load plant events:', err); this.loading.set(false); },
    });
```

with:

```ts
    this.eventService.list(from, to).subscribe({
      next: list => { this.events.set(list); this.loadError.set(false); this.loading.set(false); },
      error: err => { console.error('Failed to load plant events:', err); this.loadError.set(true); this.loading.set(false); },
    });
```

In the template, directly after the loading block:

```html
      @if (loading()) {
        <p class="text-[12px] text-gray-400 text-center py-6">{{ t('calendar.loading') }}</p>
      }
```

add:

```html
      @if (!loading() && loadError()) {
        <app-load-error (retry)="reload()" />
      }
```

Then find every block in this template that starts with `@if (!loading()) {` (run `grep -n "@if (!loading())" frontend/src/app/features/calendar/calendar.component.ts`) and change each to:

```html
      @if (!loading() && !loadError()) {
```

- [ ] **Step 8: Checkpoint**

Run: `cd frontend && npm run build`
Expected: build succeeds.

Manual check: with both servers running, open the app, then stop the backend and pull to refresh on Plants, Home, History and Calendar. Each shows "Couldn't load your data" with a "Try again" button instead of an empty state. Restart the backend and tap "Try again": the data returns.

---

### Task 4: Failed saves show a message

**Files:**
- Modify: `frontend/src/app/features/plants/plants.component.ts`
- Modify: `frontend/src/app/features/plants/plant-detail.component.ts`
- Modify: `frontend/src/app/features/plants/plant-edit-modal.component.ts`
- Modify: `frontend/src/app/features/plants/plant-care-modal.component.ts`
- Modify: `frontend/src/app/features/plants/quick-log-sheet.component.ts`
- Modify: `frontend/src/app/features/history/history.component.ts`

In each of these six files, add this import (adjust the relative path: it is `../../core/services/toast.service` from every file listed):

```ts
import { ToastService } from '../../core/services/toast.service';
```

and this field next to the other `inject(...)` fields in the class:

```ts
  private toast = inject(ToastService);
```

If a file does not already import `inject` from `@angular/core`, add it to that import.

- [ ] **Step 1: plants.component.ts**

Replace the four error handlers and the bare subscribe:

```ts
      error: err => { console.error('Failed to archive plants:', err); this.archiving.set(false); },
```
→
```ts
      error: err => { console.error('Failed to archive plants:', err); this.archiving.set(false); this.toast.error('common.saveFailed'); },
```

```ts
        error: err => { console.error('Failed to add plant:', err); this.saving.set(false); },
```
→
```ts
        error: err => { console.error('Failed to add plant:', err); this.saving.set(false); this.toast.error('common.saveFailed'); },
```

```ts
        error: err => { console.error('Failed to remove plant:', err); this.deleting.set(false); },
```
→
```ts
        error: err => { console.error('Failed to remove plant:', err); this.deleting.set(false); this.toast.error('common.deleteFailed'); },
```

```ts
    this.plantService.setMonitored(plant.id, !plant.monitored).subscribe();
```
→
```ts
    this.plantService.setMonitored(plant.id, !plant.monitored).subscribe({
      error: err => { console.error('Failed to update plant:', err); this.toast.error('common.saveFailed'); },
    });
```

- [ ] **Step 2: plant-detail.component.ts**

`doDelete`:

```ts
      error: err => {
        console.error('Failed to remove plant:', err);
        this.deleting.set(false);
      },
```
→
```ts
      error: err => {
        console.error('Failed to remove plant:', err);
        this.deleting.set(false);
        this.toast.error('common.deleteFailed');
      },
```

`toggleMonitored`:

```ts
    this.plantService.setMonitored(p.id, !p.monitored).subscribe();
```
→
```ts
    this.plantService.setMonitored(p.id, !p.monitored).subscribe({
      error: err => { console.error('Failed to update plant:', err); this.toast.error('common.saveFailed'); },
    });
```

`logAction` — replace the whole method:

```ts
  private logAction(type: PlantActionType, note?: string) {
    const p = this.plant();
    if (!p) return;
    this.actions.log(p.id, type, note).subscribe({
      next: a => {
        this.plantActions.update(list => [a, ...list]);
        // The backend resets matching reminders on log; pull the fresh copy.
        if (type === 'water' || type === 'fertilize') {
          this.reminderService.list(p.id).subscribe(list => this.reminders.set(list));
        }
      },
      error: err => { console.error('Failed to log action:', err); this.toast.error('common.saveFailed'); },
    });
  }
```

`removeAction` — replace the whole method:

```ts
  removeAction(id: string) {
    this.actions.remove(id).subscribe({
      next: () => this.plantActions.update(list => list.filter(a => a.id !== id)),
      error: err => { console.error('Failed to remove action:', err); this.toast.error('common.deleteFailed'); },
    });
  }
```

`persistReminder` — in its error handler, add the toast as the first statement after the `console.error`:

```ts
      error: err => {
        console.error('reminder save failed:', err);
        this.toast.error('common.saveFailed');
        // Pull fresh state so the UI doesn't keep showing an unsaved value.
        this.reminderService.list(p.id).subscribe(list => this.reminders.set(list));
      },
```

`snoozeReminder` — replace the whole method:

```ts
  snoozeReminder(id: string) {
    this.reminderService.snooze(id, 24).subscribe({
      next: updated => this.reminders.update(list => list.map(r => r.id === id ? updated : r)),
      error: err => { console.error('Failed to snooze reminder:', err); this.toast.error('common.saveFailed'); },
    });
  }
```

`confirmArchive`:

```ts
      error: err => { console.error('Failed to archive plant:', err); this.archiving.set(false); },
```
→
```ts
      error: err => { console.error('Failed to archive plant:', err); this.archiving.set(false); this.toast.error('common.saveFailed'); },
```

`unarchive`:

```ts
    this.plantService.setArchived(p.id, false).subscribe();
```
→
```ts
    this.plantService.setArchived(p.id, false).subscribe({
      error: err => { console.error('Failed to restore plant:', err); this.toast.error('common.saveFailed'); },
    });
```

- [ ] **Step 3: plant-edit-modal.component.ts**

```ts
        error: err => { console.error('Failed to update plant:', err); this.saving.set(false); },
```
→
```ts
        error: err => { console.error('Failed to update plant:', err); this.saving.set(false); this.toast.error('common.saveFailed'); },
```

- [ ] **Step 4: plant-care-modal.component.ts**

```ts
        error: err => { console.error('Failed to update care plan:', err); this.saving.set(false); },
```
→
```ts
        error: err => { console.error('Failed to update care plan:', err); this.saving.set(false); this.toast.error('common.saveFailed'); },
```

- [ ] **Step 5: quick-log-sheet.component.ts**

```ts
      error: err => {
        console.error('Quick-log failed:', err);
        this.saving.set(false);
      },
```
→
```ts
      error: err => {
        console.error('Quick-log failed:', err);
        this.saving.set(false);
        this.toast.error('common.saveFailed');
      },
```

- [ ] **Step 6: history.component.ts**

```ts
      error: err => { console.error('Failed to restore plant:', err); this.busyId.set(null); },
```
→
```ts
      error: err => { console.error('Failed to restore plant:', err); this.busyId.set(null); this.toast.error('common.saveFailed'); },
```

```ts
      error: err => { console.error('Failed to delete plant:', err); this.busyId.set(null); },
```
→
```ts
      error: err => { console.error('Failed to delete plant:', err); this.busyId.set(null); this.toast.error('common.deleteFailed'); },
```

- [ ] **Step 7: Checkpoint**

Run: `cd frontend && npm run build`
Expected: build succeeds.

Run: `grep -rn "subscribe()" frontend/src/app/features/plants frontend/src/app/features/history`
Expected: no mutation call is left with a bare `.subscribe()`.

Manual check: stop the backend, then try to add a plant, log "Water" on a plant page, and restore a plant in History. Each shows a red message above the navigation bar, and the add-plant sheet keeps what was typed.

---

### Task 5: Settings saves and push failures

**Files:**
- Modify: `frontend/src/app/core/services/user-settings.service.ts`
- Modify: `frontend/src/app/features/settings/settings.component.ts:442-449`

- [ ] **Step 1: Roll back and report failed settings saves**

In `frontend/src/app/core/services/user-settings.service.ts`:

Add the import:

```ts
import { ToastService } from './toast.service';
```

Add the field next to the other injected fields (add `inject` to the `@angular/core` import if it is missing):

```ts
  private toast = inject(ToastService);
```

Change the `persist` signature from:

```ts
  }): Promise<void> {
    try {
      const result = await this.apolloClient.mutate<{
```

to:

```ts
  }, silent = false): Promise<void> {
    try {
      const result = await this.apolloClient.mutate<{
```

Replace the `catch` block at the end of `persist`:

```ts
    } catch (err) {
      console.error('Failed to save user settings:', err);
    }
```

with:

```ts
    } catch (err) {
      console.error('Failed to save user settings:', err);
      // Background syncs stay quiet; anything the user changed is reported
      // and reverted to what the server actually holds.
      if (!silent) {
        this.toast.error('common.saveFailed');
        await this.loadFromBackend();
      }
    }
```

Make the two background writes silent. In `syncBrowserTimezone` change:

```ts
      this.persist({ timezone: browserTz });
```

to:

```ts
      this.persist({ timezone: browserTz }, true);
```

Replace the `setLocation` method with:

```ts
  setLocation(value: { lat: number; lng: number; city?: string | null } | null, silent = false) {
    this.location.set(value);
    return this.persist({ location: value }, silent);
  }
```

- [ ] **Step 2: Report a failed push subscription**

In `frontend/src/app/features/settings/settings.component.ts`:

Add the import and field:

```ts
import { ToastService } from '../../core/services/toast.service';
```

```ts
  private toast = inject(ToastService);
```

Replace `togglePush`:

```ts
  async togglePush() {
    if (this.push.enabled()) {
      // Turning push off also disables reminders — confirm first.
      this.disableConfirmOpen.set(true);
    } else {
      await this.push.subscribe();
    }
  }
```

with:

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

In `confirmDisablePush`, replace:

```ts
    } catch (err) {
      console.error('Failed to disable push / reset reminders:', err);
    } finally {
```

with:

```ts
    } catch (err) {
      console.error('Failed to disable push / reset reminders:', err);
      this.toast.error('common.saveFailed');
    } finally {
```

- [ ] **Step 3: Checkpoint**

Run: `cd frontend && npm run build`
Expected: build succeeds.

Manual check: stop the backend, change the frost threshold in Settings. A red message appears and the value returns to what it was once the backend is back and the page reloads.

---

### Task 6: Sheets fit a phone screen

**Files:**
- Modify: `frontend/src/app/features/plants/plants.component.ts:246`
- Modify: `frontend/src/app/features/plants/plant-edit-modal.component.ts:14`
- Modify: `frontend/src/app/features/plants/plant-care-modal.component.ts:13`
- Modify: `frontend/src/app/features/plants/plant-care-fields.component.ts`

Measured before the change (360×740 viewport): the add-plant sheet is 1020px tall, its top is 279px above the screen, and it does not scroll.

- [ ] **Step 1: Give the three sheets a maximum height and scrolling**

In each of `plants.component.ts` (the add-plant sheet, the panel inside `@if (showForm())`), `plant-edit-modal.component.ts` and `plant-care-modal.component.ts`, replace the sheet panel's class attribute:

```html
        <div class="w-full sm:max-w-md bg-white rounded-t-xl sm:rounded-xl shadow-gw-sm"
```

with:

```html
        <div class="w-full sm:max-w-md bg-white rounded-t-xl sm:rounded-xl shadow-gw-sm max-h-[90dvh] overflow-y-auto overscroll-contain"
```

- [ ] **Step 2: Let the care panels start collapsed**

In `frontend/src/app/features/plants/plant-care-fields.component.ts`:

Change the first import to:

```ts
import { Component, input, model } from '@angular/core';
```

In the class, below `care = model<PlantCare>(emptyCare());` add:

```ts
  /** Whether the two sections start expanded. The add-plant form passes false to keep the sheet short. */
  startOpen = input(true);
```

In the template, replace both occurrences of:

```html
      <details open class="shadow-gw-sm rounded-xl">
```

with:

```html
      <details [attr.open]="startOpen() ? '' : null" class="shadow-gw-sm rounded-xl">
```

- [ ] **Step 3: Collapse them in the add-plant form**

In `frontend/src/app/features/plants/plants.component.ts` replace:

```html
              <app-plant-care-fields [(care)]="formCare" />
```

with:

```html
              <app-plant-care-fields [(care)]="formCare" [startOpen]="false" />
```

- [ ] **Step 4: Checkpoint**

Run: `cd frontend && npm run build`
Expected: build succeeds.

Manual check in the browser's device toolbar at 360×740: open Plants, tap "+ Add plant". The title, name field and type selector are visible; the two care sections are collapsed; expanding both makes the sheet scroll inside itself, and the submit button can be reached. Open "Edit plant" and "Care plan" from a plant page: both fit and scroll.

---

### Task 7: Backend — account deletion without a password

**Files:**
- Create: `backend/test/account.test.ts`
- Modify: `backend/src/modules/account/typeDefs.ts`
- Modify: `backend/src/modules/account/resolvers.ts:67-80`

Design: an account with a password is confirmed by that password, as today. An account without one (created through Google sign-in, `passwordHash: ''`) is confirmed by typing its own email address. The signed-in session is the authentication in both cases; the typed value is a deliberate-action check.

**Recorded trade-off (from code review):** for Google-only accounts the email check confirms intent; it does not authenticate. Anyone holding a valid session token can delete such an account, which matches what the same token can already do (export or change all of the account's data). A stronger check would require a fresh Google sign-in before deletion (verify a new ID token with a matching `sub`); tracked as a possible follow-up. As implemented, the password branch is rate-limited with the same limiter as login (`deleteAccount:<ip>`), and the dialog waits for the account-type check instead of guessing, with a retry if it fails.

- [ ] **Step 1: Write the failing tests**

Create `backend/test/account.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { exec, firstError, TestUser } from './helpers';
import { User, Plant } from '../src/models';
import { hashPassword } from '../src/auth';

const DELETE = `mutation($password: String, $confirmEmail: String) {
  deleteMyAccount(password: $password, confirmEmail: $confirmEmail)
}`;
const HAS_PASSWORD = `query { myAccountHasPassword }`;

async function makeUser(email: string, password: string | null): Promise<TestUser> {
  const u = await User.create({
    email,
    passwordHash: password ? await hashPassword(password) : '',
    role: 'user',
    subscriptionTier: 'free',
    emailVerified: true,
  });
  return { userId: u._id.toString(), email, role: 'user' };
}

describe('account deletion', () => {
  it('reports whether the account has a password', async () => {
    const withPw = await makeUser('pw@test.dk', 'secret-123');
    const google = await makeUser('google@test.dk', null);
    expect((await exec(HAS_PASSWORD, {}, withPw)).data.myAccountHasPassword).toBe(true);
    expect((await exec(HAS_PASSWORD, {}, google)).data.myAccountHasPassword).toBe(false);
  });

  it('deletes a password account when the password is right', async () => {
    const u = await makeUser('pw@test.dk', 'secret-123');
    const res = await exec(DELETE, { password: 'secret-123' }, u);
    expect(res.errors).toBeUndefined();
    expect(res.data.deleteMyAccount).toBe(true);
    expect(await User.countDocuments({ email: 'pw@test.dk' })).toBe(0);
  });

  it('rejects a wrong or missing password for a password account', async () => {
    const u = await makeUser('pw@test.dk', 'secret-123');
    expect(firstError(await exec(DELETE, { password: 'nope' }, u))).toBe('auth.invalidPassword');
    expect(firstError(await exec(DELETE, {}, u))).toBe('auth.invalidPassword');
    expect(firstError(await exec(DELETE, { confirmEmail: 'pw@test.dk' }, u))).toBe('auth.invalidPassword');
    expect(await User.countDocuments({ email: 'pw@test.dk' })).toBe(1);
  });

  it('deletes a passwordless account when the email is typed, ignoring case and spaces', async () => {
    const u = await makeUser('google@test.dk', null);
    await Plant.create({ userId: u.userId, name: 'Basil', type: 'BASIL', plantedDate: new Date('2026-04-01'), count: 1 });
    const res = await exec(DELETE, { confirmEmail: '  Google@Test.dk ' }, u);
    expect(res.errors).toBeUndefined();
    expect(res.data.deleteMyAccount).toBe(true);
    expect(await User.countDocuments({ email: 'google@test.dk' })).toBe(0);
    expect(await Plant.countDocuments({ userId: u.userId })).toBe(0);
  });

  it('rejects a wrong or missing email for a passwordless account', async () => {
    const u = await makeUser('google@test.dk', null);
    expect(firstError(await exec(DELETE, { confirmEmail: 'other@test.dk' }, u))).toBe('account.emailMismatch');
    expect(firstError(await exec(DELETE, {}, u))).toBe('account.emailMismatch');
    expect(firstError(await exec(DELETE, { password: 'anything' }, u))).toBe('account.emailMismatch');
    expect(await User.countDocuments({ email: 'google@test.dk' })).toBe(1);
  });

  it('rejects anonymous callers', async () => {
    expect(firstError(await exec(DELETE, { password: 'x' }, null))).toBe('Unauthorized');
  });
});
```

If `Plant.create` fails validation because the model requires other fields, add them to that one call; the assertion on `Plant.countDocuments` is what matters.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `cd backend && npx vitest run test/account.test.ts`
Expected: FAIL. The first errors are GraphQL validation errors: unknown argument `confirmEmail` and unknown field `myAccountHasPassword`.

- [ ] **Step 3: Change the schema**

Replace the contents of `backend/src/modules/account/typeDefs.ts` with:

```ts
import { gql } from 'graphql-tag';

export const typeDefs = gql`
  type Query {
    exportMyData: String!
    "False for accounts created through Google sign-in that never set a password."
    myAccountHasPassword: Boolean!
  }

  type Mutation {
    "Accounts with a password confirm with it; accounts without one confirm by typing their email address."
    deleteMyAccount(password: String, confirmEmail: String): Boolean!
  }
`;
```

- [ ] **Step 4: Change the resolvers**

In `backend/src/modules/account/resolvers.ts`, inside `Query`, after the `exportMyData` resolver, add:

```ts
        myAccountHasPassword: async (_: any, __: any, ctx: Ctx) => {
            const authUser = requireUser(ctx);
            const user = await User.findById(authUser.userId).lean();
            if (!user) throw new Error('account.notFound');
            return !!user.passwordHash;
        },
```

Replace the whole `deleteMyAccount` resolver with:

```ts
        deleteMyAccount: async (
            _: any,
            { password, confirmEmail }: { password?: string | null; confirmEmail?: string | null },
            ctx: Ctx,
        ) => {
            const authUser = requireUser(ctx);
            // Demo accounts are shared/illustrative — deletion would erase the
            // canonical sample data for everyone else. Block at the resolver.
            if (authUser.role === 'demo') throw new Error('account.demoCannotDelete');
            const user = await User.findById(authUser.userId);
            if (!user) throw new Error('account.notFound');
            if (user.passwordHash) {
                if (!password || !(await verifyPassword(password, user.passwordHash))) {
                    throw new Error('auth.invalidPassword');
                }
            } else {
                // Google-only accounts have no password to check. The signed-in
                // session authenticates; typing the address confirms intent.
                const typed = (confirmEmail ?? '').trim().toLowerCase();
                if (!typed || typed !== user.email.toLowerCase()) {
                    throw new Error('account.emailMismatch');
                }
            }
            await cascadeDeleteUser(authUser.userId);
            return true;
        },
```

- [ ] **Step 5: Run the tests to verify they pass**

Run: `cd backend && npx vitest run test/account.test.ts`
Expected: PASS, 6 tests.

- [ ] **Step 6: Checkpoint**

Run: `cd backend && npm test && npm run build`
Expected: all test files pass (the 50 existing tests plus 6 new) and `tsc` exits with no errors. If `schema-fields.test.ts` asserts the old `deleteMyAccount(password: String!)` signature, update that assertion to the new signature.

---

### Task 8: Frontend — deletion dialog for both account kinds

**Files:**
- Modify: `frontend/src/app/core/services/auth.service.ts:175-194`
- Modify: `frontend/src/app/features/settings/settings.component.ts`

- [ ] **Step 1: AuthService**

In `frontend/src/app/core/services/auth.service.ts`, replace the start of `deleteAccount` (from its doc comment through the line `if (json.errors?.length) throw new Error(json.errors[0].message);` that follows its fetch) with:

```ts
  /** Whether the signed-in account has a password (false for Google-only accounts). */
  async accountHasPassword(): Promise<boolean> {
    const token = localStorage.getItem(TOKEN_KEY);
    if (!token) throw new Error('Not signed in');
    const res = await fetch(environment.backendHttpUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ query: `query MyAccountHasPassword { myAccountHasPassword }` }),
    });
    const json = await res.json();
    if (json.errors?.length) throw new Error(json.errors[0].message);
    return json.data.myAccountHasPassword === true;
  }

  /**
   * Permanently delete the signed-in user's account and all related data.
   * Pass `password` for accounts that have one, `confirmEmail` otherwise.
   */
  async deleteAccount(confirm: { password?: string; confirmEmail?: string }): Promise<void> {
    const token = localStorage.getItem(TOKEN_KEY);
    if (!token) throw new Error('Not signed in');
    const res = await fetch(environment.backendHttpUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        query: `mutation DeleteMyAccount($password: String, $confirmEmail: String) { deleteMyAccount(password: $password, confirmEmail: $confirmEmail) }`,
        variables: confirm,
      }),
    });
    const json = await res.json();
    if (json.errors?.length) throw new Error(json.errors[0].message);
```

Leave the rest of the method (the comment, `this.resetOnboarding();`, `this.logout();` and the closing brace) unchanged.

- [ ] **Step 2: Settings component state**

In `frontend/src/app/features/settings/settings.component.ts`, replace:

```ts
  deletePassword = '';
  deleting = signal(false);
  deleteError = signal('');
  private transloco = inject(TranslocoService);

  openDeleteAccount() {
    this.deletePassword = '';
    this.deleteError.set('');
    this.deleteAccountOpen.set(true);
  }
```

with:

```ts
  /** The typed confirmation: the password, or the email address for accounts without a password. */
  deleteConfirm = '';
  /** Assume a password until the server says otherwise, so the stricter check is the default. */
  hasPassword = signal(true);
  deleting = signal(false);
  deleteError = signal('');
  private transloco = inject(TranslocoService);

  async openDeleteAccount() {
    this.deleteConfirm = '';
    this.deleteError.set('');
    this.deleteAccountOpen.set(true);
    try {
      this.hasPassword.set(await this.auth.accountHasPassword());
    } catch (err) {
      console.error('Failed to check account type:', err);
    }
  }
```

Replace `confirmDeleteAccount`:

```ts
  async confirmDeleteAccount() {
    if (this.deleting() || !this.deletePassword) return;
    this.deleting.set(true);
    this.deleteError.set('');
    try {
      await this.auth.deleteAccount(this.deletePassword);
```

with:

```ts
  async confirmDeleteAccount() {
    if (this.deleting() || !this.deleteConfirm) return;
    this.deleting.set(true);
    this.deleteError.set('');
    try {
      await this.auth.deleteAccount(
        this.hasPassword() ? { password: this.deleteConfirm } : { confirmEmail: this.deleteConfirm },
      );
```

Leave the rest of that method unchanged.

- [ ] **Step 3: Settings dialog template**

In the same file, inside the `@if (deleteAccountOpen())` block, replace:

```html
            <p class="text-[13px] text-gray-500 leading-relaxed mb-4">{{ t('settings.deleteAccountBody') }}</p>
            <label class="block text-[12px] font-medium text-gray-700 mb-1.5">{{ t('settings.confirmPassword') }}</label>
            <input type="password"
                   [(ngModel)]="deletePassword"
                   autocomplete="current-password"
                   class="w-full px-3 py-2 rounded-lg shadow-gw-sm text-[13px] outline-none focus:border-gw-red focus:ring-1 focus:ring-red-100 transition-colors mb-1" />
```

with:

```html
            @if (hasPassword()) {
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
```

In the same block, replace:

```html
                      [disabled]="deleting() || !deletePassword"
```

with:

```html
                      [disabled]="deleting() || !deleteConfirm"
```

- [ ] **Step 4: Checkpoint**

Run: `cd frontend && npm run build`
Expected: build succeeds, and `grep -n "deletePassword" frontend/src/app/features/settings/settings.component.ts` prints nothing.

Manual check with a password account: Settings → Account → Delete account shows the password field; a wrong password shows the invalid-password message. (Do not confirm with the right password on an account you want to keep.)

The passwordless path cannot be exercised by hand locally, because Google sign-in is not configured in the local environment (`GOOGLE_CLIENT_ID` is unset). Its server behaviour is covered by the tests in Task 7. Check its dialog in production after deploy, with a Google account: the dialog asks for the email address instead of a password.

---

### Task 9: Location — helpers and weather service

**Files:**
- Create: `frontend/src/app/core/utils/location.ts`
- Create: `frontend/src/app/core/utils/location.spec.ts`
- Modify: `frontend/src/app/core/services/weather.service.ts`

Design: the saved location on the server (`UserSettings.location`) is the source of truth, with the browser's `localStorage` copy as a fallback. When neither exists, the app says so instead of using Copenhagen. Location is only requested from the device when the user taps "Use my location".

- [ ] **Step 1: Write the failing tests**

Create `frontend/src/app/core/utils/location.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { cityLabel, resolveStoredLocation } from './location';

describe('resolveStoredLocation', () => {
  const server = { lat: 56.15, lng: 10.2, city: 'Aarhus' };
  const cached = JSON.stringify({ lat: 55.4, lng: 10.39, city: 'Odense' });

  it('prefers the server location', () => {
    expect(resolveStoredLocation(server, cached)).toEqual(server);
  });

  it('falls back to the cached location', () => {
    expect(resolveStoredLocation(null, cached)).toEqual({ lat: 55.4, lng: 10.39, city: 'Odense' });
  });

  it('returns null when there is neither', () => {
    expect(resolveStoredLocation(null, null)).toBeNull();
  });

  it('ignores a corrupt or incomplete cache entry', () => {
    expect(resolveStoredLocation(null, 'not json')).toBeNull();
    expect(resolveStoredLocation(null, JSON.stringify({ lat: 55.4 }))).toBeNull();
    expect(resolveStoredLocation(null, JSON.stringify({ lat: 'a', lng: 'b' }))).toBeNull();
  });
});

describe('cityLabel', () => {
  it('joins the parts that exist', () => {
    expect(cityLabel({ name: 'Aarhus', region: 'Central Jutland', country: 'Denmark', lat: 0, lng: 0 }))
      .toBe('Aarhus, Central Jutland, Denmark');
    expect(cityLabel({ name: 'Aarhus', region: null, country: 'Denmark', lat: 0, lng: 0 })).toBe('Aarhus, Denmark');
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run (PowerShell): `cd frontend; npx ng test --watch=false`
Expected: FAIL, cannot resolve `./location`.

- [ ] **Step 3: Write the helpers**

Create `frontend/src/app/core/utils/location.ts`:

```ts
export interface StoredLocation {
  lat: number;
  lng: number;
  city?: string | null;
}

export interface CityResult {
  name: string;
  region: string | null;
  country: string | null;
  lat: number;
  lng: number;
}

function isValid(loc: unknown): loc is StoredLocation {
  const l = loc as StoredLocation | null;
  return !!l && typeof l.lat === 'number' && typeof l.lng === 'number'
    && Number.isFinite(l.lat) && Number.isFinite(l.lng);
}

/**
 * The location to use for weather: the one saved on the server, else the
 * browser's cached copy, else none. There is deliberately no default place.
 */
export function resolveStoredLocation(server: StoredLocation | null, cachedRaw: string | null): StoredLocation | null {
  if (isValid(server)) return server;
  if (!cachedRaw) return null;
  try {
    const cached = JSON.parse(cachedRaw);
    return isValid(cached) ? cached : null;
  } catch {
    return null;
  }
}

/** "Aarhus, Central Jutland, Denmark" */
export function cityLabel(c: CityResult): string {
  return [c.name, c.region, c.country].filter(Boolean).join(', ');
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run (PowerShell): `cd frontend; npx ng test --watch=false`
Expected: PASS, including the 5 new tests.

- [ ] **Step 5: Rewrite the location handling in WeatherService**

In `frontend/src/app/core/services/weather.service.ts`:

Replace the first import line and add the helper import:

```ts
import { Injectable, effect, inject, signal, untracked } from '@angular/core';
import { DailyForecast } from '../utils/weather-risk';
import { UserSettingsService } from './user-settings.service';
import { STORAGE_KEYS } from '../constants/storage-keys';
import { CityResult, StoredLocation, resolveStoredLocation } from '../utils/location';
```

Delete the local `interface StoredLocation { … }` block (it now comes from the helper).

Replace the class fields and the whole `getLocation` method (everything from `private userSettings = inject(UserSettingsService);` through the closing brace of `getLocation`) with:

```ts
  private userSettings = inject(UserSettingsService);
  weather = signal<WeatherData | null>(null);
  forecast = signal<DailyForecast[] | null>(null);
  loading = signal(false);
  forecastLoading = signal(false);
  /** True when no location is saved, so there is nothing to fetch weather for. */
  locationMissing = signal(false);

  constructor() {
    // The saved location can arrive from the server after the first fetch was
    // skipped for lack of one. Fetch as soon as it appears.
    effect(() => {
      const saved = this.userSettings.location();
      if (saved && untracked(() => this.locationMissing())) {
        untracked(() => { this.fetchWeather(); this.fetchForecast(); });
      }
    });
  }

  private currentLocation(): StoredLocation | null {
    return resolveStoredLocation(this.userSettings.location(), localStorage.getItem(LOCATION_KEY));
  }

  /** Save a location chosen by the user and refresh weather for it. */
  async setLocation(loc: { lat: number; lng: number; city: string }): Promise<void> {
    localStorage.setItem(LOCATION_KEY, JSON.stringify(loc));
    await this.userSettings.setLocation(loc);
    await Promise.all([this.fetchWeather(), this.fetchForecast()]);
  }

  /** Ask the device for its position and save it. Only called from a button the user taps. */
  async useDeviceLocation(): Promise<'ok' | 'denied' | 'unavailable'> {
    if (!navigator.geolocation) return 'unavailable';
    const pos = await new Promise<GeolocationPosition | null>(resolve =>
      navigator.geolocation.getCurrentPosition(resolve, () => resolve(null), { timeout: 8000 }));
    if (!pos) return 'denied';
    const lat = pos.coords.latitude;
    const lng = pos.coords.longitude;
    const city = await this.resolveCity(lat, lng);
    await this.setLocation({ lat, lng, city });
    return 'ok';
  }

  /** Look up towns by name with Open-Meteo's geocoding service. */
  async searchCities(query: string, language: string): Promise<CityResult[]> {
    const q = query.trim();
    if (q.length < 2) return [];
    const res = await fetch(
      `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}` +
      `&count=6&language=${encodeURIComponent(language)}&format=json`
    );
    const data = await res.json();
    return (data.results ?? []).map((r: any): CityResult => ({
      name: r.name,
      region: r.admin1 ?? null,
      country: r.country ?? null,
      lat: r.latitude,
      lng: r.longitude,
    }));
  }
```

Replace the start of `fetchWeather` — from `async fetchWeather(): Promise<void> {` through the closing brace of the "Mirror location to UserSettings" `if` block — with:

```ts
  async fetchWeather(): Promise<void> {
    const loc = this.currentLocation();
    if (!loc) {
      this.locationMissing.set(true);
      this.weather.set(null);
      return;
    }
    this.locationMissing.set(false);
    this.loading.set(true);
    try {
      const { lat, lng } = loc;

      let city = loc.city ?? undefined;
      if (!city) {
        city = await this.resolveCity(lat, lng);
        localStorage.setItem(LOCATION_KEY, JSON.stringify({ lat, lng, city }));
      }

      // Mirror a cache-only location to UserSettings so the backend can fetch
      // weather for the user without depending on the browser. Silent: this is
      // a background sync, not something the user just changed.
      const existing = this.userSettings.location();
      if (!existing || existing.lat !== lat || existing.lng !== lng || existing.city !== city) {
        this.userSettings.setLocation({ lat, lng, city }, true).catch(() => {/* non-fatal */});
      }
```

Leave the rest of `fetchWeather` (the Open-Meteo fetch, `this.weather.set({...})`, `catch` and `finally`) unchanged.

Replace the start of `fetchForecast`:

```ts
  async fetchForecast(): Promise<void> {
    this.forecastLoading.set(true);
    try {
      const { lat, lng } = await this.getLocation();
```

with:

```ts
  async fetchForecast(): Promise<void> {
    const loc = this.currentLocation();
    if (!loc) {
      this.locationMissing.set(true);
      this.forecast.set(null);
      return;
    }
    this.forecastLoading.set(true);
    try {
      const { lat, lng } = loc;
```

- [ ] **Step 6: Checkpoint**

Run: `cd frontend && npm run build`
Expected: build succeeds, and `grep -n "55.68\|getLocation" frontend/src/app/core/services/weather.service.ts` prints nothing.

---

### Task 10: Location — Home, Forecast and Settings

**Files:**
- Modify: `frontend/src/app/features/home/home.component.ts`
- Modify: `frontend/src/app/features/forecast/forecast.component.ts`
- Modify: `frontend/src/app/features/settings/settings.component.ts`

- [ ] **Step 1: Home shows a prompt instead of a made-up place**

In `frontend/src/app/features/home/home.component.ts`, add to the class:

```ts
  locating = signal(false);
  locationDenied = signal(false);

  async useMyLocation() {
    if (this.locating()) return;
    this.locating.set(true);
    this.locationDenied.set(false);
    try {
      const result = await this.weatherService.useDeviceLocation();
      if (result !== 'ok') this.locationDenied.set(true);
      else this.weatherFetchedAt.set(Date.now());
    } finally {
      this.locating.set(false);
    }
  }
```

In the template, find the weather card's opening tag:

```html
      <!-- Weather card — tap to open the forecast -->
      <a [routerLink]="weatherTarget()" class="block bg-white shadow-gw-sm rounded-2xl p-4 mb-2 hover:shadow-gw-md transition-shadow"
         [class.cursor-pointer]="weatherTarget() !== null">
```

and insert this directly before the comment line:

```html
      @if (weatherService.locationMissing()) {
        <div class="bg-white shadow-gw-sm rounded-2xl p-4 mb-4">
          <p class="font-h2 text-gw-text">📍 {{ t('home.locationMissingTitle') }}</p>
          <p class="font-body text-gw-muted mt-1">{{ t('home.locationMissingBody') }}</p>
          @if (locationDenied()) {
            <p class="text-[13px] text-gw-red-dark mt-2" role="alert">{{ t('settings.locationDenied') }}</p>
          }
          <div class="flex flex-wrap gap-2 mt-3">
            <button type="button" (click)="useMyLocation()" [disabled]="locating()"
                    class="min-h-11 px-4 rounded-xl bg-gw-green-dark text-white text-[14px] font-medium disabled:opacity-40">
              {{ locating() ? t('settings.locating') : t('settings.useMyLocation') }}
            </button>
            <a routerLink="/settings"
               class="min-h-11 px-4 rounded-xl border border-gray-400 text-gw-text text-[14px] font-medium flex items-center">
              {{ t('home.chooseCity') }}
            </a>
          </div>
        </div>
      } @else {
```

Then find the end of the weather card and the "updated" line that follows it:

```html
      </a>

      @if (weatherAgoLabel()) {
        <p class="text-center text-[11px] text-gw-subtle mb-4">{{ weatherAgoLabel() }}</p>
      } @else {
        <div class="mb-4"></div>
      }
```

and add a closing brace for the new `@else` directly after it:

```html
      </a>

      @if (weatherAgoLabel()) {
        <p class="text-center text-[11px] text-gw-subtle mb-4">{{ weatherAgoLabel() }}</p>
      } @else {
        <div class="mb-4"></div>
      }
      }
```

- [ ] **Step 2: Forecast names the place and handles a missing one**

In `frontend/src/app/features/forecast/forecast.component.ts`:

Change the router import and the component `imports`:

```ts
import { Router, RouterLink } from '@angular/router';
```

```ts
  imports: [PageContainerComponent, RouterLink, TranslocoDirective],
```

Add to the class:

```ts
  cityName = computed(() => this.settings.location()?.city ?? null);
```

In the template, replace the title block:

```html
      <div class="mb-6">
        <h1 class="text-[18px] font-medium text-gray-800">{{ t('forecast.title') }}</h1>
        <p class="text-[11px] text-gray-400 mt-0.5">{{ t('forecast.subtitle') }}</p>
      </div>
```

with:

```html
      <div class="mb-6">
        <h1 class="text-[18px] font-medium text-gray-800">{{ t('forecast.title') }}</h1>
        <p class="text-[11px] text-gray-400 mt-0.5">{{ t('forecast.subtitle') }}</p>
        @if (cityName(); as city) {
          <p class="text-[13px] text-gray-700 mt-2">
            📍 {{ t('forecast.locationFor', { city }) }}
            <a routerLink="/settings" class="ml-1 underline text-gw-green-dark">{{ t('forecast.changeLocation') }}</a>
          </p>
        }
      </div>
```

Replace the first branch of the content block:

```html
      @if (weather.forecastLoading() && cards().length === 0) {
```

with:

```html
      @if (weather.locationMissing()) {
        <div class="bg-white rounded-xl p-6 shadow-gw-sm text-center">
          <p class="text-[14px] text-gray-700">{{ t('forecast.locationMissing') }}</p>
          <a routerLink="/settings"
             class="inline-flex items-center min-h-11 mt-3 px-5 rounded-xl bg-gw-green-dark text-white text-[14px] font-medium">
            {{ t('settings.location') }}
          </a>
        </div>
      } @else if (weather.forecastLoading() && cards().length === 0) {
```

Replace `ngOnInit`:

```ts
  ngOnInit() {
    if (!this.weather.forecast()) this.weather.fetchForecast();
  }
```

with:

```ts
  ngOnInit() {
    // Always refetch: the location may have been changed in Settings since the last visit.
    this.weather.fetchForecast();
  }
```

- [ ] **Step 3: Settings gets a "Garden location" card**

In `frontend/src/app/features/settings/settings.component.ts`:

Add the imports:

```ts
import { WeatherService } from '../../core/services/weather.service';
import { CityResult, cityLabel } from '../../core/utils/location';
```

Add to the class:

```ts
  private weather = inject(WeatherService);

  // Garden location
  locating = signal(false);
  locationDenied = signal(false);
  cityQuery = '';
  citySearching = signal(false);
  citySearched = signal(false);
  cityResults = signal<CityResult[]>([]);
  cityLabel = cityLabel;

  async useMyLocation() {
    if (this.locating()) return;
    this.locating.set(true);
    this.locationDenied.set(false);
    try {
      const result = await this.weather.useDeviceLocation();
      if (result !== 'ok') this.locationDenied.set(true);
    } finally {
      this.locating.set(false);
    }
  }

  async searchCity() {
    if (this.citySearching() || this.cityQuery.trim().length < 2) return;
    this.citySearching.set(true);
    try {
      this.cityResults.set(await this.weather.searchCities(this.cityQuery, this.transloco.getActiveLang()));
      this.citySearched.set(true);
    } catch (err) {
      console.error('City search failed:', err);
      this.cityResults.set([]);
      this.toast.error('common.loadFailedBody');
    } finally {
      this.citySearching.set(false);
    }
  }

  async pickCity(c: CityResult) {
    await this.weather.setLocation({ lat: c.lat, lng: c.lng, city: c.name });
    this.cityQuery = '';
    this.cityResults.set([]);
    this.citySearched.set(false);
    this.locationDenied.set(false);
  }
```

(`toast` was added in Task 5; `transloco` already exists in this class.)

In the template, find the "Weather warnings" section:

```html
      @if (activeTab() === 'prefs') {
      <!-- Weather warnings -->
      <div class="mb-5">
```

and insert this new section directly after the `@if (activeTab() === 'prefs') {` line and before the `<!-- Weather warnings -->` comment:

```html
      <!-- Garden location -->
      <div class="mb-5">
        <div class="text-[11px] text-gray-400 mb-2 font-medium uppercase tracking-wide">{{ t('settings.location') }}</div>
        <div class="bg-white shadow-gw-sm rounded-xl p-4 flex flex-col gap-3">
          <div>
            <div class="text-[14px] font-medium text-gray-800">
              📍 {{ settings.location()?.city || t('settings.locationNotSet') }}
            </div>
            <div class="text-[12px] text-gray-600 mt-0.5">{{ t('settings.locationHint') }}</div>
          </div>

          <button type="button" (click)="useMyLocation()" [disabled]="locating()"
                  class="min-h-11 px-4 rounded-xl bg-gw-green-dark text-white text-[14px] font-medium disabled:opacity-40">
            {{ locating() ? t('settings.locating') : t('settings.useMyLocation') }}
          </button>
          @if (locationDenied()) {
            <p class="text-[13px] text-gw-red-dark" role="alert">{{ t('settings.locationDenied') }}</p>
          }

          <form class="flex gap-2" (ngSubmit)="searchCity()">
            <label for="city-search" class="sr-only">{{ t('settings.citySearchPlaceholder') }}</label>
            <input id="city-search" type="text" name="city" [(ngModel)]="cityQuery"
                   [placeholder]="t('settings.citySearchPlaceholder')"
                   autocomplete="off"
                   class="flex-1 min-h-11 px-3 rounded-lg border border-gray-400 text-[14px] outline-none focus:border-gw-green-dark focus:ring-2 focus:ring-gw-green-light" />
            <button type="submit" [disabled]="citySearching() || cityQuery.trim().length < 2"
                    class="min-h-11 px-4 rounded-lg border border-gray-400 text-[14px] font-medium text-gray-800 disabled:opacity-40">
              {{ t('settings.citySearch') }}
            </button>
          </form>

          @if (cityResults().length > 0) {
            <ul class="flex flex-col divide-y divide-gray-100 rounded-lg border border-gray-200">
              @for (c of cityResults(); track c.lat + ',' + c.lng) {
                <li>
                  <button type="button" (click)="pickCity(c)"
                          class="w-full min-h-11 px-3 py-2 text-left text-[14px] text-gray-800 hover:bg-gray-50">
                    {{ cityLabel(c) }}
                  </button>
                </li>
              }
            </ul>
          } @else if (citySearched() && !citySearching()) {
            <p class="text-[13px] text-gray-600">{{ t('settings.cityNoResults') }}</p>
          }
        </div>
      </div>
```

- [ ] **Step 4: Checkpoint**

Run: `cd frontend && npm run build`
Expected: build succeeds.

Manual check:
1. In the browser devtools, run `localStorage.removeItem('growwatch-location')`, and clear the saved location for your user if one exists, then block location access for `localhost:4200` and reload Home. The weather card is replaced by "Set your garden location". No city is shown.
2. Tap "Use my location" with access blocked: the "Location access was blocked" line appears.
3. Tap "Choose a town", search for "Aarhus" in Settings, pick the first result. The card shows "📍 Aarhus".
4. Go to Home: the weather card shows Aarhus. Open Forecast: it says "Forecast for Aarhus" with a "Change" link.
5. Reload the page: the location is still Aarhus (it was saved on the server).

---

### Task 11: Final verification

**Files:** none (verification only)

- [ ] **Step 1: Translation check**

Run: `cd frontend && node scripts/find-unused-i18n.mjs`
Expected: `Unused in code (0)`, `Only in en (0)`, `Only in da (0)`.

If a key from Task 1 is reported unused, the task that should use it was not completed; fix that task rather than deleting the key. `account.emailMismatch` is covered by the `account.` entry in `DYNAMIC_PREFIXES`.

- [ ] **Step 2: Backend**

Run: `cd backend && npm test && npm run build`
Expected: all test files pass, 56 tests; `tsc` exits with no errors.

- [ ] **Step 3: Frontend tests (PowerShell)**

Run: `cd frontend; npx ng test --watch=false`
Expected: 4 test files pass, 14 tests (4 existing plus 5 toast and 5 location).

- [ ] **Step 4: Frontend production build**

Run: `cd frontend && npm run build`
Expected: build succeeds. The pre-existing warnings (unused `IconComponent` in the calendar, bundle budget, `dayjs` not ESM) may remain; no new warnings or errors.

- [ ] **Step 5: Phone-size smoke test**

With both servers running, in the browser's device toolbar at 360×740, signed in:

1. Plants → "+ Add plant": the name and type fields are visible and a plant can be added.
2. Stop the backend. Try to add a plant: a red message appears and the sheet keeps the typed name. Pull to refresh on Plants: "Couldn't load your data" appears, not "No plants yet".
3. Start the backend. Tap "Try again": the list returns.
4. Settings → Garden location: search and pick a town; Home and Forecast show it.
5. Settings → Account → Delete account: the dialog asks for a password (password account). Cancel.
6. Switch the language to Danish in Settings and repeat steps 1 and 4: all new text is in Danish.

- [ ] **Step 6: Update the audit report**

In `docs/superpowers/specs/2026-11-26-ux-audit-report.md`, add a line under the "Critical findings" heading:

```markdown
> Findings 1–5 were addressed by the [pass 1 plan](../plans/2026-11-26-ux-pass-1-blockers.md). Findings 6–9 remain.
```
