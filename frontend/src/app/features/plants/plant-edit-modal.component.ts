import { DialogComponent } from '../../shared/components/dialog/dialog.component';
import { Component, input, output, effect, signal, computed, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslocoDirective } from '@jsverse/transloco';
import dayjs from 'dayjs';
import { ToastService } from '../../core/services/toast.service';
import { PlantService, Plant, PlantType, StartedFrom, plantInputFrom } from '../../core/services/plant.service';
import { PLANTING_TEXT_MAX, displayName } from '../../core/utils/planting';

@Component({
  selector: 'app-plant-edit-modal',
  imports: [DialogComponent, FormsModule, TranslocoDirective],
  template: `
    <ng-container *transloco="let t">
      <app-dialog [open]="!!plant()" variant="sheet" [returnFocus]="returnFocus()"
                  [title]="t('plants.editPlant')"
                  [subtitle]="plant() ? t('plants.editPlantSubtitle', { name: plant()!.name }) : ''"
                  (closed)="cancel()">
        @if (plant()) {
          <div class="flex flex-col gap-4">
            <div>
              <label for="edit-crop" class="block text-[12px] text-gray-500 mb-1.5">{{ t('plants.crop') }}</label>
              <select id="edit-crop" autofocus [ngModel]="type()" (ngModelChange)="setType($event)"
                      class="w-full shadow-gw-sm rounded-xl px-3.5 py-2.5 text-[13px] outline-none focus:border-gw-green transition-colors bg-white">
                @for (group of typeGroups; track group.name) {
                  <optgroup [label]="t('plantTypeGroups.' + group.name)">
                    @for (opt of group.options; track opt.value) {
                      <option [value]="opt.value">{{ t('plantTypes.' + opt.value) }}</option>
                    }
                  </optgroup>
                }
                <option value="OTHER">{{ t('plantTypes.OTHER') }}</option>
              </select>
            </div>
            @if (type() === 'OTHER') {
              <div>
                <label for="edit-crop-name" class="block text-[12px] text-gray-500 mb-1.5">{{ t('plants.cropName') }}</label>
                <input id="edit-crop-name" type="text" [maxlength]="maxText" [attr.aria-describedby]="cropName().trim() ? null : 'edit-crop-name-hint'"
                       [ngModel]="cropName()" (ngModelChange)="setCropName($event)"
                       class="w-full shadow-gw-sm rounded-xl px-3.5 py-2.5 text-[13px] outline-none focus:border-gw-green transition-colors" />
                @if (!cropName().trim()) {
                  <p id="edit-crop-name-hint" class="text-[12px] text-gray-500 mt-1">{{ t('addPlanting.otherHint') }}</p>
                }
              </div>
            }
            <div>
              <label for="edit-variety" class="block text-[12px] text-gray-500 mb-1.5">{{ t('plants.variety') }}</label>
              <input id="edit-variety" type="text" [maxlength]="maxText" [placeholder]="t('addPlanting.varietyPlaceholder')"
                     [ngModel]="variety()" (ngModelChange)="setVariety($event)"
                     class="w-full shadow-gw-sm rounded-xl px-3.5 py-2.5 text-[13px] outline-none focus:border-gw-green transition-colors" />
            </div>
            <div>
              <span id="edit-started-label" class="block text-[12px] text-gray-500 mb-1.5">{{ t('addPlanting.startedFrom') }}</span>
              <div class="flex gap-2" role="group" aria-labelledby="edit-started-label">
                @for (option of startOptions; track option) {
                  <button type="button" (click)="toggleStartedFrom(option)" [attr.aria-pressed]="startedFrom() === option"
                          class="min-h-11 px-4 rounded-full border text-[14px] transition-colors"
                          [class.border-gw-green-dark]="startedFrom() === option"
                          [class.bg-gw-green-light]="startedFrom() === option"
                          [class.text-gw-green-dark]="startedFrom() === option"
                          [class.border-gray-400]="startedFrom() !== option"
                          [class.text-gw-text]="startedFrom() !== option">
                    {{ t('addPlanting.' + option) }}
                  </button>
                }
              </div>
            </div>
            <div>
              <label for="edit-name" class="block text-[12px] text-gray-500 mb-1.5">{{ t('plants.plantName') }}</label>
              <input id="edit-name" type="text" [ngModel]="name()" (ngModelChange)="name.set($event)"
                     class="w-full shadow-gw-sm rounded-xl px-3.5 py-2.5 text-[13px] outline-none focus:border-gw-green transition-colors" />
            </div>
            <div>
              <label for="edit-date" class="block text-[12px] text-gray-500 mb-1.5">{{ t('plants.plantingDate') }}</label>
              <input id="edit-date" type="date" [ngModel]="date()" (ngModelChange)="date.set($event ?? '')"
                     class="w-full shadow-gw-sm rounded-xl px-3.5 py-2.5 text-[13px] outline-none focus:border-gw-green transition-colors" />
            </div>
            <div>
              <span class="block text-[12px] text-gray-500 mb-1.5">{{ t('plants.howMany') }}</span>
              <div class="flex items-center gap-3">
                <button type="button" (click)="count.update(n => n > 1 ? n - 1 : 1)" [attr.aria-label]="t('addPlanting.fewer')"
                        class="w-10 h-10 rounded-xl shadow-gw-sm text-gray-600 text-lg hover:bg-gray-50 transition-colors flex items-center justify-center">−</button>
                <span class="flex-1 text-center text-[15px] font-medium text-gray-800">{{ count() }}</span>
                <button type="button" (click)="count.update(n => n + 1)" [attr.aria-label]="t('addPlanting.more')"
                        class="w-10 h-10 rounded-xl shadow-gw-sm text-gray-600 text-lg hover:bg-gray-50 transition-colors flex items-center justify-center">+</button>
              </div>
            </div>
          </div>
        }
        <div dialog-actions class="flex gap-3">
          <button type="button" (click)="cancel()" class="btn-secondary flex-1">{{ t('common.cancel') }}</button>
          <button type="button" (click)="save()" [disabled]="!canSave() || saving()" class="btn-primary flex-1">
            {{ saving() ? t('plants.saving') : t('plants.saveChanges') }}
          </button>
        </div>
      </app-dialog>
    </ng-container>
  `,
})
export class PlantEditModalComponent {
  private plantService = inject(PlantService);
  private toast = inject(ToastService);

