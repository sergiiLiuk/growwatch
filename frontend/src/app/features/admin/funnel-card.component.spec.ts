import { TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { beforeEach, describe, expect, it } from 'vitest';
import { Funnel } from '../../core/services/admin.service';
import { FunnelCardComponent } from './funnel-card.component';

const en = {
  admin: {
    funnel: {
      title: 'Launch funnel', since: 'since {{ date }}', signups: 'Sign-ups', activation: 'Activation',
      retention: 'Retention', proInterest: 'Interest', target: 'target {{ n }}', pending: '{{ n }} still too new',
      pendingOne: '1 still too new', met: 'target met', mostWanted: 'Most wanted', noAnswer: 'No answer',
      noWaitlist: 'No one on the waitlist yet', wishes: 'Wishes for Pro', noWishes: 'No wishes yet',
    },
  },
  pro: { feature: { ai: 'AI advice', seasons: 'Seasons', photos: 'Photos', report: 'Report' } },
};

const base: Funnel = {
  start: '2026-11-01T12:00:00.000Z',
  signups: 12,
  activation: { count: 3, of: 10, pending: 2, target: 0.4 },
  retention: { count: 0, of: 0, pending: 1, target: 0.25 },
  proInterest: { count: 0, of: 0, pending: 0, target: 0.2 },
  topFeatures: [{ feature: 'photos', count: 4 }, { feature: null, count: 1 }],
  wishes: [],
  topOtherCrops: [{ name: 'Okra', count: 3 }],
};

describe('FunnelCardComponent', () => {
  const render = (funnel: Funnel) => {
    const f = TestBed.createComponent(FunnelCardComponent);
    f.componentRef.setInput('funnel', funnel);
    f.detectChanges();
    return f.nativeElement as HTMLElement;
  };
  const rows = (el: HTMLElement) => Array.from(el.querySelectorAll('section > ul:first-of-type > li')) as HTMLElement[];

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [FunnelCardComponent, TranslocoTestingModule.forRoot({
        langs: { en }, translocoConfig: { availableLangs: ['en'], defaultLang: 'en' }, preloadLangs: true,
      })],
    }).compileComponents();
  });

  it('shows the start date in the header', () => {
    expect(render(base).querySelector('h2')!.textContent).toContain('since 1 Nov 2026');
  });

  it('shows count / of and the rounded rate against the target', () => {
    const r = rows(render(base));
    expect(r[1].textContent).toContain('3 / 10');
    expect(r[1].textContent).toContain('30%');
    expect(r[1].textContent).toContain('target 40%');
    expect(r[1].textContent).not.toContain('✓');
  });

  it('shows a dash instead of a rate when the denominator is zero', () => {
    const r = rows(render(base));
    expect(r[2].textContent).toContain('0 / 0');
    expect(r[2].textContent).toContain('—');
    expect(r[2].textContent).not.toContain('✓');
  });

  it('marks met targets with a check', () => {
    const r = rows(render({ ...base, signups: 100, activation: { count: 5, of: 10, pending: 0, target: 0.4 } }));
    expect(r[0].textContent).toContain('✓');
    expect(r[1].textContent).toContain('✓');
  });

  it('reports accounts that are still too new, singular and plural', () => {
    const r = rows(render(base));
    expect(r[1].textContent).toContain('2 still too new');
    expect(r[2].textContent).toContain('1 still too new');
    expect(r[3].textContent).not.toContain('too new');
  });

  it('lists the most wanted Pro features, with a label for no answer', () => {
    const text = render(base).textContent!;
    expect(text).toContain('Photos');
    expect(text).toContain('No answer');
  });

  it('says so when nobody is on the waitlist', () => {
    expect(render({ ...base, topFeatures: [] }).textContent).toContain('No one on the waitlist yet');
  });

  it('lists wishes with their date and language, or says there are none', () => {
    expect(render(base).textContent).toContain('No wishes yet');
    const text = render({ ...base, wishes: [{ text: 'Frost alerts per bed', joinedAt: '2026-11-20T10:00:00.000Z', locale: 'da' }] }).textContent!;
    expect(text).toContain('Frost alerts per bed');
    expect(text).toContain('20 Nov 2026');
    expect(text).toContain('da');
    expect(text).not.toContain('No wishes yet');
  });
});
