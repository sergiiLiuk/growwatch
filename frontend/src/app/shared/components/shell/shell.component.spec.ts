import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { beforeEach, describe, expect, it } from 'vitest';
import { AuthService } from '../../../core/services/auth.service';
import { PushService } from '../../../core/services/push.service';
import { ShellComponent } from './shell.component';

const en = { nav: { home: 'Home', plants: 'Plants', calendar: 'Calendar', history: 'History', admin: 'Admin', settings: 'Settings', logout: 'Log out' } };

describe('ShellComponent bottom nav labels', () => {
  const isSuperuser = signal(false);

  const labels = () => {
    const f = TestBed.createComponent(ShellComponent);
    f.detectChanges();
    const spans = Array.from(f.nativeElement.querySelectorAll('nav.fixed a > span:last-child')) as HTMLElement[];
    return spans;
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ShellComponent, TranslocoTestingModule.forRoot({
        langs: { en }, translocoConfig: { availableLangs: ['en'], defaultLang: 'en' }, preloadLangs: true,
      })],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { isSuperuser, logout: () => {} } },
        { provide: PushService, useValue: { onClicks: () => {} } },
      ],
    }).compileComponents();
  });

  it('truncates labels with 5 items', () => {
    isSuperuser.set(false);
    const spans = labels();
    expect(spans.length).toBe(5);
    expect(spans.every(s => s.classList.contains('truncate') && s.classList.contains('block'))).toBe(true);
  });

  it('wraps labels to two lines with 6 items', () => {
    isSuperuser.set(true);
    const spans = labels();
    expect(spans.length).toBe(6);
    for (const s of spans) {
      expect(s.classList.contains('truncate')).toBe(false);
      expect(s.classList.contains('block')).toBe(false);
      expect(s.classList.contains('line-clamp-2')).toBe(true);
      expect(s.classList.contains('wrap-anywhere')).toBe(true);
      expect(s.classList.contains('hyphens-auto')).toBe(true);
    }
  });
});
