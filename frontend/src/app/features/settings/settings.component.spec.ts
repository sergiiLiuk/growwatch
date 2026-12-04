import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SettingsComponent } from './settings.component';
import { AuthService } from '../../core/services/auth.service';
import { UserSettingsService } from '../../core/services/user-settings.service';
import { PushService } from '../../core/services/push.service';
import { ToastService } from '../../core/services/toast.service';
import { FeedbackService } from '../../core/services/feedback.service';

const en = {
  settings: {
    title: 'Settings', yourName: 'Your name', displayName: 'Display name', displayNameHint: 'Hint', displayNamePlaceholder: 'Name', cancel: 'Cancel', yourNameSub: 'Greeting', nameNotSet: 'Not set', sectionPrefs: 'Your preferences', sectionCare: 'Care & reminders', sectionHelp: 'Help & app',
    accountPrivacy: 'Account & privacy', accountPrivacySub: 'Name', language: 'Language', location: 'Garden location',
    locationNotSet: 'Not set', yourLocation: 'Your location', thresholds: 'Weather thresholds',
    thresholdsSummary: 'Frost ≤ {{ frost }}°C', smartTips: 'Smart tips', smartTipsSub: 'AI', proRow: 'GrowWatch Pro', proSub: 'Waitlist',
    helpLegal: 'Help & legal', aboutApp: 'About GrowWatch', signedInAs: 'Signed in as {{ email }}',
    pushNotifications: 'Push', pushNotSupported: 'No push', smartAlerts: 'Weather warnings', smartAlertsDescription: 'Frost',
  },
  nav: { logout: 'Log out' },
  common: { save: 'Save' },
  feedback: { settingsRow: 'Send feedback', settingsRowSub: 'Report a problem' },
};
const open = vi.fn();

describe('SettingsComponent list', () => {
  let ai = false;

  const render = () => {
    const f = TestBed.createComponent(SettingsComponent);
    f.detectChanges();
    return f.nativeElement as HTMLElement;
  };
  const hrefs = (el: HTMLElement) => [...el.querySelectorAll('a[href]')].map(a => a.getAttribute('href'));

  beforeEach(async () => {
    ai = false;
    // The test runner's Node exposes a broken global localStorage; use an in-memory one.
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    });
    await TestBed.configureTestingModule({
      imports: [SettingsComponent, TranslocoTestingModule.forRoot({
        langs: { en }, translocoConfig: { availableLangs: ['en'], defaultLang: 'en' }, preloadLangs: true,
      })],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { hasFeature: () => ai, user: signal({ email: 'me@example.com' }), logout: vi.fn() } },
        { provide: UserSettingsService, useValue: {
          name: signal<string | null>(null), setName: vi.fn(async () => true), location: signal({ lat: 1, lng: 2, city: 'Aarhus' }), effectiveLocale: signal('da'), effectiveAlertsEnabled: signal(true),
          effectiveFrostThreshold: signal(2), effectiveHeatThreshold: signal(32), effectiveWindThreshold: signal(14), setAlertsEnabled: vi.fn(),
        } },
        { provide: PushService, useValue: { isSupported: () => false, enabled: signal(false), prepare: vi.fn() } },
        { provide: FeedbackService, useValue: { open } },
        { provide: ToastService, useValue: { error: vi.fn(), success: vi.fn() } },
      ],
    }).compileComponents();
  });

  it('links each row to its sub-page and shows the current values', () => {
    const el = render();
    expect(hrefs(el)).toEqual([
      '/settings/account', '/settings/language', '/settings/location', '/settings/thresholds',
      '/settings/pro', '/settings/help', '/settings/about',
    ]);
    expect(el.textContent).toContain('Dansk');
    expect(el.textContent).toContain('Aarhus');
    expect(el.textContent).toContain('Frost ≤ 2°C');
  });

  it('opens the feedback form from Help & app', () => {
    const el = render();
    (el.querySelector('[data-testid=feedback-row]') as HTMLButtonElement).click();
    expect(open).toHaveBeenCalled();
  });

  it('shows Smart tips only for accounts with the ai feature', () => {
    ai = true;
    expect(hrefs(render())).toContain('/settings/smart-tips');
  });

  it('Your name opens a dialog on the list and saves the trimmed name', async () => {
    const f = TestBed.createComponent(SettingsComponent);
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    expect(el.querySelector('[data-testid=name-row]')!.textContent).toContain('Not set');
    (el.querySelector('[data-testid=name-row]') as HTMLButtonElement).click();
    f.componentInstance.nameDraft = '  Sergii  ';
    await f.componentInstance.saveName();
    const settings = TestBed.inject(UserSettingsService) as unknown as { setName: ReturnType<typeof vi.fn> };
    expect(settings.setName).toHaveBeenCalledWith('Sergii');
    expect(f.componentInstance.nameOpen()).toBe(false);
  });
});
