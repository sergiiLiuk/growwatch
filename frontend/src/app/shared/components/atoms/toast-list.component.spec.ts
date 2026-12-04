import { TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastListComponent } from './toast-list.component';
import { ToastService, reportFor } from '../../../core/services/toast.service';
import { FeedbackService } from '../../../core/services/feedback.service';

const en = { common: { dismiss: 'Dismiss', saveFailed: 'Could not save' }, feedback: { report: 'Report' } };

describe('ToastListComponent Report button', () => {
  const open = vi.fn();

  beforeEach(async () => {
    open.mockClear();
    await TestBed.configureTestingModule({
      imports: [ToastListComponent, TranslocoTestingModule.forRoot({
        langs: { en }, translocoConfig: { availableLangs: ['en'], defaultLang: 'en' }, preloadLangs: true,
      })],
      providers: [{ provide: FeedbackService, useValue: { openReport: open } }],
    }).compileComponents();
  });

  it('shows Report only for toasts with a report context, and opens the form with it', () => {
    const toasts = TestBed.inject(ToastService);
    const f = TestBed.createComponent(ToastListComponent);
    toasts.error('common.saveFailed');
    f.detectChanges();
    expect(f.nativeElement.textContent).not.toContain('Report');

    toasts.dismiss(toasts.toasts()[0].id);
    toasts.error('common.saveFailed', undefined, reportFor('logCare', new Error('Network down')));
    f.detectChanges();
    const btn = Array.from(f.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>).find(b => b.textContent!.includes('Report'))!;
    btn.click();
    expect(open).toHaveBeenCalledWith({ action: 'logCare', detail: 'Network down' });
    expect(toasts.toasts()).toHaveLength(0);
  });

  it('reportFor caps the detail and copes without an error', () => {
    expect(reportFor('loadPlants')).toEqual({ action: 'loadPlants' });
    expect(reportFor('x', 'y'.repeat(300)).detail).toHaveLength(120);
  });
});
