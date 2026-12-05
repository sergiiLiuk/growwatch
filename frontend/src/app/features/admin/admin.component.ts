import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { LoadingComponent } from '../../shared/components/atoms/loading.component';
import dayjs from 'dayjs';
import { AdminService, AdminUser, Funnel } from '../../core/services/admin.service';
import { AuthService, SubscriptionTier } from '../../core/services/auth.service';
import { DialogComponent } from '../../shared/components/dialog/dialog.component';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { IconButtonComponent } from '../../shared/components/icon-button/icon-button.component';
import { FieldComponent } from '../../shared/components/field/field.component';
import { InputDirective } from '../../shared/components/field/input.directive';
import { FunnelCardComponent } from './funnel-card.component';
import { UsageCardComponent } from './usage-card.component';
import { FeedbackListComponent } from './feedback-list.component';

interface UserFormState {
  id?: string;
  email: string;
  password: string;
  role: 'user' | 'superuser' | 'demo';
  tier: SubscriptionTier;
}

@Component({
  selector: 'app-admin',
  imports: [LoadingComponent, FormsModule, TranslocoDirective, DialogComponent, PageHeaderComponent, IconButtonComponent, FieldComponent, InputDirective, FunnelCardComponent, UsageCardComponent, FeedbackListComponent],
  template: `
    <div class="gw-page-wide !pt-0" *transloco="let t">

      <div class="sticky top-0 z-30 -mx-4 px-4 pt-5 pb-3 mb-3 bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/70">
        <app-page-header [title]="t('admin.title')" [subtitle]="t('admin.subtitle')" backFallback="/">
          <button actions type="button" (click)="openAddModal()" class="btn-primary px-4">
            + {{ t('admin.addUser') }}
          </button>
        </app-page-header>
      </div>

      @if (errorMessage()) {
        <div class="p-3 mb-3 rounded-xl bg-gw-red-light text-small text-gw-red-dark">
          {{ errorMessage() }}
        </div>
      }

      @if (funnel(); as f) {
        <app-funnel-card [funnel]="f" />
      }

      <app-usage-card />

      <app-feedback-list />

      <div class="mb-4">
        <button type="button" class="btn-secondary" [disabled]="testEmailBusy()" (click)="sendTestEmail()">{{ t('admin.testEmail.button') }}</button>
        <p role="status" class="mt-2 text-small" [class.text-gw-text]="!testEmailFailed()" [class.text-gw-red-dark]="testEmailFailed()">{{ testEmailMessage() }}</p>
      </div>

      @if (loading()) {
        <app-loading label="admin.loadingUsers" />
      } @else if (users().length === 0) {
        <div class="bg-white shadow-gw-sm rounded-2xl p-6 text-center">
          <div class="text-body text-gw-muted">{{ t('admin.noUsersYet') }}</div>
        </div>
      } @else {

        <div class="text-caption text-gw-muted mb-2 font-medium uppercase tracking-wide">
          {{ users().length }} {{ users().length === 1 ? t('admin.user') : t('admin.users') }}
        </div>

        <div class="bg-white shadow-gw-sm rounded-2xl overflow-hidden">
          <!-- Header -->
          <div class="hidden sm:grid grid-cols-[1.5fr_0.6fr_0.5fr_0.9fr_0.7fr] gap-3 p-3 border-b border-gw-border text-small font-medium uppercase tracking-wide text-gw-muted">
            <div>{{ t('admin.emailHeader') }}</div>
            <div>{{ t('admin.roleHeader') }}</div>
            <div class="text-right">{{ t('admin.plantsHeader') }}</div>
            <div class="text-right">{{ t('admin.createdHeader') }}</div>
            <div class="text-right">{{ t('admin.lastActive') }}</div>
            <div class="text-right">{{ t('admin.actionsHeader') }}</div>
          </div>

          @for (u of users(); track u.id) {
            <div class="sm:grid sm:grid-cols-[1.5fr_0.6fr_0.5fr_0.9fr_0.9fr_0.7fr] gap-3 p-4 border-b border-gw-border last:border-b-0 flex flex-col sm:items-center">
              <div class="text-small font-medium text-gw-text break-all flex items-center gap-2">
                {{ u.email }}
                @if (u.role === 'superuser') {
                  <span class="text-caption font-medium bg-gw-green-light text-gw-green-dark px-2 py-0.5 rounded-full">{{ t('admin.superBadge') }}</span>
                }
                @if (u.role === 'demo') {
                  <span class="text-caption font-medium bg-gw-amber-light text-gw-amber-dark px-2 py-0.5 rounded-full">{{ t('admin.demoBadge') }}</span>
                }
              </div>
              <div class="text-small text-gw-muted sm:block hidden">{{ u.role }}</div>
              <div class="text-small text-gw-text sm:text-right">
                <span class="sm:hidden text-gw-muted">{{ t('admin.plantsHeader') }}: </span>{{ u.plantCount }}
              </div>
              <div class="text-small text-gw-muted sm:text-right">
                <span class="sm:hidden">{{ t('admin.joined') }} </span>{{ formatCreated(u.createdAt) }}
              </div>
              <div class="text-small text-gw-muted sm:text-right">
                <span class="sm:hidden">{{ t('admin.lastActive') }}: </span>{{ formatCreated(u.lastActiveAt) }}
              </div>
              <div class="flex items-center gap-1 sm:justify-end">
                <app-icon-button icon="pencil-square" label="admin.edit" (click)="openEditModal(u)" />
                @if (u.id !== currentUserId()) {
                  <app-icon-button icon="trash" variant="danger" label="admin.delete" (click)="confirmDelete(u)" />
                }
              </div>
            </div>
          }
        </div>

      }
    </div>

    <ng-container *transloco="let t">
      <!-- Add / Edit -->
      <app-dialog [open]="formOpen()" variant="sheet"
                  [title]="form().id ? t('admin.editUser') : t('admin.addUser')"
                  (closed)="closeForm()">
        <div class="flex flex-col gap-3">
          <app-field label="admin.emailHeader">
            <input gwInput type="email" autofocus [ngModel]="form().email" (ngModelChange)="updateForm({ email: $event })" />
          </app-field>

          @if (!form().id) {
            <app-field label="admin.password" hint="admin.passwordHint">
              <input gwInput type="password" [ngModel]="form().password" (ngModelChange)="updateForm({ password: $event })"
                     autocomplete="new-password" />
            </app-field>
          }

          <app-field label="admin.roleHeader" [hint]="form().role === 'demo' ? 'admin.demoAccountHint' : null">
            <select gwInput [ngModel]="form().role" (ngModelChange)="onRoleChange($event)">
              <option value="user">user</option>
              <option value="demo">demo</option>
              <option value="superuser">superuser</option>
            </select>
          </app-field>
        </div>

        @if (formError()) {
          <div class="mt-3 p-3 rounded-xl bg-gw-red-light text-small text-gw-red-dark">
            {{ formError() }}
          </div>
        }

        <div dialog-actions class="gw-actions">
          <button type="button" (click)="submitForm()" [disabled]="saving()" class="btn-primary">
            {{ saving() ? t('plants.saving') : t('common.save') }}
          </button>
          <button type="button" (click)="closeForm()" [disabled]="saving()" class="btn-secondary">{{ t('common.cancel') }}</button>
        </div>
      </app-dialog>

      <!-- Delete confirmation -->
      <app-dialog [open]="!!deletingUser()"
                  [title]="deletingUser() ? t('admin.deleteConfirmTitle', { email: deletingUser()!.email }) : ''"
                  [subtitle]="t('admin.deleteConfirmBody')"
                  (closed)="cancelDelete()">
        @if (formError()) {
          <div class="p-3 rounded-xl bg-gw-red-light text-small text-gw-red-dark">
            {{ formError() }}
          </div>
        }
        <div dialog-actions class="gw-actions">
          <button type="button" (click)="doDelete()" [disabled]="saving()" class="btn-danger">
            {{ saving() ? t('plants.removing') : t('admin.delete') }}
          </button>
          <button type="button" (click)="cancelDelete()" [disabled]="saving()" class="btn-secondary">{{ t('common.cancel') }}</button>
        </div>
      </app-dialog>
    </ng-container>
  `,
})
export class AdminComponent implements OnInit {
  private adminService = inject(AdminService);
  private auth = inject(AuthService);
  private transloco = inject(TranslocoService);

