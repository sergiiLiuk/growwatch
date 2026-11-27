import { DialogComponent } from '../../shared/components/dialog/dialog.component';
import { Component, input, output, effect, signal, inject } from '@angular/core';
import { ToastService } from '../../core/services/toast.service';
import { TranslocoDirective } from '@jsverse/transloco';
import { PlantService, Plant, PlantCare, plantInputFrom } from '../../core/services/plant.service';
import { PlantCareFieldsComponent, emptyCare } from './plant-care-fields.component';

@Component({
  selector: 'app-plant-care-modal',
  imports: [DialogComponent, TranslocoDirective, PlantCareFieldsComponent],
  template: `
    <ng-container *transloco="let t">
      <app-dialog [open]="!!plant()" variant="sheet"
                  [title]="t('plantCare.modalTitle')"
                  [subtitle]="plant() ? t('plantCare.modalSubtitle', { name: plant()!.name }) : ''"
                  (closed)="cancel()">
        @if (plant()) {
          <app-plant-care-fields [(care)]="care" [autofocusFirst]="true" />
        }
        <div dialog-actions class="flex gap-3">
          <button type="button" (click)="cancel()" class="btn-secondary flex-1">{{ t('common.cancel') }}</button>
          <button type="button" (click)="save()" [disabled]="saving()" class="btn-primary flex-1">
            {{ saving() ? t('plants.saving') : t('common.save') }}
          </button>
        </div>
      </app-dialog>
    </ng-container>
  `,
})
export class PlantCareModalComponent {
  private plantService = inject(PlantService);
  private toast = inject(ToastService);

  plant = input<Plant | null>(null);
  saved = output<void>();
  cancelled = output<void>();

  care = signal<PlantCare>(emptyCare());
  saving = signal(false);

  constructor() {
    effect(() => {
      const p = this.plant();
      if (p) {
        this.care.set(p.care ?? emptyCare());
        this.saving.set(false);
      }
    });
  }

  save() {
    const p = this.plant();
    if (!p) return;
    this.saving.set(true);
    this.plantService.update(p.id, { ...plantInputFrom(p), care: this.care() })
      .subscribe({
        next: () => { this.saving.set(false); this.saved.emit(); },
        error: err => { console.error('Failed to update care plan:', err); this.saving.set(false); this.toast.error('common.saveFailed'); },
      });
  }

  cancel() {
    if (this.saving()) return;
    this.cancelled.emit();
  }
}
