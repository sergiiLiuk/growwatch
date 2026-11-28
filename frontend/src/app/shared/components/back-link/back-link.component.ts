import { Component, inject, input } from '@angular/core';
import { Location } from '@angular/common';
import { Router } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { hasInAppHistory } from '../../../core/utils/navigation';

/**
 * "‹ Back" to the previous screen. Uses history.back() when this tab has
 * navigated inside the app before; otherwise (a page opened from a link or a
 * notification) it opens `fallback`.
 */
@Component({
  selector: 'app-back-link',
  imports: [TranslocoPipe],
  template: `
    <button type="button" (click)="back()"
            class="min-h-11 inline-flex items-center gap-1 px-2 -ml-2 rounded-lg text-[14px] text-gw-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gw-green hover:text-gw-green-dark transition-colors">
      <span class="text-[18px] leading-none" aria-hidden="true">‹</span>{{ 'common.back' | transloco }}
    </button>
  `,
})
export class BackLinkComponent {
  private location = inject(Location);
  private router = inject(Router);

  /** Route opened when there is no in-app history, e.g. '/plants'. */
  readonly fallback = input.required<string>();

  back() {
    if (hasInAppHistory(this.location)) this.location.back();
    else void this.router.navigateByUrl(this.fallback());
  }
}
