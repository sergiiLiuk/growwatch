import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { beforeEach, describe, expect, it } from 'vitest';
import { Plant, PlantService } from '../../core/services/plant.service';
import { HistoryComponent } from './history.component';

describe('HistoryComponent', () => {
  beforeEach(async () => {
    const plant = {
      id: 'p1', name: 'A very long planting name that should wrap onto a second line instead of being cut off',
      type: 'TOMATO', plantedDate: new Date('2026-04-01'), archived: true, archivedAt: new Date('2026-10-05'),
      code: null, harvestSummary: null,
    } as unknown as Plant;
    await TestBed.configureTestingModule({
      imports: [HistoryComponent, TranslocoTestingModule.forRoot({
        langs: { en: {} }, translocoConfig: { availableLangs: ['en'], defaultLang: 'en' }, preloadLangs: true,
      })],
      providers: [
        provideRouter([]),
        { provide: PlantService, useValue: {
          archivedPlants: signal([plant]), plantsLoading: signal(false), plantsError: signal(false),
          reload: () => {}, cropLabel: () => 'Tomato',
        } },
      ],
    }).compileComponents();
  });

  it('wraps long archived titles instead of truncating them', () => {
    const f = TestBed.createComponent(HistoryComponent);
    f.detectChanges();
    const title = Array.from(f.nativeElement.querySelectorAll('.text-body.font-medium')).find(
      (e): e is HTMLElement => (e as HTMLElement).textContent!.includes('very long')) as HTMLElement;
    expect(title.classList.contains('truncate')).toBe(false);
    expect(title.classList.contains('line-clamp-2')).toBe(true);
    expect(title.classList.contains('break-words')).toBe(true);
    expect(title.parentElement!.classList.contains('min-w-0')).toBe(true);
  });
});
