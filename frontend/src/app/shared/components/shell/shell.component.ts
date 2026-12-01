import { Component, OnInit, computed, inject } from '@angular/core';
import { Router, RouterOutlet, RouterLink, RouterLinkActive } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { AuthService } from '../../../core/services/auth.service';
import { PushService } from '../../../core/services/push.service';
import { IconComponent } from '../atoms/icon.component';
import { ToastComponent } from '../atoms/toast.component';

interface NavItem {
  path: string;
  labelKey: string;
  icon: 'home' | 'plants' | 'calendar' | 'archive' | 'admin' | 'settings';
}

const MAIN_ITEMS: NavItem[] = [
  { path: '/',         labelKey: 'nav.home',     icon: 'home' },
  { path: '/plants',   labelKey: 'nav.plants',   icon: 'plants' },
  { path: '/calendar', labelKey: 'nav.calendar', icon: 'calendar' },
  { path: '/history',  labelKey: 'nav.history',  icon: 'archive' },
];
const ADMIN_ITEM: NavItem = { path: '/admin', labelKey: 'nav.admin', icon: 'admin' };
const SETTINGS_ITEM: NavItem = { path: '/settings', labelKey: 'nav.settings', icon: 'settings' };

@Component({
  selector: 'app-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, IconComponent, ToastComponent, TranslocoDirective],
  template: `
    <div class="flex h-dvh bg-gw-parchment overflow-hidden" *transloco="let t">

      <!-- Desktop sidebar — icon-only rail; each link is named for screen readers -->
      <aside class="hidden lg:flex flex-col w-16 bg-gw-parchment border-r border-gw-border shrink-0">

        <!-- Logo -->
        <div class="flex items-center justify-center py-4 shrink-0">
          <a routerLink="/" [title]="t('nav.home')" [attr.aria-label]="t('nav.home')"
             class="group w-11 h-11 rounded-xl flex items-center justify-center text-gw-green-dark">
            <span class="w-8 h-8 rounded-xl bg-gw-green-light flex items-center justify-center group-hover:bg-gw-green-light/60 transition-colors">
              <app-icon name="logo" class="w-4 h-4" strokeWidth="1.8" />
            </span>
          </a>
        </div>

        <!-- Nav -->
        <nav class="flex flex-col items-center gap-1 px-2 flex-1">
          @for (item of mainItems; track item.path) {
            <a [routerLink]="item.path" [title]="t(item.labelKey)" [attr.aria-label]="t(item.labelKey)"
               routerLinkActive="" #rla="routerLinkActive" ariaCurrentWhenActive="page"
               [routerLinkActiveOptions]="{exact: item.path === '/'}"
               [class.bg-gw-green-light]="rla.isActive"
               [class.text-gw-green-dark]="rla.isActive"
               [class.text-gw-muted]="!rla.isActive"
               class="w-11 h-11 flex items-center justify-center rounded-xl hover:bg-gw-surface hover:text-gw-text transition-colors">
              <app-icon [name]="item.icon" class="w-[22px] h-[22px]" />
            </a>
          }
        </nav>

        <!-- Admin (superuser only) + Settings + Logout -->
        <div class="flex flex-col items-center gap-1 px-2 pb-5">
          @for (item of railFooterItems(); track item.path) {
            <a [routerLink]="item.path" [title]="t(item.labelKey)" [attr.aria-label]="t(item.labelKey)"
               routerLinkActive="" #frla="routerLinkActive" ariaCurrentWhenActive="page"
               [class.bg-gw-green-light]="frla.isActive"
               [class.text-gw-green-dark]="frla.isActive"
               [class.text-gw-muted]="!frla.isActive"
               class="w-11 h-11 flex items-center justify-center rounded-xl hover:bg-gw-surface hover:text-gw-text transition-colors">
              <app-icon [name]="item.icon" class="w-[22px] h-[22px]" />
            </a>
          }
          <button type="button" (click)="logout()" [title]="t('nav.logout')" [attr.aria-label]="t('nav.logout')"
                  class="w-11 h-11 flex items-center justify-center rounded-xl text-gw-muted hover:bg-gw-surface hover:text-gw-red-dark transition-colors">
            <app-icon name="logout" class="w-[22px] h-[22px]" />
          </button>
        </div>

      </aside>

      <!-- Main content -->
      <main class="flex-1 overflow-y-auto lg:pb-0" [class.pb-20]="mobileItems().length <= 5" [class.pb-24]="mobileItems().length > 5">
        <router-outlet />
      </main>
      <app-toasts />

      <!-- Mobile bottom nav — icon with its label underneath -->
      <nav class="lg:hidden fixed bottom-0 inset-x-0 bg-gw-surface/95 backdrop-blur-sm border-t border-gw-border flex z-50">
        @for (item of mobileItems(); track item.path) {
          <a [routerLink]="item.path"
             routerLinkActive="" #mrla="routerLinkActive" ariaCurrentWhenActive="page"
             [routerLinkActiveOptions]="{exact: item.path === '/'}"
             [class.text-gw-green-dark]="mrla.isActive"
             [class.text-gw-muted]="!mrla.isActive"
             class="flex-1 min-w-0 min-h-11 flex flex-col items-center justify-center gap-0.5 pt-1.5 pb-2 transition-colors">
            <span class="w-12 h-8 flex items-center justify-center rounded-full transition-colors"
                  [class.bg-gw-green-light]="mrla.isActive">
              <app-icon [name]="item.icon" class="w-[22px] h-[22px]" />
            </span>
            <span class="max-w-full px-0.5 text-caption"
                  [class.block]="mobileItems().length <= 5"
                  [class.truncate]="mobileItems().length <= 5"
                  [class.line-clamp-2]="mobileItems().length > 5"
                  [class.wrap-anywhere]="mobileItems().length > 5"
                  [class.hyphens-auto]="mobileItems().length > 5"
                  [class.leading-tight]="mobileItems().length > 5"
                  [class.text-center]="mobileItems().length > 5"
                  [class.font-semibold]="mrla.isActive">{{ t(item.labelKey) }}</span>
          </a>
        }
      </nav>

    </div>
  `,
})
export class ShellComponent implements OnInit {
  private auth = inject(AuthService);
  private push = inject(PushService);
  private router = inject(Router);

  readonly mainItems = MAIN_ITEMS;

  /** Desktop rail footer: Admin for superusers, then Settings. */
  readonly railFooterItems = computed<NavItem[]>(() =>
    this.auth.isSuperuser() ? [ADMIN_ITEM, SETTINGS_ITEM] : [SETTINGS_ITEM]);

  /** Mobile bottom nav: Admin goes before Settings for superusers. */
  readonly mobileItems = computed<NavItem[]>(() => [...MAIN_ITEMS, ...this.railFooterItems()]);

  ngOnInit() {
    // Route push notification clicks to the plant page that triggered them.
    this.push.onClicks(({ notification }) => {
      const data = (notification as any)?.data;
      if (data?.url) {
        this.router.navigateByUrl(data.url);
      }
    });
  }

  logout() {
    this.auth.logout();
  }
}
