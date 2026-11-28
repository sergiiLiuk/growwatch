import { Component, signal, inject, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { errorKey } from '../../core/utils/error-key';
import { AuthService } from '../../core/services/auth.service';
import { FieldComponent } from '../../shared/components/field/field.component';
import { InputDirective } from '../../shared/components/field/input.directive';
import { IconButtonComponent } from '../../shared/components/icon-button/icon-button.component';

@Component({
  selector: 'app-reset-password',
  imports: [FormsModule, RouterLink, FieldComponent, InputDirective, IconButtonComponent, TranslocoDirective],
  template: `
    <div class="gw-auth-page min-h-dvh flex flex-col justify-center" *transloco="let t">

      <div class="flex flex-col items-center mb-8">
        <img src="/icons/icon-192x192.png" alt="GrowWatch" class="w-20 h-20 rounded-2xl shadow-sm mb-5" />
        <h1 class="text-page tracking-tight">
          <span class="font-bold text-gw-green-dark">Grow</span><span class="font-normal text-gw-muted">Watch</span>
        </h1>
        <p class="text-gw-muted text-small mt-1">{{ t('auth.resetTagline') }}</p>
      </div>

      <form (ngSubmit)="submit()" autocomplete="on"
            class="w-full bg-gw-surface rounded-2xl p-6 shadow-sm border border-gw-border/50">

        @if (!token()) {
          <p role="alert" class="text-small text-gw-red-dark text-center">{{ t('auth.missingToken') }}</p>
          <a routerLink="/forgot-password" class="flex items-center justify-center min-h-11 text-small text-gw-green-dark font-medium hover:underline mt-6">{{ t('auth.requestNewLink') }}</a>
        } @else if (done()) {
          <p class="text-small text-gw-text text-center leading-relaxed">{{ t('auth.resetSuccess') }}</p>
          <a routerLink="/login" class="btn-primary w-full mt-6">{{ t('auth.signIn') }}</a>
        } @else {
          <app-field class="block mb-5" label="auth.newPassword" hint="auth.passwordHint">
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

          @if (error()) {
            <p role="alert" class="text-small text-gw-red-dark mb-4 text-center">{{ t(error()) }}</p>
          }

          <button
            type="submit"
            [disabled]="loading()"
            class="btn-primary w-full">
            {{ loading() ? t('auth.resetting') : t('auth.resetPassword') }}
          </button>
        }
      </form>
    </div>
  `,
})
export class ResetPasswordComponent implements OnInit {
  private auth = inject(AuthService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);

  token = signal<string | null>(null);
  password = '';
  confirm = '';
  showPassword = signal(false);
  done = signal(false);
  error = signal('');
  loading = signal(false);

  ngOnInit() {
    this.token.set(this.route.snapshot.queryParamMap.get('token'));
  }

  async submit() {
    const token = this.token();
    if (!token) return;
    if (!this.password || !this.confirm) {
      this.error.set('auth.fillAllFields');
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
      await this.auth.resetPassword(token, this.password);
      this.done.set(true);
    } catch (err: any) {
      this.error.set(errorKey(err, 'auth.resetFailed'));
    } finally {
      this.loading.set(false);
    }
  }
}
