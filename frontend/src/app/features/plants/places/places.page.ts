import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { firstValueFrom } from 'rxjs';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import { IconButtonComponent } from '../../../shared/components/icon-button/icon-button.component';
import { InputDirective } from '../../../shared/components/field/input.directive';
import { DialogComponent } from '../../../shared/components/dialog/dialog.component';
import { LoadingComponent } from '../../../shared/components/atoms/loading.component';
import { Bed, Greenhouse, PlaceService } from '../../../core/services/place.service';
import { PlantService } from '../../../core/services/plant.service';
import { ToastService, reportFor } from '../../../core/services/toast.service';
import { errorKey } from '../../../core/utils/error-key';
import { pluralKey } from '../../../core/utils/plural';
import { PLACE_NAME_MAX } from './places';

type Removal = { kind: 'bed'; item: Bed } | { kind: 'greenhouse'; item: Greenhouse };

/** Greenhouses and beds: add, rename, reorder beds, remove. Plantings are never deleted from here. */
@Component({
  selector: 'app-places-page',
  imports: [FormsModule, TranslocoDirective, PageHeaderComponent, IconButtonComponent, InputDirective, DialogComponent, LoadingComponent],
  template: `
    <div class="gw-page" *transloco="let t">
      <app-page-header [title]="t('places.title')" [subtitle]="t('places.subtitle')" backFallback="/plants" />

      @if (!places.loaded()) {
        <app-loading />
      } @else {
        @for (g of places.greenhouses(); track g.id) {
          <section class="bg-white shadow-gw-sm rounded-2xl p-3 mb-4" [attr.aria-label]="g.name">
            <div class="flex items-center gap-1">
              @if (renaming() === g.id) {
                <form class="flex-1 flex items-center gap-2" (ngSubmit)="saveRename()">
                  <input gwInput [id]="'rename-' + g.id" name="rename" type="text" autocomplete="off" [maxlength]="maxName"
                         [attr.aria-label]="t('places.greenhouseName')" [ngModel]="renameText()" (ngModelChange)="renameText.set($event)" />
                  <button type="submit" class="btn-primary shrink-0" [disabled]="!renameText().trim() || busy()">{{ t('common.save') }}</button>
                  <button type="button" class="btn-text shrink-0" (click)="renaming.set(null)">{{ t('common.cancel') }}</button>
                </form>
              } @else {
                <h2 class="flex-1 min-w-0 px-1 text-body font-semibold text-gw-text break-words">🏡 {{ g.name }}</h2>
                <app-icon-button icon="pencil" label="places.renameItem" [labelParams]="{ name: g.name }" (click)="startRename(g.id, g.name)" />
                <app-icon-button icon="trash-simple" variant="danger" label="places.removeItem" [labelParams]="{ name: g.name }"
                                 (click)="removal.set({ kind: 'greenhouse', item: g })" />
              }
            </div>

            <ul class="mt-2 flex flex-col divide-y divide-gw-border">
              @for (b of g.beds; track b.id; let i = $index; let last = $last) {
                <li class="flex items-center gap-1 py-1">
                  @if (renaming() === b.id) {
                    <form class="flex-1 flex items-center gap-2" (ngSubmit)="saveRename()">
                      <input gwInput [id]="'rename-' + b.id" name="rename" type="text" autocomplete="off" [maxlength]="maxName"
                             [attr.aria-label]="t('places.bedName')" [ngModel]="renameText()" (ngModelChange)="renameText.set($event)" />
                      <button type="submit" class="btn-primary shrink-0" [disabled]="!renameText().trim() || busy()">{{ t('common.save') }}</button>
                      <button type="button" class="btn-text shrink-0" (click)="renaming.set(null)">{{ t('common.cancel') }}</button>
                    </form>
                  } @else {
                    <span class="flex-1 min-w-0 px-1 text-small text-gw-text break-words">
                      {{ b.name }}
                      <span class="text-caption text-gw-muted">· {{ t(pluralKey('places.plantingCount', countIn(b.id)), { n: countIn(b.id) }) }}</span>
                    </span>
                    <app-icon-button icon="chevron-up" label="places.moveUp" [labelParams]="{ name: b.name }" [ariaDisabled]="i === 0" (click)="move(b, -1, i === 0)" />
                    <app-icon-button icon="chevron-down" label="places.moveDown" [labelParams]="{ name: b.name }" [ariaDisabled]="last" (click)="move(b, 1, last)" />
                    <app-icon-button icon="pencil" label="places.renameItem" [labelParams]="{ name: b.name }" (click)="startRename(b.id, b.name)" />
                    <app-icon-button icon="trash-simple" variant="danger" label="places.removeItem" [labelParams]="{ name: b.name }"
                                     (click)="removal.set({ kind: 'bed', item: b })" />
                  }
                </li>
              } @empty {
                <li class="py-2 px-1 text-small text-gw-muted">{{ t('places.noBeds') }}</li>
              }
            </ul>

            <form class="mt-2 flex items-end gap-2" (ngSubmit)="addBed(g.id)">
              <div class="flex-1">
                <label [for]="'new-bed-' + g.id" class="block text-small font-medium text-gw-text mb-1.5">{{ t('places.newBed') }}</label>
                <input gwInput [id]="'new-bed-' + g.id" name="newBed" type="text" autocomplete="off" [maxlength]="maxName"
                       [placeholder]="t('places.bedPlaceholder')" [ngModel]="newBedText(g.id)" (ngModelChange)="setNewBed(g.id, $event)" />
              </div>
              <button type="submit" class="btn-secondary shrink-0" [disabled]="!newBedText(g.id).trim() || busy()">{{ t('places.add') }}</button>
            </form>
          </section>
        } @empty {
          <div class="bg-white shadow-gw-sm rounded-2xl p-4 mb-4">
            <p class="text-body text-gw-text">{{ t('places.emptyTitle') }}</p>
            <p class="text-small text-gw-muted mt-1">{{ t('places.emptyBody') }}</p>
            <form class="mt-3 flex items-end gap-2" (ngSubmit)="addFirstBed()">
              <div class="flex-1">
                <label for="first-bed" class="block text-small font-medium text-gw-text mb-1.5">{{ t('places.newBed') }}</label>
                <input gwInput id="first-bed" name="firstBed" type="text" autocomplete="off" [maxlength]="maxName"
                       [placeholder]="t('places.bedPlaceholder')" [ngModel]="firstBed()" (ngModelChange)="firstBed.set($event)" />
              </div>
              <button type="submit" class="btn-primary shrink-0" [disabled]="!firstBed().trim() || busy()">{{ t('places.add') }}</button>
            </form>
          </div>
        }

        @if (places.greenhouses().length > 0) {
          <form class="flex items-end gap-2" (ngSubmit)="addGreenhouse()">
            <div class="flex-1">
              <label for="new-greenhouse" class="block text-small font-medium text-gw-text mb-1.5">{{ t('places.newGreenhouse') }}</label>
              <input gwInput id="new-greenhouse" name="newGreenhouse" type="text" autocomplete="off" [maxlength]="maxName"
                     [placeholder]="t('places.greenhousePlaceholder')" [ngModel]="newGreenhouse()" (ngModelChange)="newGreenhouse.set($event)" />
            </div>
            <button type="submit" class="btn-secondary shrink-0" [disabled]="!newGreenhouse().trim() || busy()">{{ t('places.add') }}</button>
          </form>
        }
      }
    </div>

    <ng-container *transloco="let t">
      <app-dialog [open]="!!removal()" [title]="removalTitle()" [subtitle]="t(removal()?.kind === 'greenhouse' ? 'places.removeGreenhouseBody' : 'places.removeBedBody')"
                  (closed)="removal.set(null)">
        <div dialog-actions class="gw-actions">
          <button type="button" (click)="confirmRemove()" [disabled]="busy()" class="btn-danger">{{ t('common.delete') }}</button>
          <button type="button" (click)="removal.set(null)" [disabled]="busy()" class="btn-secondary">{{ t('common.cancel') }}</button>
        </div>
      </app-dialog>
    </ng-container>
  `,
})
export class PlacesPage {
  readonly pluralKey = pluralKey;
  readonly places = inject(PlaceService);
  private plantService = inject(PlantService);
  private transloco = inject(TranslocoService);
  private toast = inject(ToastService);

