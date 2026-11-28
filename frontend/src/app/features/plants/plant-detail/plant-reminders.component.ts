import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import dayjs from 'dayjs';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { PLANT_ACTION_META } from '../../../core/constants/plant-actions';
import { PushResult, PushService, pushResultMessage } from '../../../core/services/push.service';
import { PlantReminder, ReminderActionType, ReminderService } from '../../../core/services/reminder.service';
import { ToastService } from '../../../core/services/toast.service';
import { DEFAULT_REMINDER_TIME } from '../../../core/utils/planting';
import { PlantPageStore } from './plant-page.store';
import { pluralKey } from '../../../core/utils/plural';

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
const REMINDER_TYPES: ReminderActionType[] = ['water', 'fertilize', 'note'];
/** Interval of a reminder switched on for the first time. */
const DEFAULT_INTERVAL: Record<ReminderActionType, number> = { water: 3, fertilize: 14, note: 7 };

/**
 * Water / fertilize / note reminders. Always shown: reminders also appear on
 * Home and in the calendar, so they work without notifications. When push is
 * off, a status line says so and offers Turn on; switching a reminder on asks
 * for permission in the same tap.
 */
@Component({
  selector: 'app-plant-reminders',
  imports: [FormsModule, TranslocoDirective],
  template: `
    <section class="mb-4" aria-labelledby="reminders-heading" *transloco="let t">
      <h2 id="reminders-heading" class="text-[11px] text-gw-muted mb-2 font-medium uppercase tracking-wide">{{ t('reminders.title') }}</h2>

      @if (showPushStatus()) {
        <div class="mb-2 rounded-xl bg-gw-green-light/40 px-3 py-2 flex items-center gap-3">
          <p class="flex-1 text-[13px] leading-5 text-gw-green-dark"><span aria-hidden="true">🔔</span> {{ t('reminders.pushOff') }}</p>
          @if (push.isSupported()) {
            <button type="button" (click)="turnOnPush()" [disabled]="pushBusy()" class="btn-secondary px-3 shrink-0">
              {{ t('reminders.turnOn') }}
            </button>
          }
        </div>
      }
      <div aria-live="polite">
        @if (pushMessage(); as message) {
          <p class="mb-2 px-1 text-[12px] leading-5" [class.text-gw-red-dark]="!isUnsupported()" [class.text-gw-muted]="isUnsupported()">{{ t(message) }}</p>
        }
      </div>

      <div class="bg-white shadow-gw-sm rounded-xl divide-y divide-gray-100">
        @for (row of rows(); track row.type + ':' + revision()) {
          <div [id]="'reminder-row-' + row.type" tabindex="-1" class="p-3 flex flex-col gap-2 outline-none" [class.bg-gw-amber-light]="isDue(row.reminder)">
            <div class="flex items-center gap-3">
              <span class="text-lg leading-none" aria-hidden="true">{{ row.emoji }}</span>
              <div class="flex-1 min-w-0">
                <div class="text-[13px] font-medium text-gw-text">{{ t(row.labelKey) }}</div>
                <div class="text-[11px]"
                     [class.text-gw-red-dark]="isDue(row.reminder)"
                     [class.text-gw-muted]="!isDue(row.reminder)">
                  {{ dueLabel(row.reminder) }}
                </div>
              </div>
              <label class="relative inline-flex items-center cursor-pointer">
                <input type="checkbox" role="switch" class="sr-only peer" [attr.aria-label]="t('reminders.switchLabel', { label: t(row.labelKey) })"
                       [checked]="row.reminder?.enabled ?? false"
                       (change)="toggle(row.type)" />
                <div class="w-9 h-5 bg-gray-200 peer-checked:bg-gw-green peer-focus-visible:ring-2 peer-focus-visible:ring-gw-green peer-focus-visible:ring-offset-2 rounded-full transition-colors after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-transform peer-checked:after:translate-x-4"></div>
              </label>
            </div>
            @if (row.reminder?.enabled) {
              <div class="flex items-center flex-wrap gap-2 pl-8">
                <span class="text-[11px] text-gw-muted">{{ t('reminders.every') }}</span>
                <select [ngModel]="row.reminder!.intervalDays" (ngModelChange)="changeInterval(row.type, $event)"
                        [attr.aria-label]="t('reminders.every')"
                        class="text-[12px] shadow-gw-sm rounded-md px-2 py-1 outline-none focus:border-gw-green transition-colors">
                  @for (days of intervalOptions; track days) {
                    <option [ngValue]="days">{{ t(pluralKey('reminders.dayCount', days), { n: days }) }}</option>
                  }
                </select>
                <span class="text-[11px] text-gw-muted">{{ t('reminders.atTime') }}</span>
                <!-- Always has a value: an emptied field snaps back to the saved time. -->
                <input type="time" required
                       [value]="row.reminder!.notifyTime ?? defaultTime"
                       (change)="changeTime(row.type, $any($event.target))"
                       [attr.aria-label]="t('reminders.timeLabel', { label: t(row.labelKey) })"
                       class="text-[12px] shadow-gw-sm rounded-md px-2 py-1 outline-none focus:border-gw-green transition-colors" />
                @if (isDue(row.reminder)) {
                  <button type="button" (click)="markDone(row.type)"
                          class="ml-auto text-[12px] font-medium bg-gw-green-dark text-white px-3 min-h-9 rounded-md hover:bg-gw-green transition-colors">
                    {{ t('reminders.markDone') }}
                  </button>
                  <button type="button" (click)="snooze(row.reminder!.id, row.type)"
                          class="text-[12px] font-medium text-gw-text shadow-gw-sm px-3 min-h-9 rounded-md hover:bg-gray-50 transition-colors">
                    {{ t('reminders.snooze') }}
                  </button>
                }
              </div>
            }
          </div>
        }
      </div>
    </section>
  `,
})
export class PlantRemindersComponent {
  readonly pluralKey = pluralKey;
  readonly store = inject(PlantPageStore);
  readonly push = inject(PushService);
  private api = inject(ReminderService);
  private toast = inject(ToastService);
  private transloco = inject(TranslocoService);

