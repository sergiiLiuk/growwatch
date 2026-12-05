import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { FeedbackDialogComponent } from './feedback-dialog.component';
import { FeedbackService } from '../../../core/services/feedback.service';
import { ToastService } from '../../../core/services/toast.service';

const en = {
  common: { cancel: 'Cancel', close: 'Close', dismiss: 'Dismiss' },
  feedback: {
    title: 'Send feedback', typeLegend: 'About', type: { problem: 'Problem', idea: 'Idea', other: 'Other' },
    message: 'What happened?', messageHint: 'Hint', counter: '{{ n }} / 2000', includeDetails: 'Include technical details',
    whatsIncluded: "What's included", detail: { appVersion: 'App version', page: 'Page', userAgent: 'Browser', viewport: 'Screen size', language: 'Language', failedAction: 'What failed' },
    send: 'Send', sending: 'Sending…', thanks: 'Thanks!', failed: 'Failed', rateLimited: 'Too many',
  },
};


// jsdom has no showModal()/close(); minimal stand-ins (same as dialog.component.spec.ts).
const proto = HTMLDialogElement.prototype as any;
const original = { showModal: proto.showModal, close: proto.close };
describe('FeedbackDialogComponent', () => {
  const isOpen = signal(false);
  const send = vi.fn();
  const close = vi.fn(() => isOpen.set(false));
  const success = vi.fn();

  beforeAll(() => {
    proto.showModal = function (this: HTMLDialogElement) { this.setAttribute('open', ''); };
    proto.close = function (this: HTMLDialogElement) {
      if (!this.hasAttribute('open')) return;
      this.removeAttribute('open');
      this.dispatchEvent(new Event('close'));
    };
  });
  afterAll(() => { proto.showModal = original.showModal; proto.close = original.close; });

  const render = () => {
    const f = TestBed.createComponent(FeedbackDialogComponent);
    f.detectChanges();
    return f;
  };
  const typeIn = (el: HTMLElement, text: string) => {
    const ta = el.querySelector('textarea') as HTMLTextAreaElement;
    ta.value = text;
    ta.dispatchEvent(new Event('input'));
  };

  beforeEach(async () => {
    isOpen.set(true); send.mockReset(); close.mockClear(); success.mockClear();
    await TestBed.configureTestingModule({
      imports: [FeedbackDialogComponent, TranslocoTestingModule.forRoot({
        langs: { en }, translocoConfig: { availableLangs: ['en'], defaultLang: 'en' }, preloadLangs: true,
      })],
      providers: [
        { provide: FeedbackService, useValue: {
          isOpen, close, send, failedAction: signal('logCare · offline'),
          technicalDetails: () => ({ page: '/plants', failedAction: 'logCare · offline' }),
        } },
        { provide: ToastService, useValue: { success, toasts: signal([]), dismiss: vi.fn() } },
      ],
    }).compileComponents();
  });

  it('keeps Send disabled under 5 characters, then sends type, text and the details choice', async () => {
    const f = render();
    const el = f.nativeElement as HTMLElement;
    const sendBtn = () => el.querySelector('[data-testid=feedback-send]') as HTMLButtonElement;
    typeIn(el, 'abc'); f.detectChanges(); await f.whenStable(); f.detectChanges();
    expect(sendBtn().disabled).toBe(true);

    (el.querySelector('input[value=idea]') as HTMLInputElement).click();
    typeIn(el, '  Add beans  '); f.detectChanges(); await f.whenStable(); f.detectChanges();
    (el.querySelector('input[type=checkbox]') as HTMLInputElement).click();
    f.detectChanges();
    send.mockResolvedValue(undefined);
    sendBtn().click();
    await f.whenStable();
    expect(send).toHaveBeenCalledWith('idea', '  Add beans  ', false);
    expect(close).toHaveBeenCalled();
    expect(success).toHaveBeenCalledWith('feedback.thanks');
  });

  it('lists the technical details, including the failed action', () => {
    const f = render();
    const el = f.nativeElement as HTMLElement;
    expect(el.querySelector('[data-testid=feedback-details]')).toBeNull();
    const toggle = el.querySelector('[data-testid=feedback-details-toggle]') as HTMLButtonElement;
    toggle.click();
    f.detectChanges();
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(el.textContent).toContain('/plants');
    expect(el.textContent).toContain('logCare · offline');
  });

  it('stays open with the text and shows the server message on failure', async () => {
    const f = render();
    const el = f.nativeElement as HTMLElement;
    await f.whenStable(); // let ngModel finish its initial async write before typing
    typeIn(el, 'Something broke'); f.detectChanges(); await f.whenStable(); f.detectChanges();
    send.mockRejectedValue(new Error('feedback.rateLimited'));
    (el.querySelector('[data-testid=feedback-send]') as HTMLButtonElement).click();
    await f.whenStable(); f.detectChanges();
    expect(close).not.toHaveBeenCalled();
    expect(el.querySelector('[role=alert]')!.textContent).toContain('Too many');
    expect((el.querySelector('textarea') as HTMLTextAreaElement).value).toBe('Something broke');
  });
});
