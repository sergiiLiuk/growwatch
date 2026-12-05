import { Component, computed, effect, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { DialogComponent } from '../../../shared/components/dialog/dialog.component';
import { PlaceService } from '../../../core/services/place.service';

/**
 * "Move to bed": pick a bed (or "Not placed"). New beds are added under Manage beds.
 * Emits the chosen bed id, or null for "Not placed".
 */
@Component({
  selector: 'app-bed-picker-dialog',
  imports: [DialogComponent, FormsModule, RouterLink, TranslocoDirective],
  template: `
    <ng-container *transloco="let t">
      <app-dialog [open]="open()" variant="sheet" [title]="title()" [returnFocus]="returnFocus()" (closed)="cancelled.emit()">
        @if (noBeds()) {
          <!-- No beds yet: nothing to move to, so point at Manage beds -->
          <div class="text-center py-4" data-testid="bed-picker-empty">
            <p class="text-body text-gw-text">{{ t('places.noBeds') }}</p>
            <p class="text-small text-gw-muted mt-1">{{ t('places.noBedsBody') }}</p>
            <a routerLink="/plants/places" (click)="cancelled.emit()" class="btn-primary mt-4">{{ t('places.nudgeAdd') }}</a>
          </div>
        } @else {
        <form id="bed-picker-form" (ngSubmit)="confirm()">
          <fieldset>
            <legend class="sr-only">{{ t('places.pickBed') }}</legend>
            <div class="shadow-gw-sm rounded-xl divide-y divide-gw-border max-h-72 overflow-y-auto">
              @for (g of places.greenhouses(); track g.id) {
                @if (showGreenhouses()) {
                  <div class="px-3 pt-3 pb-1 text-caption text-gw-muted font-medium uppercase tracking-wide">{{ g.name }}</div>
                }
                @for (b of g.beds; track b.id) {
                  <label class="flex items-center gap-3 min-h-11 px-3 py-2.5 cursor-pointer hover:bg-gw-surface-muted transition-colors">
                    <input type="radio" name="bed" class="w-5 h-5 shrink-0 accent-gw-green-dark cursor-pointer"
                           [checked]="choice() === b.id" (change)="choice.set(b.id)" />
                    <span class="flex-1 text-small text-gw-text break-words">{{ b.name }}</span>
                  </label>
                }
              }
              <label class="flex items-center gap-3 min-h-11 px-3 py-2.5 cursor-pointer hover:bg-gw-surface-muted transition-colors">
                <input type="radio" name="bed" class="w-5 h-5 shrink-0 accent-gw-green-dark cursor-pointer"
                       [checked]="choice() === null" (change)="choice.set(null)" />
                <span class="flex-1 text-small text-gw-muted">{{ t('places.notPlaced') }}</span>
              </label>
            </div>
          </fieldset>
        </form>

        <a routerLink="/plants/places" (click)="cancelled.emit()" class="btn-text mt-3 inline-flex">{{ t('places.manage') }}</a>
        }

        <div dialog-actions class="gw-actions">
          @if (!noBeds()) {
            <button type="submit" form="bed-picker-form" class="btn-primary" [disabled]="saving()">{{ t('places.move') }}</button>
          }
          <button type="button" (click)="cancelled.emit()" class="btn-secondary">{{ t('common.cancel') }}</button>
        </div>
      </app-dialog>
    </ng-container>
  `,
})
export class BedPickerDialogComponent {
  readonly places = inject(PlaceService);
  private transloco = inject(TranslocoService);

  open = input(false);
  /** How many plantings are being moved (for the title). */
  count = input(1);
  /** The current bed of a single planting, pre-selected. */
  currentBedId = input<string | null>(null);
  saving = input(false);
  returnFocus = input<HTMLElement | null>(null);
  chosen = output<string | null>();
  cancelled = output<void>();

  choice = signal<string | null>(null);

  /** Beds have loaded and there are none: show the empty state instead of a list with only "Not placed". */
  noBeds = computed(() => this.places.loaded() && this.places.beds().length === 0);
  showGreenhouses = computed(() => this.places.greenhouses().length > 1);
  title = computed(() => this.transloco.translate(this.count() > 1 ? 'places.moveTitleMany' : 'places.moveTitle', { n: this.count() }));

  constructor() {
    effect(() => {
      if (!this.open()) return;
      this.places.load();
      this.choice.set(this.currentBedId());
    });
  }

  confirm() {
    if (this.saving()) return;
    this.chosen.emit(this.choice());
  }
}
