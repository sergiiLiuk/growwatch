import { Component, input, model, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslocoDirective } from '@jsverse/transloco';
import { StartedFrom } from '../../../core/services/plant.service';
import { PLANTING_TEXT_MAX, PlantingForm, REMINDER_CHOICES, ReminderChoice } from '../../../core/utils/planting';

/** Step 2: variety, count, date, seed or seedling, first reminder, and the Add button. */
@Component({
  selector: 'app-planting-details',
  imports: [FormsModule, TranslocoDirective],
  template: `
    <form *transloco="let t" class="flex flex-col gap-5" (ngSubmit)="submit()">
      <div>
        <label for="variety" class="block text-[13px] font-medium text-gw-text mb-1.5">{{ t('addPlanting.variety') }}</label>
        <input id="variety" name="variety" type="text" autocomplete="off" [maxlength]="maxText"
               [placeholder]="t('addPlanting.varietyPlaceholder')"
               [ngModel]="form().variety" (ngModelChange)="patch({ variety: $event })"
               class="w-full min-h-11 px-3.5 rounded-xl bg-white shadow-gw-sm text-[14px] text-gw-text outline-none focus:ring-2 focus:ring-gw-green" />
      </div>

      <div>
        <span id="count-label" class="block text-[13px] font-medium text-gw-text mb-1.5">{{ t('addPlanting.howMany') }}</span>
        <div class="flex items-center gap-3" role="group" aria-labelledby="count-label" aria-describedby="count-hint">
          <button type="button" (click)="changeCount(-1)" [attr.aria-disabled]="form().count <= 1" [class.opacity-40]="form().count <= 1" [attr.aria-label]="t('addPlanting.fewer')"
                  class="w-11 h-11 rounded-xl bg-white shadow-gw-sm text-gw-text text-lg flex items-center justify-center">−</button>
          <span class="flex-1 text-center text-[16px] font-medium text-gw-text tabular-nums" aria-live="polite">{{ form().count }}</span>
          <button type="button" (click)="changeCount(1)" [attr.aria-label]="t('addPlanting.more')"
                  class="w-11 h-11 rounded-xl bg-white shadow-gw-sm text-gw-text text-lg flex items-center justify-center">+</button>
        </div>
        <p id="count-hint" class="text-[12px] text-gw-muted mt-1.5">{{ t('addPlanting.howManyHint') }}</p>
      </div>

      <div>
        <label for="planted-on" class="block text-[13px] font-medium text-gw-text mb-1.5">{{ t('addPlanting.plantedOn') }}</label>
        <input id="planted-on" name="plantedOn" type="date" required
               [ngModel]="form().date" (ngModelChange)="patch({ date: $event ?? '' })"
               class="w-full min-h-11 px-3.5 rounded-xl bg-white shadow-gw-sm text-[14px] text-gw-text outline-none focus:ring-2 focus:ring-gw-green" />
      </div>

      <div>
        <span id="started-label" class="block text-[13px] font-medium text-gw-text mb-1.5">{{ t('addPlanting.startedFrom') }}</span>
        <div class="flex gap-2" role="group" aria-labelledby="started-label">
          @for (option of startOptions; track option) {
            <button type="button" (click)="toggleStartedFrom(option)" [attr.aria-pressed]="form().startedFrom === option"
                    class="min-h-11 px-4 rounded-full border text-[14px] transition-colors"
                    [class.border-gw-green-dark]="form().startedFrom === option"
                    [class.bg-gw-green-light]="form().startedFrom === option"
                    [class.text-gw-green-dark]="form().startedFrom === option"
                    [class.border-gray-400]="form().startedFrom !== option"
                    [class.text-gw-text]="form().startedFrom !== option">
              {{ t('addPlanting.' + option) }}
            </button>
          }
        </div>
      </div>

      <div>
        <span id="remind-label" class="block text-[13px] font-medium text-gw-text mb-1.5">{{ t('addPlanting.remind') }}</span>
        <div class="flex flex-wrap gap-2" role="group" aria-labelledby="remind-label">
          @for (choice of reminderChoices; track choice) {
            <button type="button" (click)="patch({ reminder: choice })" [attr.aria-pressed]="form().reminder === choice"
                    class="min-h-11 px-4 rounded-full border text-[14px] transition-colors"
                    [class.border-gw-green-dark]="form().reminder === choice"
                    [class.bg-gw-green-light]="form().reminder === choice"
                    [class.text-gw-green-dark]="form().reminder === choice"
                    [class.border-gray-400]="form().reminder !== choice"
                    [class.text-gw-text]="form().reminder !== choice">
              {{ t('addPlanting.reminder.' + choice) }}
            </button>
          }
        </div>
        @if (form().reminder !== 'off') {
          <p class="text-[12px] text-gw-muted mt-1.5">{{ t('addPlanting.reminderHint') }}</p>
        }
      </div>

      <button type="submit" [disabled]="saving() || !form().date"
              class="w-full min-h-12 rounded-xl bg-gw-green-dark text-white text-[15px] font-medium disabled:opacity-40">
        {{ saving() ? t('addPlanting.adding') : t('addPlanting.add', { crop: buttonCrop() }) }}
      </button>
    </form>
  `,
})
export class PlantingDetailsComponent {
  form = model.required<PlantingForm>();
  /** Crop name for the button, e.g. "tomatoes". */
  buttonCrop = input.required<string>();
  saving = input(false);
  add = output<void>();

  readonly maxText = PLANTING_TEXT_MAX;
  readonly reminderChoices: ReminderChoice[] = REMINDER_CHOICES;
  readonly startOptions: StartedFrom[] = ['seed', 'seedling'];

  patch(change: Partial<PlantingForm>) {
    this.form.update(f => ({ ...f, ...change }));
  }

  changeCount(delta: number) {
    this.patch({ count: Math.max(1, this.form().count + delta) });
  }

  /** Tapping the selected chip clears it. */
  toggleStartedFrom(option: StartedFrom) {
    this.patch({ startedFrom: this.form().startedFrom === option ? null : option });
  }

  submit() {
    if (this.saving() || !this.form().date) return;
    this.add.emit();
  }
}
