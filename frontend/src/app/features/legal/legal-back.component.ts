import { Component, inject } from '@angular/core';
import { Location } from '@angular/common';
import { Router } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';

/**
 * Back from a legal page. The router numbers navigations from 1, so a
 * navigationId above 1 means this tab came here from inside the app (for
 * example Settings) and history.back() returns there. A tab opened straight
 * on the page goes to sign-in instead.
 */
@Component({
  selector: 'app-legal-back',
  imports: [TranslocoDirective],
  template: `
    <button type="button" (click)="back()" *transloco="let t"
            class="min-h-11 inline-flex items-center gap-1 text-[14px] text-gw-muted hover:text-gw-green-dark transition-colors">
      ← {{ t('legal.back') }}
    </button>
  `,
})
export class LegalBackComponent {
  private location = inject(Location);
  private router = inject(Router);

  back() {
    const state = this.location.getState() as { navigationId?: number } | null;
    if ((state?.navigationId ?? 1) > 1) this.location.back();
    // No in-app history: go home and let the auth guard pick Home, Sign in or Create account.
    else this.router.navigateByUrl('/');
  }
}
