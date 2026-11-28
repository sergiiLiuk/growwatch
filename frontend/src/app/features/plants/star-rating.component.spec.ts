import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { beforeEach, describe, expect, it } from 'vitest';
import { StarRatingComponent } from './star-rating.component';

@Component({
  imports: [StarRatingComponent],
  template: `<span id="lbl">Taste</span><app-star-rating labelledBy="lbl" scaleKey="s" [(value)]="value" />`,
})
class Host { value = signal(0); }

describe('StarRatingComponent', () => {
  let host: Host;
  let el: HTMLElement;
  const stars = () => Array.from(el.querySelectorAll<HTMLButtonElement>('[role="radio"]'));
  const key = (i: number, k: string) => stars()[i].dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
  const settle = async (f: { detectChanges(): void; whenStable(): Promise<unknown> }) => { f.detectChanges(); await f.whenStable(); f.detectChanges(); };
  let fixture: ReturnType<typeof TestBed.createComponent<Host>>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Host, TranslocoTestingModule.forRoot({
        langs: { en: { harvest: { starLabel: '{{ n }} of 5: {{ label }}' }, s: { 1: 'Bad', 2: 'Poor', 3: 'Ok', 4: 'Good', 5: 'Great' } } },
        translocoConfig: { availableLangs: ['en'], defaultLang: 'en' }, preloadLangs: true,
      })],
    }).compileComponents();
    fixture = TestBed.createComponent(Host);
    await settle(fixture);
    host = fixture.componentInstance;
    el = fixture.nativeElement;
  });

  it('is a labelled radiogroup with five named stars and one tab stop', () => {
    expect(el.querySelector('[role="radiogroup"]')!.getAttribute('aria-labelledby')).toBe('lbl');
    expect(stars().length).toBe(5);
    expect(stars()[2].getAttribute('aria-label')).toBe('3 of 5: Ok');
    expect(stars().map(s => s.tabIndex)).toEqual([0, -1, -1, -1, -1]);
  });

  it('selects on tap, clears on tapping the selected star, and roves the tab stop', async () => {
    stars()[3].click();
    await settle(fixture);
    expect(host.value()).toBe(4);
    expect(stars()[3].getAttribute('aria-checked')).toBe('true');
    expect(stars().map(s => s.tabIndex)).toEqual([-1, -1, -1, 0, -1]);
    stars()[3].click();
    await settle(fixture);
    expect(host.value()).toBe(0);
    expect(stars().map(s => s.tabIndex)).toEqual([0, -1, -1, -1, -1]);
  });

  it('moves with the arrow keys and stops at the ends', async () => {
    host.value.set(3);
    await settle(fixture);
    key(2, 'ArrowRight');
    await settle(fixture);
    expect(host.value()).toBe(4);
    key(3, 'ArrowUp');
    await settle(fixture);
    expect(host.value()).toBe(5);
    key(4, 'ArrowRight');
    await settle(fixture);
    expect(host.value()).toBe(5);
    key(4, 'ArrowLeft');
    key(3, 'ArrowDown');
    await settle(fixture);
    expect(host.value()).toBe(3);
    host.value.set(1);
    await settle(fixture);
    key(0, 'ArrowLeft');
    await settle(fixture);
    expect(host.value()).toBe(1);
  });
});
