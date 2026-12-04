import { Component, inject } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { FeedbackService } from '../../core/services/feedback.service';

/** One-time Home card asking for feedback; either answer hides it for good. Home decides when it shows. */
@Component({
  selector: 'app-feedback-ask-card',
  imports: [TranslocoDirective],
  template: `
    <section class="bg-white shadow-gw-sm rounded-2xl p-4 mb-5 flex items-start gap-3" data-testid="feedback-ask" *transloco="let t">
      <span class="text-title leading-none shrink-0" aria-hidden="true">💬</span>
      <div class="flex-1 min-w-0">
        <p class="font-h2 text-gw-text">{{ t('feedback.ask.title') }}</p>
        <p class="font-body text-gw-muted mt-1">{{ t('feedback.ask.body') }}</p>
        <div class="flex flex-wrap items-center gap-2 mt-3">
          <button type="button" class="btn-primary" (click)="tellUs()">{{ t('feedback.ask.tellUs') }}</button>
          <button type="button" class="btn-text" (click)="feedback.markAsked()">{{ t('feedback.ask.allGood') }}</button>
        </div>
      </div>
    </section>
  `,
})
export class FeedbackAskCardComponent {
  readonly feedback = inject(FeedbackService);

  tellUs() {
    void this.feedback.markAsked();
    this.feedback.open();
  }
}
