import { AfterViewInit, Component, DestroyRef, ElementRef, signal, inject, computed } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { errorKey } from '../../core/utils/error-key';
import { AuthService, GOOGLE_CLIENT_ID } from '../../core/services/auth.service';
import { FieldComponent } from '../../shared/components/field/field.component';
import { InputDirective, CheckboxDirective } from '../../shared/components/field/input.directive';
import { IconButtonComponent } from '../../shared/components/icon-button/icon-button.component';
import { isGsiEnvironmentSupported, renderGsiButtonWhenReady } from './gsi-helper';
import { GoogleConsentComponent } from './google-consent.component';
import { LanguageSwitchComponent } from '../../shared/components/language-switch.component';

@Component({
  selector: 'app-register',
  imports: [LanguageSwitchComponent, FormsModule, RouterLink, FieldComponent, InputDirective, CheckboxDirective, IconButtonComponent, TranslocoDirective, GoogleConsentComponent],
  template: `
    <div class="gw-auth-page min-h-dvh flex flex-col justify-center" *transloco="let t">

      <div class="flex flex-col items-center mb-8">
        <img src="/icons/icon-192x192.png" alt="GrowWatch" class="w-20 h-20 rounded-2xl shadow-sm mb-5" />
        <h1 class="text-page tracking-tight">
          <span class="font-bold text-gw-green-dark">Grow</span><span class="font-normal text-gw-muted">Watch</span>
        </h1>
        <p class="text-gw-muted text-small mt-1">{{ t('auth.registerTagline') }}</p>
      </div>

      <form (ngSubmit)="submit()" autocomplete="on"
            class="w-full bg-gw-surface rounded-2xl p-6 shadow-sm border border-gw-border/50">

        <p class="text-body text-gw-muted text-center mb-5">
          {{ t('auth.haveAccount') }}
          <a routerLink="/login" class="inline-flex items-center min-h-11 text-gw-green-dark font-semibold hover:underline">{{ t('auth.signIn') }}</a>
        </p>

        @if (googleEnabled) {
          <div class="mb-5 flex flex-col items-center gap-3">
            <div class="gsi-host flex justify-center"></div>
            @if (googleError()) {
              <p role="alert" class="text-caption text-gw-red-dark">{{ t('auth.googleFailed') }}</p>
            }
            <app-google-consent />
            <div class="w-full flex items-center gap-3 text-caption text-gw-muted uppercase tracking-wider">
              <span class="flex-1 h-px bg-gw-border"></span>
              {{ t('auth.or') }}
              <span class="flex-1 h-px bg-gw-border"></span>
            </div>
          </div>
        }

        <app-field class="block mb-5" label="auth.email">
          <input gwInput
            type="email"
            inputmode="email"
            autocomplete="email"
            [(ngModel)]="email"
            name="email"
            [placeholder]="t('auth.emailPlaceholder')" />
        </app-field>

        <app-field class="block mb-5" label="auth.password" hint="auth.passwordHint">
          <div class="relative">
            <input gwInput class="pr-12"
              [type]="showPassword() ? 'text' : 'password'"
              autocomplete="new-password"
              [(ngModel)]="password"
              name="password"
              [placeholder]="t('auth.passwordPlaceholder')" />
            <app-icon-button class="absolute right-0 top-0" [icon]="showPassword() ? 'eye-off' : 'eye'"
                             label="common.showPassword"
                             [pressed]="showPassword()" (click)="showPassword.set(!showPassword())" />
          </div>
        </app-field>

        <app-field class="block mb-6" label="auth.confirmPassword">
          <input gwInput
            [type]="showPassword() ? 'text' : 'password'"
            autocomplete="new-password"
            [(ngModel)]="confirm"
            name="confirm"
            [placeholder]="t('auth.confirmPlaceholder')" />
        </app-field>

        <!-- GDPR: explicit consent to terms + privacy policy. Required to submit. -->
        <label class="flex items-start gap-3 min-h-11 mb-5 cursor-pointer">
          <input type="checkbox" gwCheckbox [(ngModel)]="acceptedTerms" name="acceptedTerms" class="mt-0.5" />
          <span class="text-small text-gw-muted leading-relaxed">
            {{ t('auth.consentPrefix') }}
            <a routerLink="/terms" target="_blank" class="text-gw-green-dark font-medium hover:underline">{{ t('auth.consentTerms') }}</a>
            {{ t('auth.consentAnd') }}
            <a routerLink="/privacy" target="_blank" class="text-gw-green-dark font-medium hover:underline">{{ t('auth.consentPrivacy') }}</a>.
          </span>
        </label>

        @if (error()) {
          <p role="alert" class="text-small text-gw-red-dark mb-4 text-center">{{ t(error()) }}</p>
        }

        <button
          type="submit"
          [disabled]="loading() || !canSubmit()"
          class="btn-primary w-full">
          {{ loading() ? t('auth.creating') : t('auth.createAccount') }}
        </button>
      </form>

      <!-- Quiet, at the bottom, out of the way of the form -->
      <app-language-switch class="mt-6" />
    </div>
  `,
})
export class RegisterComponent implements AfterViewInit {
  private auth = inject(AuthService);
  private router = inject(Router);
  private host = inject(ElementRef<HTMLElement>);
  private gsiAbort = new AbortController();