  plant = input<Plant | null>(null);
  returnFocus = input<HTMLElement | null>(null);
  saved = output<void>();
  cancelled = output<void>();

  readonly maxText = PLANTING_TEXT_MAX;
  readonly typeGroups = this.plantService.typeGroups;

  name = signal('');
  type = signal<PlantType>('TOMATO');
  cropName = signal('');
  variety = signal('');
  date = signal('');
  count = signal(1);
  startedFrom = signal<StartedFrom | null>(null);
  saving = signal(false);

  readonly startOptions: StartedFrom[] = ['seed', 'seedling'];

  canSave = computed(() =>
    this.name().trim().length > 0 &&
    this.date().length > 0 &&
    (this.type() !== 'OTHER' || this.cropName().trim().length > 0),
  );

  constructor() {
    effect(() => {
      const p = this.plant();
      if (p) {
        this.name.set(p.name);
        this.type.set(p.type);
        this.cropName.set(p.cropName ?? '');
        this.variety.set(p.variety ?? '');
        this.date.set(dayjs(p.plantedDate).format('YYYY-MM-DD'));
        this.count.set(p.count);
        this.startedFrom.set(p.startedFrom);
        this.saving.set(false);
      }
    });
  }

  setType(type: PlantType) { this.type.set(type); this.regenerateName(); }
  setCropName(value: string) { this.cropName.set(value); this.regenerateName(); }
  setVariety(value: string) { this.variety.set(value); this.regenerateName(); }

  /** Tapping the selected chip clears it (same as the add flow). */
  toggleStartedFrom(option: StartedFrom) {
    this.startedFrom.update(current => (current === option ? null : option));
  }

  /**
   * The name follows the crop and variety, but only once one of them is
   * changed, so a name typed before pass 2 survives unrelated edits.
   */
  private regenerateName() {
    if (this.type() === 'OTHER' && !this.cropName().trim()) { this.name.set(''); return; }
    const label = this.plantService.pluralLabel(this.type(), this.cropName());
    this.name.set(displayName(label, this.variety()));
  }

  save() {
    const p = this.plant();
    if (!p || !this.canSave()) return;
    this.saving.set(true);
    this.plantService.update(p.id, {
      ...plantInputFrom(p),
      name: this.name(),
      type: this.type(),
      cropName: this.type() === 'OTHER' ? this.cropName() : null,
      variety: this.variety(),
      plantedDate: dayjs(this.date()).toDate(),
      count: this.count(),
      startedFrom: this.startedFrom(),
    }).subscribe({
      next: () => { this.saving.set(false); this.saved.emit(); },
      error: err => { console.error('Failed to update plant:', err); this.saving.set(false); this.toast.error('common.saveFailed'); },
    });
  }

  cancel() {
    if (this.saving()) return;
    this.cancelled.emit();
  }
}
