import { Component, ElementRef, effect, input, model, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslocoDirective } from '@jsverse/transloco';
import { PlantCare, WaterAmount } from '../../core/services/plant.service';

/**
 * Care notes: how much water and what fertilizer. The schedule lives in the
 * reminders, so the old "how often" questions are gone from the form; any
 * stored frequency stays in `care` untouched and is saved back as it was.
 */
@Component({
  selector: 'app-plant-care-fields',
  imports: [FormsModule, TranslocoDirective],
  template: `
    <div class="flex flex-col gap-4" *transloco="let t">
      <details [attr.open]="startOpen() ? '' : null" class="shadow-gw-sm rounded-xl">
        <summary #firstSummary class="flex items-center justify-between cursor-pointer px-3.5 py-2.5 text-[12px] font-medium text-gray-700 select-none">
          <span>💧 {{ t('plantCare.waterTitle') }}</span>
          <span class="text-[11px] text-gw-muted">{{ t('plantCare.optional') }}</span>
        </summary>
        <div class="px-3.5 pb-3.5 pt-1 flex flex-col gap-3 border-t border-gray-100">
          <div>
            <label class="block text-[11px] text-gw-muted mb-1.5">{{ t('plantCare.waterAmount') }}</label>
            <div class="grid grid-cols-3 gap-2">
              @for (n of [1, 2, 3]; track n) {
                <button type="button" (click)="setWaterAmount(n)" [attr.aria-pressed]="care().waterAmount === n"
                        class="py-2 rounded-lg border-[0.5px] text-[12px] transition-colors"
                        [class.border-gw-green]="care().waterAmount === n"
                        [class.bg-gw-green-light]="care().waterAmount === n"
                        [class.text-gw-green-dark]="care().waterAmount === n"
                        [class.border-gray-200]="care().waterAmount !== n"
                        [class.text-gray-600]="care().waterAmount !== n">
                  {{ t('plantCare.amount.' + n) }}
                </button>
              }
            </div>
          </div>
        </div>
      </details>

      <details [attr.open]="startOpen() ? '' : null" class="shadow-gw-sm rounded-xl">
        <summary class="flex items-center justify-between cursor-pointer px-3.5 py-2.5 text-[12px] font-medium text-gray-700 select-none">
          <span>🌿 {{ t('plantCare.fertilizerTitle') }}</span>
          <span class="text-[11px] text-gw-muted">{{ t('plantCare.optional') }}</span>
        </summary>
        <div class="px-3.5 pb-3.5 pt-1 flex flex-col gap-3 border-t border-gray-100">
          <div>
            <label for="care-fertilizer-type" class="block text-[11px] text-gw-muted mb-1.5">{{ t('plantCare.fertilizerType') }}</label>
            <input id="care-fertilizer-type" type="text" [ngModel]="care().fertilizerType ?? ''"
                   (ngModelChange)="patch({ fertilizerType: $event })"
                   [placeholder]="t('plantCare.fertilizerTypePlaceholder')"
                   class="w-full shadow-gw-sm rounded-lg px-3 py-2 text-[12px] outline-none focus:border-gw-green transition-colors" />
          </div>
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
