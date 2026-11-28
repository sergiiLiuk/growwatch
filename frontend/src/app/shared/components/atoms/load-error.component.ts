import { Component, output } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';

/** Shown in place of a list when loading it failed. */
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
    </div>
  `,
})
export class LoadErrorComponent {
  retry = output<void>();
}
