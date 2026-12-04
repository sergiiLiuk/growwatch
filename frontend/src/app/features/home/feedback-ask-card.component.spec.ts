import { TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FeedbackAskCardComponent } from './feedback-ask-card.component';
import { FeedbackService } from '../../core/services/feedback.service';

const en = { feedback: { ask: { title: 'GrowWatch is new.', body: 'Anything missing?', tellUs: 'Tell us', allGood: 'All good' } } };

describe('FeedbackAskCardComponent', () => {
  const open = vi.fn();
  const markAsked = vi.fn(async () => {});

  beforeEach(async () => {
    open.mockClear(); markAsked.mockClear();
    await TestBed.configureTestingModule({
      imports: [FeedbackAskCardComponent, TranslocoTestingModule.forRoot({
        langs: { en }, translocoConfig: { availableLangs: ['en'], defaultLang: 'en' }, preloadLangs: true,
      })],
      providers: [{ provide: FeedbackService, useValue: { open, markAsked } }],
    }).compileComponents();
  });

  const button = (el: HTMLElement, text: string) =>
    Array.from(el.querySelectorAll('button')).find(b => b.textContent!.includes(text)) as HTMLButtonElement;

  it('Tell us records the answer and opens the form', () => {
    const f = TestBed.createComponent(FeedbackAskCardComponent); f.detectChanges();
    button(f.nativeElement, 'Tell us').click();
    expect(markAsked).toHaveBeenCalled();
    expect(open).toHaveBeenCalled();
  });

  it('All good records the answer only', () => {
    const f = TestBed.createComponent(FeedbackAskCardComponent); f.detectChanges();
    button(f.nativeElement, 'All good').click();
    expect(markAsked).toHaveBeenCalled();
    expect(open).not.toHaveBeenCalled();
  });
});
