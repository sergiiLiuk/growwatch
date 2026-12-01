import { TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from '../../core/services/auth.service';
import { ToastService } from '../../core/services/toast.service';
import { WaitlistService } from '../../core/services/waitlist.service';
import { ProCardComponent } from './pro-card.component';

const en = {
  pro: {
    title: 'Pro is coming', lead: 'Lead', notifyMe: 'Notify me', consent: 'Consent text', question: 'Which?', noPreference: 'No preference',
    join: 'Join', joined: 'On the list', leave: 'Leave', left: 'Left', enabled: 'Pro is on',
    feature: { ai: 'AI', seasons: 'Seasons', photos: 'Photos', report: 'Report' },
    featureBody: { ai: 'a', seasons: 's', photos: 'p', report: 'r' },
  },
};

describe('ProCardComponent', () => {
  let hasAi: boolean;
  const waitlist = { my: vi.fn(), join: vi.fn(), leave: vi.fn() };
  const toast = { success: vi.fn(), error: vi.fn() };

  const render = async () => {
    const f = TestBed.createComponent(ProCardComponent);
    f.detectChanges();
    await f.whenStable();
    f.detectChanges();
    return f;
  };
  const root = (f: { nativeElement: HTMLElement }) => f.nativeElement;
  const btn = (f: { nativeElement: HTMLElement }, text: string) =>
    Array.from(root(f).querySelectorAll('button')).find(b => b.textContent?.trim() === text);

  beforeEach(async () => {
    hasAi = false;
    vi.clearAllMocks();
    waitlist.my.mockReturnValue(of(null));
    waitlist.join.mockReturnValue(of({ joinedAt: '2026-12-01T10:00:00Z', topFeature: 'photos' }));
    waitlist.leave.mockReturnValue(of(true));
    await TestBed.configureTestingModule({
      imports: [ProCardComponent, TranslocoTestingModule.forRoot({
        langs: { en }, translocoConfig: { availableLangs: ['en'], defaultLang: 'en' }, preloadLangs: true,
      })],
      providers: [
        { provide: AuthService, useValue: { hasFeature: (f: string) => hasAi && f === 'ai' } },
        { provide: WaitlistService, useValue: waitlist },
        { provide: ToastService, useValue: toast },
      ],
    }).compileComponents();
  });

  it('idle: lists the four features and offers Notify me', async () => {
    const f = await render();
    expect(root(f).querySelectorAll('li').length).toBe(4);
    expect(btn(f, 'Notify me')).toBeTruthy();
    expect(root(f).querySelector('input')).toBeNull();
  });

  it('form: Join stays disabled until consent is given', async () => {
    const f = await render();
    btn(f, 'Notify me')!.click();
    f.detectChanges();
    const join = btn(f, 'Join')!;
    expect(join.disabled).toBe(true);
    root(f).querySelector<HTMLInputElement>('input[type=checkbox]')!.click();
    f.detectChanges();
    expect(join.disabled).toBe(false);
  });

  it('joins with the chosen feature and shows the joined state', async () => {
    const f = await render();
    btn(f, 'Notify me')!.click();
    f.detectChanges();
    root(f).querySelector<HTMLInputElement>('input[type=checkbox]')!.click();
    f.detectChanges();
    root(f).querySelectorAll<HTMLInputElement>('input[type=radio]')[3].click();
    f.detectChanges();
    btn(f, 'Join')!.click();
    f.detectChanges();
    expect(waitlist.join).toHaveBeenCalledWith('photos', null);
    expect(root(f).textContent).toContain('On the list');
    expect(btn(f, 'Leave')).toBeTruthy();
    expect(root(f).querySelector('[role=status]')!.textContent).toContain('On the list');
  });

  it('offers No preference first and joins with null when chosen', async () => {
    const f = await render();
    btn(f, 'Notify me')!.click();
    f.detectChanges();
    const radios = root(f).querySelectorAll<HTMLInputElement>('input[type=radio]');
    expect(radios.length).toBe(5);
    expect(radios[0].checked).toBe(true);
    root(f).querySelector<HTMLInputElement>('input[type=checkbox]')!.click();
    f.detectChanges();
    btn(f, 'Join')!.click();
    expect(waitlist.join).toHaveBeenCalledWith(null, null);
  });

  it('sends the typed wish, trimmed', async () => {
    const f = await render();
    btn(f, 'Notify me')!.click();
    f.detectChanges();
    root(f).querySelector<HTMLInputElement>('input[type=checkbox]')!.click();
    const box = root(f).querySelector<HTMLTextAreaElement>('textarea')!;
    expect(box.maxLength).toBe(500);
    box.value = '  Season report as PDF  ';
    box.dispatchEvent(new Event('input'));
    f.detectChanges();
    btn(f, 'Join')!.click();
    expect(waitlist.join).toHaveBeenCalledWith(null, 'Season report as PDF');
  });

  it('moves focus: consent box, then Leave, then Notify me', async () => {
    const f = await render();
    document.body.appendChild(root(f));
    btn(f, 'Notify me')!.click();
    f.detectChanges();
    await f.whenStable();
    expect(document.activeElement).toBe(root(f).querySelector('input[type=checkbox]'));
    root(f).querySelector<HTMLInputElement>('input[type=checkbox]')!.click();
    f.detectChanges();
    btn(f, 'Join')!.click();
    f.detectChanges();
    await f.whenStable();
    expect(document.activeElement).toBe(btn(f, 'Leave'));
    btn(f, 'Leave')!.click();
    f.detectChanges();
    await f.whenStable();
    expect(document.activeElement).toBe(btn(f, 'Notify me'));
    root(f).remove();
  });

  it('joined: Leave removes the entry and toasts', async () => {
    waitlist.my.mockReturnValue(of({ joinedAt: '2026-12-01T10:00:00Z', topFeature: null }));
    const f = await render();
    expect(root(f).textContent).toContain('On the list');
    btn(f, 'Leave')!.click();
    f.detectChanges();
    expect(waitlist.leave).toHaveBeenCalled();
    expect(toast.success).toHaveBeenCalledWith('pro.left');
    expect(btn(f, 'Notify me')).toBeTruthy();
  });

  it('enabled: shows the enabled line and never loads the waitlist', async () => {
    hasAi = true;
    const f = await render();
    expect(root(f).textContent).toContain('Pro is on');
    expect(waitlist.my).not.toHaveBeenCalled();
    expect(root(f).querySelectorAll('button').length).toBe(0);
  });
});
