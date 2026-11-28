import { Component, ElementRef, effect, input, model, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslocoDirective } from '@jsverse/transloco';
import { FieldComponent } from '../../shared/components/field/field.component';
import { InputDirective } from '../../shared/components/field/input.directive';
import { PlantCare, WaterAmount } from '../../core/services/plant.service';

/**
 * Care notes: how much water and what fertilizer. The schedule lives in the
 * reminders, so the old "how often" questions are gone from the form; any
 * stored frequency stays in `care` untouched and is saved back as it was.
 */
@Component({
  selector: 'app-plant-care-fields',
  imports: [FormsModule, TranslocoDirective, FieldComponent, InputDirective],
  template: `
    <div class="flex flex-col gap-4" *transloco="let t">
      <details [attr.open]="startOpen() ? '' : null" class="shadow-gw-sm rounded-xl">
        <summary #firstSummary class="flex items-center justify-between cursor-pointer min-h-11 px-3.5 py-2.5 text-small font-medium text-gw-text select-none">
          <span>💧 {{ t('plantCare.waterTitle') }}</span>
          <span class="text-caption text-gw-muted">{{ t('plantCare.optional') }}</span>
        </summary>
        <div class="px-3.5 pb-3.5 pt-1 flex flex-col gap-3 border-t border-gw-border">
          <div>
            <span id="care-water-label" class="block text-small font-medium text-gw-text mb-1.5">{{ t('plantCare.waterAmount') }}</span>
            <div class="grid grid-cols-3 gap-2" role="group" aria-labelledby="care-water-label">
              @for (n of [1, 2, 3]; track n) {
                <button type="button" (click)="setWaterAmount(n)" [attr.aria-pressed]="care().waterAmount === n"
                        class="min-h-11 py-2 rounded-full border text-small transition-colors"
                        [class.border-gw-green-dark]="care().waterAmount === n"
                        [class.bg-gw-green-light]="care().waterAmount === n"
                        [class.text-gw-green-dark]="care().waterAmount === n"
                        [class.border-gw-border-strong]="care().waterAmount !== n"
                        [class.text-gw-text]="care().waterAmount !== n">
                  {{ t('plantCare.amount.' + n) }}
                </button>
              }
            </div>
          </div>
        </div>
      </details>

      <details [attr.open]="startOpen() ? '' : null" class="shadow-gw-sm rounded-xl">
        <summary class="flex items-center justify-between cursor-pointer min-h-11 px-3.5 py-2.5 text-small font-medium text-gw-text select-none">
          <span>🌿 {{ t('plantCare.fertilizerTitle') }}</span>
          <span class="text-caption text-gw-muted">{{ t('plantCare.optional') }}</span>
        </summary>
        <div class="px-3.5 pb-3.5 pt-1 flex flex-col gap-3 border-t border-gw-border">
          <app-field label="plantCare.fertilizerType">
            <input gwInput id="care-fertilizer-type" type="text" [ngModel]="care().fertilizerType ?? ''"
                   (ngModelChange)="patch({ fertilizerType: $event })"
                   [placeholder]="t('plantCare.fertilizerTypePlaceholder')" />
          </app-field>
        </div>
      </details>
    </div>
  `,
})
export class PlantCareFieldsComponent {
  care = model<PlantCare>(emptyCare());
  /** Whether the two sections start expanded. */
  startOpen = input(true);
  autofocusFirst = input(false);
  private firstSummary = viewChild<ElementRef<HTMLElement>>('firstSummary');

  constructor() {
    // Covers both orders: before showModal() the attribute picks the focus target; if the dialog is already open, focus it directly.
    effect(() => {
      const el = this.firstSummary()?.nativeElement;
      if (!el || !this.autofocusFirst()) return;
      el.setAttribute('autofocus', '');
      if (el.closest('dialog[open]')) el.focus();
    });
  }

  patch(p: Partial<PlantCare>) {
    this.care.set({ ...this.care(), ...p });
  }

  /** Tapping the selected amount clears it. */
  setWaterAmount(n: number) {
    const w = n as WaterAmount;
    this.patch({ waterAmount: this.care().waterAmount === w ? null : w });
  }
}

export function emptyCare(): PlantCare {
  return {
    waterAmount: null,
    waterFrequency: null,
    waterFrequencyOther: null,
    fertilizerFrequency: null,
    fertilizerFrequencyOther: null,
    fertilizerType: null,
  };
}