  readonly defaultTime = DEFAULT_REMINDER_TIME;
  readonly intervalOptions = [1, 2, 3, 5, 7, 14, 30];
  readonly pushBusy = signal(false);
  /** Bumped after a failed save: rows are tracked by it, so they rebuild from state and drop the unsaved browser value. */
  readonly revision = signal(0);
  readonly isUnsupported = () => !this.push.isSupported();
  /** Message key from the last permission request. */
  private pushResultKey = signal<string | null>(null);

  /** Waits for the service worker to report, so the line does not flash on first paint. */
  readonly showPushStatus = computed(() => this.push.known() && !this.push.enabled());
  readonly pushMessage = computed(() => {
    if (this.push.enabled()) return null;
    return this.push.isSupported() ? this.pushResultKey() : 'reminders.pushUnsupported';
  });

  readonly rows = computed(() => REMINDER_TYPES.map(type => ({
    type,
    emoji: PLANT_ACTION_META[type].emoji,
    labelKey: PLANT_ACTION_META[type].labelKey,
    reminder: this.store.reminders().find(r => r.actionType === type) ?? null,
  })));

  constructor() {
    // Fetch the push key now, so a later tap can open the permission prompt straight away.
    if (this.push.isSupported() && !this.push.enabled()) void this.push.prepare();
  }

  isDue(r: PlantReminder | null): boolean {
    return r ? ReminderService.isDue(r) : false;
  }

