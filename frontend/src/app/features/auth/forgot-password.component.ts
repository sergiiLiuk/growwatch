import { Component, signal, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { FieldComponent } from '../../shared/components/field/field.component';
import { InputDirective } from '../../shared/components/field/input.directive';
import { RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { errorKey } from '../../core/utils/error-key';
import { AuthService } from '../../core/services/auth.service';

@Component({
  selector: 'app-forgot-password',
  imports: [FormsModule, RouterLink, FieldComponent, InputDirective, TranslocoDirective],
  template: `
    <div class="gw-auth-page min-h-dvh flex flex-col justify-center" *transloco="let t">

      <div class="flex flex-col items-center mb-8">
        <img src="/icons/icon-192x192.png" alt="GrowWatch" class="w-20 h-20 rounded-2xl shadow-sm mb-5" />
        <h1 class="text-page tracking-tight">
          <span class="font-bold text-gw-green-dark">Grow</span><span class="font-normal text-gw-muted">Watch</span>
        </h1>
        <p class="text-gw-muted text-small mt-1">{{ t('auth.forgotTagline') }}</p>
      </div>

      <form (ngSubmit)="submit()" autocomplete="on"
            class="w-full bg-gw-surface rounded-2xl p-6 shadow-sm border border-gw-border/50">

        @if (sent()) {
          <p class="text-small text-gw-text text-center leading-relaxed">{{ t('auth.resetEmailSent') }}</p>
          <a routerLink="/login" class="flex items-center justify-center min-h-11 text-small text-gw-green-dark font-medium hover:underline mt-6">{{ t('auth.backToLogin') }}</a>
        } @else {
          <app-field class="block mb-6" label="auth.email" hint="auth.forgotHint">
          <input gwInput
              type="email"
              inputmode="email"
              autocomplete="email"
              [(ngModel)]="email"
              name="email"
              [placeholder]="t('auth.emailPlaceholder')" />
        </app-field>

          @if (error()) {
            <p role="alert" class="text-small text-gw-red-dark mb-4 text-center">{{ t(error()) }}</p>
          }

          <button
            type="submit"
            [disabled]="loading()"
            class="btn-primary w-full">
            {{ loading() ? t('auth.sending') : t('auth.sendResetLink') }}
          </button>

          <p class="text-caption text-gw-muted text-center mt-5">
            <a routerLink="/login" class="inline-flex items-center min-h-11 text-gw-green-dark font-medium hover:underline">{{ t('auth.backToLogin') }}</a>
          </p>
        }
      </form>
    </div>
  `,
})
export class ForgotPasswordComponent {
  private auth = inject(AuthService);

  email = '';
  sent = signal(false);
  error = signal('');
  loading = signal(false);

  async submit() {
    if (!this.email.trim()) {
      this.error.set('auth.enterEmail');
      return;
    }
    this.error.set('');
    this.loading.set(true);
    try {
      await this.auth.requestPasswordReset(this.email.trim());
      this.sent.set(true);
    } catch (err: any) {
      this.error.set(errorKey(err, 'auth.resetLinkFailed'));
    } finally {
      this.loading.set(false);
    }
  }
}
