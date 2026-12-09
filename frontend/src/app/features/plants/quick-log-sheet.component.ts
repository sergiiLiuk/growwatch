import { DialogComponent } from '../../shared/components/dialog/dialog.component';
import { Component, signal, computed, inject, input, output, effect } from '@angular/core';
import { CheckboxDirective, InputDirective } from '../../shared/components/field/input.directive';
import { ToastService, reportFor } from '../../core/services/toast.service';
import { FormsModule } from '@angular/forms';
import { TranslocoDirective } from '@jsverse/transloco';
import { forkJoin } from 'rxjs';
import { Plant } from '../../core/services/plant.service';
import { PlantActionService, PlantActionType, PlantAction, HarvestUnit } from '../../core/services/plant-action.service';
import { parseAmount, validAmount } from '../../core/utils/harvest';
import { FieldComponent } from '../../shared/components/field/field.component';
import { PLANT_TYPE_STYLE } from '../../core/constants/plant-styles';
import { PLANT_ACTIONS, PLANT_ACTION_META } from '../../core/constants/plant-actions';
import { pluralKey } from '../../core/utils/plural';
import { PlaceService } from '../../core/services/place.service';
import { UsageService } from '../../core/services/usage.service';
import { bedGroups, isExactly } from '../../core/utils/bed-groups';