  dueLabel(r: PlantReminder | null): string {
    if (!r || !r.enabled) return this.transloco.translate('reminders.off');
    const now = Date.now();
    if (r.snoozedUntil && r.snoozedUntil.getTime() > now) {
      const hrs = Math.max(1, Math.ceil((r.snoozedUntil.getTime() - now) / (60 * 60 * 1000)));
      return this.transloco.translate('reminders.snoozedFor', { hours: hrs });
    }
    if (r.nextDueAt.getTime() <= now) return this.transloco.translate('reminders.dueNow');
    // Calendar-day difference, so 23:00 tonight is "today" and 01:00 tomorrow is "tomorrow".
    const days = dayjs(r.nextDueAt).startOf('day').diff(dayjs().startOf('day'), 'day');
    if (days <= 0) return this.transloco.translate('reminders.dueToday');
    if (days === 1) return this.transloco.translate('reminders.dueTomorrow');
    return this.transloco.translate(pluralKey('reminders.dueInDays', days), { n: days });
  }

  toggle(type: ReminderActionType) {
    const existing = this.find(type);
    const enabled = !(existing?.enabled ?? false);
    // Ask for notification permission inside this tap: browsers may ignore a
    // request made after the save's network round trip.
    const permission = enabled && !this.pushBusy() && this.push.isSupported() && this.push.known() && !this.push.enabled()
      ? this.push.subscribe()
      : null;
    this.save(type, existing?.intervalDays ?? DEFAULT_INTERVAL[type], enabled, existing?.notifyTime ?? DEFAULT_REMINDER_TIME);
    if (permission) void this.showPushResult(permission);
  }

  changeInterval(type: ReminderActionType, days: number) {
    const existing = this.find(type);
    this.save(type, days, true, existing?.notifyTime ?? DEFAULT_REMINDER_TIME);
  }

  changeTime(type: ReminderActionType, input: HTMLInputElement) {
    const existing = this.find(type);
    if (!existing) return;
    const saved = existing.notifyTime ?? DEFAULT_REMINDER_TIME;
    if (!TIME_PATTERN.test(input.value)) {
      input.value = saved;
      return;
    }
    if (input.value === saved) return;
    this.save(type, existing.intervalDays, true, input.value);
  }

  markDone(type: ReminderActionType) {
    // The button is about to disappear; park focus on the row (a note sheet returns here on close).
    this.focusRow(type);
    // A note needs text, so "Mark done" opens the note sheet.
    if (type === 'note') this.store.noteRequested.set(true);
    else this.store.log(type);
  }

  snooze(id: string, type?: ReminderActionType) {
    if (type) this.focusRow(type);
    this.api.snooze(id, 24).subscribe({
      next: updated => this.store.reminders.update(list => list.map(r => (r.id === id ? updated : r))),
      error: err => { console.error('Failed to snooze reminder:', err); this.toast.error('common.saveFailed'); this.revision.update(n => n + 1); },
    });
  }

  turnOnPush() {
    if (this.pushBusy()) return;
    void this.showPushResult(this.push.subscribe());
  }

  private async showPushResult(request: Promise<PushResult>) {
    this.pushBusy.set(true);
    try {
      this.pushResultKey.set(pushResultMessage(await request));
    } finally {
      this.pushBusy.set(false);
    }
  }

  private focusRow(type: ReminderActionType) {
    document.getElementById('reminder-row-' + type)?.focus();
  }

  private find(type: ReminderActionType): PlantReminder | undefined {
    return this.store.reminders().find(r => r.actionType === type);
  }

  private save(type: ReminderActionType, intervalDays: number, enabled: boolean, notifyTime: string) {
    const plantId = this.store.plantId();
    if (!plantId) return;
    this.api.set(plantId, type, intervalDays, enabled, notifyTime).subscribe({
      next: updated => this.store.reminders.update(list => [...list.filter(r => r.actionType !== type), updated]),
      error: err => {
        console.error('reminder save failed:', err);
        this.toast.error('common.saveFailed');
        // Rebuild the rows from state (the browser would otherwise keep the unsaved checkbox, interval or time), then pull fresh state.
        this.revision.update(n => n + 1);
        this.store.refreshReminders();
      },
    });
  }
}
