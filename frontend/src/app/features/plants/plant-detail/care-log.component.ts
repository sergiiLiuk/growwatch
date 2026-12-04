import { Component, computed, inject, input, signal } from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import dayjs from 'dayjs';
import { PLANT_ACTION_META } from '../../../core/constants/plant-actions';
import { PlantAction, PlantActionType } from '../../../core/services/plant-action.service';
import { CARE_LOG_PAGE, mergeCareLog } from '../../../core/utils/plant-page';
import { DialogComponent } from '../../../shared/components/dialog/dialog.component';
import { IconButtonComponent } from '../../../shared/components/icon-button/icon-button.component';
import { LoadingComponent } from '../../../shared/components/atoms/loading.component';
import { PlantPageStore } from './plant-page.store';
import { HarvestAmountSheetComponent } from '../harvest-amount-sheet.component';
import { HarvestAmountInput } from '../../../core/services/plant-action.service';
import { amountKey } from '../../../core/utils/harvest';

/**
 * The care log: every entry (notes included, with their text), newest first.
 * Shows 10; "See all (n)" expands in place. Deleting asks first.
 */
@Component({
  selector: 'app-care-log',
  imports: [LoadingComponent, TranslocoDirective, DialogComponent, IconButtonComponent, HarvestAmountSheetComponent],
  template: `
    <section class="mb-4" aria-labelledby="care-log-heading" *transloco="let t">
      <h2 id="care-log-heading" tabindex="-1" class="outline-none text-caption text-gw-muted mb-2 font-medium uppercase tracking-wide">{{ t('plantDetail.careLog') }}</h2>
      <div class="bg-white shadow-gw-sm rounded-2xl divide-y divide-gw-border">
        @if (!store.actionsLoaded()) {
          <app-loading />
        } @else if (view().total === 0) {
          <p class="text-small text-gw-muted p-4 text-center">{{ t('plantDetail.noEntries') }}</p>
        }
        @for (a of view().entries; track a.id) {
          <div class="flex items-start gap-3 p-3">
            <div class="w-8 h-8 rounded-full flex items-center justify-center text-lead shrink-0"
                 [class]="iconBg(a.type)" aria-hidden="true">{{ emoji(a.type) }}</div>
            <div class="flex-1 min-w-0">
              @if (a.type === 'note') {
                <p class="text-small leading-relaxed text-gw-text whitespace-pre-line break-words">{{ a.note || t('plantDetail.history.note') }}</p>
              } @else {
                <p class="text-small font-medium text-gw-text break-words">{{ label(a) }}</p>
              }
              <p class="text-caption text-gw-muted mt-0.5">{{ dateLabel(a.createdAt) }}</p>
            </div>
            @if (!readOnly() && a.type === 'harvest') {
              <app-icon-button [id]="'care-edit-' + a.id" icon="pencil" label="harvestAmount.editAmount" [labelParams]="{ entry: describe(a) }"
                               class="-my-2 shrink-0" (click)="store.editingHarvest.set(a)" />
            }
            @if (!readOnly()) {
              <app-icon-button [id]="'care-del-' + a.id" icon="trash" variant="danger" label="plantDetail.deleteAction" [labelParams]="{ entry: describe(a) }"
                               class="-my-2 -mr-2 shrink-0" (click)="pending.set(a)" />
            }
          </div>
        }
        @if (view().hidden > 0) {
          <button type="button" (click)="showAll()"
                  class="w-full min-h-11 text-small font-medium text-gw-green-dark hover:bg-gw-surface-muted rounded-b-2xl transition-colors">
            {{ t('plantDetail.seeAll', { n: view().total }) }}
          </button>
        }
      </div>
    </section>

    <app-harvest-amount-sheet [open]="!!store.editingHarvest()" mode="edit" [saving]="store.harvestSaving()"
                              [initialAmount]="store.editingHarvest()?.amount ?? null" [initialUnit]="store.editingHarvest()?.unit ?? 'count'"
                              (saved)="saveAmount($event)" (cancelled)="store.editingHarvest.set(null)" />

    <ng-container *transloco="let t">
      <app-dialog [open]="!!pending()"
                  [title]="t('plantDetail.deleteEntryTitle')"
                  [subtitle]="pending() ? describe(pending()!) : ''"
                  [returnFocus]="returnTarget()"
                  (closed)="cancel()">
        <div dialog-actions class="gw-actions">
          <button type="button" (click)="confirm()" [disabled]="deleting()" class="btn-danger">{{ t('common.delete') }}</button>
          <button type="button" (click)="cancel()" [disabled]="deleting()" class="btn-secondary">{{ t('common.cancel') }}</button>
        </div>
      </app-dialog>
    </ng-container>
  `,
})
export class CareLogComponent {
  readonly store = inject(PlantPageStore);
  private transloco = inject(TranslocoService);

