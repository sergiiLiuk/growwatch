import { Component, computed, effect, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import dayjs from 'dayjs';
import { PLANT_ACTIONS, PLANT_ACTION_META } from '../../../core/constants/plant-actions';
import { PlantActionType } from '../../../core/services/plant-action.service';
import { PlantNoteModalComponent } from '../plant-note-modal.component';
import { HarvestAmountSheetComponent } from '../harvest-amount-sheet.component';
import { HarvestAmountInput } from '../../../core/services/plant-action.service';
import { lastHarvestUnit } from '../../../core/utils/harvest';
import { PlantPageStore } from './plant-page.store';

/**
 * "Log care": six tiles. A tap logs at once (Note opens the note sheet); a
 * tile is ignored while its request is in flight (aria-busy). After a log,
 * an inline bar offers Undo for 5 seconds.
 */
@Component({
  selector: 'app-log-care',
  imports: [TranslocoDirective, PlantNoteModalComponent, HarvestAmountSheetComponent],
  template: `
    <section class="mb-4" aria-labelledby="log-care-heading" *transloco="let t">
      <h2 id="log-care-heading" class="text-caption text-gw-muted mb-2 font-medium uppercase tracking-wide">{{ t('plantDetail.logAction') }}</h2>
      <div class="bg-white shadow-gw-sm rounded-2xl p-3">
        <div class="grid grid-cols-3 gap-2">
          @for (a of tiles(); track a.type) {
            <button type="button" [id]="'log-tile-' + a.type" (click)="tap(a.type)" [attr.aria-busy]="store.busy().has(a.type)"
                    class="rounded-xl border-[0.5px] py-3 flex flex-col items-center gap-1 transition-colors"
                    [class]="a.highlighted ? a.activeClass : 'border-gw-border hover:border-gw-border-strong bg-white'">
              <span class="text-title leading-none" aria-hidden="true">{{ a.emoji }}</span>
              <span class="text-caption font-medium text-gw-text">{{ t(a.labelKey) }}</span>
              <span class="text-caption text-gw-muted">{{ a.subtitle }}</span>
            </button>
          }
        </div>
        <div aria-live="polite">
          @if (store.lastLogged(); as last) {
            <div class="mt-3 flex items-center gap-2 rounded-xl bg-gw-green-light/50 pl-3 text-small text-gw-green-dark">
              <span aria-hidden="true">{{ emoji(last.type) }}</span>
              <span>{{ t('plantDetail.logged.' + last.type) }}</span>
              <span aria-hidden="true">·</span>
              <button type="button" id="log-undo" (click)="undo()" class="btn-text font-medium underline underline-offset-2">
                {{ t('common.undo') }}
              </button>
            </div>
          }
        </div>
      </div>
    </section>

    <app-plant-note-modal [open]="store.noteRequested()"
                          (saved)="saveNote($event)"
                          (cancelled)="store.noteRequested.set(false)" />

    <app-harvest-amount-sheet [open]="store.harvestRequested()" mode="log" [initialUnit]="harvestUnit()"
                              (saved)="saveHarvest($event)" (cancelled)="store.harvestRequested.set(false)" />
  `,
})
export class LogCareComponent {
  readonly store = inject(PlantPageStore);
  private transloco = inject(TranslocoService);
  private lang = toSignal(this.transloco.langChanges$, { initialValue: this.transloco.getActiveLang() });

  /** Tiles with "today / yesterday / 3d / Never" under each; the most recent action is highlighted. */
  readonly tiles = computed(() => {
    this.lang();
    const actions = this.store.actions();
    const subtitle = (type: PlantActionType): string => {
      if (type === 'note') return this.transloco.translate('plantDetail.action.add');
      const last = actions.find(a => a.type === type);
      if (!last) return this.transloco.translate('plantDetail.never');
      const days = dayjs().startOf('day').diff(dayjs(last.createdAt).startOf('day'), 'day');
      if (days <= 0) return this.transloco.translate('plantDetail.today');
      if (days === 1) return this.transloco.translate('plantDetail.yesterday');
      return this.transloco.translate('plantDetail.daysAgoShort', { n: days });
    };
    const mostRecent = actions[0]?.type;
    return PLANT_ACTIONS.map(a => ({ ...a, subtitle: subtitle(a.type), highlighted: a.type === mostRecent }));
  });

  constructor() {
    // When the bar times out while Undo has focus, keep focus on the page: move it to the tile that was logged.
    let previous: PlantActionType | null = null;
    effect(() => {
      const type = this.store.lastLogged()?.type ?? null;
      if (previous && !type && document.activeElement?.id === 'log-undo') this.focusTile(previous);
      previous = type;
    });
  }

  undo() {
    const last = this.store.lastLogged();
    if (last) this.focusTile(last.type);
    this.store.undo();
  }

  private focusTile(type: PlantActionType) {
    document.getElementById('log-tile-' + type)?.focus();
  }

  /** The unit last used on this planting, so a repeat harvest needs one tap less. */
  readonly harvestUnit = computed(() => lastHarvestUnit(this.store.actions()));

  tap(type: PlantActionType) {
    if (type === 'note') {
      this.store.noteRequested.set(true);
      return;
    }
    if (type === 'harvest') {
      this.store.harvestRequested.set(true);
      return;
    }
    this.store.log(type);
  }

  saveNote(text: string) {
    this.store.noteRequested.set(false);
    this.store.log('note', text);
  }

  saveHarvest(harvest: HarvestAmountInput) {
    this.store.harvestRequested.set(false);
    this.store.log('harvest', undefined, harvest);
  }

  emoji(type: PlantActionType): string {
    return PLANT_ACTION_META[type].emoji;
  }
}
