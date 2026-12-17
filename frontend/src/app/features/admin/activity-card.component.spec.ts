import { TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it } from 'vitest';
import { AdminService, DayActivity } from '../../core/services/admin.service';
import { ActivityCardComponent } from './activity-card.component';
import en from '../../../../public/i18n/en.json';

const rows: DayActivity[] = [
  { day: '2026-12-15', signups: 0, active: 1 },
  { day: '2026-12-16', signups: 5, active: 4 },
  { day: '2026-12-17', signups: 1, active: 2 },
];

describe('ActivityCardComponent', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ActivityCardComponent, TranslocoTestingModule.forRoot({
        langs: { en }, translocoConfig: { availableLangs: ['en'], defaultLang: 'en' }, preloadLangs: true,
      })],
      providers: [{ provide: AdminService, useValue: { dailyActivity: () => of(rows) } }],
    }).compileComponents();
  });

  const render = () => {
    const f = TestBed.createComponent(ActivityCardComponent);
    f.detectChanges();
    return f;
  };

  it('reads out today by default and sums sign-ups but not active users', () => {
    const el = render().nativeElement as HTMLElement;
    expect(el.querySelector('[data-testid="activity-readout"]')!.textContent).toMatch(/17 Dec.*2 active.*1 sign-ups/s);
    expect(el.textContent).toContain('busiest day 4');
    expect(el.textContent).toContain('6 in total');
  });

  it('moves the picked day with the arrow keys', () => {
    const f = render();
    const chart = (f.nativeElement as HTMLElement).querySelector('[role="group"]')!;
    chart.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }));
    f.detectChanges();
    expect((f.nativeElement as HTMLElement).querySelector('[data-testid="activity-readout"]')!.textContent).toMatch(/16 Dec.*4 active.*5 sign-ups/s);
  });

  it('draws bars only for days with a count', () => {
    const el = render().nativeElement as HTMLElement;
    const [active, signups] = Array.from(el.querySelectorAll('[data-chart-row]'));
    expect(active.querySelectorAll('.rounded-t').length).toBe(3);
    expect(signups.querySelectorAll('.rounded-t').length).toBe(2);
  });
});
