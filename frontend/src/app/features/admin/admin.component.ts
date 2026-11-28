import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslocoDirective } from '@jsverse/transloco';
import { LoadingComponent } from '../../shared/components/atoms/loading.component';
import dayjs from 'dayjs';
import { AdminService, AdminUser } from '../../core/services/admin.service';
import { AuthService, SubscriptionTier } from '../../core/services/auth.service';
import { DialogComponent } from '../../shared/components/dialog/dialog.component';
import { IconComponent } from '../../shared/components/atoms/icon.component';
import { BackLinkComponent } from '../../shared/components/back-link/back-link.component';

interface UserFormState {
  id?: string;
  email: string;
  password: string;
  role: 'user' | 'superuser' | 'demo';
  tier: SubscriptionTier;
}

@Component({
  selector: 'app-admin',
  imports: [LoadingComponent, FormsModule, TranslocoDirective, IconComponent, DialogComponent, BackLinkComponent],
  template: `
    <div class="max-w-4xl mx-auto px-4 pb-6" *transloco="let t">

      <div class="sticky top-0 z-30 -mx-4 px-4 pt-5 pb-3 mb-3 flex items-start justify-between gap-3 bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/70">
        <div>
          <app-back-link fallback="/" />
          <h1 class="text-[18px] font-medium text-gray-800">{{ t('admin.title') }}</h1>
          <p class="text-[11px] text-gw-muted mt-0.5">{{ t('admin.subtitle') }}</p>
        </div>
        <button (click)="openAddModal()"
                class="text-[13px] font-medium bg-gw-green text-white px-4 py-2 rounded-lg hover:bg-gw-green-dark transition-colors shrink-0">
          + {{ t('admin.addUser') }}
        </button>
      </div>

      @if (errorMessage()) {
        <div class="p-3 mb-3 rounded-xl bg-red-50 border border-red-200 text-[12px] text-red-700">
          {{ errorMessage() }}
        </div>
      }

      @if (loading()) {
        <app-loading label="admin.loadingUsers" />
      } @else if (users().length === 0) {
        <div class="bg-white shadow-gw-sm rounded-xl p-6 text-center">
          <div class="text-[14px] text-gray-600">{{ t('admin.noUsersYet') }}</div>
        </div>
      } @else {

        <div class="text-[11px] text-gw-muted mb-2 font-medium uppercase tracking-wide">
          {{ users().length }} {{ users().length === 1 ? t('admin.user') : t('admin.users') }}
        </div>

        <div class="bg-white shadow-gw-sm rounded-xl overflow-hidden">
          <!-- Header -->
          <div class="hidden sm:grid grid-cols-[1.5fr_0.6fr_0.5fr_0.9fr_0.7fr] gap-3 p-3 border-b border-gray-100 text-[11px] font-medium uppercase tracking-wide text-gw-muted">
            <div>{{ t('admin.emailHeader') }}</div>
            <div>{{ t('admin.roleHeader') }}</div>
            <div class="text-right">{{ t('admin.plantsHeader') }}</div>
            <div class="text-right">{{ t('admin.createdHeader') }}</div>
            <div class="text-right">{{ t('admin.actionsHeader') }}</div>
          </div>

          @for (u of users(); track u.id) {
            <div class="sm:grid sm:grid-cols-[1.5fr_0.6fr_0.5fr_0.9fr_0.7fr] gap-3 p-4 border-b border-gray-100 last:border-b-0 flex flex-col sm:items-center">
              <div class="text-[13px] font-medium text-gray-800 break-all flex items-center gap-2">
                {{ u.email }}
                @if (u.role === 'superuser') {
                  <span class="text-[10px] font-medium bg-gw-green-light text-gw-green-dark px-2 py-0.5 rounded-full">{{ t('admin.superBadge') }}</span>
                }
                @if (u.role === 'demo') {
                  <span class="text-[10px] font-medium bg-amber-50 text-amber-700 px-2 py-0.5 rounded-full">{{ t('admin.demoBadge') }}</span>
                }
              </div>
              <div class="text-[12px] text-gray-500 sm:block hidden">{{ u.role }}</div>
              <div class="text-[12px] text-gray-700 sm:text-right">
                <span class="sm:hidden text-gw-muted">{{ t('admin.plantsHeader') }}: </span>{{ u.plantCount }}
              </div>
              <div class="text-[11px] text-gw-muted sm:text-right">
                <span class="sm:hidden">{{ t('admin.joined') }} </span>{{ formatCreated(u.createdAt) }}
              </div>
              <div class="flex items-center gap-1 sm:justify-end">
                <button (click)="openEditModal(u)"
                        [title]="t('admin.edit')"
                        class="w-7 h-7 flex items-center justify-center text-gw-muted hover:text-gw-green-dark rounded hover:bg-gray-50 transition-colors">
                  <app-icon name="pencil-square" class="w-3.5 h-3.5" />
                </button>
                @if (u.id !== currentUserId()) {
                  <button (click)="confirmDelete(u)"
                          [title]="t('admin.delete')"
                          class="w-7 h-7 flex items-center justify-center text-gw-muted hover:text-gw-red rounded hover:bg-red-50 transition-colors">
                    <app-icon name="trash" class="w-3.5 h-3.5" />
                  </button>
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
          <label class="block">
            <span class="text-[11px] text-gw-muted">{{ t('admin.emailHeader') }}</span>
            <input type="email" autofocus [ngModel]="form().email" (ngModelChange)="updateForm({ email: $event })"
                   class="w-full mt-1 text-[14px] text-gray-800 shadow-gw-sm rounded-lg px-3 py-2 outline-none focus:border-gw-green transition-colors" />
          </label>

          @if (!form().id) {
            <label class="block">
              <span class="text-[11px] text-gw-muted">{{ t('admin.password') }}</span>
              <input type="password" [ngModel]="form().password" (ngModelChange)="updateForm({ password: $event })"
                     autocomplete="new-password"
                     class="w-full mt-1 text-[14px] text-gray-800 shadow-gw-sm rounded-lg px-3 py-2 outline-none focus:border-gw-green transition-colors" />
              <span class="text-[10px] text-gw-muted mt-0.5 block">{{ t('admin.passwordHint') }}</span>
            </label>
          }

          <label class="block">
            <span class="text-[11px] text-gw-muted">{{ t('admin.roleHeader') }}</span>
            <select [ngModel]="form().role" (ngModelChange)="onRoleChange($event)"
                    class="w-full mt-1 text-[14px] text-gray-800 shadow-gw-sm rounded-lg px-3 py-2 outline-none focus:border-gw-green transition-colors">
              <option value="user">user</option>
              <option value="demo">demo</option>
              <option value="superuser">superuser</option>
            </select>
            @if (form().role === 'demo') {
              <span class="text-[10px] text-gw-muted mt-0.5 block">{{ t('admin.demoAccountHint') }}</span>
            }
          </label>
        </div>

        @if (formError()) {
          <div class="mt-3 p-2 rounded-md bg-red-50 border border-red-200 text-[11px] text-red-700">
            {{ formError() }}
          </div>
        }

        <div dialog-actions class="flex gap-3">
          <button type="button" (click)="closeForm()" [disabled]="saving()" class="btn-secondary flex-1">{{ t('common.cancel') }}</button>
          <button type="button" (click)="submitForm()" [disabled]="saving()" class="btn-primary flex-1">
            {{ saving() ? t('plants.saving') : t('common.save') }}
          </button>
        </div>
      </app-dialog>

      <!-- Delete confirmation -->
      <app-dialog [open]="!!deletingUser()"
                  [title]="deletingUser() ? t('admin.deleteConfirmTitle', { email: deletingUser()!.email }) : ''"
                  [subtitle]="t('admin.deleteConfirmBody')"
                  (closed)="cancelDelete()">
        @if (formError()) {
          <div class="p-2 rounded-md bg-red-50 border border-red-200 text-[11px] text-red-700">
            {{ formError() }}
          </div>
        }
        <div dialog-actions class="flex gap-3">
          <button type="button" (click)="cancelDelete()" [disabled]="saving()" class="btn-secondary flex-1">{{ t('common.cancel') }}</button>
          <button type="button" (click)="doDelete()" [disabled]="saving()" class="btn-danger flex-1">
            {{ saving() ? t('plants.removing') : t('admin.delete') }}
          </button>
        </div>
      </app-dialog>
    </ng-container>
  `,
})
export class AdminComponent implements OnInit {
  private adminService = inject(AdminService);
  private auth = inject(AuthService);

  users = signal<AdminUser[]>([]);
  loading = signal(true);
  errorMessage = signal<string | null>(null);

  formOpen = signal(false);
  form = signal<UserFormState>({ email: '', password: '', role: 'user', tier: 'free' });
  formError = signal<string | null>(null);
  saving = signal(false);

  deletingUser = signal<AdminUser | null>(null);

  currentUserId = () => this.auth.user()?.userId ?? null;

  ngOnInit() {
    this.load();
  }

  formatCreated(iso: string): string {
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
