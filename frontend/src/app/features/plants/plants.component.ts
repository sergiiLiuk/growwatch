import { DialogComponent } from '../../shared/components/dialog/dialog.component';
import { Component, signal, inject, computed, HostListener, viewChild, ElementRef } from '@angular/core';
import { ToastService } from '../../core/services/toast.service';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { PlantService, Plant, PlantType, HarvestSummaryInput } from '../../core/services/plant.service';
import { MenuDirective } from '../../shared/directives/menu.directive';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { IconButtonComponent } from '../../shared/components/icon-button/icon-button.component';
import { CheckboxDirective, InputDirective } from '../../shared/components/field/input.directive';
import { PlantEditModalComponent } from './plant-edit-modal.component';
import { QuickLogSheetComponent } from './quick-log-sheet.component';
import { HarvestSummaryModalComponent } from './harvest-summary-modal.component';
import { PLANT_TYPE_STYLE } from '../../core/constants/plant-styles';
import { PullToRefreshDirective } from '../../shared/directives/pull-to-refresh.directive';
import { EmptyStateComponent } from '../../shared/components/atoms/empty-state.component';
import { IconComponent } from '../../shared/components/atoms/icon.component';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { formatPlantedDate } from '../../core/utils/planting';
import { LoadErrorComponent } from '../../shared/components/atoms/load-error.component';
import { LoadingComponent } from '../../shared/components/atoms/loading.component';
import { pluralKey } from '../../core/utils/plural';
import { NgTemplateOutlet } from '@angular/common';
import { PlaceService } from '../../core/services/place.service';
import { BedPickerDialogComponent } from './places/bed-picker-dialog.component';
import { groupByBed } from './places/places';
import { errorKey } from '../../core/utils/error-key';
import { PlantReminder, ReminderService } from '../../core/services/reminder.service';
import { careStatusByPlant, careStatusLabel, dueCounts, dueReminders } from '../../core/utils/due';
import { UserSettingsService } from '../../core/services/user-settings.service';
import { UsageService } from '../../core/services/usage.service';

/** The beds card shows from the first planting, so people who plan in beds find them at once. */
const BEDS_NUDGE_MIN_PLANTINGS = 1;

