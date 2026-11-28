import { DialogComponent } from '../../shared/components/dialog/dialog.component';
import { Component, signal, inject, computed, HostListener, viewChild, ElementRef } from '@angular/core';
import { ToastService } from '../../core/services/toast.service';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { PlantService, Plant, PlantType, HarvestSummaryInput } from '../../core/services/plant.service';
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

@Component({
  selector: 'app-plants',
  imports: [LoadingComponent, DialogComponent, FormsModule, PlantEditModalComponent, QuickLogSheetComponent, RouterLink, EmptyStateComponent, IconComponent, PullToRefreshDirective, TranslocoDirective, LoadErrorComponent, HarvestSummaryModalComponent],
  template: `
    <div class="max-w-lg mx-auto px-4 pb-6" gwPullToRefresh (gwPullRefresh)="plantService.reload()" *transloco="let t">

      <!-- Sticky top: title + actions + search + type filter -->
      <div class="sticky top-0 z-30 -mx-4 px-4 pt-5 pb-3 bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/70">

      <!-- Header: title full width; actions below it under 640px -->
      <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
        <div class="min-w-0">
          <h1 #pageHeading tabindex="-1" class="text-[18px] font-medium text-gray-800 outline-none">{{ t('plants.myPlants') }}</h1>
          @if (!(plantsLoading() && plants().length === 0)) {
            <p class="text-[11px] text-gw-muted mt-0.5">
              {{ t(pluralKey('plants.plantCount', plants().length), { n: plants().length }) }}
            </p>
          }
        </div>
        <div class="flex flex-wrap items-center gap-2">
          @if (plants().length > 0) {
            <button type="button" (click)="toggleSelectMode()" class="btn-secondary whitespace-nowrap">
              {{ selectMode() ? t('common.cancel') : t('plants.select') }}
            </button>
            <button type="button" (click)="quickLogOpen.set(true)" class="btn-secondary whitespace-nowrap">
              {{ t('quickLog.button') }}
            </button>
          }
          <a routerLink="/plants/new" class="btn-primary whitespace-nowrap">
            {{ t('plants.addPlantingButton') }}
          </a>
        </div>
      </div>

      <!-- Search + sort -->
      @if (plants().length > 0) {
        <div class="flex items-center gap-2 mb-3 relative">
          <div class="flex-1 relative">
            <span class="absolute left-3 top-1/2 -translate-y-1/2 text-gw-muted">
              <app-icon name="search" class="w-4 h-4" />
            </span>
            <input type="text" [ngModel]="search()" (ngModelChange)="search.set($event)"
                   [placeholder]="t('plants.searchPlaceholder')"
                   class="w-full pl-10 pr-9 py-2.5 bg-white shadow-gw-sm rounded-xl text-[13px] outline-none focus:border-gw-green transition-colors" />
            @if (search()) {
              <button type="button" (click)="search.set('')"
                      [attr.aria-label]="t('plants.clearSearch')"
                      class="absolute right-2.5 top-1/2 -translate-y-1/2 w-6 h-6 flex items-center justify-center text-gw-muted hover:text-gw-text rounded-full hover:bg-gray-100 transition-colors">
                <app-icon name="x" class="w-3.5 h-3.5" />
              </button>
            }
          </div>
          <button (click)="sortMenuOpen.set(!sortMenuOpen()); $event.stopPropagation()"
                  class="w-10 h-10 flex items-center justify-center bg-white shadow-gw-sm rounded-xl text-gray-500 hover:border-gray-300 transition-colors shrink-0">
            <app-icon name="sliders" class="w-4 h-4" />
          </button>
          @if (sortMenuOpen()) {
            <div class="absolute right-0 top-12 z-50 bg-white rounded-xl shadow-gw-sm w-44 py-1"
                 style="box-shadow: 0 2px 12px rgba(0,0,0,0.08)"
                 (click)="$event.stopPropagation()">
              @for (opt of sortOptions; track opt.value) {
                <button (click)="setSort(opt.value)"
                        class="w-full flex items-center justify-between gap-3 px-4 py-2.5 text-[13px] text-gray-700 hover:bg-gray-50 transition-colors">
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
          <button (click)="typeFilter.set('all')"
                  class="shrink-0 text-[12px] px-3 py-1.5 rounded-full border-[0.5px] transition-colors"
                  [class.bg-gw-green]="typeFilter() === 'all'"
                  [class.text-white]="typeFilter() === 'all'"
                  [class.border-gw-green]="typeFilter() === 'all'"
                  [class.bg-white]="typeFilter() !== 'all'"
                  [class.text-gray-600]="typeFilter() !== 'all'"
                  [class.border-gray-200]="typeFilter() !== 'all'">
            {{ t('plants.filterAll') }} · {{ plants().length }}
          </button>
          @for (entry of availableTypes(); track entry.type) {
            <button (click)="typeFilter.set(entry.type)"
                    class="shrink-0 text-[12px] px-3 py-1.5 rounded-full border-[0.5px] flex items-center gap-1.5 transition-colors"
                    [class.bg-gw-green]="typeFilter() === entry.type"
                    [class.text-white]="typeFilter() === entry.type"
                    [class.border-gw-green]="typeFilter() === entry.type"
                    [class.bg-white]="typeFilter() !== entry.type"
                    [class.text-gray-600]="typeFilter() !== entry.type"
                    [class.border-gray-200]="typeFilter() !== entry.type">
              <span>{{ getStyle(entry.type).emoji }}</span>
              <span>{{ getTypeLabel(entry.type) }}</span>
              <span class="opacity-60">{{ entry.count }}</span>
            </button>
          }
        </div>
      }

      <!-- /sticky wrapper -->
      </div>

      <!-- Empty state -->
      @if (plantsError() && plants().length === 0) {
        <app-load-error (retry)="plantService.reload()" />
      } @else if (plantsLoading() && plants().length === 0) {
        <app-loading />
      } @else if (!plantsLoading() && plants().length === 0) {
        <app-empty-state emoji="🌱" [title]="t('plants.noPlantsYet')"
                         [subtitle]="t('plants.noPlantsSubtitle')" />
        <div class="flex justify-center -mt-8">
          <a routerLink="/plants/new"
             class="min-h-11 px-5 rounded-xl bg-gw-green-dark text-white text-[14px] font-medium flex items-center">
            {{ t('plants.addFirstPlanting') }}
          </a>
        </div>
      }

      @if (plants().length > 0 && visiblePlants().length === 0) {
        <p class="text-[12px] text-gw-muted text-center py-6">{{ t('plants.noMatches') }}</p>
      }

      <!-- Plant list -->
      <div class="flex flex-col gap-2">
        @for (plant of visiblePlants(); track plant.id) {
          <div class="relative">
            <!-- Card -->
            <div class="bg-white shadow-gw-sm rounded-xl p-4 flex items-center gap-3 cursor-pointer hover:border-gray-300 transition-colors"
                 (click)="navigateTo(plant.id)">
              @if (selectMode()) {
                <span class="w-5 h-5 rounded-md border flex items-center justify-center shrink-0"
                      [class.bg-gw-green]="selectedIds().has(plant.id)"
                      [class.border-gw-green]="selectedIds().has(plant.id)"
                      [class.border-gray-300]="!selectedIds().has(plant.id)">
                  @if (selectedIds().has(plant.id)) { <app-icon name="check" class="w-3.5 h-3.5 text-white" /> }
                </span>
              }
              <div class="w-11 h-11 rounded-full flex items-center justify-center shrink-0 text-xl"
                   [class]="getStyle(plant.type).bg">
                {{ getStyle(plant.type).emoji }}
              </div>
              <div class="flex-1 min-w-0">
                <div class="font-medium text-[14px] text-gray-900 truncate">{{ plant.name }}</div>
                <div class="text-[11px] text-gw-muted mt-0.5">
                  {{ t(pluralKey('plants.plantCount', plant.count), { n: plant.count }) }}
                  · <span class="whitespace-nowrap">{{ t('plants.plantedOnDate', { date: plantedLabel(plant) }) }}</span>
                </div>
              </div>
              @if (!selectMode()) {
              <div class="flex items-center gap-2 shrink-0">
                <button type="button" (click)="$event.stopPropagation(); toggleMenu(plant.id, $event.currentTarget)"
                        [attr.aria-label]="t('plants.moreActions')" [attr.aria-expanded]="menuOpenId() === plant.id"
                        class="w-11 h-11 -m-2 flex items-center justify-center text-gw-muted hover:text-gw-text rounded-lg hover:bg-gray-50 transition-colors">
                  <app-icon name="dots-vertical" class="w-4 h-4" />
                </button>
              </div>
              }
            </div>

            <!-- Floating popover: Edit · Archive · Delete permanently (red, last) -->
            @if (menuOpenId() === plant.id) {
              <div class="absolute right-0 top-full mt-1 z-[50] bg-white rounded-xl shadow-gw-sm w-52 py-1"
                   style="box-shadow: 0 2px 12px rgba(0,0,0,0.08)">
                <button type="button" (click)="startEdit(plant)"
                        class="w-full flex items-center gap-3 px-4 py-3 text-[14px] text-gw-text hover:bg-gray-50 transition-colors">
                  <app-icon name="pencil-square" class="w-4 h-4" />
                  {{ t('plants.editPlant') }}
                </button>
                <button type="button" (click)="startArchive(plant)"
                        class="w-full flex items-center gap-3 px-4 py-3 text-[14px] text-gw-text hover:bg-gray-50 transition-colors">
                  <app-icon name="archive" class="w-4 h-4" />
                  {{ t('plants.archive') }}
                </button>
                <button type="button" (click)="startDelete(plant)"
                        class="w-full flex items-center gap-3 px-4 py-3 text-[14px] text-gw-red-dark hover:bg-gw-red-light transition-colors">
                  <app-icon name="trash-simple" class="w-4 h-4" />
                  {{ t('plants.deletePermanently') }}
                </button>
              </div>
            }
          </div>
        }
      </div>

      <!-- Add another — bottom CTA -->
      @if (plants().length > 0) {
        <a routerLink="/plants/new"
           class="block w-full mt-3 py-4 text-center text-[13px] text-gray-500 hover:text-gray-700 border-t border-dashed border-gray-200 transition-colors">
          {{ t('plants.addAnotherPlanting') }}
        </a>
      }
    </div>

    @if (selectMode()) {
      <div class="fixed inset-x-0 bottom-20 lg:bottom-6 z-[55] flex justify-center px-4" *transloco="let t">
        <button (click)="confirmArchiveOpen.set(true)" [disabled]="selectedIds().size === 0"
                class="bg-gw-green text-white text-[13px] font-medium px-6 py-3 rounded-xl shadow-gw-md hover:bg-gw-green-dark disabled:opacity-40 disabled:cursor-not-allowed transition-colors">
          {{ t('plants.archiveSelected', { n: selectedIds().size }) }}
        </button>
      </div>
    }

    <ng-container *transloco="let t">
      <app-dialog [open]="confirmArchiveOpen()"
                  [title]="t(pluralKey('plants.archiveConfirmTitle', selectedIds().size), { n: selectedIds().size })"
                  [subtitle]="t('plants.archiveConfirmBody')"
                  (closed)="cancelArchive()">
        <div dialog-actions class="flex gap-3">
          <button type="button" (click)="cancelArchive()" class="btn-secondary flex-1">{{ t('common.cancel') }}</button>
          <button type="button" (click)="archiveSelected()" [disabled]="archiving()" class="btn-primary flex-1">
            {{ archiving() ? t('plants.archiving') : t('plants.archiveConfirm') }}
          </button>
        </div>
      </app-dialog>
    </ng-container>

    <!-- Quick log sheet (handles its own inline success banner + undo) -->
    <app-quick-log-sheet [open]="quickLogOpen()" [plants]="plants()"
                         (closed)="quickLogOpen.set(false)" />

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
          <div class="flex gap-3">
            <button type="button" (click)="cancelDelete()" [disabled]="deleting()" class="btn-secondary flex-1">{{ t('common.cancel') }}</button>
            <button type="button" (click)="doDelete()" [disabled]="deleting()" class="btn-danger flex-1">
              {{ deleting() ? t('plants.deleting') : t('common.delete') }}
            </button>
          </div>
        </div>
      </app-dialog>
    </ng-container>
  `,
})
export class PlantsComponent {
  readonly pluralKey = pluralKey;
  plantService = inject(PlantService);
  private router = inject(Router);
  private toast = inject(ToastService);
  private transloco = inject(TranslocoService);
  plants = this.plantService.plants;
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

  toggleMenu(plantId: string, trigger?: EventTarget | null) {
    if (trigger instanceof HTMLElement) this.menuTrigger.set(trigger);
    this.menuOpenId.update(id => id === plantId ? null : plantId);
  }

  navigateTo(id: string) {
    if (this.selectMode()) { this.toggleSelected(id); return; }
    this.router.navigate(['/plants', id]);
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
          const heading = this.pageHeading()?.nativeElement;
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
  private pageHeading = viewChild<ElementRef<HTMLElement>>('pageHeading');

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
        const heading = this.pageHeading()?.nativeElement;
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