  readonly maxName = PLACE_NAME_MAX;
  busy = signal(false);
  renaming = signal<string | null>(null);
  renameText = signal('');
  newBed = signal<Record<string, string>>({});
  firstBed = signal('');
  newGreenhouse = signal('');
  removal = signal<Removal | null>(null);

  private counts = computed(() => {
    const m = new Map<string, number>();
    for (const p of this.plantService.plants()) if (p.bedId) m.set(p.bedId, (m.get(p.bedId) ?? 0) + 1);
    return m;
  });

  removalTitle = computed(() => {
    const r = this.removal();
    return r ? this.transloco.translate('places.removeTitle', { name: r.item.name }) : '';
  });

  constructor() {
    this.places.load(true);
  }

  countIn(bedId: string): number {
    return this.counts().get(bedId) ?? 0;
  }

  newBedText(greenhouseId: string): string {
    return this.newBed()[greenhouseId] ?? '';
  }

  setNewBed(greenhouseId: string, value: string) {
    this.newBed.update(m => ({ ...m, [greenhouseId]: value }));
  }

  startRename(id: string, name: string) {
    this.renaming.set(id);
    this.renameText.set(name);
    setTimeout(() => document.getElementById('rename-' + id)?.focus());
  }

  private async run(label: string, work: () => Promise<unknown>): Promise<boolean> {
    if (this.busy()) return false;
    this.busy.set(true);
    try {
      await work();
      return true;
    } catch (err) {
      console.error(`Failed to ${label}:`, err);
      this.toast.error(errorKey(err, 'common.saveFailed'), undefined, reportFor(label, err));
      return false;
    } finally {
      this.busy.set(false);
    }
  }

