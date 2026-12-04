import { Component, computed, effect, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { firstValueFrom } from 'rxjs';
import { DialogComponent } from '../../../shared/components/dialog/dialog.component';
import { InputDirective } from '../../../shared/components/field/input.directive';
import { PlaceService } from '../../../core/services/place.service';
import { ToastService, reportFor } from '../../../core/services/toast.service';
import { errorKey } from '../../../core/utils/error-key';
import { PLACE_NAME_MAX } from './places';

/**
 * "Move to bed": pick a bed (or "Not placed"), or add a new bed on the spot.
 * Emits the chosen bed id, or null for "Not placed".
 */
@Component({
  selector: 'app-bed-picker-dialog',
  imports: [DialogComponent, FormsModule, RouterLink, TranslocoDirective, InputDirective],
  template: `
    <ng-container *transloco="let t">
      <app-dialog [open]="open()" variant="sheet" [title]="title()" [returnFocus]="returnFocus()" (closed)="cancelled.emit()">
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

        <form class="mt-3 flex items-end gap-2" (ngSubmit)="addBed()">
          <div class="flex-1">
            <label for="new-bed-name" class="block text-small font-medium text-gw-text mb-1.5">{{ t('places.newBed') }}</label>
            <input gwInput id="new-bed-name" name="newBed" type="text" autocomplete="off" [maxlength]="maxName"
                   [placeholder]="t('places.bedPlaceholder')" [ngModel]="newName()" (ngModelChange)="newName.set($event)" />
          </div>
          <button type="submit" class="btn-secondary shrink-0" [disabled]="!newName().trim() || adding()">{{ t('places.add') }}</button>
        </form>
        <a routerLink="/plants/places" (click)="cancelled.emit()" class="btn-text mt-2 inline-flex">{{ t('places.manage') }}</a>

        <div dialog-actions class="gw-actions">
          <button type="submit" form="bed-picker-form" class="btn-primary" [disabled]="saving()">{{ t('places.move') }}</button>
          <button type="button" (click)="cancelled.emit()" class="btn-secondary">{{ t('common.cancel') }}</button>
        </div>
      </app-dialog>
    </ng-container>
  `,
})
export class BedPickerDialogComponent {
  readonly places = inject(PlaceService);
  private transloco = inject(TranslocoService);
  private toast = inject(ToastService);

  open = input(false);
  /** How many plantings are being moved (for the title). */
  count = input(1);
  /** The current bed of a single planting, pre-selected. */
  currentBedId = input<string | null>(null);
  saving = input(false);
  returnFocus = input<HTMLElement | null>(null);
  chosen = output<string | null>();
  cancelled = output<void>();

  readonly maxName = PLACE_NAME_MAX;
  choice = signal<string | null>(null);
  newName = signal('');
  adding = signal(false);

  showGreenhouses = computed(() => this.places.greenhouses().length > 1);
  title = computed(() => this.transloco.translate(this.count() > 1 ? 'places.moveTitleMany' : 'places.moveTitle', { n: this.count() }));

  constructor() {
    effect(() => {
      if (!this.open()) return;
      this.places.load();
      this.choice.set(this.currentBedId());
      this.newName.set('');
    });
  }

  async addBed() {
    const name = this.newName().trim();
    if (!name || this.adding()) return;
    this.adding.set(true);
    try {
      const bed = await firstValueFrom(this.places.addBed(name, null, this.transloco.translate('places.defaultGreenhouse')));
      this.choice.set(bed.id);
      this.newName.set('');
    } catch (err) {
      this.toast.error(errorKey(err, 'common.saveFailed'), undefined, reportFor('addBed', err));
    } finally {
      this.adding.set(false);
    }
  }

  confirm() {
    if (this.saving()) return;
    this.chosen.emit(this.choice());
  }
}
