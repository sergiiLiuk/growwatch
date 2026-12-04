import { Component, inject } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { FeedbackService } from '../../../core/services/feedback.service';
import { IconButtonComponent } from '../icon-button/icon-button.component';

/** Thin early-access line above the page on phone and tablet. The shell decides when it shows. */
@Component({
  selector: 'app-early-access-strip',
  imports: [TranslocoDirective, IconButtonComponent],
  template: `
    <div class="flex items-center gap-2 pl-4 pr-1 min-h-11 bg-gw-green-light text-small text-gw-green-dark" *transloco="let t">
      <span aria-hidden="true">🌱</span>
      <p class="flex-1 min-w-0 truncate"><strong class="font-semibold">{{ t('feedback.strip.label') }}</strong><span class="hidden sm:inline"> · {{ t('feedback.strip.text') }}</span></p>
      <button type="button" data-testid="strip-send" (click)="feedback.open()"
              class="shrink-0 min-h-11 px-2 font-semibold underline underline-offset-2">{{ t('feedback.strip.send') }}</button>
      <app-icon-button icon="x" label="feedback.strip.hide" (click)="feedback.hideStrip()" />
    </div>
  `,
  host: { class: 'block lg:hidden' },
})
export class EarlyAccessStripComponent {
  readonly feedback = inject(FeedbackService);
}
