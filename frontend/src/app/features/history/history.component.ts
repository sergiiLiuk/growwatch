import { Component, computed, inject, signal } from '@angular/core';
import { ToastService } from '../../core/services/toast.service';
import { RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import dayjs from 'dayjs';
import { PlantService, Plant, PlantType } from '../../core/services/plant.service';
import { PLANT_TYPE_STYLE } from '../../core/constants/plant-styles';
import { groupArchivedPlants, archiveDate } from '../../core/utils/history';
import { EmptyStateComponent } from '../../shared/components/atoms/empty-state.component';
import { IconComponent } from '../../shared/components/atoms/icon.component';
import { PullToRefreshDirective } from '../../shared/directives/pull-to-refresh.directive';
import { LoadErrorComponent } from '../../shared/components/atoms/load-error.component';

@Component({
  selector: 'app-history',
  imports: [RouterLink, EmptyStateComponent, IconComponent, PullToRefreshDirective, TranslocoDirective, LoadErrorComponent],
  template: `
    <div class="max-w-lg mx-auto px-4 pb-6" gwPullToRefresh (gwPullRefresh)="plantService.reload()" *transloco="let t">

      <div class="sticky top-0 z-30 -mx-4 px-4 pt-5 pb-3 mb-3 bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/70">
        <h1 class="text-[18px] font-medium text-gray-800">{{ t('history.title') }}</h1>
        <p class="text-[11px] text-gray-400 mt-0.5">{{ t('history.subtitle', { n: total() }) }}</p>
      </div>

      @if (plantService.plantsError() && groups().length === 0) {
        <app-load-error (retry)="plantService.reload()" />
      } @else if (!plantService.plantsLoading() && groups().length === 0) {
        <app-empty-state emoji="🗂️" [title]="t('history.emptyTitle')" [subtitle]="t('history.emptySubtitle')" />
      }

      @for (year of groups(); track year.year) {
        <section class="mb-6">
          <h2 class="flex items-baseline gap-2 mb-3">
            <span class="text-[16px] font-semibold text-gray-800">{{ year.year }}</span>
            <span class="text-[11px] text-gray-400">{{ t('history.plantCount', { n: year.count }) }}</span>
          </h2>
          @for (month of year.months; track month.month) {
            <div class="text-[11px] text-gray-400 mb-2 font-medium uppercase tracking-wide">{{ monthLabel(year.year, month.month) }}</div>
            <div class="flex flex-col gap-2 mb-4">
              @for (plant of month.plants; track plant.id) {
                <div class="bg-white shadow-gw-sm rounded-xl p-3 flex items-center gap-3">
                  <a [routerLink]="['/plants', plant.id]" class="flex items-center gap-3 flex-1 min-w-0">
                    <div class="w-10 h-10 rounded-full flex items-center justify-center shrink-0 text-lg" [class]="style(plant.type).bg">
                      {{ style(plant.type).emoji }}
                    </div>
                    <div class="flex-1 min-w-0">
                      <div class="text-[14px] font-medium text-gray-900 truncate">
                        {{ plant.name }}
                        @if (plant.code) { <span class="text-[11px] font-mono text-gray-400 ml-1">{{ plant.code }}</span> }
                      </div>
                      <div class="text-[11px] text-gray-400 mt-0.5">
                        {{ plantService.getTypeLabel(plant.type) }} · {{ t('history.planted') }} {{ fmt(plant.plantedDate) }} · {{ t('history.archived') }} {{ fmt(archivedOn(plant)) }}
                      </div>
                      @if (plant.harvestSummary; as h) {
                        <div class="text-[11px] text-gw-green-dark mt-0.5">
                          {{ t('history.taste') }} {{ stars(h.taste) }} · {{ t('history.yield') }} {{ stars(h.fertility) }}
                        </div>
                      }
                    </div>
                  </a>
                  <button (click)="restore(plant)" [disabled]="busyId() === plant.id"
                          class="text-[12px] font-medium text-gw-green-dark border-[0.5px] border-gw-green-light px-3 py-1.5 rounded-md hover:bg-gw-green-light/40 transition-colors disabled:opacity-40 shrink-0">
                    {{ t('history.restore') }}
                  </button>
                  <button (click)="confirmDelete.set(plant)" [attr.aria-label]="t('history.delete')"
                          class="w-8 h-8 flex items-center justify-center text-gray-300 hover:text-gw-red rounded-lg hover:bg-gw-red-light transition-colors shrink-0">
                    <app-icon name="trash-simple" class="w-[14px] h-[14px]" />
                  </button>
                </div>
              }
            </div>
          }
        </section>
      }
    </div>

    @if (confirmDelete(); as p) {
      <div class="fixed inset-0 z-[60] bg-black/40 flex items-center justify-center px-4" (click)="cancelDelete()" *transloco="let t">
        <div class="w-full max-w-sm bg-white rounded-xl shadow-gw-sm p-6 text-center" (click)="$event.stopPropagation()">
          <div class="w-14 h-14 bg-gw-red-light rounded-full flex items-center justify-center mx-auto mb-4">
            <app-icon name="trash-simple" class="w-[22px] h-[22px] text-gw-red" />
          </div>
          <h2 class="text-[16px] font-medium text-gray-900 mb-2">{{ t('history.deleteTitle', { name: p.name }) }}</h2>
          <p class="text-[13px] text-gray-500 mb-6 leading-relaxed">{{ t('history.deleteBody') }}</p>
          <div class="flex gap-3">
            <button (click)="cancelDelete()"
                    class="flex-1 py-3 text-[13px] text-gray-700 bg-white shadow-gw-sm rounded-xl hover:bg-gray-50 transition-colors">
              {{ t('common.cancel') }}
            </button>
            <button (click)="doDelete(p)" [disabled]="busyId() === p.id"
                    class="flex-1 py-3 text-[13px] text-white bg-gw-red rounded-xl hover:bg-gw-red-dark disabled:opacity-40 transition-colors font-medium">
              {{ t('history.deleteConfirm') }}
            </button>
          </div>
        </div>
      </div>
    }
  `,
})
export class HistoryComponent {
  plantService = inject(PlantService);
  private transloco = inject(TranslocoService);
  private toast = inject(ToastService);

  groups = computed(() => groupArchivedPlants(this.plantService.archivedPlants()));
  total = computed(() => this.plantService.archivedPlants().length);

  busyId = signal<string | null>(null);
  confirmDelete = signal<Plant | null>(null);

  style(type: PlantType) {
    return PLANT_TYPE_STYLE[type] ?? { emoji: '🌿', bg: 'bg-green-50' };
  }

  archivedOn(p: Plant): Date {
    return archiveDate(p);
  }

  fmt(d: Date): string {
    return dayjs(d).format('D MMM YYYY');
  }

  monthLabel(year: number, month: number): string {
    return new Intl.DateTimeFormat(this.transloco.getActiveLang(), { month: 'long' })
      .format(new Date(year, month, 1));
  }

  stars(n: number): string {
    return '★'.repeat(n) + '☆'.repeat(Math.max(0, 5 - n));
  }

  restore(p: Plant) {
    this.busyId.set(p.id);
    this.plantService.setArchived(p.id, false).subscribe({
      next: () => this.busyId.set(null),
      error: err => { console.error('Failed to restore plant:', err); this.busyId.set(null); this.toast.error('common.saveFailed'); },
    });
  }

  cancelDelete() {
    if (this.busyId()) return;
    this.confirmDelete.set(null);
  }

  doDelete(p: Plant) {
    this.busyId.set(p.id);
    this.plantService.remove(p.id).subscribe({
      next: () => { this.busyId.set(null); this.confirmDelete.set(null); },
      error: err => { console.error('Failed to delete plant:', err); this.busyId.set(null); this.toast.error('common.deleteFailed'); },
    });
  }
}
