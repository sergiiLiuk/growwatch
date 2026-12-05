import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { beforeEach, describe, expect, it } from 'vitest';
import type { BedOption } from '../../../core/services/place.service';
import { defaultPlantingForm } from '../../../core/utils/planting';
import { PlantingDetailsComponent } from './planting-details.component';

@Component({
  imports: [PlantingDetailsComponent],
  template: `<app-planting-details [(form)]="form" buttonCrop="tomatoes" [beds]="beds()" [(bedId)]="bedId" [(newBed)]="newBed" />`,
})
class Host {
  form = signal(defaultPlantingForm());
  beds = signal<BedOption[]>([]);
  bedId = signal<string | null>(null);
  newBed = signal('');
}

const bed = (id: string, name: string) => ({ id, name, greenhouseId: 'g1', greenhouseName: 'GH' }) as BedOption;

describe('PlantingDetailsComponent — where it grows', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Host, TranslocoTestingModule.forRoot({
        langs: { en: { places: { bedOptional: 'Bed (optional)', newBedOption: '+ New bed…', newBedName: 'Name of the new bed', notPlaced: 'Not placed', where: 'Where?' } } },
        translocoConfig: { availableLangs: ['en'], defaultLang: 'en' }, preloadLangs: true,
      })],
    }).compileComponents();
  });

  const typeName = async (el: HTMLElement, f: { detectChanges(): void; whenStable(): Promise<unknown> }, name: string) => {
    const input = el.querySelector('#planting-new-bed') as HTMLInputElement;
    input.value = name;
    input.dispatchEvent(new Event('input'));
    f.detectChanges();
    await f.whenStable();
  };

  it('with no beds, shows one optional Bed name field', async () => {
    const f = TestBed.createComponent(Host);
    f.detectChanges();
    await f.whenStable();
    const el = f.nativeElement as HTMLElement;
    expect(el.querySelector('#planting-bed')).toBeNull();
    expect(el.textContent).toContain('Bed (optional)');
    await typeName(el, f, 'Left bed');
    expect(f.componentInstance.newBed()).toBe('Left bed');
  });

  it('with beds, the list offers + New bed…, which opens the name field', async () => {
    const f = TestBed.createComponent(Host);
    f.componentInstance.beds.set([bed('b1', 'Left')]);
    f.detectChanges();
    await f.whenStable();
    const el = f.nativeElement as HTMLElement;
    expect(el.querySelector('#planting-new-bed')).toBeNull();
    const select = el.querySelector('#planting-bed') as HTMLSelectElement;
    expect(Array.from(select.options).map(o => o.textContent!.trim())).toContain('+ New bed…');
    select.value = '__new__';
    select.dispatchEvent(new Event('change'));
    f.detectChanges();
    await f.whenStable();
    expect(el.textContent).toContain('Name of the new bed');
    await typeName(el, f, 'Right');
    expect(f.componentInstance.newBed()).toBe('Right');
    expect(f.componentInstance.bedId()).toBeNull();
  });
});
