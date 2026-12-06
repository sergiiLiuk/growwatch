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
import { MapBed, bedSpots, buildGreenhouseMap, cropTotals } from './greenhouse-map';

/** Plants drawn in one bed; the rest show as "+N". */
const BED_SPOTS = 12;

/**
 * A read-only, top-down overview of what grows where: each greenhouse as a
 * frame with its beds as tiles, each tile showing the crops in that bed.
 * Tapping a bed lists its plantings, each linking to its page.
 */
@Component({
  selector: 'app-greenhouse-map-page',
  imports: [NgTemplateOutlet, RouterLink, TranslocoDirective, PageHeaderComponent, DialogComponent, LoadingComponent, EmptyStateComponent, LoadErrorComponent],
  styles: [`
    /* Top-down greenhouse in the app's flat card style: white frame, muted path, light green beds. */
    .layout { display: grid; gap: 0.5rem 0; }
    .layout.two { grid-template-columns: minmax(0, 1fr) 2rem minmax(0, 1fr); }
    .layout.one { grid-template-columns: minmax(0, 1fr) 2rem; }
    .path { grid-column: 2; margin: 0 0.5rem -1rem; border-radius: 0.375rem 0.375rem 0 0; background: var(--color-gw-surface-muted); }
    .bed:focus-visible, .pots:focus-visible { outline: 0.1875rem solid var(--color-gw-green-dark); outline-offset: 0.125rem; }
  `],
  template: `
    <div class="gw-page-wide" *transloco="let t">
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
          @if (g.beds.length) {
            <section class="bg-white shadow-gw-sm rounded-2xl p-4 mb-4" [attr.aria-label]="g.name" [attr.data-testid]="'map-greenhouse-' + g.id">
              <h2 class="text-body font-semibold text-gw-text mb-3 break-words">{{ g.name }}</h2>
              <ul class="layout" [class.two]="g.beds.length > 1" [class.one]="g.beds.length === 1">
                @for (b of g.beds; track b.id; let i = $index) {
                  <li [style.grid-column]="g.beds.length > 1 && i % 2 === 1 ? 3 : 1" [style.grid-row]="rowOf(i, g.beds.length)">
                    <ng-container *ngTemplateOutlet="bed; context: { $implicit: b }" />
                  </li>
                }
                <li class="path" aria-hidden="true" [style.grid-row]="'1 / span ' + rows(g.beds.length)"></li>
              </ul>
            </section>
          }
        }

        @if (map().notPlaced; as np) {
          <section class="bg-white shadow-gw-sm rounded-2xl p-4 mb-4" [attr.aria-label]="t('map.notPlacedTitle')" data-testid="map-not-placed">
            <h2 class="mb-3 text-body font-semibold text-gw-text">{{ t('map.notPlacedTitle') }}</h2>
            <button type="button" class="pots w-full min-h-11 flex flex-wrap gap-1.5 p-2 rounded-xl border border-dashed border-gw-border-strong hover:bg-gw-surface-muted transition-colors" (click)="openBed(np, $event.currentTarget)" data-testid="map-bed-not-placed"
                    [attr.aria-label]="bedLabel(np, t)">
              @for (s of spotsOf(np).spots; track s.key) {
                <span class="w-9 h-9 rounded-full flex items-center justify-center text-body" [class]="style(s.plant.type).bg" aria-hidden="true">{{ emoji(s.plant.type) }}</span>
              }
              @if (spotsOf(np).more) { <span class="self-center text-caption font-semibold text-gw-muted" aria-hidden="true">+{{ spotsOf(np).more }}</span> }
            </button>
          </section>
        }

        <!-- Legend: everything that grows, all beds together -->
        @if (totals().length) {
          <section class="bg-white shadow-gw-sm rounded-2xl p-4" data-testid="map-legend">
            <h2 class="text-small font-semibold text-gw-text mb-2">{{ t('map.inTotal', { n: plants().length }) }}</h2>
            <ul class="grid grid-cols-2 sm:grid-cols-3 gap-x-3 gap-y-2">
              @for (c of totals(); track c.key) {
                <li class="flex items-center gap-2 min-w-0">
                  <span class="w-8 h-8 rounded-full flex items-center justify-center shrink-0 text-body" [class]="style(c.plant.type).bg" aria-hidden="true">{{ emoji(c.plant.type) }}</span>
                  <span class="flex-1 min-w-0 text-small text-gw-text truncate">{{ crop(c.plant) }}</span>
                  <span class="text-small font-semibold text-gw-text">{{ c.plants }}</span>
                </li>
              }
            </ul>
          </section>
        } @else if (places.beds().length > 0) {
          <div class="flex justify-center">
            <a routerLink="/plants/new" class="btn-primary">{{ t('plants.addFirstPlanting') }}</a>
          </div>
        }
      }

      <!-- One bed from above: wooden edge, soil, one plant per spot -->
      <ng-template #bed let-b>
        <button type="button" class="bed w-full h-full min-h-32 flex flex-col text-left rounded-xl p-3 transition-colors"
                [class]="b.plants ? 'bg-gw-green-light hover:bg-gw-green-mid/40' : 'bg-gw-surface-muted border border-dashed border-gw-border-strong hover:bg-gw-border'"
                (click)="openBed(b, $event.currentTarget)" [attr.data-testid]="'map-bed-' + b.id" [attr.aria-label]="bedLabel(b, t)">
          <span class="flex items-baseline gap-2 w-full">
            <span class="flex-1 min-w-0 text-small font-semibold text-gw-text truncate">{{ b.name }}</span>
            @if (b.plants) { <span class="shrink-0 text-caption text-gw-muted">{{ b.plants }}</span> }
          </span>
          @if (b.plants) {
            <span class="flex flex-wrap gap-1 mt-2" aria-hidden="true">
              @for (s of spotsOf(b).spots; track s.key) {
                <span class="plant w-8 h-8 rounded-full bg-white flex items-center justify-center text-body">{{ emoji(s.plant.type) }}</span>
              }
              @if (spotsOf(b).more) { <span class="self-center text-caption font-semibold text-gw-green-dark">+{{ spotsOf(b).more }}</span> }
            </span>
            <span class="mt-auto pt-2 flex flex-col gap-0.5 text-caption text-gw-text" aria-hidden="true">
              @for (c of b.crops; track c.key) {
                <span class="flex gap-2"><span class="flex-1 min-w-0 truncate">{{ crop(c.plant) }}</span><span class="font-semibold">{{ c.plants }}</span></span>
              }
            </span>
          } @else {
            <span class="m-auto text-caption text-gw-muted">{{ t('map.empty') }}</span>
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
  readonly plantService = inject(PlantService);
  readonly places = inject(PlaceService);
  private transloco = inject(TranslocoService);
  readonly plants = this.plantService.plants;

  readonly map = computed(() => buildGreenhouseMap(this.plants(), this.places.greenhouses()));
  readonly totals = computed(() => cropTotals(this.plants()));
  /** Drawn plants per bed, cached per map so the template can ask twice. */
  private spots = computed(() => {
    const m = this.map();
    const all = [...m.greenhouses.flatMap(g => g.beds), ...(m.notPlaced ? [m.notPlaced] : [])];
    return new Map(all.map(b => [b, bedSpots(b, BED_SPOTS)]));
  });
  readonly openedBed = signal<MapBed<Plant> | null>(null);
  readonly opener = signal<HTMLElement | null>(null);

  constructor() {
    this.places.load(true);
  }

  openBed(bed: MapBed<Plant>, el: EventTarget | null) {
    this.opener.set(el as HTMLElement | null);
    this.openedBed.set(bed);
  }

  spotsOf(b: MapBed<Plant>) { return this.spots().get(b) ?? bedSpots(b, BED_SPOTS); }

  /** Beds alternate left and right of the path: rows needed, and the row of bed i. */
  rows(n: number) { return n > 1 ? Math.ceil(n / 2) : 1; }
  rowOf(i: number, n: number) { return n > 1 ? Math.floor(i / 2) + 1 : 1; }

  /** Screen-reader text for a bed: name, plant count and crops. */
  bedLabel(b: MapBed<Plant>, t: (k: string, p?: Record<string, unknown>) => string) {
    const name = b.name || t('places.notPlacedYet');
    if (!b.plants) return `${name}, ${t('map.empty')}`;
    const crops = b.crops.map(c => `${this.crop(c.plant)} ${c.plants}`).join(', ');
    return `${name}, ${t(pluralKey('plants.plantCount', b.plants), { n: b.plants })}: ${crops}`;
  }

  style(type: PlantType) { return PLANT_TYPE_STYLE[type] ?? PLANT_TYPE_STYLE.OTHER; }
  emoji(type: PlantType) { return this.style(type).emoji; }
  crop(p: Plant) { return this.plantService.cropLabel(p); }
  planted(p: Plant) { return formatPlantedDate(p.plantedDate, this.transloco.getActiveLang()); }
}
