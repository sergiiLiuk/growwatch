import { Component, inject, signal } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { AdminService, PlantIssueStat } from '../../core/services/admin.service';

/** Admin: which plant problems are logged most, and how many were resolved; shows what advice to write first. */
@Component({
  selector: 'app-problems-card',
  imports: [TranslocoDirective],
  template: `
    <section class="bg-white shadow-gw-sm rounded-2xl p-4 mb-4" *transloco="let t" data-testid="problems-card">
      <h2 class="text-body font-medium text-gw-text mb-3">{{ t('problems.adminTitle') }}</h2>
      @if (failed()) {
        <p class="text-small text-gw-red-dark">{{ t('common.loadFailedBody') }}</p>
      } @else if (stats(); as list) {
        @if (list.length === 0) {
          <p class="text-small text-gw-muted">{{ t('problems.adminEmpty') }}</p>
        } @else {
          <div class="overflow-x-auto">
            <table class="w-full text-small">
              <thead>
                <tr class="text-left text-gw-muted">
                  <th class="font-medium py-1.5 pr-2">{{ t('problems.adminWhat') }}</th>
                  <th class="font-medium py-1.5 px-2 text-right">{{ t('problems.adminLogged') }}</th>
                  <th class="font-medium py-1.5 pl-2 text-right">{{ t('problems.adminResolved') }}</th>
                </tr>
              </thead>
              <tbody>
                @for (s of list; track s.key) {
                  <tr class="border-t border-gw-border">
                    <td class="py-1.5 pr-2 text-gw-text">{{ s.key === 'other' ? t('problems.somethingElse') : t('problems.item.' + s.key + '.name') }}</td>
                    <td class="py-1.5 px-2 text-right tabular-nums">{{ s.count }}</td>
                    <td class="py-1.5 pl-2 text-right tabular-nums text-gw-muted">{{ s.resolved }}</td>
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
export class ProblemsCardComponent {
  private admin = inject(AdminService);
  stats = signal<PlantIssueStat[] | null>(null);
  failed = signal(false);

  constructor() {
    this.admin.plantIssueStats().subscribe({
      next: s => this.stats.set(s),
      error: err => { console.error('Failed to load plant problem stats:', err); this.failed.set(true); },
    });
  }
}
