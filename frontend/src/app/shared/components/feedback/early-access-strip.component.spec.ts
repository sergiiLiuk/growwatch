import { TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EarlyAccessStripComponent } from './early-access-strip.component';
import { FeedbackService } from '../../../core/services/feedback.service';

const en = { feedback: { strip: { label: 'Early access', text: 'Found a problem?', send: 'Send feedback', hide: 'Hide for 14 days' } } };

describe('EarlyAccessStripComponent', () => {
  const open = vi.fn();
  const hideStrip = vi.fn(async () => {});

  beforeEach(async () => {
    open.mockClear(); hideStrip.mockClear();
    await TestBed.configureTestingModule({
      imports: [EarlyAccessStripComponent, TranslocoTestingModule.forRoot({
        langs: { en }, translocoConfig: { availableLangs: ['en'], defaultLang: 'en' }, preloadLangs: true,
      })],
      providers: [{ provide: FeedbackService, useValue: { open, hideStrip } }],
    }).compileComponents();
  });

  it('opens the form and hides itself', () => {
    const f = TestBed.createComponent(EarlyAccessStripComponent);
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Early access');
    (el.querySelector('[data-testid=strip-send]') as HTMLButtonElement).click();
    expect(open).toHaveBeenCalledWith();
    (el.querySelector('button[aria-label="Hide for 14 days"]') as HTMLButtonElement).click();
    expect(hideStrip).toHaveBeenCalled();
  });
});
