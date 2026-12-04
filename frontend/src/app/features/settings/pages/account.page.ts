import { Component, ElementRef, effect, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { AuthService } from '../../../core/services/auth.service';
import { errorKey } from '../../../core/utils/error-key';
import { DialogComponent } from '../../../shared/components/dialog/dialog.component';
import { FieldComponent } from '../../../shared/components/field/field.component';
import { InputDirective } from '../../../shared/components/field/input.directive';
import { LoadErrorComponent } from '../../../shared/components/atoms/load-error.component';
import { LoadingComponent } from '../../../shared/components/atoms/loading.component';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';

/** Settings › Account & privacy: the signed-in email, data export and account deletion. */
@Component({
  selector: 'app-settings-account',
  imports: [FormsModule, TranslocoDirective, DialogComponent, FieldComponent, InputDirective, LoadErrorComponent, LoadingComponent, PageHeaderComponent],
  template: `
    <div class="gw-page" *transloco="let t">
      <app-page-header [title]="t('settings.accountPrivacy')" backFallback="/settings" />

      <!-- The account's email (the name for the greeting is on the Settings list) -->
      <div class="mb-5 bg-white shadow-gw-sm rounded-2xl p-4">
        <p class="text-small text-gw-muted break-all">{{ t('settings.signedInAs', { email: userEmail() }) }}</p>
      </div>

      <!-- Data export (GDPR Art. 20). Hidden for demo accounts. -->
      @if (!auth.isDemo()) {
        <div class="mb-5">
          <div class="text-caption text-gw-muted mb-2 font-medium uppercase tracking-wide">{{ t('settings.privacy') }}</div>
          <div class="bg-white shadow-gw-sm rounded-2xl p-4">
            <div class="text-small font-medium text-gw-text">{{ t('settings.exportData') }}</div>
            <p class="text-small text-gw-muted mt-0.5">{{ t('settings.exportDataDescription') }}</p>
            @if (exportError()) {
              <p class="text-small text-gw-red-dark mt-1.5" role="alert">{{ t(exportError()!) }}</p>
            }
            <button type="button" (click)="downloadExport()" [disabled]="exporting()" class="btn-secondary w-full mt-3">
              {{ exporting() ? t('settings.exporting') : t('settings.download') }}
            </button>
          </div>
        </div>

        <!-- Danger zone: permanent account deletion -->
        <div class="mb-5">
          <div class="text-caption text-gw-red-dark mb-2 font-medium uppercase tracking-wide">{{ t('settings.dangerZone') }}</div>
          <div class="bg-gw-red-light rounded-2xl p-4">
            <div class="text-small font-medium text-gw-red-dark">{{ t('settings.deleteAccount') }}</div>
            <p class="text-small text-gw-red-dark mt-0.5">{{ t('settings.deleteAccountDescription') }}</p>
            <button type="button" (click)="openDeleteAccount()" class="btn-danger w-full mt-3">
              {{ t('settings.deleteAccount') }}
            </button>
          </div>
        </div>
      }

      <app-dialog [open]="deleteAccountOpen()" [title]="t('settings.deleteAccountTitle')" (closed)="cancelDeleteAccount()">
        @if (accountTypeError()) {
          <app-load-error (retry)="loadAccountType()" />
        } @else if (hasPassword() === null) {
          <app-loading />
        } @else if (hasPassword() === true) {
          <p class="text-body text-gw-muted mb-4">{{ t('settings.deleteAccountBody') }}</p>
          <app-field label="settings.confirmPassword">
            <input id="delete-confirm" gwInput #deleteInput autofocus type="password"
                   [(ngModel)]="deleteConfirm"
                   autocomplete="current-password" />
          </app-field>
        } @else {
          <p class="text-body text-gw-muted mb-4">{{ t('settings.deleteAccountBodyNoPassword') }}</p>
          <app-field label="settings.confirmEmail">
            <input id="delete-confirm" gwInput #deleteInput autofocus type="email" inputmode="email"
                   [(ngModel)]="deleteConfirm"
                   [placeholder]="auth.user()?.email ?? ''"
                   autocomplete="off" autocapitalize="off" />
          </app-field>
        }
        @if (deleteError()) {
          <p class="text-small text-gw-red-dark mt-2" role="alert">{{ deleteError() }}</p>
        }
        <div dialog-actions class="gw-actions">
          <button type="button" (click)="confirmDeleteAccount()"
                  [disabled]="deleting() || !deleteConfirm || hasPassword() === null || accountTypeError()"
                  class="btn-danger">
            {{ deleting() ? t('settings.deletingAccount') : t('settings.confirmDeleteAccount') }}
          </button>
          <button type="button" (click)="cancelDeleteAccount()" [disabled]="deleting()" class="btn-secondary">
            {{ t('settings.cancel') }}
          </button>
        </div>
      </app-dialog>
    </div>
  `,
})
export class SettingsAccountPage {
  readonly auth = inject(AuthService);
  private transloco = inject(TranslocoService);
  private readonly deleteInput = viewChild<ElementRef<HTMLInputElement>>('deleteInput');

  constructor() {
    // The field renders after the account type loads, which can be after showModal(); focus it when it appears.
    effect(() => {
      const el = this.deleteInput()?.nativeElement;
      if (el && el.closest('dialog[open]')) el.focus();
    });
  }

  userEmail = () => this.auth.user()?.email ?? '';

  // Data export
  exporting = signal(false);
  exportError = signal<string | null>(null);

  async downloadExport() {
    if (this.exporting()) return;
    this.exportError.set(null);
    this.exporting.set(true);
    try {
      await this.auth.exportMyData();
    } catch (err: any) {
      this.exportError.set(errorKey(err, 'settings.exportFailed'));
    } finally {
      this.exporting.set(false);
    }
  }

  // Account deletion
  deleteAccountOpen = signal(false);
  /** The typed confirmation: the password, or the email address for accounts without a password. */
  deleteConfirm = '';
  /** null while the account type is still being checked. */
  hasPassword = signal<boolean | null>(null);
  accountTypeError = signal(false);
  deleting = signal(false);
  deleteError = signal('');

  async openDeleteAccount() {
    this.hasPassword.set(null);
    this.accountTypeError.set(false);
    this.deleteConfirm = '';
    this.deleteError.set('');
    this.deleteAccountOpen.set(true);
    await this.loadAccountType();
  }

  async loadAccountType() {
    this.hasPassword.set(null);
    this.accountTypeError.set(false);
    try {
      this.hasPassword.set(await this.auth.accountHasPassword());
    } catch (err) {
      console.error('Failed to check account type:', err);
      this.accountTypeError.set(true);
    }
  }

  cancelDeleteAccount() {
    if (this.deleting()) return;
    this.deleteAccountOpen.set(false);
    this.deleteConfirm = ''; // the dialog stays in the DOM; drop the typed password
  }

  async confirmDeleteAccount() {
    if (this.deleting() || !this.deleteConfirm || this.hasPassword() === null) return;
    this.deleting.set(true);
    this.deleteError.set('');
    try {
      await this.auth.deleteAccount(
        this.hasPassword() === true ? { password: this.deleteConfirm } : { confirmEmail: this.deleteConfirm },
      );
      // auth.deleteAccount calls logout() which navigates to /login.
    } catch (err: any) {
      const key = errorKey(err, 'settings.deleteAccountFailed');
      this.deleteError.set(String(this.transloco.translate(key)));
      this.deleting.set(false);
    }
  }
}
