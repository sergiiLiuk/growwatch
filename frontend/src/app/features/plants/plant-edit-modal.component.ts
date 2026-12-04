import { DialogComponent } from '../../shared/components/dialog/dialog.component';
import { Component, input, output, effect, signal, computed, inject } from '@angular/core';
import { FieldComponent } from '../../shared/components/field/field.component';
import { InputDirective } from '../../shared/components/field/input.directive';
import { IconButtonComponent } from '../../shared/components/icon-button/icon-button.component';
import { FormsModule } from '@angular/forms';
import { TranslocoDirective } from '@jsverse/transloco';
import dayjs from 'dayjs';
import { ToastService, reportFor } from '../../core/services/toast.service';
import { PlantService, Plant, PlantType, StartedFrom, plantInputFrom } from '../../core/services/plant.service';
import { PLANTING_TEXT_MAX, displayName } from '../../core/utils/planting';

@Component({
  selector: 'app-plant-edit-modal',
  imports: [DialogComponent, FormsModule, TranslocoDirective, FieldComponent, InputDirective, IconButtonComponent],
  template: `
    <ng-container *transloco="let t">
      <app-dialog [open]="!!plant()" variant="sheet" [returnFocus]="returnFocus()"
                  [title]="t('plants.editPlant')"
                  [subtitle]="plant() ? t('plants.editPlantSubtitle', { name: plant()!.name }) : ''"
                  (closed)="cancel()">
        @if (plant()) {
          <div class="flex flex-col gap-4">
            <app-field label="plants.crop">
              <select gwInput id="edit-crop" autofocus [ngModel]="type()" (ngModelChange)="setType($event)">
                @for (group of typeGroups; track group.name) {
                  <optgroup [label]="t('plantTypeGroups.' + group.name)">
                    @for (opt of group.options; track opt.value) {
                      <option [value]="opt.value">{{ t('plantTypes.' + opt.value) }}</option>
                    }
                  </optgroup>
                }
                <option value="OTHER">{{ t('plantTypes.OTHER') }}</option>
              </select>
            </app-field>
            @if (type() === 'OTHER') {
              <app-field label="plants.cropName" [hint]="cropName().trim() ? null : 'addPlanting.otherHint'">
                <input gwInput id="edit-crop-name" type="text" [maxlength]="maxText"
                       [ngModel]="cropName()" (ngModelChange)="setCropName($event)" />
              </app-field>
            }
            <app-field label="plants.variety">
              <input gwInput id="edit-variety" type="text" [maxlength]="maxText" [placeholder]="t('addPlanting.varietyPlaceholder')"
                     [ngModel]="variety()" (ngModelChange)="setVariety($event)" />
            </app-field>
            <div>
              <span id="edit-started-label" class="block text-small font-medium text-gw-text mb-1.5">{{ t('addPlanting.startedFrom') }}</span>
              <div class="flex gap-2" role="group" aria-labelledby="edit-started-label">
                @for (option of startOptions; track option) {
                  <button type="button" (click)="toggleStartedFrom(option)" [attr.aria-pressed]="startedFrom() === option"
                          class="min-h-11 px-4 rounded-full border text-body transition-colors"
                          [class.border-gw-green-dark]="startedFrom() === option"
                          [class.bg-gw-green-light]="startedFrom() === option"
                          [class.text-gw-green-dark]="startedFrom() === option"
                          [class.border-gw-border-strong]="startedFrom() !== option"
                          [class.text-gw-text]="startedFrom() !== option">
                    {{ t('addPlanting.' + option) }}
                  </button>
                }
              </div>
            </div>
            <app-field label="plants.plantName">
              <input gwInput id="edit-name" type="text" [ngModel]="name()" (ngModelChange)="name.set($event)" />
            </app-field>
            <app-field label="plants.plantingDate">
              <input gwInput id="edit-date" type="date" [ngModel]="date()" (ngModelChange)="date.set($event ?? '')" />
            </app-field>
            <div>
              <span class="block text-small font-medium text-gw-text mb-1.5">{{ t('plants.howMany') }}</span>
              <div class="flex items-center gap-3">
                <app-icon-button label="common.fewer" [ariaDisabled]="count() <= 1" (click)="count.update(n => n > 1 ? n - 1 : 1)">
                  <span class="text-title leading-none" aria-hidden="true">−</span>
                </app-icon-button>
                <output class="flex-1 text-center text-lead font-medium text-gw-text" aria-live="polite">{{ count() }}</output>
                <app-icon-button label="common.more" (click)="count.update(n => n + 1)">
                  <span class="text-title leading-none" aria-hidden="true">+</span>
                </app-icon-button>
              </div>
            </div>
          </div>
        }
        <div dialog-actions class="gw-actions">
          <button type="button" (click)="save()" [disabled]="!canSave() || saving()" class="btn-primary">
            {{ saving() ? t('plants.saving') : t('plants.saveChanges') }}
          </button>
          <button type="button" (click)="cancel()" class="btn-secondary">{{ t('common.cancel') }}</button>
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
      error: err => { console.error('Failed to update plant:', err); this.saving.set(false); this.toast.error('common.saveFailed', undefined, reportFor('editPlanting', err)); },
    });
  }

  cancel() {
    if (this.saving()) return;
    this.cancelled.emit();
  }
}