@Component({
  selector: 'app-quick-log-sheet',
  imports: [DialogComponent, FormsModule, TranslocoDirective, InputDirective, CheckboxDirective, FieldComponent],
  template: `
    <ng-container *transloco="let t">
      <app-dialog [open]="open()" variant="sheet" [title]="t('quickLog.title')" (closed)="close()">
        @if (lastLogged(); as last) {
          <div class="mb-3 flex items-center gap-3 bg-gw-green-light/40 border border-gw-green-light text-gw-green-dark rounded-xl px-3 py-2 text-caption">
            <span class="flex-1">✓ {{ t(pluralKey('quickLog.toast', last.actionIds.length), { verb: t(actionMetaFor(last.type).labelKey), n: last.actionIds.length }) }}</span>
            <button type="button" (click)="undoLast()"
                    class="btn-text">{{ t('quickLog.undo') }}</button>
          </div>
        }

        @if (!selectedAction()) {
          <!-- Step 1: pick action -->
          <p class="text-caption text-gw-muted mb-4">{{ t('quickLog.pickAction') }}</p>
          <div class="grid grid-cols-3 gap-2">
            @for (a of actions; track a.type) {
              <button type="button" (click)="pickAction(a.type)"
                      class="min-h-11 rounded-xl shadow-gw-sm hover:border-gw-green py-3 flex flex-col items-center gap-1 transition-colors">
                <span class="text-title leading-none">{{ a.emoji }}</span>
                <span class="text-caption font-medium text-gw-text">{{ t(a.labelKey) }}</span>
              </button>
            }
          </div>
        } @else {
          <!-- Step 2: select plants -->
          <div class="flex items-center justify-between mb-3">
            <div class="flex items-center gap-2 text-small text-gw-text">
              <span class="text-title">{{ selectedActionMeta().emoji }}</span>
              <span class="font-medium">{{ t(selectedActionMeta().labelKey) }}</span>
            </div>
            <button type="button" (click)="resetAction()" class="btn-text">
              {{ t('common.cancel') }}
            </button>
          </div>

          @if (groups().length > 0) {
            <!-- Log a whole bed in one tap: each chip selects exactly that bed's plantings -->
            <p class="text-caption text-gw-muted mb-2">{{ t('quickLog.bedHint') }}</p>
            <div class="flex flex-wrap gap-2 mb-3" role="group" [attr.aria-label]="t('quickLog.bedsLabel')" data-testid="quicklog-beds">
              <button type="button" (click)="selectAll()" [attr.aria-pressed]="allSelected()"
                      class="min-h-11 px-4 rounded-full border text-small transition-colors"
                      [class.border-gw-green-dark]="allSelected()" [class.bg-gw-green-light]="allSelected()" [class.text-gw-green-dark]="allSelected()"
                      [class.border-gw-border-strong]="!allSelected()" [class.text-gw-text]="!allSelected()">
                {{ t('quickLog.all') }} · {{ availablePlants().length }}
              </button>
              @for (g of groups(); track g.key) {
                <button type="button" (click)="selectBed(g.ids)" [attr.aria-pressed]="isBed(g.ids)" [attr.data-testid]="'quicklog-bed-' + g.key"
                        class="min-h-11 px-4 rounded-full border text-small transition-colors max-w-full"
                        [class.border-gw-green-dark]="isBed(g.ids)" [class.bg-gw-green-light]="isBed(g.ids)" [class.text-gw-green-dark]="isBed(g.ids)"
                        [class.border-gw-border-strong]="!isBed(g.ids)" [class.text-gw-text]="!isBed(g.ids)">
                  <span class="truncate">{{ g.key === 'none' ? t('quickLog.noBed') : g.label }}</span> · {{ g.ids.length }}
                </button>
              }
            </div>
          } @else {
            <p class="text-caption text-gw-muted mb-2">{{ t('quickLog.allSelectedHint') }}</p>
          }

          <div class="flex items-center gap-2 mb-3 text-caption">
            <button type="button" (click)="selectAll()"
                    class="btn-text">{{ t('quickLog.selectAll') }}</button>
            <span class="text-gw-muted">·</span>
            <button type="button" (click)="clearAll()"
                    class="btn-text">{{ t('quickLog.clear') }}</button>
          </div>

          <div class="shadow-gw-sm rounded-xl divide-y divide-gw-border max-h-64 overflow-y-auto">
            @for (p of availablePlants(); track p.id) {
              <label class="flex items-center gap-3 min-h-11 px-3 py-2.5 cursor-pointer hover:bg-gw-surface-muted transition-colors">
                <input type="checkbox" gwCheckbox [checked]="isSelected(p.id)" (change)="toggle(p.id)" />
                <span class="text-lead">{{ getEmoji(p.type) }}</span>
                <span class="flex-1 min-w-0">
                  <span class="block text-small text-gw-text line-clamp-2 break-words">{{ p.name }}</span>
                  @if (groups().length > 0 && bedName(p.bedId); as bed) { <span class="block text-caption text-gw-muted truncate">{{ bed }}</span> }
                </span>
                @if (p.code) {
                  <span class="text-caption text-gw-muted font-mono shrink-0">{{ p.code }}</span>
                }
              </label>
            }
          </div>

          @if (selectedAction() === 'note') {
            <textarea gwInput [(ngModel)]="noteText"
                      [attr.aria-label]="t('quickLog.notePlaceholder')"
                      [placeholder]="t('quickLog.notePlaceholder')"
                      rows="3"
                      class="mt-3 resize-none"></textarea>
            <p class="text-caption text-gw-muted mt-1">{{ t('quickLog.noteHint') }}</p>
          }

          @if (selectedAction() === 'harvest') {
            @if (selectedCount() === 1) {
              <div class="mt-3">
                <app-field label="harvestAmount.amountLabel" [error]="amountInvalid() ? (unit() === 'count' ? 'harvestAmount.wholeNumber' : 'harvestAmount.invalid') : null">
                  <input gwInput id="quick-harvest-amount" type="text" inputmode="decimal" autocomplete="off" maxlength="8"
                         [ngModel]="amountText()" (ngModelChange)="amountText.set($event)" />
                </app-field>
                <div class="flex gap-2 mt-2" role="group" [attr.aria-label]="t('harvestAmount.unitLabel')">
                  @for (u of units; track u) {
                    <button type="button" (click)="unit.set(u)" [attr.aria-pressed]="unit() === u"
                            class="min-h-11 px-4 rounded-full border text-body transition-colors"
                            [class.border-gw-green-dark]="unit() === u"
                            [class.bg-gw-green-light]="unit() === u"
                            [class.text-gw-green-dark]="unit() === u"
                            [class.border-gw-border-strong]="unit() !== u"
                            [class.text-gw-text]="unit() !== u">
                      {{ t('harvestAmount.unit.' + u) }}
                    </button>
                  }
                </div>
              </div>
            } @else {
              <p class="text-caption text-gw-muted mt-3">{{ t('harvestAmount.quickLogOne') }}</p>
            }
          }
        }

        @if (selectedAction()) {
          <div dialog-actions>
            <button type="button" (click)="confirm()"
                    [disabled]="selectedCount() === 0 || saving() || (selectedAction() === 'harvest' && selectedCount() === 1 && amountInvalid())"
                    class="btn-primary w-full">
              {{ saving()
                  ? t('quickLog.logging')
                  : t(pluralKey('quickLog.logForN', selectedCount()), { action: t(selectedActionMeta().labelKey), n: selectedCount() }) }}
            </button>
          </div>
        }
      </app-dialog>
    </ng-container>
  `,
})
export class QuickLogSheetComponent {
  readonly pluralKey = pluralKey;
  private actionService = inject(PlantActionService);
  private toast = inject(ToastService);
  private places = inject(PlaceService);
  private usage = inject(UsageService);

  open = input.required<boolean>();
  plants = input.required<Plant[]>();
  closed = output<void>();
  logged = output<{ verb: string; actionIds: string[]; type: PlantActionType }>();

  readonly actions = PLANT_ACTIONS;

