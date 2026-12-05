import { Component, effect, inject, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslocoDirective } from '@jsverse/transloco';
import { FeedbackService, FeedbackType } from '../../../core/services/feedback.service';
import { ToastService } from '../../../core/services/toast.service';
import { errorKey } from '../../../core/utils/error-key';
import { DialogComponent } from '../dialog/dialog.component';
import { FieldComponent } from '../field/field.component';
import { InputDirective, CheckboxDirective } from '../field/input.directive';

const MIN = 5;
const MAX = 2000;
const COUNTER_FROM = 1800;

/** The feedback form. The shell hosts one; FeedbackService.open() shows it from anywhere. */
@Component({
  selector: 'app-feedback-dialog',
  imports: [FormsModule, TranslocoDirective, DialogComponent, FieldComponent, InputDirective, CheckboxDirective],
  template: `
    <ng-container *transloco="let t">
      <app-dialog [open]="feedback.isOpen()" [title]="t('feedback.title')" (closed)="cancel()">
        <form id="feedback-form" (ngSubmit)="submit()">
          <fieldset class="mb-4">
            <legend class="text-small font-medium text-gw-text mb-2">{{ t('feedback.typeLegend') }}</legend>
            <div class="flex flex-wrap gap-2">
              @for (option of types; track option) {
                <label class="inline-flex items-center gap-2 min-h-11 px-3 rounded-xl border border-gw-border cursor-pointer has-[:checked]:border-gw-green has-[:checked]:bg-gw-green-light">
                  <input type="radio" class="accent-gw-green-dark" name="feedbackType" [value]="option" [attr.value]="option" [(ngModel)]="type" />
                  <span class="text-body text-gw-text">{{ t('feedback.type.' + option) }}</span>
                </label>
              }
            </div>
          </fieldset>

          <app-field label="feedback.message" hint="feedback.messageHint">
            <textarea id="feedback-message" gwInput name="message" rows="5" [attr.maxlength]="max" autofocus
                      [(ngModel)]="message"></textarea>
          </app-field>
          @if (message.length >= counterFrom) {
            <p class="text-caption text-gw-muted text-right mt-1 tabular-nums" aria-live="polite">{{ t('feedback.counter', { n: message.length }) }}</p>
          }

          <label class="flex items-center gap-3 min-h-11 mt-3">
            <input type="checkbox" gwCheckbox name="includeDetails" [(ngModel)]="includeDetails" />
            <span class="text-body text-gw-text">{{ t('feedback.includeDetails') }}</span>
          </label>
          @if (includeDetails) {
            <!-- A plain button, not <details>: the list must also show in the installed app on phones -->
            <button type="button" class="btn-text px-0 min-h-11 justify-start" data-testid="feedback-details-toggle"
                    [attr.aria-expanded]="detailsOpen()" aria-controls="feedback-details" (click)="toggleDetails($event)">
              <span aria-hidden="true">{{ detailsOpen() ? '▾' : '▸' }}</span> {{ t('feedback.whatsIncluded') }}
            </button>
            @if (detailsOpen()) {
              <dl id="feedback-details" data-testid="feedback-details" class="text-small text-gw-muted flex flex-col gap-2 pb-2">
                @for (row of detailRows(); track row.key) {
                  <div>
                    <dt class="font-medium text-gw-text">{{ t('feedback.detail.' + row.key) }}</dt>
                    <dd class="break-all">{{ row.value }}</dd>
                  </div>
                }
              </dl>
            }
          }

          @if (error()) {
            <p class="text-small text-gw-red-dark mt-3" role="alert">{{ t(error()!) }}</p>
          }
        </form>
        <div dialog-actions class="gw-actions">
          <button type="submit" form="feedback-form" data-testid="feedback-send" [disabled]="!canSend()" class="btn-primary">
            {{ sending() ? t('feedback.sending') : t('feedback.send') }}
          </button>
          <button type="button" (click)="cancel()" [disabled]="sending()" class="btn-secondary">{{ t('common.cancel') }}</button>
        </div>
      </app-dialog>
    </ng-container>
  `,
})
export class FeedbackDialogComponent {
  readonly feedback = inject(FeedbackService);
  private toast = inject(ToastService);

  readonly types: FeedbackType[] = ['problem', 'idea', 'other'];
  readonly max = MAX;
  readonly counterFrom = COUNTER_FROM;

  type: FeedbackType = 'problem';
  message = '';
  includeDetails = true;
  sending = signal(false);
  error = signal<string | null>(null);
  detailsOpen = signal(false);

  constructor() {
    // Each opening starts a fresh form (a failed send keeps the text until the dialog is closed).
    effect(() => {
      if (!this.feedback.isOpen()) return;
      untracked(() => {
        this.type = 'problem';
        this.message = '';
        this.includeDetails = true;
        this.error.set(null);
        this.detailsOpen.set(false);
      });
    });
  }

  canSend(): boolean {
    const n = this.message.trim().length;
    return !this.sending() && n >= MIN && n <= MAX;
  }

  detailRows(): { key: string; value: string }[] {
    return Object.entries(this.feedback.technicalDetails()).map(([key, value]) => ({ key, value: String(value) }));
  }

  toggleDetails(e: Event) {
    const button = e.currentTarget as HTMLElement;
    this.detailsOpen.update(v => !v);
    if (!this.detailsOpen()) return;
    // Close the on-screen keyboard (the message field has focus), then bring the list into view.
    (document.activeElement as HTMLElement | null)?.blur();
    setTimeout(() => button.nextElementSibling?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' }), 50);
  }

  async submit() {
    if (!this.canSend()) return;
    this.sending.set(true);
    this.error.set(null);
    try {
      await this.feedback.send(this.type, this.message, this.includeDetails);
      this.sending.set(false);
      this.feedback.close();
      this.toast.success('feedback.thanks');
    } catch (err) {
      console.error('Failed to send feedback:', err);
      this.sending.set(false);
      this.error.set(errorKey(err, 'feedback.failed'));
    }
  }

  cancel() {
    if (this.sending()) return;
    this.feedback.close();
  }
}
