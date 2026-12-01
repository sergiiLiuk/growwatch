import { Component, ElementRef, Injector, afterNextRender, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { AuthService } from '../../core/services/auth.service';
import { errorKey } from '../../core/utils/error-key';
import { ToastService } from '../../core/services/toast.service';
import { PRO_FEATURES, ProFeature, WISH_MAX_LENGTH, WaitlistEntry, WaitlistService } from '../../core/services/waitlist.service';
import { FieldComponent } from '../../shared/components/field/field.component';
import { CheckboxDirective, InputDirective } from '../../shared/components/field/input.directive';

/** "GrowWatch Pro is coming": what Pro adds, and the waitlist (consent, optional favourite feature, optional wish). */
@Component({
  selector: 'app-pro-card',
  imports: [TranslocoDirective, CheckboxDirective, FieldComponent, InputDirective],
  template: `
    <div class="mt-5" *transloco="let t">
      <div class="text-caption text-gw-muted mb-2 font-medium uppercase tracking-wide">{{ t('pro.title') }}</div>
      <div class="bg-white shadow-gw-sm rounded-2xl p-4">
        @if (auth.hasFeature('ai')) {
          <p class="text-small text-gw-text">{{ t('pro.enabled') }}</p>
        } @else {
          <p class="text-small text-gw-muted mb-3">{{ t('pro.lead') }}</p>
          <ul class="flex flex-col gap-3 mb-4">
            @for (f of features; track f) {
              <li>
                <div class="text-small font-medium text-gw-text">{{ t('pro.feature.' + f) }}</div>
                <div class="text-caption text-gw-muted">{{ t('pro.featureBody.' + f) }}</div>
              </li>
            }
          </ul>

          @if (entry(); as e) {
            <div class="flex items-center gap-3">
              <p class="flex-1 text-small font-medium text-gw-green-dark"><span aria-hidden="true">✓ </span>{{ t('pro.joined') }}</p>
              <button #leaveBtn type="button" class="btn-text shrink-0" [disabled]="busy()" (click)="leave()">{{ t('pro.leave') }}</button>
            </div>
            @if (e.wish) {
              <p class="text-caption text-gw-muted mt-1 break-words">{{ t('pro.yourWish') }} {{ e.wish }}</p>
            }
          } @else if (!formOpen()) {
            <button #notifyBtn type="button" class="btn-primary" (click)="openForm()">{{ t('pro.notifyMe') }}</button>
          } @else {
            <div class="flex flex-col gap-4">
              <label class="flex items-start gap-3 min-h-11 text-small text-gw-text cursor-pointer">
                <input #consentBox type="checkbox" gwCheckbox class="mt-0.5" [checked]="consent()" (change)="onConsent($event)" />
                <span>{{ t('pro.consent') }}</span>
              </label>

              <fieldset class="flex flex-col">
                <legend class="text-small font-medium text-gw-text mb-1">{{ t('pro.question') }}</legend>
                <label class="flex items-center gap-3 min-h-11 text-small text-gw-text cursor-pointer">
                  <input type="radio" name="pro-top-feature" class="w-5 h-5 shrink-0 accent-gw-green-dark cursor-pointer"
                         [checked]="topFeature() === null" (change)="topFeature.set(null)" />
                  <span>{{ t('pro.noPreference') }}</span>
                </label>
                @for (f of features; track f) {
                  <label class="flex items-center gap-3 min-h-11 text-small text-gw-text cursor-pointer">
                    <input type="radio" name="pro-top-feature" class="w-5 h-5 shrink-0 accent-gw-green-dark cursor-pointer"
                           [checked]="topFeature() === f" (change)="topFeature.set(f)" />
                    <span>{{ t('pro.feature.' + f) }}</span>
                  </label>
                }
              </fieldset>

              <app-field label="pro.wish" hint="pro.wishHint">
                <textarea gwInput rows="3" class="resize-none" [attr.maxlength]="wishMax"
                          [value]="wish()" (input)="onWish($event)" [placeholder]="t('pro.wishPlaceholder')"></textarea>
              </app-field>

              <button type="button" class="btn-primary" [disabled]="!consent() || busy()" (click)="join()">{{ t('pro.join') }}</button>
            </div>
          }
        }
      </div>
      <p role="status" aria-live="polite" class="sr-only">{{ statusKey() ? t(statusKey()) : '' }}</p>
    </div>
  `,
})
export class ProCardComponent {
  protected auth = inject(AuthService);
  private waitlist = inject(WaitlistService);
  private toast = inject(ToastService);
  private injector = inject(Injector);

  protected readonly features = PRO_FEATURES;
  readonly entry = signal<WaitlistEntry | null>(null);
  readonly formOpen = signal(false);
  readonly consent = signal(false);
  readonly topFeature = signal<ProFeature | null>(null);
  /** Free text: what the user would most like in Pro. */
  readonly wish = signal('');
  protected readonly wishMax = WISH_MAX_LENGTH;
  readonly busy = signal(false);
  /** Announced through the always-present live region. */
  readonly statusKey = signal('');

  private consentBox = viewChild<ElementRef<HTMLInputElement>>('consentBox');
  private leaveBtn = viewChild<ElementRef<HTMLButtonElement>>('leaveBtn');
  private notifyBtn = viewChild<ElementRef<HTMLButtonElement>>('notifyBtn');

  constructor() {
    // Look up the waitlist entry whenever the plan does not include Pro features.
    effect(() => {
      if (this.auth.hasFeature('ai')) return;
      untracked(() => this.waitlist.my().subscribe({
        next: e => this.entry.set(e),
        error: () => { /* the card still offers joining; a failed lookup is not worth a toast */ },
      }));
    });
  }

  openForm(): void {
    this.formOpen.set(true);
    this.focusAfterRender(this.consentBox);
  }

  private focusAfterRender(target: () => ElementRef<HTMLElement> | undefined): void {
    afterNextRender(() => target()?.nativeElement.focus(), { injector: this.injector });
  }

  onConsent(event: Event): void {
    this.consent.set((event.target as HTMLInputElement).checked);
  }

  onWish(event: Event): void {
    this.wish.set((event.target as HTMLTextAreaElement).value);
  }

  join(): void {
    if (!this.consent() || this.busy()) return;
    this.busy.set(true);
    this.waitlist.join(this.topFeature(), this.wish().trim() || null).subscribe({
      next: e => {
        this.entry.set(e);
        this.busy.set(false);
        this.statusKey.set('pro.joined');
        this.focusAfterRender(this.leaveBtn);
      },
      error: err => { this.busy.set(false); this.toast.error(errorKey(err, 'common.saveFailed')); },
    });
  }

  leave(): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.waitlist.leave().subscribe({
      next: () => {
        this.entry.set(null);
        this.formOpen.set(false);
        this.consent.set(false);
        this.topFeature.set(null);
        this.wish.set('');
        this.busy.set(false);
        this.toast.success('pro.left');
        this.statusKey.set('pro.left');
        this.focusAfterRender(this.notifyBtn);
      },
      error: err => { this.busy.set(false); this.toast.error(errorKey(err, 'common.saveFailed')); },
    });
  }
}