  /** Archived plantings show the log without delete buttons. */
  readonly readOnly = input(false);
  readonly expanded = signal(false);
  /** The entry waiting for "Delete this entry?". */
  readonly pending = signal<PlantAction | null>(null);
  readonly deleting = signal(false);
  /** Where focus goes when the delete dialog closes (the opener row may be gone). */
  readonly returnTarget = signal<HTMLElement | null>(null);

  readonly view = computed(() => mergeCareLog(this.store.actions(), this.expanded() ? null : CARE_LOG_PAGE));

  emoji(type: PlantActionType): string {
    return PLANT_ACTION_META[type].emoji;
  }

  iconBg(type: PlantActionType): string {
    return PLANT_ACTION_META[type].iconBg;
  }

  /** "Watered", "Harvested · 12 pcs", or "Watered — first line of its note". */
  label(a: PlantAction): string {
    let base = this.transloco.translate(PLANT_ACTION_META[a.type].pastTenseKey ?? 'plantDetail.history.note');
    if (a.type === 'harvest' && a.amount != null && a.unit) {
      const { key, params } = amountKey(a.amount, a.unit, this.transloco.getActiveLang());
      base = `${base} · ${this.transloco.translate(key, params)}`;
    }
    return a.note ? `${base} — ${a.note.split('\n')[0]}` : base;
  }

  async saveAmount(harvest: HarvestAmountInput) {
    const entry = this.store.editingHarvest();
    if (!entry) return;
    if (await this.store.updateHarvest(entry.id, harvest)) this.store.editingHarvest.set(null);
  }

  /** "Today · 28 Nov 08:15", "Yesterday · …", or "20 Nov 08:15 · 8 days ago". */
  dateLabel(d: Date): string {
    const day = dayjs(d);
    // Calendar-day diff: "yesterday at 23:00" should read as 1 day, not 0.
    const days = dayjs().startOf('day').diff(day.startOf('day'), 'day');
    const dateStr = day.format('D MMM HH:mm');
    if (days <= 0) return this.transloco.translate('plantDetail.today') + ' · ' + dateStr;
    if (days === 1) return this.transloco.translate('plantDetail.yesterday') + ' · ' + dateStr;
    return dateStr + ' · ' + this.transloco.translate('home.daysAgo', { n: days });
  }

  /** Dialog subtitle: which entry is about to go. */
  describe(a: PlantAction): string {
    const what = a.type === 'note'
      ? (a.note?.split('\n')[0] || this.transloco.translate('plantDetail.history.note'))
      : this.label(a);
    return `${what} · ${this.dateLabel(a.createdAt)}`;
  }

  async confirm() {
    const entry = this.pending();
    if (!entry || this.deleting()) return;
    // Next row's delete button, else the list heading (the opener disappears with the entry).
    const entries = this.view().entries;
    const next = entries[entries.findIndex(e => e.id === entry.id) + 1];
    this.deleting.set(true);
    const removed = await this.store.removeAction(entry.id);
    this.deleting.set(false);
    if (removed) {
      this.returnTarget.set(
        (next && this.delButton(next.id)) || document.getElementById('care-log-heading'),
      );
      this.pending.set(null);
    }
  }

  /** The real <button> inside a row's <app-icon-button>. */
  private delButton(id: string): HTMLElement | null {
    return document.getElementById('care-del-' + id)?.querySelector('button') ?? null;
  }

  /** Expands the list and moves focus to the first newly shown row (the button removes itself). */
  showAll() {
    const firstNew = mergeCareLog(this.store.actions(), null).entries[CARE_LOG_PAGE];
    this.expanded.set(true);
    if (firstNew) setTimeout(() => this.delButton(firstNew.id)?.focus());
    else setTimeout(() => document.getElementById('care-log-heading')?.focus());
  }

  cancel() {
    if (this.deleting()) return;
    this.returnTarget.set(null);
    this.pending.set(null);
  }
}
