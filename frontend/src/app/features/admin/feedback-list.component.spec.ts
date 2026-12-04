import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FeedbackListComponent } from './feedback-list.component';
import { AdminService, FeedbackItem } from '../../core/services/admin.service';
import { FeedbackService } from '../../core/services/feedback.service';

const en = {
  feedback: { type: { problem: 'Problem', idea: 'Idea', other: 'Other' }, detail: { page: 'Page', appVersion: 'App version', userAgent: 'Browser', viewport: 'Screen', language: 'Language', failedAction: 'What failed' } },
  admin: { feedback: { title: 'Feedback', filter: { new: 'New', done: 'Done', all: 'All' }, empty: 'No reports here.', markDone: 'Mark done', markNew: 'Mark new', loadMore: 'Load more', details: 'Technical details', noDetails: 'None' } },
};

const item = (over: Partial<FeedbackItem> = {}): FeedbackItem => ({
  id: 'f1', email: 'a@test.dk', type: 'problem', message: 'Broken\nbutton', context: { page: '/plants' },
  status: 'new', createdAt: '2026-12-04T10:00:00.000Z', doneAt: null, ...over,
});

describe('FeedbackListComponent', () => {
  const feedback = vi.fn();
  const setFeedbackStatus = vi.fn();
  const refreshNewCount = vi.fn();

  beforeEach(async () => {
    feedback.mockReset(); setFeedbackStatus.mockReset(); refreshNewCount.mockReset();
    await TestBed.configureTestingModule({
      imports: [FeedbackListComponent, TranslocoTestingModule.forRoot({
        langs: { en }, translocoConfig: { availableLangs: ['en'], defaultLang: 'en' }, preloadLangs: true,
      })],
      providers: [
        { provide: AdminService, useValue: { feedback, setFeedbackStatus } },
        { provide: FeedbackService, useValue: { refreshNewCount } },
      ],
    }).compileComponents();
  });

  it('loads New first, then switches filter', () => {
    feedback.mockReturnValue(of([item()]));
    const f = TestBed.createComponent(FeedbackListComponent); f.detectChanges();
    expect(feedback).toHaveBeenCalledWith('new', 0);
    const el = f.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Broken');
    expect(el.querySelector('a[href="mailto:a@test.dk"]')).not.toBeNull();

    feedback.mockReturnValue(of([]));
    (Array.from(el.querySelectorAll('button')).find(b => b.textContent!.trim() === 'Done') as HTMLButtonElement).click();
    f.detectChanges();
    expect(feedback).toHaveBeenLastCalledWith('done', 0);
    expect(el.textContent).toContain('No reports here.');
  });

  it('Mark done removes the item from New and refreshes the badge', () => {
    feedback.mockReturnValue(of([item()]));
    setFeedbackStatus.mockReturnValue(of(item({ status: 'done', doneAt: '2026-12-04T11:00:00.000Z' })));
    const f = TestBed.createComponent(FeedbackListComponent); f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    (Array.from(el.querySelectorAll('button')).find(b => b.textContent!.includes('Mark done')) as HTMLButtonElement).click();
    f.detectChanges();
    expect(setFeedbackStatus).toHaveBeenCalledWith('f1', 'done');
    expect(el.textContent).not.toContain('Broken');
    expect(refreshNewCount).toHaveBeenCalled();
  });
});
