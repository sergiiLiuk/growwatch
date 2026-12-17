import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { LoadingComponent } from '../../shared/components/atoms/loading.component';
import dayjs from 'dayjs';
import { AdminService, AdminUser, Funnel } from '../../core/services/admin.service';
import { AuthService } from '../../core/services/auth.service';
import { DialogComponent } from '../../shared/components/dialog/dialog.component';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { IconButtonComponent } from '../../shared/components/icon-button/icon-button.component';
import { FieldComponent } from '../../shared/components/field/field.component';
import { InputDirective } from '../../shared/components/field/input.directive';
import { FunnelCardComponent } from './funnel-card.component';
import { UsageCardComponent } from './usage-card.component';
import { RemindersCardComponent } from './reminders-card.component';
import { ProblemsCardComponent } from './problems-card.component';
import { FeedbackListComponent } from './feedback-list.component';
import { ActivityCardComponent } from './activity-card.component';
import { LANGUAGES } from '../../core/utils/device-locale';

interface UserFormState {
  id: string;
  email: string;
  role: 'user' | 'superuser';
}

@Component({
  selector: 'app-admin',
  imports: [LoadingComponent, FormsModule, TranslocoDirective, DialogComponent, PageHeaderComponent, IconButtonComponent, FieldComponent, InputDirective, FunnelCardComponent, RemindersCardComponent, UsageCardComponent, ProblemsCardComponent, FeedbackListComponent, ActivityCardComponent],
  template: `
    <div class="gw-page-wide !pt-0" *transloco="let t">

      <div class="sticky top-0 z-30 -mx-4 px-4 pt-5 pb-3 mb-3 bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/70">
        <app-page-header [title]="t('admin.title')" [subtitle]="t('admin.subtitle')" backFallback="/">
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

      <app-activity-card />

      <app-reminders-card />

      <app-usage-card />

      <app-problems-card />

      <app-feedback-list />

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
          <div class="hidden sm:grid grid-cols-[minmax(0,1.6fr)_0.7fr_0.5fr_0.9fr_0.9fr_0.7fr] gap-3 p-3 border-b border-gw-border text-small font-medium uppercase tracking-wide text-gw-muted">
            <div>{{ t('admin.emailHeader') }}</div>
            <div>{{ t('admin.roleHeader') }}</div>
            <div class="text-right">{{ t('admin.plantsHeader') }}</div>
            <div class="text-right">{{ t('admin.createdHeader') }}</div>
            <div class="text-right">{{ t('admin.lastActive') }}</div>
            <div class="text-right">{{ t('admin.actionsHeader') }}</div>
          </div>

          @for (u of users(); track u.id) {
            <!-- Phone: email and actions on top, details below. From 40rem: one table row. -->
            <div data-testid="admin-user-row"
                 class="grid grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[minmax(0,1.6fr)_0.7fr_0.5fr_0.9fr_0.9fr_0.7fr] gap-x-3 gap-y-1 items-center p-4 border-b border-gw-border last:border-b-0">
              <div class="min-w-0">
                <div class="text-body sm:text-small font-medium text-gw-text break-all" data-testid="admin-user-email">{{ u.email }}</div>
                <div class="flex flex-wrap items-center gap-x-2 text-caption text-gw-muted" data-testid="admin-user-meta">
                  @if (u.emailVerified) {
                    <span class="text-gw-green-dark"><span aria-hidden="true">✓</span> {{ t('admin.verified') }}</span>
                  } @else {
                    <span class="text-gw-amber-dark">{{ t('admin.notVerified') }}</span>
                  }
                  <span>· {{ languageName(u.locale) ?? t('admin.noLanguage') }}</span>
                </div>
              </div>
              <div class="flex items-center gap-1 justify-end sm:order-last">
                <app-icon-button icon="pencil-square" label="admin.edit" (click)="openEditModal(u)" />
                @if (u.id !== currentUserId()) {
                  <app-icon-button icon="trash" variant="danger" label="admin.delete" (click)="confirmDelete(u)" />
                }
              </div>

              <!-- Phone only -->
              <div class="col-span-2 sm:hidden flex flex-col gap-1.5">
                <div class="flex flex-wrap items-center gap-2 text-small text-gw-muted">
                  <span class="text-caption font-medium px-2 py-0.5 rounded-full"
                        [class.bg-gw-green-light]="u.role === 'superuser'" [class.text-gw-green-dark]="u.role === 'superuser'"
                        [class.bg-gw-surface-muted]="u.role !== 'superuser'">{{ u.role }}</span>
                  <span>{{ t('admin.plantsHeader') }}: <span class="text-gw-text">{{ u.plantCount }}</span></span>
                </div>
                <div class="flex flex-wrap gap-x-4 text-small text-gw-muted">
                  <span>{{ t('admin.joined') }} {{ formatCreated(u.createdAt) }}</span>
                  <span>{{ t('admin.lastActive') }}: {{ formatLastActive(u.lastActiveAt) }}</span>
                </div>
              </div>

              <!-- Table cells -->
              <div class="hidden sm:block text-small text-gw-muted">{{ u.role }}</div>
              <div class="hidden sm:block text-small text-gw-text text-right">{{ u.plantCount }}</div>
              <div class="hidden sm:block text-small text-gw-muted text-right">{{ formatCreated(u.createdAt) }}</div>
              <div class="hidden sm:block text-small text-gw-muted text-right">{{ formatLastActive(u.lastActiveAt) }}</div>
            </div>
          }
        </div>

      }
    </div>

    <ng-container *transloco="let t">
      <!-- Edit -->
      <app-dialog [open]="formOpen()" variant="sheet"
                  [title]="t('admin.editUser')"
                  (closed)="closeForm()">
        <div class="flex flex-col gap-3">
          <app-field label="admin.emailHeader">
            <input gwInput type="email" autofocus [ngModel]="form().email" (ngModelChange)="updateForm({ email: $event })" />
          </app-field>

          <app-field label="admin.roleHeader">
            <select gwInput [ngModel]="form().role" (ngModelChange)="onRoleChange($event)">
              <option value="user">user</option>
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
  form = signal<UserFormState>({ id: '', email: '', role: 'user' });
  formError = signal<string | null>(null);
  saving = signal(false);

  deletingUser = signal<AdminUser | null>(null);

  funnel = signal<Funnel | null>(null);

  currentUserId = () => this.auth.user()?.userId ?? null;

  ngOnInit() {
    this.load();
    this.adminService.funnel().subscribe({
      next: f => this.funnel.set(f),
      error: () => { /* the users list still works without the funnel */ },
    });
  }

  /** The language's own name (Dansk, Svenska…), or null when none is saved. */
  languageName(code: string | null): string | null {
    return LANGUAGES.find(l => l.code === code)?.label ?? null;
  }

  formatCreated(iso: string | null): string {
    if (!iso) return '—';
    const d = dayjs(iso);
    return d.isValid() ? d.format('D MMM YYYY') : '—';
  }

  /** "today 14:32", "yesterday 09:10", else the date. Kept to within 5 minutes by the server. */
  formatLastActive(iso: string | null): string {
    const d = iso ? dayjs(iso) : null;
    if (!d?.isValid()) return '—';
    const time = d.format('HH:mm');
    if (d.isSame(dayjs(), 'day')) return this.transloco.translate('admin.todayAt', { time });
    if (d.isSame(dayjs().subtract(1, 'day'), 'day')) return this.transloco.translate('admin.yesterdayAt', { time });
    return d.format('D MMM YYYY');
  }

  // ── Edit ───────────────────────────────────────────────────────────────────

  openEditModal(u: AdminUser) {
    this.form.set({ id: u.id, email: u.email, role: u.role as 'user' | 'superuser' });
    this.formError.set(null);
    this.formOpen.set(true);
  }

  updateForm(patch: Partial<UserFormState>) {
    this.form.update(s => ({ ...s, ...patch }));
  }

  onRoleChange(role: 'user' | 'superuser') {
    this.form.update(s => ({ ...s, role }));
  }

  closeForm() {
    if (this.saving()) return;
    this.formOpen.set(false);
    this.formError.set(null);
  }

  submitForm() {
    const f = this.form();
    if (!f.email.trim()) { this.formError.set('Email required'); return; }
    this.saving.set(true);
    this.formError.set(null);

    this.adminService.updateUser(f.id, { email: f.email.trim(), role: f.role }).subscribe({
      next: saved => {
        this.saving.set(false);
        // The mutation returns only the account fields; keep the counts and language from the list.
        this.users.update(list => list.map(u => u.id === f.id
          ? { ...u, email: saved.email, role: saved.role, subscriptionTier: saved.subscriptionTier, emailVerified: saved.emailVerified }
          : u));
        this.closeForm();
      },
      error: err => {
        this.saving.set(false);
        const message = String(err?.message ?? 'Failed to save user');
        // Server error codes such as auth.invalidEmail are translation keys.
        this.formError.set(message.startsWith('auth.') ? this.transloco.translate(message) : message);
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