@Component({
  selector: 'app-plants',
  imports: [NgTemplateOutlet, BedPickerDialogComponent, MenuDirective, PageHeaderComponent, IconButtonComponent, InputDirective, CheckboxDirective, LoadingComponent, DialogComponent, FormsModule, PlantEditModalComponent, QuickLogSheetComponent, RouterLink, EmptyStateComponent, IconComponent, PullToRefreshDirective, TranslocoDirective, LoadErrorComponent, HarvestSummaryModalComponent],
  template: `
    <div class="gw-page !pt-0" gwPullToRefresh (gwPullRefresh)="plantService.reload(); places.load(true); loadReminders()" *transloco="let t">

      <!-- Sticky top: title + actions + search + type filter -->
      <div class="sticky top-0 z-30 -mx-4 px-4 pt-5 pb-3 bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/70">

      <!-- Title row (Select on the right), then the two main actions as equal halves. -->
      <app-page-header [title]="t('plants.myPlants')"
                       [subtitle]="plantsLoading() && plants().length === 0 ? null : t(pluralKey('plants.plantCount', plants().length), { n: plants().length })">
        @if (plants().length > 0) {
          <div actions class="flex items-center gap-1">
            @if (places.beds().length > 0) {
              <a routerLink="/plants/map" class="btn-text whitespace-nowrap" data-testid="plants-map-link">{{ t('map.link') }}</a>
            }
            <a routerLink="/plants/places" class="btn-text whitespace-nowrap">{{ t('places.beds') }}</a>
            <button type="button" (click)="toggleSelectMode()" class="btn-text whitespace-nowrap">
              {{ selectMode() ? t('common.cancel') : t('plants.select') }}
            </button>
          </div>
        }
      </app-page-header>
      <!-- With no plants yet, the empty state below has the only Add button. -->
      @if (plants().length > 0) {
        <div class="flex items-center gap-2 mb-4" data-testid="plants-actions">
          <button type="button" (click)="quickLogOpen.set(true); usage.track('plants.quickLog')" class="btn-secondary flex-1 whitespace-nowrap">
            {{ t('quickLog.button') }}
          </button>
          <a routerLink="/plants/new" class="btn-primary flex-1 whitespace-nowrap">
            {{ t('plants.addPlantingButton') }}
          </a>
        </div>
      }

      <!-- Search + sort -->
      @if (plants().length > 0) {
        <div class="flex items-center gap-2 mb-3 relative">
          <div class="flex-1 relative">
            <span class="absolute left-3 top-1/2 -translate-y-1/2 text-gw-muted">
              <app-icon name="search" class="w-4 h-4" />
            </span>
            <input #searchInput gwInput type="text" [ngModel]="search()" (ngModelChange)="search.set($event)"
                   [attr.aria-label]="t('plants.searchPlaceholder')"
                   [placeholder]="t('plants.searchPlaceholder')"
                   class="pl-10 pr-11" />
            @if (search()) {
              <app-icon-button icon="x" label="plants.clearSearch" class="absolute right-0 top-1/2 -translate-y-1/2" (click)="clearSearch()" />
            }
          </div>
          <app-icon-button #sortBtn icon="sliders" label="plants.sort" haspopup="menu" controls="plants-sort-menu" [expanded]="sortMenuOpen()" class="shrink-0"
                           (click)="menuOpenId.set(null); sortMenuOpen.set(!sortMenuOpen()); $event.stopPropagation()" />
          @if (sortMenuOpen()) {
            <div id="plants-sort-menu" role="menu" gwMenu (gwMenuClose)="closeSortMenu()" class="absolute right-0 top-12 z-50 bg-white rounded-xl shadow-gw-sm w-44 py-1"
                 style="box-shadow: 0 2px 12px rgba(0,0,0,0.08)">
              @for (opt of sortOptions; track opt.value) {
                <button type="button" role="menuitemradio" [attr.aria-checked]="sort() === opt.value" (click)="setSort(opt.value)"
                        class="w-full min-h-11 flex items-center justify-between gap-3 px-4 py-2.5 text-body text-gw-text hover:bg-gw-surface-muted transition-colors">
                  <span>{{ t('plants.sortBy.' + opt.value) }}</span>
                  @if (sort() === opt.value) {
                    <span class="text-gw-green-dark">✓</span>
                  }
                </button>
              }
            </div>
          }
        </div>
      }

      <!-- Type filter chips — only types the user actually owns -->
      @if (availableTypes().length > 1) {
        <div class="flex gap-2 mb-3 overflow-x-auto pb-1 -mx-1 px-1" style="scrollbar-width:none">
          <button type="button" (click)="typeFilter.set('all')" [attr.aria-pressed]="typeFilter() === 'all'"
                  class="shrink-0 min-h-11 text-caption px-4 rounded-full border transition-colors"
                  [class.bg-gw-green]="typeFilter() === 'all'"
                  [class.text-white]="typeFilter() === 'all'"
                  [class.border-gw-green]="typeFilter() === 'all'"
                  [class.bg-white]="typeFilter() !== 'all'"
                  [class.text-gw-muted]="typeFilter() !== 'all'"
                  [class.border-gw-border-strong]="typeFilter() !== 'all'">
            {{ t('plants.filterAll') }} · {{ plants().length }}
          </button>
          @for (entry of availableTypes(); track entry.type) {
            <button type="button" (click)="typeFilter.set(entry.type)" [attr.aria-pressed]="typeFilter() === entry.type"
                    class="shrink-0 min-h-11 text-caption px-4 rounded-full border flex items-center gap-1.5 transition-colors"
                    [class.bg-gw-green]="typeFilter() === entry.type"
                    [class.text-white]="typeFilter() === entry.type"
                    [class.border-gw-green]="typeFilter() === entry.type"
                    [class.bg-white]="typeFilter() !== entry.type"
                    [class.text-gw-muted]="typeFilter() !== entry.type"
                    [class.border-gw-border-strong]="typeFilter() !== entry.type">
              <span>{{ getStyle(entry.type).emoji }}</span>
              <span>{{ getTypeLabel(entry.type) }}</span>
              <span>{{ entry.count }}</span>
            </button>
          }
        </div>
      }

      <!-- /sticky wrapper -->
      </div>

      <!-- Empty state -->
      @if (plantsError() && plants().length === 0) {
        <app-load-error (retry)="plantService.reload()" [report]="plantService.plantsErrorReport()" />
      } @else if (plantsLoading() && plants().length === 0) {
        <app-loading />
      } @else if (!plantsLoading() && plants().length === 0) {
        <app-empty-state emoji="🌱" [title]="t('plants.noPlantsYet')"
                         [subtitle]="t('plants.noPlantsSubtitle')" />
        <div class="flex justify-center -mt-8">
          <a routerLink="/plants/new"
             class="btn-primary">
            {{ t('plants.addFirstPlanting') }}
          </a>
        </div>
      }

      @if (plants().length > 0 && visiblePlants().length === 0) {
        <p class="text-caption text-gw-muted text-center py-6">{{ t('plants.noMatches') }}</p>
      }

      <!-- Plant list: bed cards when the user has beds, else one list -->
      @if (bedGroups(); as groups) {
        @for (g of groups; track g.bedId ?? 'not-placed') {
          <section class="mb-4" [attr.aria-label]="g.name ?? t('places.notPlacedYet')" [attr.data-testid]="'bed-' + (g.bedId ?? 'none')">
            <div class="flex items-center gap-2 px-1 mb-2">
              <div class="flex-1 min-w-0">
                <h2 class="text-body font-semibold text-gw-text break-words">{{ g.name ?? t('places.notPlacedYet') }}</h2>
                @if (g.greenhouseName && showGreenhouseNames()) {
                  <p class="text-caption text-gw-muted">{{ g.greenhouseName }}</p>
                }
                <!-- What's due in this bed; nothing when nothing is due -->
                @if (bedDue(g.plants); as d) {
                  <p class="text-caption mt-0.5" [attr.data-testid]="'bed-due-' + (g.bedId ?? 'none')">
                    @if (d.today) { <span class="text-gw-amber-dark font-medium">{{ t(pluralKey('places.bedDueToday', d.today), { n: d.today }) }}</span> }
                    @if (d.today && d.overdue) { <span class="text-gw-muted" aria-hidden="true"> · </span> }
                    @if (d.overdue) { <span class="text-gw-red-dark font-medium">{{ t('places.bedOverdue', { n: d.overdue }) }}</span> }
                  </p>
                }
              </div>
              @if (g.crops.length) {
                <ul class="flex flex-wrap justify-end gap-1 shrink-0 max-w-[60%]" [attr.aria-label]="t('places.cropsInBed')">
                  @for (c of g.crops; track c.type) {
                    <li class="text-caption text-gw-text bg-gw-surface-muted rounded-full px-2 py-0.5">
                      <span aria-hidden="true">{{ getStyle(c.type).emoji }}</span> {{ c.count }}<span class="sr-only"> {{ getTypeLabel(c.type) }}</span>
                    </li>
                  }
                </ul>
              }
            </div>
            <div class="flex flex-col gap-2">
              @for (plant of g.plants; track plant.id) {
                <ng-container *ngTemplateOutlet="plantCard; context: { $implicit: plant }" />
              } @empty {
                <p class="text-small text-gw-muted px-1">{{ t('places.emptyBed') }}</p>
              }
            </div>
          </section>
        }
      } @else {
        <div class="flex flex-col gap-2">
          @for (plant of visiblePlants(); track plant.id) {
            <ng-container *ngTemplateOutlet="plantCard; context: { $implicit: plant }" />
          }
        </div>
        @if (showBedsNudge()) {
          <!-- Once there are a few plantings and no beds: point at Manage beds, once -->
          <div class="mt-4 bg-white shadow-gw-sm rounded-2xl p-5 flex items-start gap-4 border border-gw-green" data-testid="beds-nudge">
            <div class="w-10 h-10 rounded-full bg-gw-green-light flex items-center justify-center shrink-0 text-title" aria-hidden="true">🪴</div>
            <div class="flex-1 min-w-0">
              <p class="font-h2 text-gw-green-dark">{{ t('places.nudgeTitle') }}</p>
              <p class="font-body text-gw-muted mt-1">{{ t('places.nudgeBody') }}</p>
              <div class="flex flex-wrap items-center gap-2 mt-3">
                <a routerLink="/plants/places" class="btn-primary" (click)="usage.track('plants.bedsNudgeAdd')">{{ t('places.nudgeAdd') }}</a>
                <button type="button" class="btn-text" (click)="usage.track('plants.bedsNudgeDismiss'); userSettings.dismissBedsNudge()">{{ t('home.setReminderLater') }}</button>
              </div>
            </div>
          </div>
        } @else if (plants().length > 0) {
          <a routerLink="/plants/places" class="btn-text mt-3 inline-flex">{{ t('places.organizeHint') }}</a>
        }
      }

      <ng-template #plantCard let-plant>
          <div class="relative">
          <!-- Card: the body is a link; select checkbox and the menu button are siblings, never nested -->
          <div class="bg-white shadow-gw-sm rounded-2xl flex items-center">
            @if (selectMode()) {
              <label class="min-w-11 min-h-11 pl-2 flex items-center justify-center shrink-0 cursor-pointer">
                <input type="checkbox" gwCheckbox [checked]="selectedIds().has(plant.id)" (change)="toggleSelected(plant.id)"
                       [attr.aria-label]="t('plants.selectPlant', { name: plant.name })" />
              </label>
            }
            <a [routerLink]="selectMode() ? null : ['/plants', plant.id]" (click)="onCardClick($event, plant.id)"
               class="flex-1 min-w-0 min-h-11 flex items-center gap-3 p-4 rounded-2xl hover:bg-gw-surface-muted transition-colors">
              <div class="w-11 h-11 rounded-full flex items-center justify-center shrink-0 text-title"
                   [class]="getStyle(plant.type).bg">
                {{ getStyle(plant.type).emoji }}
              </div>
              <div class="flex-1 min-w-0">
                <div class="font-medium text-body text-gw-text truncate">{{ plant.name }}</div>
                <div class="text-caption text-gw-muted mt-0.5">
                  {{ t(pluralKey('plants.plantCount', plant.count), { n: plant.count }) }}
                  · <span class="whitespace-nowrap">{{ t('plants.plantedOnDate', { date: plantedLabel(plant) }) }}</span>
                </div>
                @if (careStatus().get(plant.id); as st) {
                  <div class="text-caption font-semibold mt-0.5" [class.text-gw-red-dark]="st.overdue" [class.text-gw-green-dark]="!st.overdue"
                       [attr.data-testid]="'plant-status-' + plant.id">{{ st.label }}</div>
                }
              </div>
            </a>
            @if (!selectMode()) {
              <app-icon-button icon="dots-vertical" label="plants.moreActions" haspopup="menu" [controls]="'plant-menu-' + plant.id"
                               [expanded]="menuOpenId() === plant.id" class="shrink-0 mr-1"
                               (click)="$event.stopPropagation(); toggleMenu(plant.id, $event.currentTarget)" />
            }
          </div>

          <!-- Floating popover: Edit · Archive · Delete permanently (red, last) -->
          @if (menuOpenId() === plant.id) {
            <div [id]="'plant-menu-' + plant.id" role="menu" gwMenu (gwMenuClose)="closeCardMenu()" class="absolute right-0 top-full mt-1 z-[50] bg-white rounded-xl shadow-gw-sm w-52 py-1"
                 style="box-shadow: 0 2px 12px rgba(0,0,0,0.08)">
              <button type="button" role="menuitem" (click)="startEdit(plant)"
                      class="w-full min-h-11 flex items-center gap-3 px-4 py-3 text-body text-gw-text hover:bg-gw-surface-muted transition-colors">
                <app-icon name="pencil-square" class="w-4 h-4" />
                {{ t('plants.editPlant') }}
              </button>
              <button type="button" role="menuitem" (click)="startArchive(plant)"
                      class="w-full min-h-11 flex items-center gap-3 px-4 py-3 text-body text-gw-text hover:bg-gw-surface-muted transition-colors">
                <app-icon name="archive" class="w-4 h-4" />
                {{ t('plants.archive') }}
              </button>
              <button type="button" role="menuitem" (click)="startDelete(plant)"
                      class="w-full min-h-11 flex items-center gap-3 px-4 py-3 text-body text-gw-red-dark hover:bg-gw-red-light transition-colors">
                <app-icon name="trash-simple" class="w-4 h-4" />
                {{ t('plants.deletePermanently') }}
              </button>
            </div>
          }
        </div>
      </ng-template>

      <!-- Add another — bottom CTA -->
      @if (plants().length > 0) {
        <a routerLink="/plants/new"
           class="block w-full mt-3 py-4 min-h-11 text-center text-small text-gw-muted hover:text-gw-text border-t border-dashed border-gw-border transition-colors">
          {{ t('plants.addAnotherPlanting') }}
        </a>
      }
    </div>

    @if (selectMode()) {
      <div class="fixed inset-x-0 bottom-20 lg:bottom-6 z-[55] flex justify-center gap-2 px-4" *transloco="let t">
        <button (click)="startMove([...selectedIds()], null)" [disabled]="selectedIds().size === 0"
                class="btn-secondary shadow-gw-md">
          {{ t('places.moveSelected', { n: selectedIds().size }) }}
        </button>
        <button (click)="confirmArchiveOpen.set(true)" [disabled]="selectedIds().size === 0"
                class="btn-primary shadow-gw-md">
          {{ t('plants.archiveSelected', { n: selectedIds().size }) }}
        </button>
      </div>
    }

    <ng-container *transloco="let t">
      <app-dialog [open]="confirmArchiveOpen()"
                  [title]="t(pluralKey('plants.archiveConfirmTitle', selectedIds().size), { n: selectedIds().size })"
                  [subtitle]="t('plants.archiveConfirmBody')"
                  (closed)="cancelArchive()">
        <div dialog-actions class="gw-actions">
          <button type="button" (click)="archiveSelected()" [disabled]="archiving()" class="btn-primary">
            {{ archiving() ? t('plants.archiving') : t('plants.archiveConfirm') }}
          </button>
          <button type="button" (click)="cancelArchive()" class="btn-secondary">{{ t('common.cancel') }}</button>
        </div>
      </app-dialog>
    </ng-container>

    <!-- Move plantings to a bed -->
    <app-bed-picker-dialog [open]="!!moving()" [count]="moving()?.ids?.length ?? 1" [currentBedId]="moving()?.current ?? null"
                           [saving]="movingSaving()" [returnFocus]="menuTrigger()"
                           (chosen)="saveMove($event)" (cancelled)="moving.set(null)" />

    <!-- Quick log sheet (handles its own inline success banner + undo) -->
    <app-quick-log-sheet [open]="quickLogOpen()" [plants]="plants()"
                         (closed)="quickLogOpen.set(false); loadReminders()" />

    <!-- Edit plant modal -->
    <app-plant-edit-modal [plant]="editingPlant()" [returnFocus]="menuTrigger()" (saved)="cancelEdit()" (cancelled)="cancelEdit()" />

    <!-- Archive one planting: ratings optional -->
    <app-harvest-summary-modal [plant]="archivingPlant()" mode="archive" [saving]="harvestSaving()"
                               [returnFocus]="menuTrigger()"
                               (confirmed)="saveHarvest($event)" (cancelled)="closeHarvest()" />

    <!-- Delete confirmation -->
    <ng-container *transloco="let t">
      <app-dialog [open]="!!deletePlant()" [returnFocus]="menuTrigger()"
                  [title]="deletePlant() ? t('plants.deleteTitle', { name: deletePlant()!.name }) : ''"
                  [subtitle]="t('plants.deleteBody')"
                  (closed)="cancelDelete()">
        <div dialog-actions class="flex flex-col gap-3">
          <button type="button" (click)="archiveInstead()" [disabled]="deleting()" class="btn-secondary w-full">
            {{ t('plants.archiveInstead') }}
          </button>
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
export class PlantsComponent {
  readonly pluralKey = pluralKey;
  plantService = inject(PlantService);
  private toast = inject(ToastService);
  private transloco = inject(TranslocoService);
  readonly places = inject(PlaceService);
  plants = this.plantService.plants;

  /** Bed groups for the list, or null when the user has no beds (plain list). Empty beds hide while searching or filtering. */
  bedGroups = computed(() => {
    if (this.places.beds().length === 0) return null;
    const groups = groupByBed(this.visiblePlants(), this.places.greenhouses());
    const narrowed = !!this.search().trim() || this.typeFilter() !== 'all';
    return narrowed ? groups.filter(g => g.plants.length > 0) : groups;
  });
  showGreenhouseNames = computed(() => this.places.greenhouses().length > 1);

  constructor() {
    this.places.load(true);
    this.loadReminders();
  }

  // ── What's due: per planting and per bed (same rules as Home) ───────────────

  private reminderService = inject(ReminderService);
  /** All reminders; empty until loaded (a failed load just shows no due lines). */
  private reminders = signal<PlantReminder[]>([]);
  private activePlantIds = computed(() => new Set(this.plants().map(p => p.id)));
  private due = computed(() => dueReminders(this.reminders(), this.activePlantIds()));

  loadReminders() {
    this.reminderService.list().subscribe({
      next: list => this.reminders.set(list),
      error: err => console.error('Failed to load reminders on Plants:', err),
    });
  }

  /** "Water overdue" / "Fertilize today" / "Water tomorrow" per planting. */
  careStatus = computed(() => {
    const t = (key: string, params?: Record<string, unknown>) => this.transloco.translate(key, params);
    const out = new Map<string, { label: string; overdue: boolean }>();
    for (const [id, st] of careStatusByPlant(this.reminders(), this.activePlantIds())) {
      out.set(id, { label: careStatusLabel(st, t), overdue: st.when === 'overdue' });
    }
    return out;
  });

  readonly userSettings = inject(UserSettingsService);
  readonly usage = inject(UsageService);

  /** The beds card: at least one planting, beds loaded and none yet, and "Not now" not tapped. */
  showBedsNudge = computed(() =>
    this.plants().length >= BEDS_NUDGE_MIN_PLANTINGS && this.places.loaded() && this.places.beds().length === 0
    && this.userSettings.loaded() && !this.userSettings.bedsNudgeDismissed());

  /** Due-today and overdue counts for a bed's plantings, or null when nothing is due. */
  bedDue(plants: Plant[]): { today: number; overdue: number } | null {
    const c = dueCounts(this.due(), new Set(plants.map(p => p.id)));
    return c.today + c.overdue > 0 ? c : null;
  }

  // Move to bed
  moving = signal<{ ids: string[]; current: string | null } | null>(null);
  movingSaving = signal(false);

  startMove(ids: string[], current: string | null) {
    if (ids.length === 0) return;
    this.menuOpenId.set(null);
    this.moving.set({ ids, current });
  }

  saveMove(bedId: string | null) {
    const m = this.moving();
    if (!m || this.movingSaving()) return;
    this.movingSaving.set(true);
    this.plantService.movePlants(m.ids, bedId).subscribe({
      next: n => {
        this.movingSaving.set(false);
        this.moving.set(null);
        if (this.selectMode()) { this.selectMode.set(false); this.selectedIds.set(new Set()); }
        this.usage.track('plants.moveToBed');
        const label = this.places.bedLabel(bedId);
        if (label) this.toast.success('places.movedTo', { n, bed: label });
        else this.toast.success('places.movedOut', { n });
      },
      error: err => {
        console.error('Failed to move plantings:', err);
        this.movingSaving.set(false);
        this.toast.error(errorKey(err, 'common.saveFailed'));
      },
    });
  }
  plantsLoading = this.plantService.plantsLoading;
  plantsError = this.plantService.plantsError;

  // Quick log batch
  quickLogOpen = signal(false);

  // Search + sort + type filter
  search = signal('');
  sort = signal<'name' | 'type' | 'recent'>('name');
  sortMenuOpen = signal(false);
  typeFilter = signal<PlantType | 'all'>('all');
  sortOptions: { value: 'name' | 'type' | 'recent' }[] = [
    { value: 'name' }, { value: 'type' }, { value: 'recent' },
  ];

  /** Distinct types present in the user's collection, with a count of each. */
  availableTypes = computed(() => {
    const counts = new Map<PlantType, number>();
    for (const p of this.plants()) counts.set(p.type, (counts.get(p.type) ?? 0) + 1);
    return Array.from(counts.entries())
      .map(([type, count]) => ({ type, count }))
      .sort((a, b) => this.getTypeLabel(a.type).localeCompare(this.getTypeLabel(b.type)));
  });

  visiblePlants = computed(() => {
    const q = this.search().trim().toLowerCase();
    const type = this.typeFilter();
    const filtered = this.plants().filter(p => {
      if (type !== 'all' && p.type !== type) return false;
      if (q && !p.name.toLowerCase().includes(q) && !this.getTypeLabel(p.type).toLowerCase().includes(q)) return false;
      return true;
    });
    const list = [...filtered];
    const s = this.sort();
    if (s === 'name') list.sort((a, b) => a.name.localeCompare(b.name));
    else if (s === 'type') list.sort((a, b) => a.type.localeCompare(b.type) || a.name.localeCompare(b.name));
    else list.sort((a, b) => b.plantedDate.getTime() - a.plantedDate.getTime());
    return list;
  });

  setSort(value: 'name' | 'type' | 'recent') {
    this.sort.set(value);
    this.sortMenuOpen.set(false);
  }

  // 3-dot menu
  menuOpenId = signal<string | null>(null);
  /** The ⋮ button that opened the menu; dialogs opened from it return focus here. */
  menuTrigger = signal<HTMLElement | null>(null);

  // Delete confirmation
  deletePlant = signal<Plant | null>(null);
  deleting = signal(false);

  // Multi-select archive
  selectMode = signal(false);
  selectedIds = signal<Set<string>>(new Set());
  confirmArchiveOpen = signal(false);
  archiving = signal(false);

  toggleSelectMode() {
    this.selectMode.update(v => !v);
    this.selectedIds.set(new Set());
  }

  toggleSelected(id: string) {
    this.selectedIds.update(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  cancelArchive() {
    if (this.archiving()) return;
    this.confirmArchiveOpen.set(false);
  }

  archiveSelected() {
    const ids = [...this.selectedIds()];
    if (ids.length === 0) return;
    this.archiving.set(true);
    this.plantService.archiveMany(ids).subscribe({
      next: () => {
        this.archiving.set(false);
        this.confirmArchiveOpen.set(false);
        this.selectMode.set(false);
        this.selectedIds.set(new Set());
      },
      error: err => { console.error('Failed to archive plants:', err); this.archiving.set(false); this.toast.error('common.saveFailed'); },
    });
  }

  // Edit modal
  editingPlant = signal<Plant | null>(null);

  @HostListener('document:click')
  closeMenu() {
    this.menuOpenId.set(null);
    this.sortMenuOpen.set(false);
  }

  private searchInput = viewChild<ElementRef<HTMLInputElement>>('searchInput');

  clearSearch() {
    this.search.set('');
    this.searchInput()?.nativeElement.focus();
  }

  /** Tab inside a menu: put focus on its trigger, close, and let Tab carry on from there. */
  closeCardMenu() {
    this.menuTrigger()?.focus();
    this.menuOpenId.set(null);
  }

  closeSortMenu() {
    this.sortBtn()?.focus();
    this.sortMenuOpen.set(false);
  }

  /** Escape closes an open menu and returns focus to the button that opened it. */
  @HostListener('document:keydown.escape')
  closeMenusOnEscape() {
    if (this.menuOpenId()) {
      this.menuOpenId.set(null);
      this.menuTrigger()?.focus();
    }
    if (this.sortMenuOpen()) {
      this.sortMenuOpen.set(false);
      this.sortBtn()?.focus();
    }
  }

  toggleMenu(plantId: string, trigger?: EventTarget | null) {
    // The click lands on <app-icon-button>; focus belongs to the real button inside.
    if (trigger instanceof HTMLElement) this.menuTrigger.set(trigger.querySelector('button') ?? trigger);
    this.sortMenuOpen.set(false);
    this.menuOpenId.update(id => id === plantId ? null : plantId);
  }

  /** In select mode a tap on the card toggles its checkbox instead of opening the plant. */
  onCardClick(event: Event, id: string) {
    if (!this.selectMode()) return;
    event.preventDefault();
    this.toggleSelected(id);
  }

  getStyle(type: PlantType) {
    return PLANT_TYPE_STYLE[type] ?? { emoji: '🌿', bg: 'bg-green-50' };
  }

  getTypeLabel(type: PlantType): string {
    return this.plantService.getTypeLabel(type);
  }

  plantedLabel(plant: Plant): string {
    return formatPlantedDate(plant.plantedDate, this.transloco.getActiveLang());
  }

  startEdit(plant: Plant) {
    this.editingPlant.set(plant);
  }

  cancelEdit() {
    this.editingPlant.set(null);
  }

  startDelete(plant: Plant) {
    this.deletePlant.set(plant);
  }

  doDelete() {
    const plant = this.deletePlant();
    if (!plant || this.deleting()) return;
    this.deleting.set(true);
    this.plantService.remove(plant.id)
      .subscribe({
        next: () => {
          // The card (and its ⋮) disappears: return focus to the page heading.
          const heading = this.headingEl();
          if (heading) this.menuTrigger.set(heading);
          this.deleting.set(false);
          this.deletePlant.set(null);
        },
        error: err => { console.error('Failed to remove plant:', err); this.deleting.set(false); this.toast.error('common.deleteFailed'); },
      });
  }

  /** Close the delete dialog; ignored while a delete is in flight. */
  cancelDelete() {
    if (this.deleting()) return;
    this.deletePlant.set(null);
  }

  // Archive one planting (harvest dialog, ratings optional)
  archivingPlant = signal<Plant | null>(null);
  harvestSaving = signal(false);
  private pageHeader = viewChild(PageHeaderComponent, { read: ElementRef });
  private sortBtn = viewChild<IconButtonComponent>('sortBtn');
  /** The page heading; dialogs take an element to return focus to. */
  private headingEl = () => this.pageHeader()?.nativeElement.querySelector('h1') as HTMLElement | null;

  startArchive(plant: Plant) {
    this.archivingPlant.set(plant);
  }

  saveHarvest(summary: HarvestSummaryInput | null) {
    const plant = this.archivingPlant();
    if (!plant || this.harvestSaving()) return;
    this.harvestSaving.set(true);
    this.plantService.archiveWithSummary(plant.id, summary).subscribe({
      next: () => {
        // The card (and its ⋮) disappears: return focus to the page heading.
        const heading = this.headingEl();
        if (heading) this.menuTrigger.set(heading);
        this.harvestSaving.set(false);
        this.archivingPlant.set(null);
      },
      error: err => { console.error('Failed to archive plant:', err); this.harvestSaving.set(false); this.toast.error('common.saveFailed'); },
    });
  }

  closeHarvest() {
    if (this.harvestSaving()) return;
    this.archivingPlant.set(null);
  }

  /** "Archive instead" in the delete dialog: close it, then open the archive dialog. */
  archiveInstead() {
    const plant = this.deletePlant();
    if (!plant || this.deleting()) return;
    this.deletePlant.set(null);
    // After the delete dialog has closed, so focus lands inside the archive sheet.
    queueMicrotask(() => this.archivingPlant.set(plant));
  }
}