  async saveRename() {
    const id = this.renaming();
    const name = this.renameText().trim();
    if (!id || !name) return;
    const isGreenhouse = this.places.greenhouses().some(g => g.id === id);
    const ok = await this.run('renamePlace', () => (isGreenhouse ? firstValueFrom(this.places.renameGreenhouse(id, name)) : firstValueFrom(this.places.renameBed(id, name))));
    if (ok) this.renaming.set(null);
  }

  async addBed(greenhouseId: string) {
    const name = (this.newBed()[greenhouseId] ?? '').trim();
    if (!name) return;
    if (await this.run('addBed', () => firstValueFrom(this.places.addBed(name, greenhouseId, '')))) this.setNewBed(greenhouseId, '');
  }

  async addFirstBed() {
    const name = this.firstBed().trim();
    if (!name) return;
    const ok = await this.run('addBed', () => firstValueFrom(this.places.addBed(name, null, this.transloco.translate('places.defaultGreenhouse'))));
    if (ok) this.firstBed.set('');
  }

  async addGreenhouse() {
    const name = this.newGreenhouse().trim();
    if (!name) return;
    if (await this.run('addGreenhouse', () => firstValueFrom(this.places.addGreenhouse(name)))) this.newGreenhouse.set('');
  }

  move(bed: Bed, delta: -1 | 1, blocked: boolean) {
    if (blocked) return;
    void this.run('reorderBeds', () => firstValueFrom(this.places.moveBed(bed, delta)));
  }

  async confirmRemove() {
    const r = this.removal();
    if (!r) return;
    const ok = await this.run('removePlace', () => (r.kind === 'bed' ? firstValueFrom(this.places.removeBed(r.item.id)) : firstValueFrom(this.places.removeGreenhouse(r.item.id))));
    if (ok) {
      this.toast.success('places.removed', { name: r.item.name });
      this.removal.set(null);
    }
  }
}
