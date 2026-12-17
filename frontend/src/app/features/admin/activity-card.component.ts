import { Component, computed, inject, signal } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import dayjs from 'dayjs';
import { AdminService, DayActivity } from '../../core/services/admin.service';

const DAYS = 30;

interface Series { key: 'active' | 'signups'; label: string; bar: string; max: number; summaryKey: string; summary: number }

/**
 * Admin: active users and sign-ups per day for the last 30 days, as two small
 * bar charts on a shared day axis (one scale each, never two scales on one chart).
 * Pointer or arrow keys pick a day; the line above the charts reads it out.
 * A visually hidden table carries the same numbers for screen readers.
 */
@Component({
  selector: 'app-activity-card',
  imports: [TranslocoDirective],
  template: `
    <section class="bg-white shadow-gw-sm rounded-2xl p-4 mb-4" *transloco="let t" data-testid="activity-card">
      <h2 class="text-body font-medium text-gw-text mb-1">
        {{ t('admin.activity.title') }}
        <span class="text-small text-gw-muted font-normal">· {{ t('admin.activity.period', { n: days }) }}</span>
      </h2>

      @if (failed()) {
        <p class="text-small text-gw-red-dark">{{ t('common.loadFailedBody') }}</p>
      } @else if (rows().length) {
        <p class="text-small text-gw-muted mb-3" aria-live="polite" data-testid="activity-readout">
          @if (picked(); as p) {
            <span class="text-gw-text font-medium">{{ label(p.day) }}</span>:
            {{ t('admin.activity.activeOn', { n: p.active }) }} · {{ t('admin.activity.signupsOn', { n: p.signups }) }}
          }
        </p>

        <div class="flex flex-col gap-3 outline-none rounded-lg focus-visible:ring-2 focus-visible:ring-gw-green-dark"
             tabindex="0" role="group" [attr.aria-label]="t('admin.activity.chartLabel')"
             (pointermove)="pointAt($event)" (pointerleave)="hover.set(null)" (keydown)="onKey($event)">
          @for (s of series(); track s.key) {
            <div>
              <div class="flex items-baseline justify-between text-small mb-1">
                <span class="flex items-center gap-1.5 text-gw-text">
                  <span class="inline-block w-2.5 h-2.5 rounded-sm" [style.background]="s.bar" aria-hidden="true"></span>
                  {{ t(s.label) }}
                </span>
                <span class="text-gw-muted tabular-nums">{{ t(s.summaryKey, { n: s.summary }) }}</span>
              </div>
              <div class="flex gap-1.5">
                <span class="w-6 shrink-0 text-right text-caption text-gw-muted tabular-nums" aria-hidden="true">{{ s.max }}</span>
                <div class="flex-1 h-16 flex items-end gap-0.5 border-b border-gw-border" data-chart-row>
                  @for (r of rows(); track r.day; let i = $index) {
                    <div class="flex-1 h-full flex items-end" [class.bg-gw-surface-muted]="pickedIndex() === i">
                      @if (r[s.key] > 0) {
                        <div class="w-full rounded-t" [style.background]="s.bar"
                             [style.height.%]="(r[s.key] / s.max) * 100" [style.min-height.rem]="0.125"></div>
                      }
                    </div>
                  }
                </div>
              </div>
            </div>
          }
          <div class="flex justify-between pl-7.5 text-caption text-gw-muted" aria-hidden="true">
            <span>{{ label(rows()[0].day) }}</span>
            <span>{{ t('admin.activity.today') }}</span>
          </div>
        </div>

        <table class="sr-only">
          <caption>{{ t('admin.activity.title') }}</caption>
          <thead><tr><th>{{ t('admin.activity.day') }}</th><th>{{ t('admin.activity.active') }}</th><th>{{ t('admin.activity.signups') }}</th></tr></thead>
          <tbody>
            @for (r of rows(); track r.day) {
              <tr><td>{{ label(r.day) }}</td><td>{{ r.active }}</td><td>{{ r.signups }}</td></tr>
            }
          </tbody>
        </table>
      }
    </section>
  `,
})
export class ActivityCardComponent {
  private admin = inject(AdminService);
  readonly days = DAYS;
  rows = signal<DayActivity[]>([]);
  failed = signal(false);
  /** Day under the pointer, or chosen with the arrow keys; null shows today. */
  hover = signal<number | null>(null);

  pickedIndex = computed(() => this.hover() ?? this.rows().length - 1);
  picked = computed(() => this.rows()[this.pickedIndex()] ?? null);

  series = computed<Series[]>(() => {
    const rows = this.rows();
    const max = (key: Series['key']) => Math.max(1, ...rows.map(r => r[key]));
    return [
      // Daily active counts can't be summed (the same person is active on many days), so show the busiest day.
      { key: 'active', label: 'admin.activity.active', bar: 'var(--color-gw-green)', max: max('active'),
        summaryKey: 'admin.activity.peak', summary: Math.max(0, ...rows.map(r => r.active)) },
      { key: 'signups', label: 'admin.activity.signups', bar: 'var(--color-gw-blue)', max: max('signups'),
        summaryKey: 'admin.activity.total', summary: rows.reduce((n, r) => n + r.signups, 0) },
    ];
  });

  constructor() {
    this.admin.dailyActivity(DAYS).subscribe({
      next: rows => this.rows.set(rows),
      error: err => { console.error('Failed to load daily activity:', err); this.failed.set(true); },
    });
  }

  label(day: string): string {
    return dayjs(day).format('D MMM');
  }

  pointAt(e: PointerEvent) {
    const row = (e.currentTarget as HTMLElement).querySelector('[data-chart-row]');
    if (!row || !this.rows().length) return;
    const box = row.getBoundingClientRect();
    const i = Math.floor(((e.clientX - box.left) / box.width) * this.rows().length);
    this.hover.set(Math.min(this.rows().length - 1, Math.max(0, i)));
  }

  onKey(e: KeyboardEvent) {
    const last = this.rows().length - 1;
    const step: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1 };
    if (e.key === 'Home') this.hover.set(0);
    else if (e.key === 'End') this.hover.set(last);
    else if (e.key in step) this.hover.set(Math.min(last, Math.max(0, this.pickedIndex() + step[e.key])));
    else return;
    e.preventDefault();
  }
}
