import { Component } from '@angular/core';
import { BackLinkComponent } from '../../shared/components/back-link/back-link.component';

/**
 * Back from a legal page: to the previous screen (e.g. Settings), or to `/`
 * when the page was opened directly; the auth guard then picks Home, Sign in
 * or Create account.
 */
@Component({
  selector: 'app-legal-back',
  imports: [BackLinkComponent],
  template: `<app-back-link fallback="/" />`,
})
export class LegalBackComponent {}
