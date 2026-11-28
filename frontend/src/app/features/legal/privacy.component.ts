import { Component } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { LegalBackComponent } from './legal-back.component';

@Component({
  selector: 'app-privacy',
  imports: [TranslocoDirective, LegalBackComponent],
  template: `
    <div class="gw-page pt-8" *transloco="let t">
      <div>
        <app-legal-back />
        <h1 class="text-page font-semibold text-gw-green-dark mt-4 mb-2">{{ t('privacy.title') }}</h1>
        <p class="text-caption text-gw-muted mb-6">{{ t('legal.lastUpdated') }} {{ t('privacy.lastUpdated') }}</p>
        <article class="bg-white border border-gw-border/40 rounded-2xl p-6 sm:p-8 text-body leading-relaxed text-gw-text whitespace-pre-line">{{ t('privacy.body') }}</article>
      </div>
    </div>
  `,
})
export class PrivacyComponent {}
