import { Component, signal, inject, computed, HostListener } from '@angular/core';
import { ToastService } from '../../core/services/toast.service';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { PlantService, Plant, PlantType } from '../../core/services/plant.service';
import { PlantEditModalComponent } from './plant-edit-modal.component';
import { QuickLogSheetComponent } from './quick-log-sheet.component';
import { PLANT_TYPE_STYLE } from '../../core/constants/plant-styles';
import { PullToRefreshDirective } from '../../shared/directives/pull-to-refresh.directive';
import { StatusBadgeComponent } from '../../shared/components/atoms/status-badge.component';
import { EmptyStateComponent } from '../../shared/components/atoms/empty-state.component';
import { IconComponent } from '../../shared/components/atoms/icon.component';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { formatPlantedDate } from '../../core/utils/planting';
import { LoadErrorComponent } from '../../shared/components/atoms/load-error.component';

@Component({
  selector: 'app-plants',
  imports: [FormsModule, PlantEditModalComponent, QuickLogSheetComponent, RouterLink, StatusBadgeComponent, EmptyStateComponent, IconComponent, PullToRefreshDirective, TranslocoDirective, LoadErrorComponent],
  template: `
    <div class="max-w-lg mx-auto px-4 pb-6" gwPullToRefresh (gwPullRefresh)="plantService.reload()" *transloco="let t">

      <!-- Sticky top: title + actions + search + type filter -->
      <div class="sticky top-0 z-30 -mx-4 px-4 pt-5 pb-3 bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/70">

      <!-- Header -->
      <div class="flex items-center justify-between mb-4">
        <div>
          <h1 class="text-[18px] font-medium text-gray-800">{{ t('plants.myPlants') }}</h1>
          <p class="text-[11px] text-gray-400 mt-0.5">
            {{ plants().length === 1 ? t('plants.plantCountOne') : t('plants.plantCount', { n: plants().length }) }}
            @if (plants().length > 0) { · {{ t('plants.allMonitored') }} }
          </p>
        </div>
        <div class="flex items-center gap-2">
          @if (plants().length > 0) {
            <button (click)="toggleSelectMode()"
                    class="text-[13px] bg-white shadow-gw-sm text-gray-700 px-4 py-2 rounded-xl hover:bg-gray-50 transition-colors">
              {{ selectMode() ? t('common.cancel') : t('plants.select') }}
            </button>
          }
          @if (plants().length > 0) {
            <button (click)="quickLogOpen.set(true)"
                    class="text-[13px] bg-gw-green text-white px-4 py-2 rounded-xl hover:bg-gw-green-dark transition-colors">
              {{ t('quickLog.button') }}
            </button>
          }
          <a routerLink="/plants/new"
             class="text-[13px] bg-white shadow-gw-sm text-gray-700 px-4 py-2 rounded-xl hover:bg-gray-50 transition-colors">
            {{ t('plants.addPlantingButton') }}
          </a>
        </div>
      </div>

      <!-- Search + sort -->
      @if (plants().length > 0) {
        <div class="flex items-center gap-2 mb-3 relative">
          <div class="flex-1 relative">
            <span class="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400">
              <app-icon name="search" class="w-4 h-4" />
            </span>
            <input type="text" [ngModel]="search()" (ngModelChange)="search.set($event)"
                   [placeholder]="t('plants.searchPlaceholder')"
                   class="w-full pl-10 pr-9 py-2.5 bg-white shadow-gw-sm rounded-xl text-[13px] outline-none focus:border-gw-green transition-colors" />
            @if (search()) {
              <button type="button" (click)="search.set('')"
                      [attr.aria-label]="t('plants.clearSearch')"
                      class="absolute right-2.5 top-1/2 -translate-y-1/2 w-6 h-6 flex items-center justify-center text-gray-400 hover:text-gray-600 rounded-full hover:bg-gray-100 transition-colors">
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
        <p class="text-[12px] text-gray-400 text-center py-6">{{ t('plants.noMatches') }}</p>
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
                <div class="text-[11px] text-gray-400 mt-0.5">
                  {{ plant.count === 1 ? t('plants.plantCountOne') : t('plants.plantCount', { n: plant.count }) }}
                  · <span class="whitespace-nowrap">{{ t('plants.plantedOnDate', { date: plantedLabel(plant) }) }}</span>
                </div>
              </div>
              @if (!selectMode()) {
              <div class="flex items-center gap-2 shrink-0">
                <app-status-badge [label]="plant.monitored ? t('plants.monitored') : t('plants.paused')"
                                  [variant]="plant.monitored ? 'green' : 'gray'" />
                <button (click)="$event.stopPropagation(); toggleMenu(plant.id)"
                        class="w-7 h-7 flex items-center justify-center text-gray-300 hover:text-gray-500 rounded-lg hover:bg-gray-50 transition-colors">
                  <app-icon name="dots-vertical" class="w-[14px] h-[14px]" />
                </button>
              </div>
              }
            </div>

            <!-- Floating popover -->
            @if (menuOpenId() === plant.id) {
              <div class="absolute right-0 top-full mt-1 z-[50] bg-white rounded-xl shadow-gw-sm w-44 py-1"
                   style="box-shadow: 0 2px 12px rgba(0,0,0,0.08)">
                <button (click)="startEdit(plant)"
                        class="w-full flex items-center gap-3 px-4 py-3 text-[13px] text-gray-700 hover:bg-gray-50 transition-colors">
                  <app-icon name="pencil-square" class="w-[14px] h-[14px]" />
                  {{ t('plants.editPlant') }}
                </button>
                <button (click)="toggleMonitored(plant)"
                        class="w-full flex items-center gap-3 px-4 py-3 text-[13px] text-gray-700 hover:bg-gray-50 transition-colors">
                  <app-icon [name]="plant.monitored ? 'pause' : 'play'" class="w-[14px] h-[14px]" />
                  {{ plant.monitored ? t('plants.pauseMonitoring') : t('plants.resumeMonitoring') }}
                </button>
                <button (click)="startDelete(plant)"
                        class="w-full flex items-center gap-3 px-4 py-3 text-[13px] text-gw-red hover:bg-gw-red-light transition-colors">
                  <app-icon name="trash-simple" class="w-[14px] h-[14px]" />
                  {{ t('plants.removePlant') }}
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

    @if (confirmArchiveOpen()) {
      <div class="fixed inset-0 z-[60] bg-black/40 flex items-center justify-center px-4"
           (click)="confirmArchiveOpen.set(false)" *transloco="let t">
        <div class="w-full max-w-sm bg-white rounded-xl shadow-gw-sm p-6 text-center" (click)="$event.stopPropagation()">
          <div class="w-14 h-14 bg-gw-green-light rounded-full flex items-center justify-center mx-auto mb-4">
            <app-icon name="archive" class="w-[22px] h-[22px] text-gw-green-dark" />
          </div>
          <h2 class="text-[16px] font-medium text-gray-900 mb-2">{{ t('plants.archiveConfirmTitle', { n: selectedIds().size }) }}</h2>
          <p class="text-[13px] text-gray-500 mb-6 leading-relaxed">{{ t('plants.archiveConfirmBody') }}</p>
          <div class="flex gap-3">
            <button (click)="confirmArchiveOpen.set(false)"
                    class="flex-1 py-3 text-[13px] text-gray-700 bg-white shadow-gw-sm rounded-xl hover:bg-gray-50 transition-colors">
              {{ t('common.cancel') }}
            </button>
            <button (click)="archiveSelected()" [disabled]="archiving()"
                    class="flex-1 py-3 text-[13px] text-white bg-gw-green rounded-xl hover:bg-gw-green-dark disabled:opacity-40 transition-colors font-medium">
              {{ archiving() ? t('plants.archiving') : t('plants.archiveConfirm') }}
            </button>
          </div>
        </div>
      </div>
    }

    <!-- Quick log sheet (handles its own inline success banner + undo) -->
    <app-quick-log-sheet [open]="quickLogOpen()" [plants]="plants()"
                         (closed)="quickLogOpen.set(false)" />

    <!-- Edit plant modal -->
    <app-plant-edit-modal [plant]="editingPlant()" (saved)="cancelEdit()" (cancelled)="cancelEdit()" />

    <!-- Delete confirmation modal -->
    @if (deletePlant()) {
      <div class="fixed inset-0 z-[60] bg-black/40 flex items-center justify-center px-4"
           (click)="cancelDelete()" *transloco="let t">
        <div class="w-full max-w-sm bg-white rounded-xl shadow-gw-sm p-6 text-center"
             (click)="$event.stopPropagation()">
          <div class="w-14 h-14 bg-gw-red-light rounded-full flex items-center justify-center mx-auto mb-4">
            <app-icon name="trash-simple" class="w-[22px] h-[22px] text-gw-red" />
          </div>
          <h2 class="text-[16px] font-medium text-gray-900 mb-2">{{ t('plants.removeTitle', { name: deletePlant()!.name }) }}</h2>
          <p class="text-[13px] text-gray-500 mb-6 leading-relaxed">
            {{ t('plants.removeBody', { name: deletePlant()!.name }) }}
          </p>
          <div class="flex gap-3">
            <button (click)="cancelDelete()"
                    class="flex-1 py-3 text-[13px] text-gray-700 bg-white shadow-gw-sm rounded-xl hover:bg-gray-50 transition-colors">
              {{ t('plants.keepIt') }}
            </button>
            <button (click)="doDelete()"
                    [disabled]="deleting()"
                    class="flex-1 py-3 text-[13px] text-white bg-gw-red rounded-xl hover:bg-gw-red-dark disabled:opacity-40 transition-colors font-medium">
              {{ deleting() ? t('plants.removing') : t('common.remove') }}
            </button>
          </div>
        </div>
      </div>
    }
  `,
})
export class PlantsComponent {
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

  toggleMenu(plantId: string) {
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

  toggleMonitored(plant: Plant) {
    this.plantService.setMonitored(plant.id, !plant.monitored).subscribe({
      error: err => { console.error('Failed to update plant:', err); this.toast.error('common.saveFailed'); },
    });
  }

  startDelete(plant: Plant) {
    this.deletePlant.set(plant);
  }

  doDelete() {
    const plant = this.deletePlant();
    if (!plant) return;
    this.deleting.set(true);
    this.plantService.remove(plant.id)
      .subscribe({
        next: () => this.cancelDelete(),
        error: err => { console.error('Failed to remove plant:', err); this.deleting.set(false); this.toast.error('common.deleteFailed'); },
      });
  }

  cancelDelete() {
    this.deletePlant.set(null);
    this.deleting.set(false);
  }
}
