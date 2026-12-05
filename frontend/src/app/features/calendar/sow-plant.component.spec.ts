import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PlantService } from '../../core/services/plant.service';
import { SowingService, SowingSettings } from '../../core/services/sowing.service';
import { SowPlantComponent } from './sow-plant.component';

const en = {
  sow: {
    lastFrost: 'Last frost here: around {{ date }}', change: 'Change',
    setup: { question: 'Where do you grow?', hint: 'H', unheated: 'Unheated greenhouse', heated: 'Heated', outdoor: 'Outdoor', skip: 'Skip' },
    sowNow: 'Sow now', soon: 'Coming up', plantOut: 'Plant out', next: 'Next: {{ crop }}, {{ step }} from {{ date }}.',
    step: { indoors: 'Sow indoors', directOutdoor: 'Sow outdoors', directGreenhouse: 'Sow in the greenhouse', plantOutOutdoor: 'Plant out', plantOutGreenhouse: 'Plant into the greenhouse' },
    from: 'from {{ date }}', endsThisWeek: 'ends this week', endsInWeeks: 'ends in {{ n }} weeks', endsInWeeksOne: 'ends in 1 week',
    sowButton: 'Sow', plantButton: 'Plant', sowFor: 'Sow {{ crop }}', plantFor: 'Plant {{ crop }}',
    year: 'Year view', yourCrops: 'Your crops', allCrops: 'All crops', today: 'Today', guidance: 'G',
    legend: { indoors: 'a', direct: 'b', plantOut: 'c', harvest: 'd' },
  },
};

const settings = signal<SowingSettings | null>(null);
const setGrowingSetup = vi.fn(async () => true);

describe('SowPlantComponent', () => {
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2027-02-05T10:00:00'));
    settings.set({ lastFrost: '05-10', lastFrostSource: 'estimate', growingSetup: 'unheated' });
    await TestBed.configureTestingModule({
      imports: [SowPlantComponent, TranslocoTestingModule.forRoot({
        langs: { en }, translocoConfig: { availableLangs: ['en'], defaultLang: 'en' }, preloadLangs: true,
      })],
      providers: [
        provideRouter([]),
        { provide: SowingService, useValue: {
          settings, loading: signal(false), setup: signal('unheated'), load: vi.fn(async () => {}), setGrowingSetup, setLastFrost: vi.fn(),
        } },
        { provide: PlantService, useValue: { plants: signal([]), archivedPlants: signal([]), getTypeLabel: (t: string) => t.charAt(0) + t.slice(1).toLowerCase() } },
      ],
    }).compileComponents();
  });

  afterEach(() => { vi.useRealTimers(); vi.clearAllMocks(); });

  const render = () => { const f = TestBed.createComponent(SowPlantComponent); f.detectChanges(); return f.nativeElement as HTMLElement; };

  it('in early February offers chili to sow now, with a Sow button into Add planting', () => {
    const el = render();
    const row = el.querySelector('[data-testid=sow-row-CHILI-indoors]')!;
    expect(row.textContent).toContain('Sow indoors');
    const link = row.querySelector('a')!;
    expect(link.getAttribute('href')).toContain('/plants/new');
    expect(link.getAttribute('href')).toContain('crop=CHILI');
    expect(link.getAttribute('href')).toContain('from=seed');
    expect(el.querySelector('[data-testid=sow-section-soon]')!.textContent).toContain('Sow indoors');
  });

  it('asks where you grow once, and saves the answer', () => {
    settings.set({ lastFrost: '05-10', lastFrostSource: 'default', growingSetup: null });
    const el = render();
    const card = el.querySelector('[data-testid=sow-setup]')!;
    (Array.from(card.querySelectorAll('button')).find(b => b.textContent!.includes('Outdoor')) as HTMLButtonElement).click();
    expect(setGrowingSetup).toHaveBeenCalledWith('outdoor');
  });
});
