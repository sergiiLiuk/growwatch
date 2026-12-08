import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import dayjs from 'dayjs';
import { AdminService, ReminderHealth } from '../../core/services/admin.service';

export type ReminderStatus = 'ok' | 'late' | 'down' | 'off';

/**
 * How the reminder check is doing. The server checks every minute, so a check older than
 * 3 minutes is late and one older than 15 minutes (or none since the server started) has stopped.
 * Without push keys nothing can be sent at all, which outranks everything else.
 */
export function reminderStatus(h: Pick<ReminderHealth, 'pushConfigured' | 'lastPassAt'>, now: Date = new Date()): ReminderStatus {
  if (!h.pushConfigured) return 'off';
  if (!h.lastPassAt) return 'down';
  const minutes = (now.getTime() - new Date(h.lastPassAt).getTime()) / 60_000;
  if (minutes > 15) return 'down';
  if (minutes > 3) return 'late';
  return 'ok';
}

/** Admin: are reminders going out? Status of the server's check, today's numbers and the last 7 days. */
@Component({
  selector: 'app-reminders-card',
  imports: [TranslocoDirective],
  template: `
    <section class="bg-white shadow-gw-sm rounded-2xl p-4 mb-4" *transloco="let t" data-testid="reminders-card">
      <h2 class="text-body font-medium text-gw-text mb-3">{{ t('admin.reminders.title') }}</h2>

      @if (failed()) {
        <p class="text-small text-gw-red-dark">{{ t('common.loadFailedBody') }}</p>
      } @else if (health(); as h) {
        <!-- Status: one line that says whether reminders are going out, and why not -->
        <div class="flex items-start gap-3 rounded-xl p-3 mb-3"
             [class.bg-gw-green-light]="status() === 'ok'" [class.bg-gw-amber-light]="status() === 'late'"
             [class.bg-gw-red-light]="status() === 'down' || status() === 'off'" data-testid="reminders-status">
          <span class="mt-1.5 w-2.5 h-2.5 rounded-full shrink-0" aria-hidden="true"
                [class.bg-gw-green]="status() === 'ok'" [class.bg-gw-amber]="status() === 'late'"
                [class.bg-gw-red]="status() === 'down' || status() === 'off'"></span>
          <div class="min-w-0">
            <p class="text-small font-medium"
               [class.text-gw-green-dark]="status() === 'ok'" [class.text-gw-amber-dark]="status() === 'late'"
               [class.text-gw-red-dark]="status() === 'down' || status() === 'off'">{{ t('admin.reminders.status.' + status()) }}</p>
            <p class="text-caption text-gw-muted">
              @if (status() === 'off') { {{ t('admin.reminders.offHint') }} }
              @else if (h.lastPassAt) { {{ t('admin.reminders.lastCheck', { when: ago(h.lastPassAt, t) }) }} }
              @else { {{ t('admin.reminders.noCheckYet') }} }
            </p>
          </div>
        </div>

        <!-- Today, in three numbers -->
        <div class="grid grid-cols-3 gap-2 mb-2">
          @for (s of tiles(); track s.key) {
            <div class="rounded-xl bg-gw-surface-muted p-3 text-center">
              <p class="text-title font-semibold tabular-nums"
                 [class.text-gw-text]="s.key === 'notified' || s.value === 0"
                 [class.text-gw-amber-dark]="s.key === 'undelivered' && s.value > 0"
                 [class.text-gw-red-dark]="s.key === 'failed' && s.value > 0">{{ s.value }}</p>
              <p class="text-caption text-gw-muted">{{ t('admin.reminders.' + s.key) }}</p>
            </div>
          }
        </div>
        <p class="text-caption text-gw-muted mb-3">
          {{ t('admin.reminders.todayNote') }}
          @if (h.retrying > 0) { · <span class="text-gw-amber-dark">{{ t('admin.reminders.retrying', { n: h.retrying }) }}</span> }
        </p>

        <!-- Setup facts -->
        <ul class="text-small text-gw-text flex flex-col gap-1 mb-3">
          <li>{{ t('admin.reminders.devices', { devices: h.devices, users: h.usersWithPush }) }}</li>
          <li>
            @if (h.heartbeatConfigured) { {{ t('admin.reminders.heartbeatOn') }} }
            @else { <span class="text-gw-amber-dark">{{ t('admin.reminders.heartbeatOff') }}</span> }
          </li>
        </ul>

        <!-- Last 7 days -->
        @if (h.days.length === 0) {
          <p class="text-small text-gw-muted">{{ t('admin.reminders.noneYet') }}</p>
        } @else {
          <div class="overflow-x-auto">
            <table class="w-full text-small">
              <thead>
                <tr class="text-left text-gw-muted">
                  <th class="font-medium py-1.5 pr-2">{{ t('admin.reminders.day') }}</th>
                  <th class="font-medium py-1.5 px-2 text-right">{{ t('admin.reminders.notified') }}</th>
                  <th class="font-medium py-1.5 px-2 text-right">{{ t('admin.reminders.undelivered') }}</th>
                  <th class="font-medium py-1.5 pl-2 text-right">{{ t('admin.reminders.failed') }}</th>
                </tr>
              </thead>
              <tbody>
                @for (d of h.days; track d.day) {
                  <tr class="border-t border-gw-border">
                    <td class="py-1.5 pr-2 text-gw-text">{{ dayLabel(d.day) }}</td>
                    <td class="py-1.5 px-2 text-right tabular-nums">{{ d.notified }}</td>
                    <td class="py-1.5 px-2 text-right tabular-nums" [class.text-gw-amber-dark]="d.undelivered > 0">{{ d.undelivered }}</td>
                    <td class="py-1.5 pl-2 text-right tabular-nums" [class.text-gw-red-dark]="d.failed > 0">{{ d.failed }}</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }
      }
    </section>
  `,
})
export class RemindersCardComponent {
  private admin = inject(AdminService);
  private transloco = inject(TranslocoService);
  health = signal<ReminderHealth | null>(null);
  failed = signal(false);
  private now = signal(new Date());

  status = computed<ReminderStatus>(() => {
    const h = this.health();
    return h ? reminderStatus(h, this.now()) : 'ok';
  });

  /** Today's counters (UTC day, the same day the server counts in). */
  tiles = computed(() => {
    const h = this.health();
    const todayKey = new Date().toISOString().slice(0, 10);
    const d = h?.days.find(x => x.day === todayKey);
    return [
      { key: 'notified', value: d?.notified ?? 0 },
      { key: 'undelivered', value: d?.undelivered ?? 0 },
      { key: 'failed', value: d?.failed ?? 0 },
    ];
  });

  constructor() {
    this.load();
    // Keep the status honest while the page stays open: refresh every minute, like the server's check.
    const timer = setInterval(() => this.load(), 60_000);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }

  private load() {
    this.admin.reminderHealth().subscribe({
      next: h => { this.health.set(h); this.now.set(new Date()); this.failed.set(false); },
      error: err => { console.error('Failed to load reminder health:', err); this.failed.set(true); },
    });
  }

  ago(iso: string, t: (k: string, p?: Record<string, unknown>) => string): string {
    const minutes = Math.floor((this.now().getTime() - new Date(iso).getTime()) / 60_000);
    if (minutes < 1) return t('admin.reminders.justNow');
    if (minutes < 60) return t('admin.reminders.minutesAgo', { n: minutes });
    return t('admin.reminders.hoursAgo', { n: Math.floor(minutes / 60) });
  }

  dayLabel(day: string): string {
    this.transloco.getActiveLang();
    return dayjs(day).format('ddd D MMM');
  }
}
