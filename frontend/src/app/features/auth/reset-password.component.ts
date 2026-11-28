import { Component, signal, inject, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { errorKey } from '../../core/utils/error-key';
import { AuthService } from '../../core/services/auth.service';
import { IconComponent } from '../../shared/components/atoms/icon.component';

@Component({
  selector: 'app-reset-password',
  imports: [FormsModule, RouterLink, IconComponent, TranslocoDirective],
  template: `
    <div class="min-h-screen bg-gw-parchment flex flex-col items-center justify-center px-6 py-10" *transloco="let t">

      <div class="flex flex-col items-center mb-8">
        <img src="/icons/icon-192x192.png" alt="GrowWatch" class="w-20 h-20 rounded-2xl shadow-sm mb-5" />
        <h1 class="text-[1.75rem] tracking-tight">
          <span class="font-bold text-gw-green-dark">Grow</span><span class="font-normal text-gray-500">Watch</span>
        </h1>
        <p class="text-gw-muted text-sm mt-1">{{ t('auth.resetTagline') }}</p>
      </div>

      <form (ngSubmit)="submit()" autocomplete="on"
            class="w-full max-w-sm bg-gw-surface rounded-2xl p-8 shadow-sm border border-gw-border/50">

        @if (!token()) {
          <p class="text-sm text-gw-red-dark text-center">{{ t('auth.missingToken') }}</p>
          <a routerLink="/forgot-password" class="block text-center text-[13px] text-gw-green-dark font-medium hover:underline mt-6">{{ t('auth.requestNewLink') }}</a>
        } @else if (done()) {
          <p class="text-sm text-gray-700 text-center leading-relaxed">{{ t('auth.resetSuccess') }}</p>
          <a routerLink="/login" class="block text-center mt-6 py-3.5 rounded-xl bg-gw-green text-white font-semibold text-base hover:bg-gw-green-dark transition-colors">{{ t('auth.signIn') }}</a>
        } @else {
          <div class="mb-5">
            <label class="block text-sm font-medium text-gray-700 mb-1.5">{{ t('auth.newPassword') }}</label>
            <div class="relative">
              <input
                [type]="showPassword() ? 'text' : 'password'"
                autocomplete="new-password"
                [(ngModel)]="password"
                name="password"
                [placeholder]="t('auth.passwordPlaceholder')"
                class="w-full px-4 py-3 pr-11 rounded-xl shadow-gw-sm bg-white text-gray-800 placeholder-gray-400 text-sm focus:outline-none focus:ring-2 focus:ring-gw-green/30 focus:border-gw-green transition-colors"
              />
              <button type="button" (click)="showPassword.set(!showPassword())"
                      class="absolute right-3 top-1/2 -translate-y-1/2 text-gw-muted hover:text-gw-text transition-colors">
                <app-icon [name]="showPassword() ? 'eye-off' : 'eye'" class="w-[18px] h-[18px]" strokeWidth="1.8" />
              </button>
            </div>
            <p class="text-[11px] text-gw-muted mt-1.5">{{ t('auth.passwordHint') }}</p>
          </div>

          <div class="mb-6">
            <label class="block text-sm font-medium text-gray-700 mb-1.5">{{ t('auth.confirmPassword') }}</label>
            <input
              [type]="showPassword() ? 'text' : 'password'"
              autocomplete="new-password"
              [(ngModel)]="confirm"
              name="confirm"
              [placeholder]="t('auth.confirmPlaceholder')"
              class="w-full px-4 py-3 rounded-xl shadow-gw-sm bg-white text-gray-800 placeholder-gray-400 text-sm focus:outline-none focus:ring-2 focus:ring-gw-green/30 focus:border-gw-green transition-colors"
            />
          </div>

          @if (error()) {
            <p class="text-sm text-gw-red-dark mb-4 text-center">{{ t(error()) }}</p>
          }

          <button
            type="submit"
            [disabled]="loading()"
            class="w-full py-3.5 rounded-xl bg-gw-green text-white font-semibold text-base hover:bg-gw-green-dark transition-colors disabled:opacity-40 disabled:cursor-not-allowed">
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
