import { AfterViewInit, Component, DestroyRef, ElementRef, signal, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { errorKey } from '../../core/utils/error-key';
import { AuthService, GOOGLE_CLIENT_ID } from '../../core/services/auth.service';
import { FieldComponent } from '../../shared/components/field/field.component';
import { InputDirective } from '../../shared/components/field/input.directive';
import { IconButtonComponent } from '../../shared/components/icon-button/icon-button.component';
import { isGsiEnvironmentSupported, renderGsiButtonWhenReady } from './gsi-helper';
import { GoogleConsentComponent } from './google-consent.component';
import { LanguageSwitchComponent } from '../../shared/components/language-switch.component';

@Component({
  selector: 'app-login',
  imports: [LanguageSwitchComponent, FormsModule, RouterLink, FieldComponent, InputDirective, IconButtonComponent, TranslocoDirective, GoogleConsentComponent],
  template: `
    <div class="gw-auth-page min-h-dvh flex flex-col justify-center" *transloco="let t">

      <!-- Logo + branding -->
      <div class="flex flex-col items-center mb-10">
        <img src="/icons/icon-192x192.png" alt="GrowWatch" class="w-20 h-20 rounded-2xl shadow-sm mb-5" />
        <h1 class="text-page tracking-tight">
          <span class="font-bold text-gw-green-dark">Grow</span><span class="font-normal text-gw-muted">Watch</span>
        </h1>
        <p class="text-gw-muted text-small mt-1">{{ t('auth.tagline') }}</p>
      </div>

      <!-- Signed out by the server (e.g. the account was deleted) -->
      @if (sessionEnded) {
        <p role="status" class="mb-4 rounded-xl bg-gw-amber-light px-4 py-3 text-small text-gw-amber-dark" data-testid="login-session-ended">{{ t('auth.sessionEnded') }}</p>
      }

      <!-- Form card -->
      <form (ngSubmit)="signIn()"
            class="w-full bg-gw-surface rounded-2xl p-6 shadow-sm border border-gw-border/50">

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

        <!-- Email -->
        <app-field class="block mb-5" label="auth.email">
          <input gwInput
            type="email"
            inputmode="email"
            autocomplete="email"
            [(ngModel)]="email"
            name="email"
            [placeholder]="t('auth.emailPlaceholder')" />
        </app-field>

        <!-- Password -->
        <app-field class="block mb-7" label="auth.password">
          <div class="relative">
            <input gwInput class="pr-12"
              [type]="showPassword() ? 'text' : 'password'"
              autocomplete="current-password"
              [(ngModel)]="password"
              name="password"
              [placeholder]="t('auth.passwordPlaceholder')" />
            <app-icon-button class="absolute right-0 top-0" [icon]="showPassword() ? 'eye-off' : 'eye'"
                             label="common.showPassword"
                             [pressed]="showPassword()" (click)="showPassword.set(!showPassword())" />
          </div>
        </app-field>

        @if (error()) {
          <p role="alert" class="text-small text-gw-red-dark mb-4 text-center">{{ t(error()) }}</p>
        }

        <div class="text-right -mt-4 mb-3">
          <a routerLink="/forgot-password" class="inline-flex items-center min-h-11 text-small text-gw-green-dark hover:underline">{{ t('auth.forgotPassword') }}</a>
        </div>

        <!-- Sign in button -->
        <button
          type="submit"
          [disabled]="loading()"
          class="btn-primary w-full">
          {{ loading() ? t('auth.signingIn') : t('auth.signIn') }}
        </button>

        <p class="text-body text-gw-muted text-center mt-5">
          {{ t('auth.noAccount') }}
          <a routerLink="/register" class="inline-flex items-center min-h-11 text-gw-green-dark font-semibold hover:underline">{{ t('auth.createAccount') }}</a>
        </p>
      </form>

      <!-- Quiet, at the bottom, out of the way of the form -->
      <app-language-switch class="mt-6" />
    </div>
  `,
})
export class LoginComponent implements AfterViewInit {
  /** Arrived here because the server ended the session (see AuthService.endSession). */
  readonly sessionEnded = inject(ActivatedRoute).snapshot.queryParamMap.get('ended') === '1';
  private auth = inject(AuthService);
  private router = inject(Router);
  private host = inject(ElementRef<HTMLElement>);
  private gsiAbort = new AbortController();

  constructor() {
    inject(DestroyRef).onDestroy(() => this.gsiAbort.abort());
  }

  email = '';
  password = '';
  showPassword = signal(false);
  error = signal('');
  loading = signal(false);

  // Google sign-in — gated on both client id presence and the browser/PWA
  // actually supporting GSI/FedCM. Skipping the unsupported cases keeps the
  // login form clean (no flash of a broken Google button + red error).
  readonly googleEnabled = !!GOOGLE_CLIENT_ID && isGsiEnvironmentSupported();
  googleError = signal(false);

  async ngAfterViewInit() {
    if (!this.googleEnabled) return;
    try {
      await renderGsiButtonWhenReady(this.host.nativeElement as HTMLElement, '.gsi-host', {
        clientId: GOOGLE_CLIENT_ID,
        signal: this.gsiAbort.signal,
        text: 'signin_with',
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
      const key = errorKey(err, 'auth.googleFailed');
      this.error.set(key);
    } finally {
      this.loading.set(false);
    }
  }

  async signIn() {
    if (!this.email || !this.password) return;
    this.error.set('');
    this.loading.set(true);
    try {
      await this.auth.login(this.email, this.password);
      this.router.navigate(['/'], { replaceUrl: true });
    } catch (err: any) {
      const key = errorKey(err, 'auth.loginFailed');
      this.error.set(key);
    } finally {
      this.loading.set(false);
    }
  }
}
