import { Component, inject, input, output } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { FeedbackService } from '../../../core/services/feedback.service';
import { ToastReport } from '../../../core/services/toast.service';

/** Shown in place of a list when loading it failed. With a report, it also offers Report (early access). */
@Component({
  selector: 'app-load-error',
  imports: [TranslocoDirective],
  template: `
    <div class="text-center py-12" role="alert" *transloco="let t">
      <div class="text-4xl mb-3" aria-hidden="true">⚠️</div>
      <p class="text-body font-medium text-gw-text">{{ t('common.loadFailedTitle') }}</p>
      <p class="text-small text-gw-muted mt-1">{{ t('common.loadFailedBody') }}</p>
      <button type="button" (click)="retry.emit()"
              class="btn-primary mt-4">
        {{ t('common.retry') }}
      </button>
      @if (report() && feedback.earlyAccess) {
        <div>
          <button type="button" data-testid="load-error-report" (click)="feedback.openReport(report()!)" class="btn-text mt-2">
            {{ t('feedback.report') }}
          </button>
        </div>
      }
    </div>
  `,
})
export class LoadErrorComponent {
  readonly feedback = inject(FeedbackService);
  retry = output<void>();
  /** What failed; shows a Report button that opens the feedback form with it filled in. */
  report = input<ToastReport | null>(null);
}
