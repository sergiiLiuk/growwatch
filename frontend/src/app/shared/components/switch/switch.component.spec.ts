import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { beforeEach, describe, expect, it } from 'vitest';
import { SwitchComponent } from './switch.component';

@Component({
  imports: [SwitchComponent],
  template: `<app-switch label="s.on" [labelParams]="{ n: 3 }" describedBy="extra-id" [checked]="on()" (toggled)="on.set($event)" [disabled]="disabled()" />`,
})
class Host { on = signal(false); disabled = signal(false); }

describe('SwitchComponent', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Host, TranslocoTestingModule.forRoot({
        langs: { en: { s: { on: 'Reminders {{ n }}' } } },
        translocoConfig: { availableLangs: ['en'], defaultLang: 'en' }, preloadLangs: true,
      })],
    }).compileComponents();
  });

  it('toggles on click and reflects aria-checked', () => {
    const f = TestBed.createComponent(Host);
    f.detectChanges();
    const btn: HTMLButtonElement = f.nativeElement.querySelector('[role="switch"]');
    expect(btn.getAttribute('aria-checked')).toBe('false');
    expect(btn.textContent).toContain('Reminders 3');
    expect(btn.getAttribute('aria-describedby')).toBe('extra-id');
    btn.click(); f.detectChanges();
    expect(f.componentInstance.on()).toBe(true);
    expect(btn.getAttribute('aria-checked')).toBe('true');
  });

  it('moves the knob to the right when on', () => {
    const f = TestBed.createComponent(Host);
    f.detectChanges();
    const knob: HTMLElement = f.nativeElement.querySelector('[data-testid="switch-knob"]');
    expect(knob.classList.contains('translate-x-5')).toBe(false);
    f.componentInstance.on.set(true); f.detectChanges();
    expect(knob.classList.contains('translate-x-5')).toBe(true);
  });

  it('does not toggle when disabled', () => {
    const f = TestBed.createComponent(Host);
    f.componentInstance.disabled.set(true);
    f.detectChanges();
    f.nativeElement.querySelector('[role="switch"]').click(); f.detectChanges();
    expect(f.componentInstance.on()).toBe(false);
  });
});