  constructor() {
    inject(DestroyRef).onDestroy(() => this.gsiAbort.abort());
  }

  email = '';
  password = '';
  confirm = '';
  acceptedTerms = false;
  showPassword = signal(false);
  error = signal('');
  loading = signal(false);

  // Google sign-in — gated on both client id presence and the browser/PWA
  // actually supporting GSI/FedCM. Skipping the unsupported cases keeps the
  // signup form clean (no flash of a broken Google button + red error).
  readonly googleEnabled = !!GOOGLE_CLIENT_ID && isGsiEnvironmentSupported();
  googleError = signal(false);

  canSubmit = computed(() => true);

  async ngAfterViewInit() {
    if (!this.googleEnabled) return;
    try {
      await renderGsiButtonWhenReady(this.host.nativeElement as HTMLElement, '.gsi-host', {
        clientId: GOOGLE_CLIENT_ID,
        signal: this.gsiAbort.signal,
        text: 'signup_with',
        onCredential: credential => this.handleGoogleCredential(credential),
      });
    } catch {
      if (this.gsiAbort.signal.aborted) return;
      this.googleError.set(true);
    }
  }

  private async handleGoogleCredential(credential: string) {
    this.error.set('');
    this.loading.set(true);
    try {
      const { isNewUser } = await this.auth.loginWithGoogle(credential);
      if (isNewUser) this.router.navigate(['/plants/new'], { queryParams: { welcome: 1 }, replaceUrl: true });
      else this.router.navigate(['/'], { replaceUrl: true });
    } catch (err: any) {
      this.error.set(errorKey(err, 'auth.googleFailed'));
    } finally {
      this.loading.set(false);
    }
  }

  async submit() {
    const email = this.email.trim();
    if (!email || !this.password || !this.confirm) {
      this.error.set('auth.fillAllFields');
      return;
    }
    if (!this.acceptedTerms) {
      this.error.set('auth.acceptTermsRequired');
      return;
    }
    if (this.password.length < 8) {
      this.error.set('auth.passwordTooShort');
      return;
    }
    if (this.password !== this.confirm) {
      this.error.set('auth.passwordsDontMatch');
      return;
    }
    this.error.set('');
    this.loading.set(true);
    try {
      await this.auth.register(email, this.password);
      // A brand-new account has no plantings: start with the add flow.
      this.router.navigate(['/plants/new'], { queryParams: { welcome: 1 }, replaceUrl: true });
    } catch (err: any) {
      this.error.set(errorKey(err, 'auth.registerFailed'));
    } finally {
      this.loading.set(false);
    }
  }
}
