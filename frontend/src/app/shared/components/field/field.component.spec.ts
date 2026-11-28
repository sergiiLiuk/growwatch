import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { beforeEach, describe, expect, it } from 'vitest';
import { FieldComponent } from './field.component';
import { InputDirective } from './input.directive';

@Component({
  imports: [FieldComponent, InputDirective],
  template: `<app-field label="f.name" hint="f.hint" [error]="error()"><input gwInput /></app-field>`,
})
class Host { error = signal<string | null>(null); }

describe('FieldComponent', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Host, TranslocoTestingModule.forRoot({
        langs: { en: { f: { name: 'Name', hint: 'Your name', bad: 'Too short' } } },
        translocoConfig: { availableLangs: ['en'], defaultLang: 'en' }, preloadLangs: true,
      })],
    }).compileComponents();
  });

  it('ties the label, hint and error to the control', async () => {
    const f = TestBed.createComponent(Host);
    f.detectChanges();
    await f.whenStable();
    f.detectChanges();
    const el: HTMLElement = f.nativeElement;
    const input = el.querySelector('input')!;
    const label = el.querySelector('label')!;
    expect(label.textContent).toContain('Name');
    expect(label.getAttribute('for')).toBe(input.id);
    expect(input.id).toMatch(/^gw-field-\d+$/);
    expect(input.getAttribute('aria-describedby')).toBe(`${input.id}-hint`);
    expect(input.getAttribute('aria-invalid')).toBeNull();

    f.componentInstance.error.set('f.bad');
    f.detectChanges();
    await f.whenStable();
    f.detectChanges();
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(input.getAttribute('aria-describedby')).toBe(`${input.id}-hint ${input.id}-error`);
    const err = el.querySelector('[role="alert"]')!;
    expect(err.textContent).toContain('Too short');
    expect(err.id).toBe(`${input.id}-error`);
  });
});
