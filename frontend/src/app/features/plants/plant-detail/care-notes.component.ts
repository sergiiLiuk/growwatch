import { Component, computed, input, signal } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { Plant } from '../../../core/services/plant.service';
import { PlantCareModalComponent } from '../plant-care-modal.component';

/** Care notes: water amount and fertilizer type as chips, with Edit; "+ Add care notes" when empty. */
@Component({
  selector: 'app-care-notes',
  imports: [TranslocoDirective, PlantCareModalComponent],
  template: `
    <section class="mb-4" aria-labelledby="care-notes-heading" *transloco="let t">
      <div class="flex items-center justify-between mb-2">
        <h2 id="care-notes-heading" class="text-[11px] text-gw-muted font-medium uppercase tracking-wide">{{ t('plantCare.sectionTitle') }}</h2>
        @if (hasNotes()) {
          <button type="button" (click)="edit()"
                  class="min-h-11 px-2 -my-3 -mr-2 text-[13px] text-gw-green-dark hover:underline">
            {{ t('common.edit') }}
          </button>
        }
      </div>
      @if (hasNotes()) {
        <div class="bg-white shadow-gw-sm rounded-xl divide-y divide-gray-100">
          @if (waterAmount(); as amount) {
            <div class="flex items-center gap-3 p-3">
              <div class="w-8 h-8 rounded-full bg-blue-50 flex items-center justify-center text-base shrink-0" aria-hidden="true">💧</div>
              <span class="sr-only">{{ t('plantCare.waterAmount') }}: </span>
              <span class="text-[12px] text-gw-text bg-gray-50 shadow-gw-sm rounded-md px-2 py-0.5">{{ t('plantCare.amount.' + amount) }}</span>
            </div>
          }
          @if (fertilizerType(); as fertilizer) {
            <div class="flex items-center gap-3 p-3">
              <div class="w-8 h-8 rounded-full bg-green-50 flex items-center justify-center text-base shrink-0" aria-hidden="true">🌿</div>
              <span class="sr-only">{{ t('plantCare.fertilizerType') }}: </span>
              <span class="text-[12px] text-gw-text bg-gray-50 shadow-gw-sm rounded-md px-2 py-0.5 break-words">{{ fertilizer }}</span>
            </div>
          }
        </div>
      } @else {
        <button type="button" (click)="edit()"
                class="w-full min-h-11 bg-white border-[0.5px] border-dashed border-gray-300 rounded-xl px-3 py-2.5 text-[13px] text-gw-muted hover:border-gw-green/60 hover:text-gw-green-dark transition-colors text-left">
          {{ t('plantCare.addLink') }}
        </button>
      }
    </section>

    <app-plant-care-modal [plant]="editPlant()"
                          (saved)="close()"
                          (cancelled)="close()" />
  `,
})
export class CareNotesComponent {
  readonly plant = input.required<Plant>();
  readonly editing = signal(false);
  /** A snapshot taken when Edit is tapped, so a reload behind the dialog cannot reset the form. */
  readonly editPlant = signal<Plant | null>(null);

  close() {
    this.editing.set(false);
    this.editPlant.set(null);
  }

  edit() {
    this.editPlant.set({ ...this.plant() });
    this.editing.set(true);
  }

  readonly waterAmount = computed(() => this.plant().care?.waterAmount ?? null);
  readonly fertilizerType = computed(() => this.plant().care?.fertilizerType?.trim() || null);
  readonly hasNotes = computed(() => this.waterAmount() !== null || this.fertilizerType() !== null);
}
