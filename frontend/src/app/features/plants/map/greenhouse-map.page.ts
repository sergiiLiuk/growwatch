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
    /* Top-down greenhouse: glazed frame, gravel path, wooden beds with soil. */
    .gh {
      position: relative;
      border: 0.375rem solid var(--color-gw-green-mid);
      border-radius: 0.75rem;
      padding: 0.75rem;
      background:
        repeating-linear-gradient(90deg, transparent 0 3.9rem, rgb(255 255 255 / 0.55) 3.9rem 4rem),
        linear-gradient(180deg, var(--color-gw-green-light), #f4f9ef);
      box-shadow: inset 0 0 0 0.125rem rgb(255 255 255 / 0.7), 0 0.25rem 1rem rgb(15 23 42 / 0.08);
    }
    .gh-sign {
      position: absolute; top: -0.9rem; left: 50%; transform: translateX(-50%);
      max-width: 80%; padding: 0.2rem 0.85rem; border-radius: 0.375rem;
      background: var(--color-gw-green-dark); color: #fff;
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
      box-shadow: 0 0.125rem 0.375rem rgb(15 23 42 / 0.2);
    }
    .gh-door {
      position: absolute; bottom: -0.375rem; left: 50%; transform: translateX(-50%);
      width: 2.75rem; height: 0.375rem; background: var(--color-gw-parchment);
    }
    .gh-door::before, .gh-door::after {
      content: ''; position: absolute; bottom: 0; width: 0.125rem; height: 0.9rem; background: var(--color-gw-green-mid);
    }
    .gh-door::before { left: 0; } .gh-door::after { right: 0; }
    .layout { display: grid; gap: 0.625rem 0; margin-top: 0.75rem; }
    .layout.two { grid-template-columns: minmax(0, 1fr) 2.25rem minmax(0, 1fr); }
    .layout.one { grid-template-columns: minmax(0, 1fr) 2.25rem; }
    .path {
      grid-column: 2; margin-bottom: -1.125rem; border-radius: 0.25rem 0.25rem 0 0;
      background-color: #e7e2d6;
      background-image:
        radial-gradient(circle at 20% 30%, #cfc6b3 0.09rem, transparent 0.1rem),
        radial-gradient(circle at 70% 60%, #d8d0bf 0.08rem, transparent 0.09rem),
        radial-gradient(circle at 45% 85%, #c9bfab 0.07rem, transparent 0.08rem);
      background-size: 0.7rem 0.7rem, 0.9rem 0.9rem, 0.8rem 0.8rem;
      margin-inline: 0.375rem;
    }
    .bed {
      display: flex; flex-direction: column; width: 100%; height: 100%; min-height: 9rem;
      text-align: left; border-radius: 0.625rem; padding: 0.3rem;
      background: linear-gradient(180deg, #b07d4f, #8d5f3a);
      box-shadow: 0 0.2rem 0.5rem rgb(60 40 20 / 0.25);
      transition: transform 120ms ease, box-shadow 120ms ease;
    }
    .bed:hover { transform: translateY(-0.0625rem); box-shadow: 0 0.35rem 0.9rem rgb(60 40 20 / 0.3); }
    .bed:focus-visible { outline: 0.1875rem solid var(--color-gw-green-dark); outline-offset: 0.125rem; }
    .soil {
      flex: 1; display: flex; flex-direction: column; border-radius: 0.4rem; padding: 0.5rem;
      background-color: #5a4030;
      background-image:
        radial-gradient(circle at 25% 35%, rgb(0 0 0 / 0.18) 0.1rem, transparent 0.12rem),
        radial-gradient(circle at 75% 70%, rgb(255 255 255 / 0.07) 0.09rem, transparent 0.11rem);
      background-size: 0.75rem 0.75rem, 1rem 1rem;
      box-shadow: inset 0 0.15rem 0.4rem rgb(0 0 0 / 0.35);
    }
    .plank {
      align-self: flex-start; max-width: 100%; display: flex; align-items: baseline; gap: 0.375rem;
      padding: 0.1rem 0.5rem; border-radius: 0.25rem;
      background: #f3e6c9; color: #3b2a1e;
      box-shadow: 0 0.0625rem 0.125rem rgb(0 0 0 / 0.3);
    }
    .plants { display: flex; flex-wrap: wrap; gap: 0.25rem; margin-top: 0.5rem; align-content: flex-start; }
    .plant {
      width: 2rem; height: 2rem; display: flex; align-items: center; justify-content: center;
      border-radius: 9999px; font-size: 1.25rem; line-height: 1;
      background: radial-gradient(circle at 40% 35%, #8fcf6b, #4f9a3a 70%);
      box-shadow: 0 0.1rem 0.2rem rgb(0 0 0 / 0.35);
    }
    .more { color: #f3e6c9; align-self: center; }
    .crops { margin-top: auto; padding-top: 0.5rem; color: #f3e6c9; display: flex; flex-direction: column; gap: 0.125rem; }
    .pots {
      display: flex; flex-wrap: wrap; gap: 0.375rem; width: 100%; padding: 0.5rem; text-align: left;
      border-radius: 0.625rem; background: var(--color-gw-surface);
      box-shadow: 0 0.0625rem 0.25rem rgb(15 23 42 / 0.08);
    }
    .pots:focus-visible { outline: 0.1875rem solid var(--color-gw-green-dark); outline-offset: 0.125rem; }
    .pot {
      width: 2.25rem; height: 2.25rem; display: flex; align-items: center; justify-content: center;
      font-size: 1.25rem; line-height: 1; border-radius: 0.3rem 0.3rem 0.75rem 0.75rem;
      background: linear-gradient(180deg, #d0845a, #b3663f);
      box-shadow: inset 0 0.2rem 0 rgb(255 255 255 / 0.2), 0 0.1rem 0.2rem rgb(0 0 0 / 0.25);
    }
    .empty-soil { margin: auto; color: #e6d7c3; font-style: italic; }
    .tray {
      border-radius: 0.75rem; padding: 0.625rem;
      background: var(--color-gw-surface-muted);
      border: 0.125rem dashed var(--color-gw-border-strong);
    }
    @media (min-width: 40rem) { .plant { width: 2.25rem; height: 2.25rem; font-size: 1.375rem; } }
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
            <section class="gh mt-6 mb-8" [attr.aria-label]="g.name" [attr.data-testid]="'map-greenhouse-' + g.id">
              <h2 class="gh-sign text-small font-semibold">{{ g.name }}</h2>
              <ul class="layout" [class.two]="g.beds.length > 1" [class.one]="g.beds.length === 1">
                @for (b of g.beds; track b.id; let i = $index) {
                  <li [style.grid-column]="g.beds.length > 1 && i % 2 === 1 ? 3 : 1" [style.grid-row]="rowOf(i, g.beds.length)">
                    <ng-container *ngTemplateOutlet="bed; context: { $implicit: b }" />
                  </li>
                }
                <li class="path" aria-hidden="true" [style.grid-row]="'1 / span ' + rows(g.beds.length)"></li>
              </ul>
              <span class="gh-door" aria-hidden="true"></span>
            </section>
          }
        }

        @if (map().notPlaced; as np) {
          <section class="tray mb-6" [attr.aria-label]="t('map.notPlacedTitle')" data-testid="map-not-placed">
            <h2 class="px-1 mb-2 text-small font-semibold text-gw-text">{{ t('map.notPlacedTitle') }}</h2>
            <button type="button" class="pots" (click)="openBed(np, $event.currentTarget)" data-testid="map-bed-not-placed"
                    [attr.aria-label]="bedLabel(np, t)">
              @for (s of spotsOf(np).spots; track s.key) {
                <span class="pot" aria-hidden="true">{{ emoji(s.plant.type) }}</span>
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
        <button type="button" class="bed" (click)="openBed(b, $event.currentTarget)" [attr.data-testid]="'map-bed-' + b.id"
                [attr.aria-label]="bedLabel(b, t)">
          <span class="soil">
            <span class="plank">
              <span class="text-small font-semibold truncate">{{ b.name }}</span>
              @if (b.plants) { <span class="text-caption shrink-0">{{ b.plants }}</span> }
            </span>
            @if (b.plants) {
              <span class="plants" aria-hidden="true">
                @for (s of spotsOf(b).spots; track s.key) {
                  <span class="plant">{{ emoji(s.plant.type) }}</span>
                }
                @if (spotsOf(b).more) { <span class="more text-caption font-semibold">+{{ spotsOf(b).more }}</span> }
              </span>
              <span class="crops text-caption" aria-hidden="true">
                @for (c of b.crops; track c.key) {
                  <span class="flex gap-2"><span class="flex-1 min-w-0 truncate">{{ crop(c.plant) }}</span><span class="font-semibold">{{ c.plants }}</span></span>
                }
              </span>
            } @else {
              <span class="empty-soil text-caption">{{ t('map.empty') }}</span>
            }
          </span>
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
