import { DialogComponent } from '../../shared/components/dialog/dialog.component';
import { Component, signal, computed, inject, input, output, effect } from '@angular/core';
import { CheckboxDirective, InputDirective } from '../../shared/components/field/input.directive';
import { ToastService, reportFor } from '../../core/services/toast.service';
import { FormsModule } from '@angular/forms';
import { TranslocoDirective } from '@jsverse/transloco';
import { forkJoin } from 'rxjs';
import { Plant } from '../../core/services/plant.service';
import { PlantActionService, PlantActionType, PlantAction } from '../../core/services/plant-action.service';
import { PLANT_TYPE_STYLE } from '../../core/constants/plant-styles';
import { PLANT_ACTIONS, PLANT_ACTION_META } from '../../core/constants/plant-actions';
import { pluralKey } from '../../core/utils/plural';

@Component({
  selector: 'app-quick-log-sheet',
  imports: [DialogComponent, FormsModule, TranslocoDirective, InputDirective, CheckboxDirective],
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

          <p class="text-caption text-gw-muted mb-2">{{ t('quickLog.allSelectedHint') }}</p>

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
                <span class="flex-1 text-small text-gw-text truncate">{{ p.name }}</span>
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
        }

        @if (selectedAction()) {
          <div dialog-actions>
            <button type="button" (click)="confirm()"
                    [disabled]="selectedCount() === 0 || saving()"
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

  open = input.required<boolean>();
  plants = input.required<Plant[]>();
  closed = output<void>();
  logged = output<{ verb: string; actionIds: string[]; type: PlantActionType }>();

  readonly actions = PLANT_ACTIONS;

  selectedAction = signal<PlantActionType | null>(null);
  selectedIds = signal<Set<string>>(new Set());
  noteText = '';
  saving = signal(false);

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

  constructor() {
    // Reset state when the sheet opens; pre-select all available plants.
    effect(() => {
      if (this.open()) {
        this.selectedAction.set(null);
        this.selectedIds.set(new Set(this.availablePlants().map(p => p.id)));
        this.noteText = '';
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
    this.saving.set(true);
    forkJoin(ids.map(id => this.actionService.log(id, type, note))).subscribe({
      next: (results: PlantAction[]) => {
        this.saving.set(false);
        const actionIds = results.map(r => r.id);
        this.logged.emit({ verb: type, actionIds, type });
        // Keep the sheet open. Jump back to the action picker but preserve the
        // plant selection so the user can do another batch (e.g. water → fertilize
        // for the same set). Inline banner with Undo auto-dismisses in 5s.
        this.lastLogged.set({ type, actionIds });
        this.selectedAction.set(null);
        this.noteText = '';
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
