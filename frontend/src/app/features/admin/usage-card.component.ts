import { Component, computed, inject, signal } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { AdminService, UsageReport } from '../../core/services/admin.service';

/**
 * Admin: which pages and features people use (first-party usage counts), for
 * the last 7 or 30 days. Share = users who did it / users active in the period.
 */
@Component({
  selector: 'app-usage-card',
  imports: [TranslocoDirective],
  template: `
    <section class="bg-white shadow-gw-sm rounded-2xl p-4 mb-4" *transloco="let t" data-testid="usage-card">
      <div class="flex flex-wrap items-center justify-between gap-2 mb-3">
        <h2 class="text-body font-medium text-gw-text">
          {{ t('admin.usage.title') }}
          @if (report(); as r) { <span class="text-small text-gw-muted font-normal">· {{ t('admin.usage.active', { n: r.activeUsers }) }}</span> }
        </h2>
        <div class="flex gap-1" role="group" [attr.aria-label]="t('admin.usage.title')">
          @for (d of spans; track d) {
            <button type="button" class="min-h-11 px-3 rounded-xl text-small" [attr.aria-pressed]="days() === d"
                    [class.bg-gw-green-light]="days() === d" (click)="load(d)">{{ t('admin.usage.days', { n: d }) }}</button>
          }
        </div>
      </div>
      @if (failed()) {
        <p class="text-small text-gw-red-dark">{{ t('common.loadFailedBody') }}</p>
      } @else if (report(); as r) {
        @if (r.items.length === 0) {
          <p class="text-small text-gw-muted">{{ t('admin.usage.empty') }}</p>
        } @else {
          <div class="overflow-x-auto">
            <table class="w-full text-small">
              <thead>
                <tr class="text-left text-gw-muted">
                  <th class="font-medium py-1.5 pr-2">{{ t('admin.usage.what') }}</th>
                  <th class="font-medium py-1.5 px-2 text-right">{{ t('admin.usage.users') }}</th>
                  <th class="font-medium py-1.5 px-2 text-right">{{ t('admin.usage.share') }}</th>
                  <th class="font-medium py-1.5 pl-2 text-right">{{ t('admin.usage.times') }}</th>
                </tr>
              </thead>
              <tbody>
                @for (row of rows(); track row.name) {
                  <tr class="border-t border-gw-border">
                    <td class="py-1.5 pr-2 text-gw-text">{{ t('admin.usage.event.' + row.key) }}</td>
                    <td class="py-1.5 px-2 text-right tabular-nums">{{ row.users }}</td>
                    <td class="py-1.5 px-2 text-right tabular-nums">{{ row.share }}</td>
                    <td class="py-1.5 pl-2 text-right tabular-nums text-gw-muted">{{ row.count }}</td>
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
export class UsageCardComponent {
  private admin = inject(AdminService);
  readonly spans = [7, 30];
  days = signal(7);
  report = signal<UsageReport | null>(null);
  failed = signal(false);

  rows = computed(() => {
    const r = this.report();
    if (!r) return [];
    return r.items.map(i => ({
      ...i,
      key: i.name.replace('.', '_'),
      share: r.activeUsers > 0 ? `${Math.round((i.users / r.activeUsers) * 100)}%` : '—',
    }));
  });

  constructor() {
    this.load(7);
  }

  load(days: number) {
    this.days.set(days);
    this.failed.set(false);
    this.admin.usage(days).subscribe({
      next: r => this.report.set(r),
      error: err => { console.error('Failed to load usage:', err); this.failed.set(true); },
    });
  }
}
