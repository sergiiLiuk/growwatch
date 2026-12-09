import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { of } from 'rxjs';
import dayjs from 'dayjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GrowthProgressComponent } from './growth-progress.component';
import { PlantPageStore } from './plant-page.store';
import { Plant, PlantService } from '../../../core/services/plant.service';
import { ToastService } from '../../../core/services/toast.service';
import { PlantAction } from '../../../core/services/plant-action.service';

const en = {
  growth: {
    title: 'Growth', day: 'Day {{ n }}', barText: 'bar', window: 'First harvest {{ from }}–{{ to }}', firstHarvestOn: 'First harvest {{ date }}',
    stage: { notStarted: 'Starts', sprouting: 'Waiting to sprout', growing: 'Growing', soon: 'Harvest soon', ready: 'Harvest time', late: 'Late', harvesting: 'Harvesting' },
    start: { sown: 'Sown {{ date }}', planted: 'Planted {{ date }}' },
    hint: { notStarted: 'n', sprouting: 'Mark sprouting', growing: 'From {{ date }}', soon: 's', ready: 'r', late: 'l', harvesting: 'Log each', noData: 'Add packet days' },
    why: 'Why this date?', details: 'Growth details', addDays: 'Add days to harvest',
    explain: { crop: '{{ crop }} usually {{ min }}–{{ max }} days after {{ from }}.', packet: 'Packet {{ n }} from {{ from }}.', estimate: 'An estimate', sharpen: 'Mark milestones' },
    from: { plantedOut: 'planting out ({{ date }})', sown: 'sowing ({{ date }})', raising: 'raising {{ weeks }}', planted: 'planting ({{ date }})' },
    ask: { sprouted: 'Have the seeds sprouted?', plantedOut: 'Planted out yet?', yesToday: 'Yes, today', otherDate: 'Other date' },
    markedSprouted: 'Marked as sprouted', markedPlantedOut: 'Marked as planted out',
    field: { sprouted: 'Sprouted on', plantedOut: 'Planted out on', plantedOutHint: 'h', days: 'Days', daysHint: 'h' },
  },
  plant: { invalidDaysToHarvest: 'Whole number' },
  common: { save: 'Save', cancel: 'Cancel', saved: 'Saved' },
};

const plant = (over: Partial<Plant> = {}): Plant => ({
  id: 'p1', name: 'Tomato', type: 'TOMATO', plantedDate: dayjs().subtract(20, 'day').toDate(), count: 1, monitored: true,
  archived: false, archivedAt: null, code: null, care: null, harvestSummary: null, cropName: null, variety: null,
  startedFrom: 'seedling', createdAt: null, harvestTotals: [], bedId: null,
  sproutedDate: null, plantedOutDate: null, daysToHarvest: null, ...over,
});

describe('GrowthProgressComponent', () => {
  const plants = { setGrowth: vi.fn(), pluralLabel: vi.fn(() => 'Tomatoes') };
  const toast = { success: vi.fn(), error: vi.fn() };
  const store = { actions: signal<PlantAction[]>([]) };

  const render = (p: Plant) => {
    const f = TestBed.createComponent(GrowthProgressComponent);
    f.componentRef.setInput('plant', p);
    f.detectChanges();
    return f;
  };
  const el = (f: { nativeElement: HTMLElement }, id: string) => f.nativeElement.querySelector(`[data-testid=${id}]`) as HTMLElement | null;

  beforeEach(async () => {
    vi.clearAllMocks();
    store.actions.set([]);
    plants.setGrowth.mockReturnValue(of(plant()));
    await TestBed.configureTestingModule({
      imports: [GrowthProgressComponent, TranslocoTestingModule.forRoot({
        langs: { en }, translocoConfig: { availableLangs: ['en'], defaultLang: 'en' }, preloadLangs: true,
      })],
      providers: [
        { provide: PlantPageStore, useValue: store },
        { provide: PlantService, useValue: plants },
        { provide: ToastService, useValue: toast },
      ],
    }).compileComponents();
  });

  it('shows the stage, the day, a progress bar and the expected first harvest', () => {
    const f = render(plant());
    expect(el(f, 'growth-stage')!.textContent).toContain('Growing');
    expect(f.nativeElement.textContent).toContain('Day 21');
    expect(f.nativeElement.querySelector('[role=progressbar]')).toBeTruthy();
    expect(el(f, 'growth-window')!.textContent).toContain('First harvest');
    expect(el(f, 'growth-ask')).toBeNull();
  });

  it('explains the estimate on request', () => {
    const f = render(plant());
    const why = el(f, 'growth-why')!;
    expect(why.getAttribute('aria-expanded')).toBe('false');
    expect(f.nativeElement.querySelector('#growth-explain').getAttribute('aria-hidden')).toBe('true');
    why.click();
    f.detectChanges();
    expect(why.getAttribute('aria-expanded')).toBe('true');
    expect(f.nativeElement.querySelector('#growth-explain').getAttribute('aria-hidden')).toBe('false');
    expect(el(f, 'growth-explain')!.textContent).toContain('Tomatoes usually 70–110 days after planting');
  });

  it('asks whether seeds have sprouted and saves today with one tap', () => {
    const f = render(plant({ startedFrom: 'seed', plantedDate: dayjs().subtract(5, 'day').toDate() }));
    expect(el(f, 'growth-stage')!.textContent).toContain('Waiting to sprout');
    el(f, 'growth-ask-today')!.click();
    expect(plants.setGrowth).toHaveBeenCalledWith('p1', { sproutedDate: dayjs().format('YYYY-MM-DD'), plantedOutDate: null, daysToHarvest: null });
    expect(toast.success).toHaveBeenCalledWith('growth.markedSprouted');
  });

  it('shows Harvesting once a harvest is logged', () => {
    store.actions.set([{ id: 'a', plantId: 'p1', type: 'harvest', note: null, createdAt: dayjs().subtract(2, 'day').toDate() } as unknown as PlantAction]);
    const f = render(plant({ plantedDate: dayjs().subtract(80, 'day').toDate() }));
    expect(el(f, 'growth-stage')!.textContent).toContain('Harvesting');
  });

  it('invites the seed packet\'s days for crops without data', () => {
    const f = render(plant({ type: 'MINT' }));
    expect(f.nativeElement.querySelector('[role=progressbar]')).toBeNull();
    expect(el(f, 'growth-hint')!.textContent).toContain('Add packet days');
    expect(el(f, 'growth-details')!.textContent).toContain('Add days to harvest');
  });
});
