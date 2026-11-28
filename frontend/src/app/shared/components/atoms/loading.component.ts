import { Component, DestroyRef, inject, input, signal } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';

/** The one loading state: a spinner and a label, shown after 200 ms so quick loads don't flicker. */
@Component({
  selector: 'app-loading',
  imports: [TranslocoDirective],
  template: `
    <div role="status" class="flex items-center justify-center gap-2 py-8 text-[13px] text-gw-muted" *transloco="let t">
      @if (visible()) {
        <span class="w-4 h-4 rounded-full border-2 border-gw-border border-t-gw-green-dark animate-spin" aria-hidden="true"></span>
        <span>{{ t(label()) }}</span>
      }
    </div>
  `,
})
export class LoadingComponent {
  label = input('common.loading');
  visible = signal(false);
  constructor() {
    const timer = setTimeout(() => this.visible.set(true), 200);
    inject(DestroyRef).onDestroy(() => clearTimeout(timer));
  }
}
