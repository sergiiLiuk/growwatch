import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';

const TERMS = '[[terms]]';
const PRIVACY = '[[privacy]]';

/**
 * "By continuing with Google you accept the Terms and Privacy Policy." The
 * sentence is translated with marker values for {{terms}} and {{privacy}},
 * then split so the two names render as real links.
 */
@Component({
  selector: 'app-google-consent',
  imports: [RouterLink, TranslocoDirective],
  template: `
    <p class="text-caption leading-relaxed text-gw-muted text-center" *transloco="let t">
      <!-- No whitespace between the parts: the sentence's own spacing is in the translation. -->
      @for (part of parts(t('auth.googleConsent', { terms: TERMS, privacy: PRIVACY })); track $index) {@if (part === TERMS) {<a routerLink="/terms" target="_blank" rel="noopener" class="text-gw-green-dark font-medium underline">{{ t('auth.consentTerms') }}</a>} @else if (part === PRIVACY) {<a routerLink="/privacy" target="_blank" rel="noopener" class="text-gw-green-dark font-medium underline">{{ t('auth.consentPrivacy') }}</a>} @else {{{ part }}}}
    </p>
  `,
})
export class GoogleConsentComponent {
  readonly TERMS = TERMS;
  readonly PRIVACY = PRIVACY;

  parts(text: string): string[] {
    return text.split(/(\[\[terms\]\]|\[\[privacy\]\])/).filter(part => part !== '');
  }
}
