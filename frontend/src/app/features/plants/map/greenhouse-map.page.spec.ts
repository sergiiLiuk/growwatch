import { computed, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { Plant, PlantService } from '../../../core/services/plant.service';
import { Greenhouse, PlaceService } from '../../../core/services/place.service';
import { GreenhouseMapPage } from './greenhouse-map.page';

const en = {
  map: { title: 'Greenhouse map', subtitle: 'S', noBedsTitle: 'No beds yet', noBedsBody: 'B', empty: 'Empty',
    notPlacedTitle: 'Not in a bed yet', inTotal: 'Everything growing · {{ n }} plantings' },
  places: { notPlacedYet: 'Not placed yet', nudgeAdd: 'Add beds', noBeds: 'No beds yet.', emptyBed: 'Nothing planted here yet.',
    plantingCount: '{{ n }} plantings', plantingCountOne: '1 planting' },
  plants: { plantCount: '{{ n }} plants', plantCountOne: '1 plant', plantedOnDate: 'planted {{ date }}', addFirstPlanting: 'Add' },
};

const plant = (id: string, type: string, bedId: string | null, count = 1) =>
  ({ id, name: 'P' + id, type, count, cropName: null, plantedDate: new Date('2026-11-01'), bedId }) as unknown as Plant;

const plants = signal<Plant[]>([]);
const greenhouses = signal<Greenhouse[]>([]);

// jsdom has no showModal()/close(); minimal stand-ins (same as dialog.component.spec.ts).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const proto = HTMLDialogElement.prototype as any;
const original = { showModal: proto.showModal, close: proto.close };

describe('GreenhouseMapPage', () => {
  beforeAll(() => {
    proto.showModal = function (this: HTMLDialogElement) { this.setAttribute('open', ''); };
    proto.close = function (this: HTMLDialogElement) { this.removeAttribute('open'); };
  });
  afterAll(() => { proto.showModal = original.showModal; proto.close = original.close; });

  beforeEach(async () => {
    plants.set([]); greenhouses.set([]);
    await TestBed.configureTestingModule({
      imports: [GreenhouseMapPage, TranslocoTestingModule.forRoot({
        langs: { en }, translocoConfig: { availableLangs: ['en'], defaultLang: 'en' }, preloadLangs: true,
      })],
      providers: [
        provideRouter([]),
        { provide: PlantService, useValue: {
          plants, plantsLoading: signal(false), plantsError: signal(false), plantsErrorReport: signal(null),
          reload: vi.fn(), cropLabel: (p: Plant) => (p.type === 'TOMATO' ? 'Tomato' : 'Basil'),
        } },
        { provide: PlaceService, useValue: {
          greenhouses, loaded: signal(true), load: vi.fn(),
          beds: computed(() => greenhouses().flatMap(g => g.beds)),
        } },
      ],
    }).compileComponents();
  });

  it('draws each bed with its crops, then plantings without a bed, and lists a bed\'s plantings on tap', () => {
    greenhouses.set([{ id: 'g1', name: 'Greenhouse', order: 0, beds: [
      { id: 'b1', greenhouseId: 'g1', name: 'Left', order: 0 },
      { id: 'b2', greenhouseId: 'g1', name: 'Right', order: 1 },
    ] }]);
    plants.set([plant('a', 'TOMATO', 'b1', 4), plant('b', 'BASIL', 'b1', 2), plant('c', 'TOMATO', null)]);
    const f = TestBed.createComponent(GreenhouseMapPage);
    f.detectChanges();
    const el: HTMLElement = f.nativeElement;

    const left = el.querySelector('[data-testid="map-bed-b1"]')!;
    expect(left.getAttribute('aria-label')).toBe('Left, 6 plants: Tomato 4, Basil 2');
    expect(left.querySelectorAll('.plant').length).toBe(6);
    expect(el.querySelector('[data-testid="map-bed-b2"]')!.textContent).toContain('Empty');
    expect(el.querySelector('[data-testid="map-not-placed"] button span')).toBeTruthy();
    const legend = el.querySelector('[data-testid="map-legend"]')!.textContent!.replace(/\s+/g, ' ');
    expect(legend).toContain('3 plantings');
    expect(legend).toMatch(/Tomato\s*5/);

    (left as HTMLButtonElement).click();
    f.detectChanges();
    expect(f.componentInstance.openedBed()?.id).toBe('b1');
    const links = [...el.querySelectorAll('dialog a')].map(a => a.textContent);
    expect(links.length).toBe(2);
    expect(links[0]).toContain('Pa');
  });

  it('points to adding beds when there are none', () => {
    plants.set([plant('a', 'TOMATO', null)]);
    const f = TestBed.createComponent(GreenhouseMapPage);
    f.detectChanges();
    expect(f.nativeElement.textContent).toContain('No beds yet');
    expect(f.nativeElement.querySelector('a[href="/plants/places"]')).toBeTruthy();
  });
});