  users = signal<AdminUser[]>([]);
  loading = signal(true);
  errorMessage = signal<string | null>(null);

  formOpen = signal(false);
  form = signal<UserFormState>({ email: '', password: '', role: 'user', tier: 'free' });
  formError = signal<string | null>(null);
  saving = signal(false);

  deletingUser = signal<AdminUser | null>(null);

  funnel = signal<Funnel | null>(null);
  testEmailBusy = signal(false);
  testEmailMessage = signal('');
  testEmailFailed = signal(false);

  currentUserId = () => this.auth.user()?.userId ?? null;

  ngOnInit() {
    this.load();
    this.adminService.funnel().subscribe({
      next: f => this.funnel.set(f),
      error: () => { /* the users list still works without the funnel */ },
    });
  }

  sendTestEmail() {
    this.testEmailBusy.set(true);
    this.testEmailFailed.set(false);
    this.testEmailMessage.set('');
    this.adminService.sendTestEmail().subscribe({
      next: result => {
        this.testEmailBusy.set(false);
        this.testEmailMessage.set(this.transloco.translate(
          result === 'stub' ? 'admin.testEmail.stub' : 'admin.testEmail.sent',
          { email: this.auth.user()?.email ?? '' },
        ));
      },
      error: err => {
        this.testEmailBusy.set(false);
        this.testEmailFailed.set(true);
        const message = String(err?.message ?? '').replace(/^Sending failed:\s*/, '');
        this.testEmailMessage.set(this.transloco.translate('admin.testEmail.failed', { message }));
      },
    });
  }

