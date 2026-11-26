import { Component, output } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';

/** Shown in place of a list when loading it failed. */
@Component({
  selector: 'app-load-error',
  imports: [TranslocoDirective],
  template: `
    <div class="text-center py-12" role="alert" *transloco="let t">
      <div class="text-4xl mb-3" aria-hidden="true">⚠️</div>
      <p class="text-[14px] font-medium text-gray-800">{{ t('common.loadFailedTitle') }}</p>
      <p class="text-[13px] text-gray-600 mt-1">{{ t('common.loadFailedBody') }}</p>
      <button type="button" (click)="retry.emit()"
              class="mt-4 min-h-11 px-5 rounded-xl bg-gw-green-dark text-white text-[14px] font-medium hover:opacity-90 transition-opacity">
        {{ t('common.retry') }}
      </button>
    </div>
  `,
})
export class LoadErrorComponent {
  retry = output<void>();
}
