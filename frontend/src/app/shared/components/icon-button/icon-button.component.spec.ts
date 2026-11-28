import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { beforeEach, describe, expect, it } from 'vitest';
import { IconButtonComponent } from './icon-button.component';

@Component({
  imports: [IconButtonComponent],
  template: `<app-icon-button icon="dots-vertical" label="b.more" [labelParams]="{ n: 2 }" haspopup="menu" [expanded]="open()" [ariaDisabled]="dim()" (click)="clicks = clicks + 1" />`,
})
class Host { open = signal(false); dim = signal(false); clicks = 0; }

describe('IconButtonComponent', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Host, TranslocoTestingModule.forRoot({
        langs: { en: { b: { more: 'More actions {{ n }}' } } },
        translocoConfig: { availableLangs: ['en'], defaultLang: 'en' }, preloadLangs: true,
      })],
    }).compileComponents();
  });

  it('names the button and reflects state', () => {
    const f = TestBed.createComponent(Host);
    f.detectChanges();
    const btn: HTMLButtonElement = f.nativeElement.querySelector('button');
    expect(btn.getAttribute('aria-label')).toBe('More actions 2');
    expect(btn.getAttribute('aria-haspopup')).toBe('menu');
    expect(btn.getAttribute('aria-expanded')).toBe('false');
    expect(btn.className).toContain('min-w-11');
    f.componentInstance.open.set(true); f.detectChanges();
    expect(btn.getAttribute('aria-expanded')).toBe('true');
  });
  it('aria-disabled dims the button but keeps it clickable', () => {
    const f = TestBed.createComponent(Host);
    f.detectChanges();
    const btn: HTMLButtonElement = f.nativeElement.querySelector('button');
    expect(btn.getAttribute('aria-disabled')).toBeNull();
    f.componentInstance.dim.set(true); f.detectChanges();
    expect(btn.getAttribute('aria-disabled')).toBe('true');
    expect(btn.className).toContain('opacity-40');
    expect(btn.disabled).toBe(false);
    btn.click();
    expect(f.componentInstance.clicks).toBe(1);
  });
});
