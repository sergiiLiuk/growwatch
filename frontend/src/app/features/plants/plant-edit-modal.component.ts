import { Component, input, output, effect, signal, computed, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslocoDirective } from '@jsverse/transloco';
import dayjs from 'dayjs';
import { ToastService } from '../../core/services/toast.service';
import { PlantService, Plant, PlantType, plantInputFrom } from '../../core/services/plant.service';
import { PLANTING_TEXT_MAX, displayName } from '../../core/utils/planting';

@Component({
  selector: 'app-plant-edit-modal',
  imports: [FormsModule, TranslocoDirective],
  template: `
    @if (plant()) {
      <div class="fixed inset-0 z-[60] bg-black/40 flex items-end sm:items-center justify-center"
           (click)="cancel()" *transloco="let t">
        <div class="w-full sm:max-w-md bg-white rounded-t-xl sm:rounded-xl shadow-gw-sm max-h-[90dvh] overflow-y-auto overscroll-contain"
             (click)="$event.stopPropagation()">
          <div class="flex justify-center pt-3 pb-1 sm:hidden">
            <div class="w-10 h-1 bg-gray-200 rounded-full"></div>
          </div>
          <div class="p-6">
            <h2 class="text-[14px] font-medium text-gray-800 mb-1">{{ t('plants.editPlant') }}</h2>
            <p class="text-[13px] text-gray-500 mb-5">{{ t('plants.editPlantSubtitle', { name: plant()!.name }) }}</p>
            <div class="flex flex-col gap-4">
              <div>
                <label for="edit-crop" class="block text-[12px] text-gray-500 mb-1.5">{{ t('plants.crop') }}</label>
                <select id="edit-crop" [ngModel]="type()" (ngModelChange)="setType($event)"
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
              <div class="flex gap-2 pt-1 pb-4">
                <button (click)="save()" [disabled]="!canSave() || saving()"
                        class="flex-1 bg-gw-green text-white text-[13px] py-3 rounded-xl font-medium hover:bg-gw-green-dark disabled:opacity-40 disabled:cursor-not-allowed transition-colors">
                  {{ saving() ? t('plants.saving') : t('plants.saveChanges') }}
                </button>
                <button (click)="cancel()" class="px-4 text-[13px] text-gray-500 hover:text-gray-700 transition-colors">
                  {{ t('common.cancel') }}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    }
  `,
})
export class PlantEditModalComponent {
  private plantService = inject(PlantService);
  private toast = inject(ToastService);

  plant = input<Plant | null>(null);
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
  saving = signal(false);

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
        this.saving.set(false);
      }
    });
  }

  setType(type: PlantType) { this.type.set(type); this.regenerateName(); }
  setCropName(value: string) { this.cropName.set(value); this.regenerateName(); }
  setVariety(value: string) { this.variety.set(value); this.regenerateName(); }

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
    }).subscribe({
      next: () => { this.saving.set(false); this.saved.emit(); },
      error: err => { console.error('Failed to update plant:', err); this.saving.set(false); this.toast.error('common.saveFailed'); },
    });
  }

  cancel() {
    this.saving.set(false);
    this.cancelled.emit();
  }
}
