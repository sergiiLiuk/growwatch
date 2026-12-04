import { errorKey } from '../../core/utils/error-key';
import { PlaceService } from '../../core/services/place.service';
import { BedPickerDialogComponent } from './places/bed-picker-dialog.component';
import { formatTotals, totalsFromActions } from '../../core/utils/harvest';
import { Component, ElementRef, HostListener, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { MenuDirective } from '../../shared/directives/menu.directive';
import { toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs';
import { Location } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { AuthService } from '../../core/services/auth.service';
import { HarvestSummaryInput, Plant, PlantService, PlantType } from '../../core/services/plant.service';
import { ToastService } from '../../core/services/toast.service';
import { PLANT_TYPE_STYLE } from '../../core/constants/plant-styles';
import { formatPlantedDate } from '../../core/utils/planting';
import { PlantSummary, buildPlantSummary } from '../../core/utils/plant-page';
import { hasInAppHistory } from '../../core/utils/navigation';
import { BackLinkComponent } from '../../shared/components/back-link/back-link.component';
import { DialogComponent } from '../../shared/components/dialog/dialog.component';
import { IconButtonComponent } from '../../shared/components/icon-button/icon-button.component';
import { IconComponent } from '../../shared/components/atoms/icon.component';
import { LoadErrorComponent } from '../../shared/components/atoms/load-error.component';
import { LoadingComponent } from '../../shared/components/atoms/loading.component';
import { PlantEditModalComponent } from './plant-edit-modal.component';
import { HarvestMode, HarvestSummaryModalComponent } from './harvest-summary-modal.component';
import { PlantPageStore } from './plant-detail/plant-page.store';
import { LogCareComponent } from './plant-detail/log-care.component';
import { NextCareComponent } from './plant-detail/next-care.component';
import { PlantRemindersComponent } from './plant-detail/plant-reminders.component';
import { CareLogComponent } from './plant-detail/care-log.component';
import { CareNotesComponent } from './plant-detail/care-notes.component';
import { PlantSmartTipComponent } from './plant-detail/smart-tip.component';
import { pluralKey } from '../../core/utils/plural';

type Translate = (key: string, params?: Record<string, unknown>) => string;

/**
 * One planting. A slim pinned bar (Back, name, code, ⋮), a summary that
 * scrolls, then Next care (when a reminder is due), Log care, Reminders, Care log, Care notes, the AI tip
 * (superusers) and the archive footer. Archived plantings show the summary,
 * the harvest ratings (or "Rate harvest"), Restore and a read-only care log.
 */
@Component({
  selector: 'app-plant-detail',
  imports: [MenuDirective, LoadingComponent, 
    TranslocoDirective, BackLinkComponent, DialogComponent, IconComponent, IconButtonComponent, LoadErrorComponent,
    PlantEditModalComponent, HarvestSummaryModalComponent, BedPickerDialogComponent,
    NextCareComponent, LogCareComponent, PlantRemindersComponent, CareLogComponent, CareNotesComponent, PlantSmartTipComponent,
  ],
  providers: [PlantPageStore],
  template: `
    <div class="gw-page !pt-0" *transloco="let t">
      @if (plant(); as p) {

        <!-- Pinned bar -->
        <div class="sticky top-0 z-30 -mx-4 px-3 h-14 flex items-center gap-2 bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/80 border-b border-gw-border">
          <app-back-link fallback="/plants" />
          <span class="text-title leading-none shrink-0" aria-hidden="true">{{ emoji(p.type) }}</span>
          <h1 class="flex-1 min-w-0 truncate text-lead font-semibold text-gw-green-dark">{{ p.name }}</h1>
          @if (p.code) {
            <button type="button" (click)="copyCode(p.code)" [title]="t('plants.copyCode')"
                    class="shrink-0 min-h-11 flex items-center">
              <span class="text-caption font-mono font-medium tracking-wider bg-white border-[0.5px] border-gw-green-light text-gw-green-dark px-2 py-0.5 rounded-md">{{ p.code }}</span>
            </button>
          }
          <div class="relative shrink-0">
            <app-icon-button #moreButton icon="dots-vertical" label="plants.moreActions" haspopup="menu" controls="plant-page-menu"
                             [expanded]="menuOpen()" class="-mr-2" (click)="toggleMenu($event)" />
            @if (menuOpen()) {
              <div id="plant-page-menu" role="menu" gwMenu (gwMenuClose)="closeMenuFocusTrigger()" class="absolute right-0 top-full mt-1 z-50 bg-white rounded-xl w-52 py-1"
                   style="box-shadow: 0 2px 12px rgba(0,0,0,0.08)">
                <button type="button" role="menuitem" (click)="startEdit($event)"
                        class="w-full min-h-11 flex items-center gap-3 px-4 py-3 text-body text-gw-text hover:bg-gw-surface-muted transition-colors">
                  <app-icon name="pencil-square" class="w-4 h-4" />
                  {{ t('plants.editPlant') }}
                </button>
                @if (!p.archived) {
                  <button type="button" role="menuitem" (click)="startMove($event)"
                          class="w-full min-h-11 flex items-center gap-3 px-4 py-3 text-body text-gw-text hover:bg-gw-surface-muted transition-colors">
                    <app-icon name="plants" class="w-4 h-4" />
                    {{ t('places.moveToBed') }}
                  </button>
                  <button type="button" role="menuitem" (click)="startArchive($event)"
                          class="w-full min-h-11 flex items-center gap-3 px-4 py-3 text-body text-gw-text hover:bg-gw-surface-muted transition-colors">
                    <app-icon name="archive" class="w-4 h-4" />
                    {{ t('plants.archive') }}
                  </button>
                }
                <button type="button" role="menuitem" (click)="startDelete($event)"
                        class="w-full min-h-11 flex items-center gap-3 px-4 py-3 text-body text-gw-red-dark hover:bg-gw-red-light transition-colors">
                  <app-icon name="trash-simple" class="w-4 h-4" />
                  {{ t('plants.deletePermanently') }}
                </button>
              </div>
            }
          </div>
        </div>

        <!-- Summary (scrolls with the page) -->
        @let s = summaryFor(p, t);
        <div class="pt-3 mb-4">
          <p class="text-small leading-5 text-gw-text">{{ s.details }}</p>
          <div class="mt-1.5 flex items-center gap-3">
            <p class="text-caption text-gw-muted shrink-0">{{ s.season }}</p>
            <div class="flex-1 h-1.5 bg-gw-surface-muted rounded-full overflow-hidden" aria-hidden="true">
              <div class="h-full bg-gw-green rounded-full transition-all" [style.width.%]="s.progress * 100"></div>
            </div>
          </div>
          @if (bedLabel(); as where) {
            <p class="mt-1.5 text-caption text-gw-muted" data-testid="plant-bed"><span aria-hidden="true">📍</span> {{ t('places.inBed', { bed: where }) }}</p>
          }
          @if (harvestSoFar(); as amount) {
            <p class="mt-1.5 text-caption text-gw-text" data-testid="harvest-so-far">{{ t('harvestAmount.soFar', { amount }) }}</p>
          }
        </div>

        @if (!p.archived) {
          <app-next-care />
          <app-log-care />
          <app-plant-reminders />
          <app-care-log />
          <app-care-notes [plant]="p" />
          @if (auth.hasFeature('ai')) {
            @for (id of [p.id]; track id) {
              <app-plant-smart-tip [plant]="p" />
            }
          }

          <!-- Archive footer -->
          <div class="mt-5 border-[0.5px] border-dashed border-gw-border-strong rounded-xl p-4 flex items-center gap-3">
            <p class="text-small text-gw-muted flex-1 leading-relaxed">{{ t('plantDetail.archive.prompt') }}</p>
            <button type="button" (click)="openHarvest('archive', moreEl())" class="btn-secondary shrink-0">
              {{ t('plantDetail.archive.button') }}
            </button>
          </div>
        } @else {
          @if (p.harvestSummary; as h) {
            <div class="mb-4 bg-white shadow-gw-sm rounded-2xl p-4">
              <div class="text-caption text-gw-muted mb-3 font-medium uppercase tracking-wide">{{ t('harvest.summaryTitle') }}</div>
              @if (h.taste || h.fertility) {
                <div class="grid grid-cols-2 gap-3 mb-3">
                  <div>
                    <div class="text-caption text-gw-muted">{{ t('harvest.taste') }}</div>
                    <div class="text-body text-gw-green-dark font-medium mt-0.5">{{ h.taste ? stars(h.taste) : '—' }}</div>
                  </div>
                  <div>
                    <div class="text-caption text-gw-muted">{{ t('harvest.fertility') }}</div>
                    <div class="text-body text-gw-green-dark font-medium mt-0.5">{{ h.fertility ? stars(h.fertility) : '—' }}</div>
                  </div>
                </div>
              }
              @if (h.recommendation) {
                <div class="text-caption text-gw-text">
                  <span class="text-gw-muted">{{ t('harvest.recommendation') }}</span>
                  <span class="ml-1 font-medium">{{ t('harvest.rec.' + h.recommendation) }}</span>
                </div>
              }
              @if (h.notes) {
                <p class="mt-2 text-caption text-gw-text whitespace-pre-line leading-relaxed">{{ h.notes }}</p>
              }
            </div>
          } @else {
            <button type="button" (click)="openHarvest('rate', moreEl())" class="btn-secondary w-full mb-4">
              {{ t('history.rateHarvest') }}
            </button>
          }
          <div class="mb-4 border-[0.5px] border-dashed border-gw-border-strong rounded-xl p-4 flex items-center gap-3">
            <p class="text-small text-gw-muted flex-1 leading-relaxed">{{ t('common.archived') }}</p>
            <button type="button" (click)="restore()" [disabled]="restoring()" class="btn-secondary shrink-0">
              {{ t('history.restore') }}
            </button>
          </div>
          <!-- A finished planting's log is its record; folded away so the summary leads. -->
          <details class="group mb-4">
            <summary class="min-h-11 flex items-center gap-2 cursor-pointer list-none [&::-webkit-details-marker]:hidden text-small font-medium text-gw-green-dark">
              <app-icon name="chevron-right" class="w-4 h-4 transition-transform group-open:rotate-90" />
              {{ careLogCount() === null ? t('plantDetail.careLog') : t('plantDetail.careLogCount', { n: careLogCount() }) }}
            </summary>
            <div class="mt-2">
              <app-care-log [readOnly]="true" />
            </div>
          </details>
        }

      } @else {
        <div class="pt-3">
          <app-back-link fallback="/plants" />
          @if (plantService.plantsLoading()) {
            <app-loading />
          } @else if (plantService.plantsError()) {
            <app-load-error (retry)="plantService.reload()" [report]="plantService.plantsErrorReport()" />
          } @else {
            <p class="mt-4 text-small text-gw-muted">{{ t('plants.plantNotFound') }}</p>
          }
        </div>
      }
    </div>

    <app-bed-picker-dialog [open]="moveOpen()" [currentBedId]="plant()?.bedId ?? null" [saving]="moveSaving()" [returnFocus]="menuTrigger()"
                           (chosen)="saveMove($event)" (cancelled)="moveOpen.set(false)" />

    <app-plant-edit-modal [plant]="editingPlant()" [returnFocus]="menuTrigger()"
                          (saved)="editingPlant.set(null)" (cancelled)="editingPlant.set(null)" />

    <app-harvest-summary-modal [plant]="harvestPlant()" [mode]="harvestMode()" [saving]="harvestSaving()"
                               [returnFocus]="harvestReturnFocus()"
                               (confirmed)="saveHarvest($event)" (cancelled)="closeHarvest()" />

    <ng-container *transloco="let t">
      <app-dialog [open]="deleteOpen() && !!plant()" [returnFocus]="menuTrigger()"
                  [title]="plant() ? t('plants.deleteTitle', { name: plant()!.name }) : ''"
                  [subtitle]="t('plants.deleteBody')"
                  (closed)="cancelDelete()">
        <div dialog-actions class="flex flex-col gap-3">
          @if (plant() && !plant()!.archived) {
            <button type="button" (click)="archiveInstead()" [disabled]="deleting()" class="btn-secondary w-full">
              {{ t('plants.archiveInstead') }}
            </button>
          }
          <div class="gw-actions">
            <button type="button" (click)="doDelete()" [disabled]="deleting()" class="btn-danger">
              {{ deleting() ? t('plants.deleting') : t('common.delete') }}
            </button>
            <button type="button" (click)="cancelDelete()" [disabled]="deleting()" class="btn-secondary">{{ t('common.cancel') }}</button>
          </div>
        </div>
      </app-dialog>
    </ng-container>
  `,
})
export class PlantDetailComponent {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private location = inject(Location);
  private transloco = inject(TranslocoService);
  private toast = inject(ToastService);
  private store = inject(PlantPageStore);
  readonly places = inject(PlaceService);
  plantService = inject(PlantService);
  auth = inject(AuthService);

  /** The route id; it changes when another plant's page reuses this component. */
  private readonly id = toSignal(this.route.paramMap.pipe(map(m => m.get('id'))), { initialValue: this.route.snapshot.paramMap.get('id') });
  private readonly menuButton = viewChild('moreButton', { read: ElementRef });
  /** The real <button> inside <app-icon-button>, for returning focus. */
  moreEl(): HTMLElement | null { return (this.menuButton()?.nativeElement as HTMLElement | undefined)?.querySelector('button') ?? null; }

  /** "42 pcs · 3.4 kg" from the care log, so it updates as harvests are logged. */
  readonly harvestSoFar = computed(() => {
    const actions = this.store.actions();
    return formatTotals(totalsFromActions(actions), (k, p) => this.transloco.translate(k, p), this.transloco.getActiveLang());
  });

  readonly plant = computed(() => {
    const id = this.id();
    return this.plantService.plants().find(p => p.id === id)
        ?? this.plantService.archivedPlants().find(p => p.id === id)
        ?? null;
  });

  menuOpen = signal(false);
  /** The ⋮ button that opened the menu; dialogs opened from it return focus here. */
  menuTrigger = signal<HTMLElement | null>(null);
  editingPlant = signal<Plant | null>(null);
  /** Entries in this planting's care log; null until the log has loaded. */
  readonly careLogCount = computed(() => this.store.actionsLoaded() ? this.store.actions().length : null);

  // Harvest dialog: archive (ratings optional) or rate later.
  harvestPlant = signal<Plant | null>(null);
  harvestMode = signal<HarvestMode>('archive');
  harvestSaving = signal(false);
  harvestReturnFocus = signal<HTMLElement | null>(null);

  deleteOpen = signal(false);
  deleting = signal(false);
  restoring = signal(false);

  constructor() {
    this.places.load();
    effect(() => {
      const id = this.id();
      if (id) untracked(() => this.store.load(id));
    });
  }

  @HostListener('document:click')
  closeMenu() { this.menuOpen.set(false); }

  /** Escape closes the menu and returns focus to the ⋮ button. */
  @HostListener('document:keydown.escape')
  closeMenuOnEscape() {
    if (!this.menuOpen()) return;
    this.menuOpen.set(false);
    this.menuTrigger()?.focus();
  }

  /** Tab inside the menu: focus the trigger, close, and let Tab carry on from there. */
  closeMenuFocusTrigger() {
    this.menuTrigger()?.focus();
    this.menuOpen.set(false);
  }

  toggleMenu(e: MouseEvent) {
    e.stopPropagation();
    // The click lands on <app-icon-button>; focus belongs to the real button inside.
    if (e.currentTarget instanceof HTMLElement) this.menuTrigger.set(e.currentTarget.querySelector('button') ?? e.currentTarget);
    this.menuOpen.update(v => !v);
  }

  /** "3 plants · Sungold · from seed · planted 1 Apr" and "Week 4 of 18 · Seedling". */
  summaryFor(p: Plant, t: Translate): PlantSummary {
    const lang = this.transloco.getActiveLang();
    return buildPlantSummary(p, {
      count: n => (t(pluralKey('plants.plantCount', n), { n })),
      fromSeed: t('plantDetail.summary.fromSeed'),
      fromSeedlings: t('plantDetail.summary.fromSeedlings'),
      planted: date => t('plantDetail.summary.planted', { date }),
      week: (n, total) => t('plantDetail.summary.week', { n, total }),
      phase: phase => t('season.phase.' + phase),
      date: d => formatPlantedDate(d, lang),
    });
  }

  emoji(type: PlantType): string {
    return PLANT_TYPE_STYLE[type]?.emoji ?? '🌿';
  }

  stars(n: number | null): string {
    const v = Math.max(0, Math.min(5, n ?? 0));
    return '★'.repeat(v) + '☆'.repeat(5 - v);
  }

  copyCode(code: string) {
    if (!navigator.clipboard) return;
    navigator.clipboard.writeText(code).then(
      () => this.toast.success('plants.codeCopied', { code }),
      () => { /* non-fatal */ },
    );
  }

  // ── Move to bed ───────────────────────────────────────────────────────────

  readonly moveOpen = signal(false);
  readonly moveSaving = signal(false);
  readonly bedLabel = computed(() => this.places.bedLabel(this.plant()?.bedId));

  startMove(e: Event) {
    e.stopPropagation();
    this.menuOpen.set(false);
    this.moveOpen.set(true);
  }

  saveMove(bedId: string | null) {
    const p = this.plant();
    if (!p || this.moveSaving()) return;
    this.moveSaving.set(true);
    this.plantService.movePlants([p.id], bedId).subscribe({
      next: () => { this.moveSaving.set(false); this.moveOpen.set(false); },
      error: err => {
        console.error('Failed to move planting:', err);
        this.moveSaving.set(false);
        this.toast.error(errorKey(err, 'common.saveFailed'));
      },
    });
  }

  startEdit(e: Event) {
    e.stopPropagation();
    const p = this.plant();
    if (!p) return;
    this.menuOpen.set(false);
    this.editingPlant.set(p);
  }

  // ── Archive / rate ────────────────────────────────────────────────────────

  startArchive(e: Event) {
    e.stopPropagation();
    this.menuOpen.set(false);
    this.openHarvest('archive', this.menuTrigger());
  }

  openHarvest(mode: HarvestMode, returnFocus: HTMLElement | null) {
    const p = this.plant();
    if (!p) return;
    this.harvestMode.set(mode);
    this.harvestReturnFocus.set(returnFocus);
    this.harvestPlant.set(p);
  }

  saveHarvest(summary: HarvestSummaryInput | null) {
    const p = this.harvestPlant();
    if (!p || this.harvestSaving()) return;
    const mode = this.harvestMode();
    if (mode === 'rate' && !summary) return;
    this.harvestSaving.set(true);
    const request = mode === 'rate'
      ? this.plantService.setHarvestSummary(p.id, summary!)
      : this.plantService.archiveWithSummary(p.id, summary);
    request.subscribe({
      next: () => { this.harvestSaving.set(false); this.harvestPlant.set(null); },
      error: err => { console.error('Failed to save the harvest summary:', err); this.harvestSaving.set(false); this.toast.error('common.saveFailed'); },
    });
  }

  closeHarvest() {
    if (this.harvestSaving()) return;
    this.harvestPlant.set(null);
  }

  restore() {
    const p = this.plant();
    if (!p || this.restoring()) return;
    this.restoring.set(true);
    this.plantService.setArchived(p.id, false).subscribe({
      next: () => { this.restoring.set(false); this.toast.success('history.restored', { name: p.name }); },
      error: err => { console.error('Failed to restore plant:', err); this.restoring.set(false); this.toast.error('common.saveFailed'); },
    });
  }

  // ── Delete ────────────────────────────────────────────────────────────────

  startDelete(e: Event) {
    e.stopPropagation();
    this.menuOpen.set(false);
    this.deleteOpen.set(true);
  }

  cancelDelete() {
    if (this.deleting()) return;
    this.deleteOpen.set(false);
  }

  /** "Archive instead": close the delete dialog and open the archive dialog. */
  archiveInstead() {
    if (this.deleting()) return;
    this.deleteOpen.set(false);
    // After the delete dialog has closed, so focus lands inside the archive sheet.
    queueMicrotask(() => this.openHarvest('archive', this.menuTrigger()));
  }

  doDelete() {
    const p = this.plant();
    if (!p || this.deleting()) return;
    this.deleting.set(true);
    this.plantService.remove(p.id).subscribe({
      next: () => {
        this.deleting.set(false);
        this.deleteOpen.set(false);
        // Back to where the planting was opened from; /plants when opened directly.
        if (hasInAppHistory(this.location)) this.location.back();
        else void this.router.navigateByUrl('/plants');
      },
      error: err => {
        console.error('Failed to remove plant:', err);
        this.deleting.set(false);
        this.toast.error('common.deleteFailed');
      },
    });
  }
}
