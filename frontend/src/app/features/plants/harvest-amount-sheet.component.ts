import { Component, effect, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslocoDirective } from '@jsverse/transloco';
import { DialogComponent } from '../../shared/components/dialog/dialog.component';
import { FieldComponent } from '../../shared/components/field/field.component';
import { InputDirective } from '../../shared/components/field/input.directive';
import { HarvestAmountInput, HarvestUnit } from '../../core/services/plant-action.service';
import { parseAmount, validAmount } from '../../core/utils/harvest';

/**
 * Harvest sheet: an optional amount, as a count or in kg. "log" mode logs a
 * new harvest (an empty amount is fine); "edit" mode changes the amount of an
 * existing entry (empty clears it).
 */
@Component({
  selector: 'app-harvest-amount-sheet',
  imports: [DialogComponent, FormsModule, TranslocoDirective, FieldComponent, InputDirective],
  template: `
    <ng-container *transloco="let t">
      <app-dialog [open]="open()" variant="sheet" [title]="t(mode() === 'edit' ? 'harvestAmount.editTitle' : 'harvestAmount.title')" (closed)="cancel()">
        <form id="harvest-amount-form" (ngSubmit)="save()">
          <app-field label="harvestAmount.amountLabel" hint="harvestAmount.amountHint" [error]="invalid() ? (unit() === 'count' ? 'harvestAmount.wholeNumber' : 'harvestAmount.invalid') : null">
            <input gwInput id="harvest-amount" name="amount" type="text" inputmode="decimal" autocomplete="off" maxlength="8"
                   [ngModel]="text()" (ngModelChange)="text.set($event)" />
          </app-field>
          <div class="flex gap-2 mt-3" role="group" [attr.aria-label]="t('harvestAmount.unitLabel')">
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
        </form>
        <div dialog-actions class="gw-actions">
          <button type="submit" form="harvest-amount-form" [disabled]="invalid() || saving()" class="btn-primary">
            {{ t(mode() === 'edit' ? 'harvestAmount.saveAmount' : 'harvestAmount.log') }}
          </button>
          <button type="button" (click)="cancel()" class="btn-secondary">{{ t('common.cancel') }}</button>
        </div>
      </app-dialog>
    </ng-container>
  `,
})
export class HarvestAmountSheetComponent {
  open = input(false);
  mode = input<'log' | 'edit'>('log');
  initialAmount = input<number | null>(null);
  initialUnit = input<HarvestUnit>('count');
  saving = input(false);
  saved = output<HarvestAmountInput>();
  cancelled = output<void>();

  readonly units: HarvestUnit[] = ['count', 'kg'];
  text = signal('');
  unit = signal<HarvestUnit>('count');

  constructor() {
    // Reset the form each time the sheet opens.
    effect(() => {
      if (!this.open()) return;
      const a = this.initialAmount();
      this.text.set(a == null ? '' : String(a));
      this.unit.set(this.initialUnit());
    });
  }

  invalid(): boolean {
    return !validAmount(parseAmount(this.text()), this.unit());
  }

  save() {
    if (this.invalid() || this.saving()) return;
    this.saved.emit({ amount: parseAmount(this.text()), unit: this.unit() });
  }

  cancel() {
    this.cancelled.emit();
  }
}
