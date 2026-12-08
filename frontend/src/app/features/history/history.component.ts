import { Component, computed, ElementRef, inject, signal, viewChild } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { PlaceService } from '../../core/services/place.service';
import { ToastService } from '../../core/services/toast.service';
import { RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import dayjs from 'dayjs';
import { PlantService, Plant, PlantType, HarvestSummary, HarvestSummaryInput } from '../../core/services/plant.service';
import { PLANT_TYPE_STYLE } from '../../core/constants/plant-styles';
import { anyInBed, groupArchivedByBed, groupArchivedPlants, archiveDate } from '../../core/utils/history';
import { EmptyStateComponent } from '../../shared/components/atoms/empty-state.component';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { IconButtonComponent } from '../../shared/components/icon-button/icon-button.component';
import { PullToRefreshDirective } from '../../shared/directives/pull-to-refresh.directive';
import { DialogComponent } from '../../shared/components/dialog/dialog.component';
import { LoadErrorComponent } from '../../shared/components/atoms/load-error.component';
import { LoadingComponent } from '../../shared/components/atoms/loading.component';
import { HarvestSummaryModalComponent } from '../plants/harvest-summary-modal.component';
import { pluralKey } from '../../core/utils/plural';
import { formatTotals } from '../../core/utils/harvest';
import { PlantIssueService } from '../../core/services/plant-issue.service';
import { problemsLine } from '../../core/utils/issues';

type Translate = (key: string, params?: Record<string, unknown>) => string;

@Component({
  selector: 'app-history',
  imports: [NgTemplateOutlet, LoadingComponent, RouterLink, EmptyStateComponent, PageHeaderComponent, IconButtonComponent, PullToRefreshDirective, TranslocoDirective, LoadErrorComponent, DialogComponent, HarvestSummaryModalComponent],
  template: `
    <div class="gw-page !pt-0" gwPullToRefresh (gwPullRefresh)="plantService.reload()" *transloco="let t">

      <div class="sticky top-0 z-30 -mx-4 px-4 pt-5 pb-3 mb-3 bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/70">
        <app-page-header [title]="t('history.title')"
                         [subtitle]="plantService.plantsLoading() && groups().length === 0 ? null : t(pluralKey('history.subtitle', total()), { n: total() })" />
      </div>

      @if (plantService.plantsError() && groups().length === 0) {
        <app-load-error (retry)="plantService.reload()" [report]="plantService.plantsErrorReport()" />
      } @else if (plantService.plantsLoading() && groups().length === 0) {
        <app-loading />
      } @else if (!plantService.plantsLoading() && groups().length === 0) {
        <app-empty-state emoji="🗂️" [title]="t('history.emptyTitle')" [subtitle]="t('history.emptySubtitle')" />
      }

      <ng-template #plantCard let-plant>
        <div class="bg-white shadow-gw-sm rounded-2xl p-3">
          <div class="flex items-center gap-3">
            <a [routerLink]="['/plants', plant.id]" class="flex items-center gap-3 flex-1 min-w-0">
              <div class="w-10 h-10 rounded-full flex items-center justify-center shrink-0 text-title" [class]="style(plant.type).bg">
                {{ style(plant.type).emoji }}
              </div>
              <div class="flex-1 min-w-0">
                <div class="text-body font-medium text-gw-text line-clamp-2 break-words">
                  {{ plant.name }}
                  @if (plant.code) { <span class="text-caption font-mono text-gw-muted ml-1">{{ plant.code }}</span> }
                </div>
                <div class="text-caption text-gw-muted mt-0.5">
                  {{ plantService.cropLabel(plant) }} · {{ t('history.planted') }} {{ fmt(plant.plantedDate) }} · {{ t('history.archived') }} {{ fmt(archivedOn(plant)) }}
                </div>
                @if (totals(plant); as amount) {
                  <div class="text-caption text-gw-text mt-0.5">{{ t('harvestAmount.soFar', { amount }) }}</div>
                }
                @if (problems(plant.id); as line) {
                  <div class="text-caption text-gw-text mt-0.5" data-testid="history-problems"><span aria-hidden="true">🩺</span> {{ t('problems.summary') }}: {{ line }}</div>
                }
                @if (plant.harvestSummary; as h) {
                  @if (ratingLine(h, t); as line) {
                    <div class="text-caption text-gw-green-dark mt-0.5">{{ line }}</div>
                  }
                  @if (h.notes) {
                    <p class="text-caption text-gw-muted mt-0.5 line-clamp-2">{{ h.notes }}</p>
                  }
                }
              </div>
            </a>
            <app-icon-button icon="refresh" label="history.restorePlant" [labelParams]="{ name: plant.name }"
                             class="shrink-0" [disabled]="busyId() === plant.id" (click)="restore(plant)" />
            <app-icon-button icon="trash-simple" variant="danger" label="plants.deletePermanently"
                             class="-mr-1 shrink-0" (click)="confirmDelete.set(plant)" />
          </div>
          @if (!plant.harvestSummary) {
            <button type="button" (click)="ratingPlant.set(plant)"
                    class="mt-1 ml-[52px] min-h-11 text-small font-medium text-gw-green-dark underline underline-offset-2">
              {{ t('history.rateHarvest') }}
            </button>
          }
        </div>
      </ng-template>

      @if (showBedSwitch()) {
        <!-- How to group finished plantings: by the month they ended, or by the bed they grew in -->
        <div class="flex p-1 mb-4 rounded-full bg-gw-surface-muted" role="radiogroup" [attr.aria-label]="t('history.groupBy')" data-testid="history-group">
          @for (m of groupModes; track m) {
            <button type="button" role="radio" [attr.aria-checked]="byBed() === (m === 'bed')" (click)="setGrouping(m)" [attr.data-testid]="'history-by-' + m"
                    class="flex-1 min-h-11 rounded-full text-small font-medium transition-colors"
                    [class.bg-white]="byBed() === (m === 'bed')" [class.shadow-gw-sm]="byBed() === (m === 'bed')" [class.text-gw-green-dark]="byBed() === (m === 'bed')"
                    [class.text-gw-muted]="byBed() !== (m === 'bed')">{{ t(m === 'bed' ? 'history.byBed' : 'history.byMonth') }}</button>
          }
        </div>
      }

      @if (byBed()) {
        @for (year of bedGroups(); track year.year) {
          <section class="mb-6" data-testid="history-by-bed">
            <h2 class="flex items-baseline gap-2 mb-3">
              <span class="text-lead font-semibold text-gw-text">{{ year.year }}</span>
              <span class="text-caption text-gw-muted">{{ t(pluralKey('history.plantCount', year.count), { n: year.count }) }}</span>
            </h2>
            @for (bed of year.beds; track bed.key) {
              <div class="text-caption text-gw-muted mb-2 font-medium uppercase tracking-wide">{{ bed.label ?? t('history.noBed') }}</div>
              <div class="flex flex-col gap-2 mb-4">
                @for (plant of bed.plants; track plant.id) {
                  <ng-container *ngTemplateOutlet="plantCard; context: { $implicit: plant }" />
                }
              </div>
            }
          </section>
        }
      } @else {
      @for (year of groups(); track year.year) {
        <section class="mb-6">
          <h2 class="flex items-baseline gap-2 mb-3">
            <span class="text-lead font-semibold text-gw-text">{{ year.year }}</span>
            <span class="text-caption text-gw-muted">{{ t(pluralKey('history.plantCount', year.count), { n: year.count }) }}</span>
          </h2>
          @for (month of year.months; track month.month) {
            <div class="text-caption text-gw-muted mb-2 font-medium uppercase tracking-wide">{{ monthLabel(year.year, month.month) }}</div>
            <div class="flex flex-col gap-2 mb-4">
              @for (plant of month.plants; track plant.id) {
                <ng-container *ngTemplateOutlet="plantCard; context: { $implicit: plant }" />
              }
            </div>
          }
        </section>
      }
      }
    </div>

    <!-- Rate harvest (ratings for a planting archived without them) -->
    <app-harvest-summary-modal [plant]="ratingPlant()" mode="rate" [saving]="ratingSaving()" [returnFocus]="headingEl()"
                               (confirmed)="saveRating($event)" (cancelled)="closeRating()" />

    <ng-container *transloco="let t">
      <app-dialog [open]="!!confirmDelete()"
                  [title]="confirmDelete() ? t('plants.deleteTitle', { name: confirmDelete()!.name }) : ''"
                  [subtitle]="t('plants.deleteBody')"
                  (closed)="cancelDelete()">
        <div dialog-actions class="gw-actions">
          <button type="button" (click)="confirmDeleteNow()" [disabled]="!!busyId()" class="btn-danger">
            {{ busyId() ? t('plants.deleting') : t('common.delete') }}
          </button>
          <button type="button" (click)="cancelDelete()" [disabled]="!!busyId()" class="btn-secondary">{{ t('common.cancel') }}</button>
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
  private issues = inject(PlantIssueService);

  constructor() { void this.issues.load(); this.places.load(); }

  /** "Powdery mildew (resolved), Aphids (open)" for a finished planting, or ''. */
  problems(plantId: string): string {
    return problemsLine(this.issues.forPlant(plantId), (k, params) => this.transloco.translate(k, params));
  }

  /** "42 pcs · 3.4 kg" harvested from this planting, or ''. */
  totals(p: Plant): string {
    return formatTotals(p.harvestTotals, (k, params) => this.transloco.translate(k, params), this.transloco.getActiveLang());
  }

  groups = computed(() => groupArchivedPlants(this.plantService.archivedPlants()));
  private places = inject(PlaceService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  readonly groupModes = ['month', 'bed'] as const;
  private query = toSignal(this.route.queryParamMap, { initialValue: this.route.snapshot.queryParamMap });
  /** Offered only when some finished planting was in a bed; ?by=bed keeps the choice across Back. */
  showBedSwitch = computed(() => anyInBed(this.plantService.archivedPlants(), this.places.beds()));
  byBed = computed(() => this.showBedSwitch() && this.query().get('by') === 'bed');
  bedGroups = computed(() => groupArchivedByBed(this.plantService.archivedPlants(), this.places.beds()));

  setGrouping(mode: 'month' | 'bed') {
    this.router.navigate([], { relativeTo: this.route, queryParams: { by: mode === 'bed' ? 'bed' : null }, queryParamsHandling: 'merge', replaceUrl: true });
  }
  total = computed(() => this.plantService.archivedPlants().length);

  busyId = signal<string | null>(null);
  confirmDelete = signal<Plant | null>(null);
  ratingPlant = signal<Plant | null>(null);
  ratingSaving = signal(false);
  /** Stable focus target: the Rate harvest link disappears once the planting is rated. */
  private pageHeader = viewChild(PageHeaderComponent, { read: ElementRef });
  headingEl(): HTMLElement | null { return (this.pageHeader()?.nativeElement as HTMLElement | undefined)?.querySelector('h1') ?? null; }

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
