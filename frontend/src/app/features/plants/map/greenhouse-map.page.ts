import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NgTemplateOutlet } from '@angular/common';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import { DialogComponent } from '../../../shared/components/dialog/dialog.component';
import { LoadingComponent } from '../../../shared/components/atoms/loading.component';
import { EmptyStateComponent } from '../../../shared/components/atoms/empty-state.component';
import { LoadErrorComponent } from '../../../shared/components/atoms/load-error.component';
import { PlaceService } from '../../../core/services/place.service';
import { Plant, PlantType, PlantService } from '../../../core/services/plant.service';
import { PLANT_TYPE_STYLE } from '../../../core/constants/plant-styles';
import { pluralKey } from '../../../core/utils/plural';
import { formatPlantedDate } from '../../../core/utils/planting';
import { MapBed, buildGreenhouseMap } from './greenhouse-map';

/** Crops shown by name on a bed tile; the rest are summed into "+N more". */
const TILE_CROPS = 3;

/**
 * A read-only, top-down overview of what grows where: each greenhouse as a
 * frame with its beds as tiles, each tile showing the crops in that bed.
 * Tapping a bed lists its plantings, each linking to its page.
 */
@Component({
  selector: 'app-greenhouse-map-page',
  imports: [NgTemplateOutlet, RouterLink, TranslocoDirective, PageHeaderComponent, DialogComponent, LoadingComponent, EmptyStateComponent, LoadErrorComponent],
  template: `
    <div class="gw-page" *transloco="let t">
      <app-page-header [title]="t('map.title')" [subtitle]="t('map.subtitle')" backFallback="/plants" />

      @if (plantService.plantsError() && plants().length === 0) {
        <app-load-error (retry)="plantService.reload()" [report]="plantService.plantsErrorReport()" />
      } @else if (!places.loaded() || (plantService.plantsLoading() && plants().length === 0)) {
        <app-loading />
      } @else {
        @if (places.beds().length === 0) {
          <app-empty-state emoji="🏡" [title]="t('map.noBedsTitle')" [subtitle]="t('map.noBedsBody')" />
          <div class="flex justify-center -mt-8 mb-6">
            <a routerLink="/plants/places" class="btn-primary">{{ t('places.nudgeAdd') }}</a>
          </div>
        }

        @for (g of map().greenhouses; track g.id) {
          @if (g.beds.length || map().greenhouses.length > 1) {
            <section class="mb-5 rounded-2xl border-2 border-gw-green-mid bg-gw-green-light p-3" [attr.aria-label]="g.name"
                     [attr.data-testid]="'map-greenhouse-' + g.id">
              <h2 class="px-1 mb-3 text-body font-semibold text-gw-green-dark break-words">🏡 {{ g.name }}</h2>
              @if (g.beds.length) {
                <ul class="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  @for (b of g.beds; track b.id) {
                    <li>
                      <ng-container *ngTemplateOutlet="tile; context: { $implicit: b }" />
                    </li>
                  }
                </ul>
              } @else {
                <p class="px-1 pb-1 text-small text-gw-muted">{{ t('places.noBeds') }}</p>
              }
            </section>
          }
        }

        @if (map().notPlaced; as np) {
          <section class="mb-5 rounded-2xl border-2 border-dashed border-gw-border-strong p-3" [attr.aria-label]="t('places.notPlacedYet')"
                   data-testid="map-not-placed">
            <h2 class="px-1 mb-3 text-body font-semibold text-gw-text">{{ t('places.notPlacedYet') }}</h2>
            <ng-container *ngTemplateOutlet="tile; context: { $implicit: np }" />
          </section>
        }

        @if (plants().length === 0 && places.beds().length > 0) {
          <div class="flex justify-center">
            <a routerLink="/plants/new" class="btn-primary">{{ t('plants.addFirstPlanting') }}</a>
          </div>
        }
      }

      <!-- One bed: name, crop emojis, top crops with plant counts -->
      <ng-template #tile let-b>
        <button type="button" (click)="openBed(b, $event.currentTarget)" [attr.data-testid]="'map-bed-' + b.id"
                class="w-full h-full min-h-28 flex flex-col text-left bg-white rounded-xl shadow-gw-sm p-3 hover:bg-gw-surface-muted transition-colors">
          <span class="flex items-baseline gap-2 w-full">
            <span class="flex-1 min-w-0 text-small font-semibold text-gw-text break-words">{{ b.name || t('places.notPlacedYet') }}</span>
            @if (b.plants) {
              <span class="shrink-0 text-caption text-gw-muted">{{ t(pluralKey('plants.plantCount', b.plants), { n: b.plants }) }}</span>
            }
          </span>
          @if (b.crops.length) {
            <span class="mt-2 flex flex-wrap gap-1 text-title leading-none" aria-hidden="true">
              @for (c of b.crops; track c.key) { <span>{{ emoji(c.plant.type) }}</span> }
            </span>
            <span class="mt-2 flex flex-col gap-0.5">
              @for (c of b.crops.slice(0, tileCrops); track c.key) {
                <span class="text-caption text-gw-text truncate">{{ crop(c.plant) }} · {{ c.plants }}</span>
              }
              @if (b.crops.length > tileCrops) {
                <span class="text-caption text-gw-muted">{{ t('map.more', { n: b.crops.length - tileCrops }) }}</span>
              }
            </span>
          } @else {
            <span class="mt-2 text-caption text-gw-muted">{{ t('map.empty') }}</span>
          }
        </button>
      </ng-template>

      <!-- Bed sheet: its plantings, each linking to the planting page -->
      <app-dialog [open]="!!openedBed()" variant="sheet" [returnFocus]="opener()"
                  [title]="openedBed() ? (openedBed()!.name || t('places.notPlacedYet')) : ''"
                  [subtitle]="openedBed() ? t(pluralKey('places.plantingCount', openedBed()!.plantings.length), { n: openedBed()!.plantings.length }) : null"
                  (closed)="openedBed.set(null)">
        @if (openedBed(); as b) {
          <ul class="flex flex-col gap-2 pb-1">
            @for (p of b.plantings; track p.id) {
              <li>
                <a [routerLink]="['/plants', p.id]" class="min-h-11 flex items-center gap-3 p-2 rounded-xl hover:bg-gw-surface-muted transition-colors">
                  <span class="w-10 h-10 rounded-full flex items-center justify-center shrink-0 text-title" [class]="style(p.type).bg" aria-hidden="true">{{ emoji(p.type) }}</span>
                  <span class="flex-1 min-w-0">
                    <span class="block text-body font-medium text-gw-text truncate">{{ p.name }}</span>
                    <span class="block text-caption text-gw-muted">
                      {{ t(pluralKey('plants.plantCount', p.count), { n: p.count }) }} · {{ t('plants.plantedOnDate', { date: planted(p) }) }}
                    </span>
                  </span>
                </a>
              </li>
            } @empty {
              <li class="text-small text-gw-muted">{{ t('places.emptyBed') }}</li>
            }
          </ul>
        }
      </app-dialog>
    </div>
  `,
})
export class GreenhouseMapPage {
  readonly pluralKey = pluralKey;
  readonly tileCrops = TILE_CROPS;
  readonly plantService = inject(PlantService);
  readonly places = inject(PlaceService);
  private transloco = inject(TranslocoService);
  readonly plants = this.plantService.plants;

  readonly map = computed(() => buildGreenhouseMap(this.plants(), this.places.greenhouses()));
  readonly openedBed = signal<MapBed<Plant> | null>(null);
  readonly opener = signal<HTMLElement | null>(null);

  constructor() {
    this.places.load(true);
  }

  openBed(bed: MapBed<Plant>, el: EventTarget | null) {
    this.opener.set(el as HTMLElement | null);
    this.openedBed.set(bed);
  }

  style(type: PlantType) { return PLANT_TYPE_STYLE[type] ?? PLANT_TYPE_STYLE.OTHER; }
  emoji(type: PlantType) { return this.style(type).emoji; }
  crop(p: Plant) { return this.plantService.cropLabel(p); }
  planted(p: Plant) { return formatPlantedDate(p.plantedDate, this.transloco.getActiveLang()); }
}