  selectedAction = signal<PlantActionType | null>(null);
  selectedIds = signal<Set<string>>(new Set());
  noteText = '';
  saving = signal(false);
  readonly units: HarvestUnit[] = ['count', 'kg'];
  amountText = signal('');
  unit = signal<HarvestUnit>('count');
  amountInvalid = computed(() => !validAmount(parseAmount(this.amountText()), this.unit()));

  /** Most recent batch — drives the inline success banner with Undo. */
  lastLogged = signal<{ type: PlantActionType; actionIds: string[] } | null>(null);
  private lastLoggedTimer?: ReturnType<typeof setTimeout>;

  actionMetaFor(type: PlantActionType) {
    return PLANT_ACTION_META[type];
  }

  undoLast() {
    const last = this.lastLogged();
    if (!last) return;
    last.actionIds.forEach(id => this.actionService.remove(id).subscribe({
      error: err => { console.error('Failed to undo quick log:', err); this.toast.error('common.deleteFailed'); },
    }));
    this.clearLastLogged();
  }

  private clearLastLogged() {
    clearTimeout(this.lastLoggedTimer);
    this.lastLogged.set(null);
  }

  /** Every active (non-archived) planting is batch-targetable. */
  availablePlants = computed(() =>
    this.plants().filter(p => !p.archived)
  );

  selectedActionMeta = computed(() => {
    const t = this.selectedAction();
    return t ? PLANT_ACTION_META[t] : PLANT_ACTIONS[0];
  });

  selectedCount = computed(() => this.selectedIds().size);

  /** Beds that hold an active planting, for one-tap selection. Empty when the user doesn't use beds. */
  groups = computed(() => bedGroups(this.availablePlants(), this.places.beds()));
  allSelected = computed(() => isExactly(this.selectedIds(), this.availablePlants().map(p => p.id)));

  isBed(ids: string[]): boolean { return isExactly(this.selectedIds(), ids); }

  selectBed(ids: string[]) {
    this.selectedIds.set(new Set(ids));
    this.usage.track('plants.quickLogBed');
  }

  bedName(bedId: string | null | undefined): string | null {
    return bedId ? this.places.bedById().get(bedId)?.name ?? null : null;
  }

  constructor() {
    this.places.load();
    // Reset state when the sheet opens; pre-select all available plants.
    effect(() => {
      if (this.open()) {
        this.selectedAction.set(null);
        this.selectedIds.set(new Set(this.availablePlants().map(p => p.id)));
        this.noteText = ''; this.amountText.set('');
        this.saving.set(false);
        this.clearLastLogged();
      }
    });
  }

  getEmoji(type: string): string {
    return (PLANT_TYPE_STYLE as Record<string, { emoji: string }>)[type]?.emoji ?? '🌿';
  }

  pickAction(type: PlantActionType) {
    this.selectedAction.set(type);
    // Re-seed selection to all in case user opened/closed step earlier.
    this.selectedIds.set(new Set(this.availablePlants().map(p => p.id)));
  }

  resetAction() {
    this.selectedAction.set(null);
  }

  isSelected(id: string): boolean {
    return this.selectedIds().has(id);
  }

  toggle(id: string) {
    this.selectedIds.update(s => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  selectAll() {
    this.selectedIds.set(new Set(this.availablePlants().map(p => p.id)));
  }

  clearAll() {
    this.selectedIds.set(new Set());
  }

  close() {
    if (this.saving()) return;
    this.closed.emit();
  }

  confirm() {
    const type = this.selectedAction();
    if (!type) return;
    const ids = Array.from(this.selectedIds());
    if (ids.length === 0) return;
    const note = type === 'note' ? this.noteText.trim() || undefined : undefined;
    const harvest = type === 'harvest' && ids.length === 1 && !this.amountInvalid()
      ? { amount: parseAmount(this.amountText()), unit: this.unit() }
      : null;
    this.saving.set(true);
    forkJoin(ids.map(id => this.actionService.log(id, type, note, harvest))).subscribe({
      next: (results: PlantAction[]) => {
        this.saving.set(false);
        const actionIds = results.map(r => r.id);
        this.logged.emit({ verb: type, actionIds, type });
        // Keep the sheet open. Jump back to the action picker but preserve the
        // plant selection so the user can do another batch (e.g. water → fertilize
        // for the same set). Inline banner with Undo auto-dismisses in 5s.
        this.lastLogged.set({ type, actionIds });
        this.selectedAction.set(null);
        this.noteText = ''; this.amountText.set('');
        clearTimeout(this.lastLoggedTimer);
        this.lastLoggedTimer = setTimeout(() => this.lastLogged.set(null), 5000);
      },
      error: err => {
        console.error('Quick-log failed:', err);
        this.saving.set(false);
        this.toast.error('common.saveFailed', undefined, reportFor('logCare', err));
      },
    });
  }
}
