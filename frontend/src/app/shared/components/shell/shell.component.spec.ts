import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from '../../../core/services/auth.service';
import { FeedbackService } from '../../../core/services/feedback.service';
import { PushService } from '../../../core/services/push.service';
import { ShellComponent } from './shell.component';

const en = {
  nav: { home: 'Home', plants: 'Plants', calendar: 'Calendar', history: 'History', admin: 'Admin', settings: 'Settings', logout: 'Log out' },
  common: { cancel: 'Cancel', close: 'Close', dismiss: 'Dismiss' },
  feedback: { railLabel: 'Send feedback (early access)', strip: { label: 'Early access', text: 'Found?', send: 'Send feedback', hide: 'Hide' }, title: 'Send feedback' },
  admin: { feedback: { newBadge: '{{ n }} new' } },
};

describe('ShellComponent bottom nav labels', () => {
  const isSuperuser = signal(false);
  const stripVisible = signal(false);
  const newCount = signal(0);
  const open = vi.fn();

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
        { provide: FeedbackService, useValue: { stripVisible, newCount, open, earlyAccess: true, isOpen: signal(false), refreshNewCount: vi.fn(), technicalDetails: () => ({}), failedAction: signal(null), close: vi.fn(), send: vi.fn() } },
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

  it('shows the early-access strip only when the service says so', () => {
    stripVisible.set(false);
    let f = TestBed.createComponent(ShellComponent); f.detectChanges();
    expect(f.nativeElement.querySelector('app-early-access-strip')).toBeNull();
    stripVisible.set(true);
    f = TestBed.createComponent(ShellComponent); f.detectChanges();
    expect(f.nativeElement.querySelector('app-early-access-strip')).not.toBeNull();
  });

  it('opens feedback from the desktop rail', () => {
    const f = TestBed.createComponent(ShellComponent); f.detectChanges();
    (f.nativeElement.querySelector('button[aria-label="Send feedback (early access)"]') as HTMLButtonElement).click();
    expect(open).toHaveBeenCalled();
  });

  it('shows the new-feedback count on Admin for superusers', () => {
    isSuperuser.set(true); newCount.set(3);
    const f = TestBed.createComponent(ShellComponent); f.detectChanges();
    const badges = Array.from(f.nativeElement.querySelectorAll('[data-testid=admin-badge]')) as HTMLElement[];
    expect(badges.length).toBeGreaterThan(0);
    expect(badges[0].textContent).toContain('3');
    newCount.set(0); f.detectChanges();
    expect(f.nativeElement.querySelector('[data-testid=admin-badge]')).toBeNull();
  });
});