  formatCreated(iso: string | null): string {
    if (!iso) return '—';
    const d = dayjs(iso);
    return d.isValid() ? d.format('D MMM YYYY') : '—';
  }

  // ── Add / Edit ─────────────────────────────────────────────────────────────

  openAddModal() {
    this.form.set({ email: '', password: '', role: 'user', tier: 'free' });
    this.formError.set(null);
    this.formOpen.set(true);
  }

  openEditModal(u: AdminUser) {
    this.form.set({ id: u.id, email: u.email, password: '', role: u.role as 'user' | 'superuser' | 'demo', tier: u.subscriptionTier });
    this.formError.set(null);
    this.formOpen.set(true);
  }

  updateForm(patch: Partial<UserFormState>) {
    this.form.update(s => ({ ...s, ...patch }));
  }

  onRoleChange(role: 'user' | 'superuser' | 'demo') {
    // Role decides tier for the locked roles: superuser → pro, demo → free.
    const tier = role === 'superuser' ? 'pro' : role === 'demo' ? 'free' : this.form().tier;
    this.form.update(s => ({ ...s, role, tier }));
  }

  closeForm() {
    if (this.saving()) return;
    this.formOpen.set(false);
    this.formError.set(null);
  }

  submitForm() {
    const f = this.form();
    if (!f.email.trim()) { this.formError.set('Email required'); return; }
    if (!f.id && (!f.password || f.password.length < 8)) {
      this.formError.set('Password must be at least 8 characters'); return;
    }
    this.saving.set(true);
    this.formError.set(null);

    const obs = f.id
      ? this.adminService.updateUser(f.id, { email: f.email.trim(), role: f.role })
      : this.adminService.createUser(f.email.trim(), f.password, f.role, f.tier);

    obs.subscribe({
      next: saved => {
        this.saving.set(false);
        this.users.update(list => {
          if (f.id) return list.map(u => u.id === f.id ? saved : u);
          return [...list, saved];
        });
        this.closeForm();
      },
      error: err => {
        this.saving.set(false);
        this.formError.set(err?.message ?? 'Failed to save user');
      },
    });
  }

  // ── Delete ─────────────────────────────────────────────────────────────────

  confirmDelete(u: AdminUser) {
    this.formError.set(null);
    this.deletingUser.set(u);
  }

  cancelDelete() {
    if (this.saving()) return;
    this.deletingUser.set(null);
    this.formError.set(null);
  }

  doDelete() {
    const u = this.deletingUser();
    if (!u) return;
    this.saving.set(true);
    this.formError.set(null);
    this.adminService.deleteUser(u.id).subscribe({
      next: () => {
        this.saving.set(false);
        this.users.update(list => list.filter(x => x.id !== u.id));
        this.deletingUser.set(null);
      },
      error: err => {
        this.saving.set(false);
        this.formError.set(err?.message ?? 'Failed to delete user');
      },
    });
  }

  private load() {
    this.loading.set(true);
    this.adminService.allUsers().subscribe({
      next: list => {
        this.users.set(list);
        this.loading.set(false);
      },
      error: err => {
        this.errorMessage.set(err?.message ?? 'Failed to load users');
        this.loading.set(false);
      },
    });
  }
}
