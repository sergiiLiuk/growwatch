import { Component, signal, inject, OnInit } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { errorKey } from '../../core/utils/error-key';
import { AuthService } from '../../core/services/auth.service';

type Status = 'pending' | 'success' | 'error';

@Component({
  selector: 'app-verify-email',
  imports: [RouterLink, TranslocoDirective],
  template: `
    <div class="gw-auth-page min-h-dvh flex flex-col justify-center" *transloco="let t">
      <div class="flex flex-col items-center mb-8">
        <img src="/icons/icon-192x192.png" alt="GrowWatch" class="w-20 h-20 rounded-2xl shadow-sm mb-5" />
        <h1 class="text-page tracking-tight">
          <span class="font-bold text-gw-green-dark">Grow</span><span class="font-normal text-gw-muted">Watch</span>
        </h1>
      </div>

      <div class="w-full bg-gw-surface rounded-2xl p-6 shadow-sm border border-gw-border/50 text-center">
        @if (status() === 'pending') {
          <p class="text-small text-gw-muted">{{ t('verifyEmail.checking') }}</p>
        } @else if (status() === 'success') {
          <div class="w-12 h-12 rounded-full bg-gw-green-light flex items-center justify-center mx-auto mb-3 font-display-md">✓</div>
          <h2 class="text-lead font-medium text-gw-text mb-1">{{ t('verifyEmail.successTitle') }}</h2>
          <p class="text-small text-gw-muted leading-relaxed mb-5">{{ t('verifyEmail.successBody') }}</p>
          <a routerLink="/" class="btn-primary">{{ t('verifyEmail.continue') }}</a>
        } @else {
          <div class="w-12 h-12 rounded-full bg-gw-red-light flex items-center justify-center mx-auto mb-3 font-display-md text-gw-red-dark">!</div>
          <h2 class="text-lead font-medium text-gw-text mb-1">{{ t('verifyEmail.errorTitle') }}</h2>
          <p class="text-small text-gw-muted leading-relaxed mb-5">{{ t(errorMessage()) }}</p>
          <a routerLink="/" class="inline-flex items-center min-h-11 text-small text-gw-green-dark font-medium hover:underline">{{ t('verifyEmail.backHome') }}</a>
        }
      </div>
    </div>
  `,
})
export class VerifyEmailComponent implements OnInit {
  private auth = inject(AuthService);
  private route = inject(ActivatedRoute);

  status = signal<Status>('pending');
  errorMessage = signal('');

  async ngOnInit() {
    const token = this.route.snapshot.queryParamMap.get('token');
    if (!token) {
      this.status.set('error');
      this.errorMessage.set('auth.linkInvalid');
      return;
    }
    try {
      await this.auth.verifyEmail(token);
      this.status.set('success');
    } catch (err: any) {
      this.status.set('error');
      this.errorMessage.set(errorKey(err));
    }
  }
}
