import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import dayjs from 'dayjs';
import { ReminderActionType, ReminderService } from '../../../core/services/reminder.service';
import { ToastService, reportFor } from '../../../core/services/toast.service';
import { pluralKey } from '../../../core/utils/plural';
import { PlantPageStore } from './plant-page.store';

const TITLE: Record<ReminderActionType, string> = {
  water: 'plantDetail.nextCare.waterTitle',
  fertilize: 'plantDetail.nextCare.fertilizeTitle',
  note: 'plantDetail.nextCare.noteTitle',
};
const HINT: Record<ReminderActionType, string> = {
  water: 'plantDetail.nextCare.waterHint',
  fertilize: 'plantDetail.nextCare.fertilizeHint',
  note: 'plantDetail.nextCare.noteHint',
};
const DO: Record<ReminderActionType, string> = {
  water: 'plantDetail.nextCare.waterDo',
  fertilize: 'plantDetail.nextCare.fertilizeDo',
  note: 'plantDetail.nextCare.noteDo',
};

/**
 * "Next care": the most overdue reminder of this planting that is due now,
 * with one main action (log it; a note opens the note sheet) and Snooze 1 day.
 * Hidden when nothing is due. After a log the store refreshes the reminders,
 * so the card goes away and Log care below shows "Watered · Undo".
 */
@Component({
  selector: 'app-next-care',
  imports: [TranslocoDirective],
  template: `
    @if (due(); as d) {
      <section class="mb-4 rounded-2xl bg-gw-green-light p-4 shadow-gw-sm" aria-labelledby="next-care-heading" *transloco="let t"
               data-testid="next-care">
        <div class="flex items-center justify-between gap-3">
          <p class="text-caption font-medium uppercase tracking-wide text-gw-green-dark">{{ t('plantDetail.nextCare.label') }}</p>
          <p class="text-caption font-semibold" [class.text-gw-red-dark]="d.overdueDays > 0" [class.text-gw-green-dark]="d.overdueDays === 0">
            {{ d.overdueDays > 0 ? t(pluralKey('plantDetail.nextCare.overdue', d.overdueDays), { n: d.overdueDays }) : t('plantDetail.nextCare.dueToday') }}
          </p>
        </div>
        <h2 id="next-care-heading" class="text-title font-semibold text-gw-green-dark mt-1">{{ t(title[d.type]) }}</h2>
        <p class="text-small text-gw-green-dark mt-1">{{ t(hint[d.type]) }}</p>
        <div class="mt-3 flex gap-2">
          <button type="button" (click)="act(d.type)" [disabled]="store.busy().has(d.type)" class="btn-primary flex-1">
            {{ t(doKey[d.type]) }}
          </button>
          <button type="button" (click)="snooze(d.id)" [disabled]="snoozing()" class="btn-secondary">
            {{ t('reminders.snooze') }}
          </button>
        </div>
      </section>
    }
  `,
})
export class NextCareComponent {
  readonly store = inject(PlantPageStore);
  private api = inject(ReminderService);
  private toast = inject(ToastService);
  /** Ticks every minute, so a reminder that comes due while the page is open shows up. */
  private now = signal(dayjs());

  readonly pluralKey = pluralKey;
  readonly title = TITLE;
  readonly hint = HINT;
  readonly doKey = DO;
  readonly snoozing = signal(false);

  /** The due reminder shown, most overdue first; null when none is due. */
  readonly due = computed(() => {
    const now = this.now();
    const due = this.store.reminders()
      .filter(r => ReminderService.isDue(r, now.toDate()))
      .sort((a, b) => dayjs(a.nextDueAt).diff(b.nextDueAt));
    const r = due[0];
    if (!r) return null;
    const overdueDays = Math.max(0, now.startOf('day').diff(dayjs(r.nextDueAt).startOf('day'), 'day'));
    return { id: r.id, type: r.actionType, overdueDays };
  });

  constructor() {
    const timer = setInterval(() => this.now.set(dayjs()), 60_000);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }

  act(type: ReminderActionType) {
    // A note needs text, so it opens the note sheet; water/fertilize log at once.
    if (type === 'note') this.store.noteRequested.set(true);
    else this.store.log(type);
  }

  snooze(id: string) {
    if (this.snoozing()) return;
    this.snoozing.set(true);
    this.api.snooze(id, 24).subscribe({
      next: updated => {
        this.snoozing.set(false);
        this.store.reminders.update(list => list.map(r => (r.id === id ? updated : r)));
      },
      error: err => {
        this.snoozing.set(false);
        console.error('Failed to snooze reminder:', err);
        this.toast.error('common.saveFailed', undefined, reportFor('snoozeReminder', err));
      },
    });
  }
}
