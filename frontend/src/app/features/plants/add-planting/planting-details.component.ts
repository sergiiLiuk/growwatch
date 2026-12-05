import { Component, computed, input, model, output, signal } from '@angular/core';
import { PLACE_NAME_MAX } from '../places/places';
import { BedOption } from '../../../core/services/place.service';
import { FormsModule } from '@angular/forms';
import { TranslocoDirective } from '@jsverse/transloco';
import { FieldComponent } from '../../../shared/components/field/field.component';
import { InputDirective } from '../../../shared/components/field/input.directive';
import { IconButtonComponent } from '../../../shared/components/icon-button/icon-button.component';
import { StartedFrom } from '../../../core/services/plant.service';
import { PLANTING_TEXT_MAX, PlantingForm, REMINDER_CHOICES, ReminderChoice } from '../../../core/utils/planting';

/** Step 2: variety, count, date, seed or seedling, first reminder, and the Add button. */
@Component({
  selector: 'app-planting-details',
  imports: [FormsModule, TranslocoDirective, FieldComponent, InputDirective, IconButtonComponent],
  template: `
    <form *transloco="let t" class="flex flex-col gap-5" (ngSubmit)="submit()">
      <app-field label="addPlanting.variety">
        <input gwInput id="variety" name="variety" type="text" autocomplete="off" [maxlength]="maxText" [attr.list]="varieties().length ? 'variety-suggestions' : null"
               [placeholder]="t('addPlanting.varietyPlaceholder')"
               [ngModel]="form().variety" (ngModelChange)="patch({ variety: $event })" />
        @if (varieties().length) {
          <datalist id="variety-suggestions">
            @for (v of varieties(); track v) { <option [value]="v"></option> }
          </datalist>
        }
      </app-field>

      <!-- Where it grows. No beds yet: one optional name field (the bed is made on Add).
           With beds: pick one, or "+ New bed…" to type a name. -->
      @if (beds().length) {
        <app-field label="places.where">
          <select gwInput id="planting-bed" name="bed" [ngModel]="newBedMode() ? NEW_BED : (bedId() ?? '')" (ngModelChange)="pickBed($event)">
            @if (groupBeds()) {
              @for (g of bedGroups(); track g.name) {
                <optgroup [label]="g.name">
                  @for (b of g.beds; track b.id) { <option [value]="b.id">{{ b.name }}</option> }
                </optgroup>
              }
            } @else {
              @for (b of beds(); track b.id) { <option [value]="b.id">{{ b.name }}</option> }
            }
            <option value="">{{ t('places.notPlaced') }}</option>
            <option [value]="NEW_BED">{{ t('places.newBedOption') }}</option>
          </select>
        </app-field>
      }
      @if (!beds().length || newBedMode()) {
        <app-field [label]="beds().length ? 'places.newBedName' : 'places.bedOptional'" [hint]="beds().length ? null : 'places.subtitle'">
          <input gwInput id="planting-new-bed" name="newBed" type="text" autocomplete="off" [maxlength]="maxBedName"
                 [placeholder]="t('places.bedPlaceholder')" [ngModel]="newBed()" (ngModelChange)="newBed.set($event)" />
        </app-field>
      }

      <div>
        <span id="count-label" class="block text-small font-medium text-gw-text mb-1.5">{{ t('addPlanting.howMany') }}</span>
        <div class="flex items-center gap-3" role="group" aria-labelledby="count-label" aria-describedby="count-hint">
          <app-icon-button label="common.fewer" [ariaDisabled]="form().count <= 1" (click)="changeCount(-1)">
            <span class="text-title leading-none" aria-hidden="true">−</span>
          </app-icon-button>
          <output class="flex-1 text-center text-lead font-medium text-gw-text tabular-nums" aria-live="polite">{{ form().count }}</output>
          <app-icon-button label="common.more" (click)="changeCount(1)">
            <span class="text-title leading-none" aria-hidden="true">+</span>
          </app-icon-button>
        </div>
        <p id="count-hint" class="text-caption text-gw-muted mt-1.5">{{ t('addPlanting.howManyHint') }}</p>
      </div>

      <app-field label="addPlanting.plantedOn">
        <input gwInput id="planted-on" name="plantedOn" type="date" required
               [ngModel]="form().date" (ngModelChange)="patch({ date: $event ?? '' })" />
      </app-field>

      <div>
        <span id="started-label" class="block text-small font-medium text-gw-text mb-1.5">{{ t('addPlanting.startedFrom') }}</span>
        <div class="flex gap-2" role="group" aria-labelledby="started-label">
          @for (option of startOptions; track option) {
            <button type="button" (click)="toggleStartedFrom(option)" [attr.aria-pressed]="form().startedFrom === option"
                    class="min-h-11 px-4 rounded-full border text-body transition-colors"
                    [class.border-gw-green-dark]="form().startedFrom === option"
                    [class.bg-gw-green-light]="form().startedFrom === option"
                    [class.text-gw-green-dark]="form().startedFrom === option"
                    [class.border-gw-border-strong]="form().startedFrom !== option"
                    [class.text-gw-text]="form().startedFrom !== option">
              {{ t('addPlanting.' + option) }}
            </button>
          }
        </div>
      </div>

      <div>
        <span id="remind-label" class="block text-small font-medium text-gw-text mb-1.5">{{ t('addPlanting.remind') }}</span>
        <div class="flex flex-wrap gap-2" role="group" aria-labelledby="remind-label">
          @for (choice of reminderChoices; track choice) {
            <button type="button" (click)="patch({ reminder: choice })" [attr.aria-pressed]="form().reminder === choice"
                    class="min-h-11 px-4 rounded-full border text-body transition-colors"
                    [class.border-gw-green-dark]="form().reminder === choice"
                    [class.bg-gw-green-light]="form().reminder === choice"
                    [class.text-gw-green-dark]="form().reminder === choice"
                    [class.border-gw-border-strong]="form().reminder !== choice"
                    [class.text-gw-text]="form().reminder !== choice">
              {{ t('addPlanting.reminder.' + choice) }}
            </button>
          }
        </div>
        @if (form().reminder !== 'off') {
          <p class="text-caption text-gw-muted mt-1.5">{{ t('addPlanting.reminderHint') }}</p>
        }
      </div>

      <button type="submit" [disabled]="saving() || !form().date" class="btn-primary w-full">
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
  /** Varieties the user grew before for this crop, offered as suggestions. */
  varieties = input<string[]>([]);
  /** The user's beds; with none, a plain optional "Bed" name field shows instead of the list. */
  beds = input<BedOption[]>([]);
  bedId = model<string | null>(null);
  /** Name of a bed to create with this planting; empty = none. */
  newBed = model('');
  /** "+ New bed…" chosen in the list. */
  newBedMode = signal(false);
  readonly NEW_BED = '__new__';
  readonly maxBedName = PLACE_NAME_MAX;

  pickBed(value: string) {
    if (value === this.NEW_BED) {
      this.newBedMode.set(true);
      this.bedId.set(null);
      return;
    }
    this.newBedMode.set(false);
    this.newBed.set('');
    this.bedId.set(value || null);
  }
  groupBeds = computed(() => new Set(this.beds().map(b => b.greenhouseId)).size > 1);
  bedGroups = computed(() => {
    const out: { name: string; beds: BedOption[] }[] = [];
    for (const b of this.beds()) {
      const last = out.at(-1);
      if (last && last.name === b.greenhouseName) last.beds.push(b);
      else out.push({ name: b.greenhouseName, beds: [b] });
    }
    return out;
  });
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
