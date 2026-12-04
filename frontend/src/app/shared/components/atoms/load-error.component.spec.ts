import { TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LoadErrorComponent } from './load-error.component';
import { FeedbackService } from '../../../core/services/feedback.service';

const en = { common: { loadFailedTitle: 'Could not load', loadFailedBody: 'Try again', retry: 'Retry' }, feedback: { report: 'Report' } };

describe('LoadErrorComponent', () => {
  const openReport = vi.fn();

  beforeEach(async () => {
    openReport.mockClear();
    await TestBed.configureTestingModule({
      imports: [LoadErrorComponent, TranslocoTestingModule.forRoot({
        langs: { en }, translocoConfig: { availableLangs: ['en'], defaultLang: 'en' }, preloadLangs: true,
      })],
      providers: [{ provide: FeedbackService, useValue: { earlyAccess: true, openReport } }],
    }).compileComponents();
  });

  it('shows Report only with a report, and opens the form with it', () => {
    const f = TestBed.createComponent(LoadErrorComponent);
    f.detectChanges();
    expect(f.nativeElement.querySelector('[data-testid=load-error-report]')).toBeNull();

    const report = { action: 'loadPlants', detail: 'Network down' };
    f.componentRef.setInput('report', report);
    f.detectChanges();
    (f.nativeElement.querySelector('[data-testid=load-error-report]') as HTMLButtonElement).click();
    expect(openReport).toHaveBeenCalledWith(report);
  });
});
