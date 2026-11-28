import { Component, ElementRef, computed, inject, input, output, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { FieldComponent } from '../../../shared/components/field/field.component';
import { InputDirective } from '../../../shared/components/field/input.directive';
import { Plant, PLANT_TYPE_OPTIONS, PlantType } from '../../../core/services/plant.service';
import { PLANT_TYPE_STYLE } from '../../../core/constants/plant-styles';
import { ChosenCrop, PLANTING_TEXT_MAX, sortCropsForPicker } from '../../../core/utils/planting';

/** Step 1: search box, crop tiles, and "Other…" with a name field. */
@Component({
  selector: 'app-crop-picker',
  imports: [FormsModule, TranslocoDirective, FieldComponent, InputDirective],
  template: `
    <div *transloco="let t">
      <label for="crop-search" class="sr-only">{{ t('addPlanting.searchPlaceholder') }}</label>
      <input gwInput id="crop-search" type="search" autocomplete="off"
             [placeholder]="t('addPlanting.searchPlaceholder')"
             [ngModel]="query()" (ngModelChange)="query.set($event)" />

      <ul class="grid grid-cols-3 gap-2 mt-3">
        @for (type of crops(); track type) {
          <li>
            <button type="button" (click)="pick(type)"
                    class="w-full min-h-[76px] rounded-xl bg-white shadow-gw-sm flex flex-col items-center justify-center gap-1 px-1 text-small text-gw-text hover:bg-gw-green-light/40 transition-colors">
              <span class="font-display-md leading-none" aria-hidden="true">{{ emoji(type) }}</span>
              <span class="text-center leading-tight">{{ t('plantTypes.' + type) }}</span>
            </button>
          </li>
        }
        <li>
          <button type="button" (click)="openOther()" [attr.aria-expanded]="otherOpen()" aria-controls="other-crop-form"
                  class="w-full min-h-[76px] rounded-xl bg-white border border-dashed border-gw-border-strong flex flex-col items-center justify-center gap-1 px-1 text-small text-gw-text hover:bg-gw-green-light/40 transition-colors">
            <span class="font-display-md leading-none" aria-hidden="true">🌱</span>
            <span>{{ t('addPlanting.other') }}</span>
          </button>
        </li>
      </ul>

      <p class="text-small text-gw-muted" [class.mt-3]="crops().length === 0" role="status">
        @if (crops().length === 0) { {{ t('addPlanting.noMatches') }} }
      </p>

      @if (otherOpen()) {
        <form id="other-crop-form" class="mt-4 bg-white shadow-gw-sm rounded-2xl p-4" (ngSubmit)="continueOther()">
          <app-field label="addPlanting.otherLabel" hint="addPlanting.otherHint">
            <input #otherInput gwInput id="other-crop" name="otherCrop" type="text" autocomplete="off" [maxlength]="maxText"
                   [ngModel]="otherName()" (ngModelChange)="otherName.set($event)" />
          </app-field>
          <button type="submit" [disabled]="!otherName().trim()" class="btn-primary mt-3 w-full">
            {{ t('addPlanting.continue') }}
          </button>
        </form>
      }
    </div>
  `,
})
export class CropPickerComponent {
  private transloco = inject(TranslocoService);

  /** All the user's plantings, active and archived, to put recent crops first. */
  planted = input<Pick<Plant, 'type' | 'createdAt'>[]>([]);
  picked = output<ChosenCrop>();

  readonly maxText = PLANTING_TEXT_MAX;
  query = signal('');
  otherOpen = signal(false);
  otherName = signal('');
  private otherInput = viewChild<ElementRef<HTMLInputElement>>('otherInput');

  crops = computed(() =>
    sortCropsForPicker(PLANT_TYPE_OPTIONS, this.planted(), this.query(), type => [
      this.transloco.translate(`plantTypes.${type}`),
      this.transloco.translate(`cropPlural.${type}`),
    ]),
  );

  emoji(type: PlantType): string {
    return PLANT_TYPE_STYLE[type]?.emoji ?? '🌱';
  }

  pick(type: PlantType) {
    this.picked.emit({ type, cropName: null });
  }

  /** Show the name field; a search term becomes the starting name. */
  openOther() {
    this.otherOpen.set(true);
    if (!this.otherName().trim() && this.query().trim()) this.otherName.set(this.query().trim());
    setTimeout(() => this.otherInput()?.nativeElement.focus());
  }

  continueOther() {
    const name = this.otherName().trim();
    if (!name) return;
    this.picked.emit({ type: 'OTHER', cropName: name.slice(0, PLANTING_TEXT_MAX) });
  }
}
