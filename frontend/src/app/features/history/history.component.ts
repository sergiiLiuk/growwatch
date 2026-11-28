import { Component, computed, ElementRef, inject, signal, viewChild } from '@angular/core';
import { ToastService } from '../../core/services/toast.service';
import { RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import dayjs from 'dayjs';
import { PlantService, Plant, PlantType, HarvestSummary, HarvestSummaryInput } from '../../core/services/plant.service';
import { PLANT_TYPE_STYLE } from '../../core/constants/plant-styles';
import { groupArchivedPlants, archiveDate } from '../../core/utils/history';
import { EmptyStateComponent } from '../../shared/components/atoms/empty-state.component';
import { IconComponent } from '../../shared/components/atoms/icon.component';
import { PullToRefreshDirective } from '../../shared/directives/pull-to-refresh.directive';
import { DialogComponent } from '../../shared/components/dialog/dialog.component';
import { LoadErrorComponent } from '../../shared/components/atoms/load-error.component';
import { LoadingComponent } from '../../shared/components/atoms/loading.component';
import { HarvestSummaryModalComponent } from '../plants/harvest-summary-modal.component';
import { pluralKey } from '../../core/utils/plural';

type Translate = (key: string, params?: Record<string, unknown>) => string;

@Component({
  selector: 'app-history',
  imports: [LoadingComponent, RouterLink, EmptyStateComponent, IconComponent, PullToRefreshDirective, TranslocoDirective, LoadErrorComponent, DialogComponent, HarvestSummaryModalComponent],
  template: `
    <div class="max-w-lg mx-auto px-4 pb-6" gwPullToRefresh (gwPullRefresh)="plantService.reload()" *transloco="let t">

      <div class="sticky top-0 z-30 -mx-4 px-4 pt-5 pb-3 mb-3 bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/70">
        <h1 #pageHeading tabindex="-1" class="text-[18px] font-medium text-gray-800 outline-none">{{ t('history.title') }}</h1>
        @if (!(plantService.plantsLoading() && groups().length === 0)) {
          <p class="text-[11px] text-gw-muted mt-0.5">{{ t(pluralKey('history.subtitle', total()), { n: total() }) }}</p>
        }
      </div>

      @if (plantService.plantsError() && groups().length === 0) {
        <app-load-error (retry)="plantService.reload()" />
      } @else if (plantService.plantsLoading() && groups().length === 0) {
        <app-loading />
      } @else if (!plantService.plantsLoading() && groups().length === 0) {
        <app-empty-state emoji="🗂️" [title]="t('history.emptyTitle')" [subtitle]="t('history.emptySubtitle')" />
      }

      @for (year of groups(); track year.year) {
        <section class="mb-6">
          <h2 class="flex items-baseline gap-2 mb-3">
            <span class="text-[16px] font-semibold text-gray-800">{{ year.year }}</span>
            <span class="text-[11px] text-gw-muted">{{ t(pluralKey('history.plantCount', year.count), { n: year.count }) }}</span>
          </h2>
          @for (month of year.months; track month.month) {
            <div class="text-[11px] text-gw-muted mb-2 font-medium uppercase tracking-wide">{{ monthLabel(year.year, month.month) }}</div>
            <div class="flex flex-col gap-2 mb-4">
              @for (plant of month.plants; track plant.id) {
                <div class="bg-white shadow-gw-sm rounded-xl p-3">
                  <div class="flex items-center gap-3">
                    <a [routerLink]="['/plants', plant.id]" class="flex items-center gap-3 flex-1 min-w-0">
                      <div class="w-10 h-10 rounded-full flex items-center justify-center shrink-0 text-lg" [class]="style(plant.type).bg">
                        {{ style(plant.type).emoji }}
                      </div>
                      <div class="flex-1 min-w-0">
                        <div class="text-[14px] font-medium text-gray-900 truncate">
                          {{ plant.name }}
                          @if (plant.code) { <span class="text-[11px] font-mono text-gw-muted ml-1">{{ plant.code }}</span> }
                        </div>
                        <div class="text-[11px] text-gw-muted mt-0.5">
                          {{ plantService.cropLabel(plant) }} · {{ t('history.planted') }} {{ fmt(plant.plantedDate) }} · {{ t('history.archived') }} {{ fmt(archivedOn(plant)) }}
                        </div>
                        @if (plant.harvestSummary; as h) {
                          @if (ratingLine(h, t); as line) {
                            <div class="text-[11px] text-gw-green-dark mt-0.5">{{ line }}</div>
                          }
                          @if (h.notes) {
                            <p class="text-[11px] text-gw-muted mt-0.5 line-clamp-2">{{ h.notes }}</p>
                          }
                        }
                      </div>
                    </a>
                    <button type="button" (click)="restore(plant)" [disabled]="busyId() === plant.id"
                            class="text-[12px] font-medium text-gw-green-dark border-[0.5px] border-gw-green-light px-3 min-h-9 rounded-md hover:bg-gw-green-light/40 transition-colors disabled:opacity-40 shrink-0">
                      {{ t('history.restore') }}
                    </button>
                    <button type="button" (click)="confirmDelete.set(plant)" [attr.aria-label]="t('plants.deletePermanently')"
                            class="w-11 h-11 -mr-1 flex items-center justify-center text-gw-muted hover:text-gw-red-dark rounded-lg hover:bg-gw-red-light transition-colors shrink-0">
                      <app-icon name="trash-simple" class="w-4 h-4" />
                    </button>
                  </div>
                  @if (!plant.harvestSummary) {
                    <button type="button" (click)="ratingPlant.set(plant)"
                            class="mt-1 ml-[52px] min-h-11 text-[13px] font-medium text-gw-green-dark underline underline-offset-2">
                      {{ t('history.rateHarvest') }}
                    </button>
                  }
                </div>
              }
            </div>
          }
        </section>
      }
    </div>

    <!-- Rate harvest (ratings for a planting archived without them) -->
    <app-harvest-summary-modal [plant]="ratingPlant()" mode="rate" [saving]="ratingSaving()" [returnFocus]="pageHeading()?.nativeElement ?? null"
                               (confirmed)="saveRating($event)" (cancelled)="closeRating()" />

    <ng-container *transloco="let t">
      <app-dialog [open]="!!confirmDelete()"
                  [title]="confirmDelete() ? t('plants.deleteTitle', { name: confirmDelete()!.name }) : ''"
                  [subtitle]="t('plants.deleteBody')"
                  (closed)="cancelDelete()">
        <div dialog-actions class="flex gap-3">
          <button type="button" (click)="cancelDelete()" [disabled]="!!busyId()" class="btn-secondary flex-1">{{ t('common.cancel') }}</button>
          <button type="button" (click)="confirmDeleteNow()" [disabled]="!!busyId()" class="btn-danger flex-1">
            {{ busyId() ? t('plants.deleting') : t('common.delete') }}
          </button>
        </div>
      </app-dialog>
    </ng-container>
  `,
})
export class HistoryComponent {
  readonly pluralKey = pluralKey;
  plantService = inject(PlantService);
  private transloco = inject(TranslocoService);
  private toast = inject(ToastService);

  groups = computed(() => groupArchivedPlants(this.plantService.archivedPlants()));
  total = computed(() => this.plantService.archivedPlants().length);

  busyId = signal<string | null>(null);
  confirmDelete = signal<Plant | null>(null);
  ratingPlant = signal<Plant | null>(null);
  ratingSaving = signal(false);
  /** Stable focus target: the Rate harvest link disappears once the planting is rated. */
  pageHeading = viewChild<ElementRef<HTMLElement>>('pageHeading');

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
    const v = Math.max(0, Math.min(5, n));
    return '★'.repeat(v) + '☆'.repeat(5 - v);
  }

  /** "Taste ★★★★☆ · Yield ★★★☆☆" with only the ratings that were given; '' when neither was. */
  ratingLine(h: HarvestSummary, t: Translate): string {
    const parts: string[] = [];
    if (h.taste) parts.push(`${t('history.taste')} ${this.stars(h.taste)}`);
    if (h.fertility) parts.push(`${t('history.yield')} ${this.stars(h.fertility)}`);
    if (h.recommendation) parts.push(t('history.growAgain', { answer: t('harvest.rec.' + h.recommendation) }));
    return parts.join(' · ');
  }

  restore(p: Plant) {
    this.busyId.set(p.id);
    this.plantService.setArchived(p.id, false).subscribe({
      next: () => { this.busyId.set(null); this.toast.success('history.restored', { name: p.name }); },
      error: err => { console.error('Failed to restore plant:', err); this.busyId.set(null); this.toast.error('common.saveFailed'); },
    });
  }

  saveRating(summary: HarvestSummaryInput | null) {
    const p = this.ratingPlant();
    if (!p || !summary || this.ratingSaving()) return;
    this.ratingSaving.set(true);
    this.plantService.setHarvestSummary(p.id, summary).subscribe({
      next: () => { this.ratingSaving.set(false); this.ratingPlant.set(null); },
      error: err => { console.error('Failed to save the harvest summary:', err); this.ratingSaving.set(false); this.toast.error('common.saveFailed'); },
    });
  }

  closeRating() {
    if (this.ratingSaving()) return;
    this.ratingPlant.set(null);
  }

  cancelDelete() {
    if (this.busyId()) return;
    this.confirmDelete.set(null);
  }

  confirmDeleteNow() {
    const p = this.confirmDelete();
    if (p) this.doDelete(p);
  }

  doDelete(p: Plant) {
    this.busyId.set(p.id);
    this.plantService.remove(p.id).subscribe({
      next: () => { this.busyId.set(null); this.confirmDelete.set(null); },
      error: err => { console.error('Failed to delete plant:', err); this.busyId.set(null); this.toast.error('common.deleteFailed'); },
    });
  }
}
