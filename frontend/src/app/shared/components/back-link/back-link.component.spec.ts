import { Component } from '@angular/core';
import { Location } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BackLinkComponent } from './back-link.component';

@Component({
  imports: [BackLinkComponent],
  template: `<app-back-link fallback="/plants" />`,
})
class HostComponent {}

describe('BackLinkComponent', () => {
  let state: { ɵrouterPageId?: number } | null;
  const location = { getState: () => state, back: vi.fn() };
  const router = { navigateByUrl: vi.fn() };

  beforeEach(async () => {
    state = null;
    location.back.mockClear();
    router.navigateByUrl.mockClear();
    await TestBed.configureTestingModule({
      imports: [
        HostComponent,
        TranslocoTestingModule.forRoot({
          langs: { en: { common: { back: 'Back' } } },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
          preloadLangs: true,
        }),
      ],
      providers: [
        { provide: Location, useValue: location },
        { provide: Router, useValue: router },
      ],
    }).compileComponents();
  });

  const button = () => {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    return fixture.nativeElement.querySelector('button') as HTMLButtonElement;
  };

  it('is labelled Back', () => {
    expect(button().textContent).toContain('Back');
  });

  it('goes back when this tab has navigated inside the app', () => {
    state = { ɵrouterPageId: 3 };
    button().click();
    expect(location.back).toHaveBeenCalledTimes(1);
    expect(router.navigateByUrl).not.toHaveBeenCalled();
  });

  it('opens the fallback on the first page of the tab', () => {
    state = { ɵrouterPageId: 0 };
    button().click();
    expect(location.back).not.toHaveBeenCalled();
    expect(router.navigateByUrl).toHaveBeenCalledWith('/plants');
  });

  it('opens the fallback when there is no history state', () => {
    button().click();
    expect(router.navigateByUrl).toHaveBeenCalledWith('/plants');
  });
});
