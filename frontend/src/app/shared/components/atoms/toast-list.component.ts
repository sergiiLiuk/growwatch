import { Component, inject } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { FeedbackService } from '../../../core/services/feedback.service';
import { Toast, ToastService } from '../../../core/services/toast.service';

/**
 * The toast list, fixed above the bottom navigation. The shell renders one;
 * an open modal dialog renders its own inside the <dialog>, because a modal
 * makes everything outside it inert (clicks and screen readers).
 */
@Component({
  selector: 'app-toast-list',
  imports: [TranslocoDirective],
  template: `
    <div class="fixed inset-x-0 bottom-20 lg:bottom-6 z-[80] flex flex-col items-center gap-2 px-4 pointer-events-none"
         *transloco="let t">
      @for (toast of toasts.toasts(); track toast.id) {
        <div [attr.role]="toast.kind === 'error' ? 'alert' : 'status'"
             class="pointer-events-auto w-full max-w-md rounded-xl shadow-gw-md px-4 py-3 flex items-start gap-3 text-body text-white"
             [class.bg-gw-red-dark]="toast.kind === 'error'"
             [class.bg-gw-green-dark]="toast.kind === 'success'">
          <span aria-hidden="true">{{ toast.kind === 'error' ? '⚠️' : '✓' }}</span>
          <span class="flex-1">{{ t(toast.key, toast.params) }}</span>
          @if (toast.report) {
            <button type="button" (click)="report(toast)"
                    class="shrink-0 min-h-11 -my-2 px-2 font-semibold text-white underline underline-offset-2">{{ t('feedback.report') }}</button>
          }
          <button type="button" (click)="toasts.dismiss(toast.id)"
                  [attr.aria-label]="t('common.dismiss')"
                  class="min-w-11 min-h-11 -m-2 flex items-center justify-center text-white/90 hover:text-white">✕</button>
        </div>
      }
    </div>
  `,
})
export class ToastListComponent {
  toasts = inject(ToastService);
  private feedback = inject(FeedbackService);

  report(toast: Toast) {
    const r = toast.report!;
    // Open first, so the dialog records a focus target before this toast disappears.
    this.feedback.open(r.detail ? `${r.action} · ${r.detail}` : r.action);
    this.toasts.dismiss(toast.id);
  }
}
