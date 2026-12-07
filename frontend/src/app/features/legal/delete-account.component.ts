import { Component } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { LegalBackComponent } from './legal-back.component';

/** Public page: how to delete a GrowWatch account and what happens to the data (Google Play asks for this address). */
@Component({
  selector: 'app-delete-account',
  imports: [TranslocoDirective, LegalBackComponent],
  template: `
    <div class="gw-page pt-8" *transloco="let t">
      <div>
        <app-legal-back />
        <h1 class="text-page font-semibold text-gw-green-dark mt-4 mb-2">{{ t('deleteAccountPage.title') }}</h1>
        <p class="text-caption text-gw-muted mb-6">{{ t('legal.lastUpdated') }} {{ t('deleteAccountPage.lastUpdated') }}</p>
        <article class="bg-white border border-gw-border/40 rounded-2xl p-6 sm:p-8 text-body leading-relaxed text-gw-text whitespace-pre-line">{{ t('deleteAccountPage.body') }}</article>
      </div>
    </div>
  `,
})
export class DeleteAccountComponent {}
