import { Component, OnInit, computed, effect, inject } from '@angular/core';
import { NavigationEnd, Router, RouterOutlet, RouterLink, RouterLinkActive } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { filter } from 'rxjs';
import { UsageService, pageEvent } from '../../../core/services/usage.service';
import { TranslocoDirective } from '@jsverse/transloco';
import { AuthService } from '../../../core/services/auth.service';
import { FeedbackService } from '../../../core/services/feedback.service';
import { PushService } from '../../../core/services/push.service';
import { IconComponent } from '../atoms/icon.component';
import { ToastComponent } from '../atoms/toast.component';
import { EarlyAccessStripComponent } from '../feedback/early-access-strip.component';
import { FeedbackDialogComponent } from '../feedback/feedback-dialog.component';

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
  imports: [RouterOutlet, RouterLink, RouterLinkActive, IconComponent, ToastComponent, TranslocoDirective, EarlyAccessStripComponent, FeedbackDialogComponent],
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
          @if (feedback.earlyAccess) {
            <button type="button" (click)="feedback.open()" [title]="t('feedback.railLabel')" [attr.aria-label]="t('feedback.railLabel')"
                    class="w-11 h-11 flex items-center justify-center rounded-xl text-gw-muted hover:bg-gw-surface hover:text-gw-text transition-colors">
              <app-icon name="message" class="w-[22px] h-[22px]" />
            </button>
          }
          @for (item of railFooterItems(); track item.path) {
            <a [routerLink]="item.path" [title]="t(item.labelKey)" [attr.aria-label]="navLabel(item, t(item.labelKey), t('admin.feedback.newBadge', { n: feedback.newCount() }))"
               routerLinkActive="" #frla="routerLinkActive" ariaCurrentWhenActive="page"
               [class.bg-gw-green-light]="frla.isActive"
               [class.text-gw-green-dark]="frla.isActive"
               [class.text-gw-muted]="!frla.isActive"
               class="relative w-11 h-11 flex items-center justify-center rounded-xl hover:bg-gw-surface hover:text-gw-text transition-colors">
              <app-icon [name]="item.icon" class="w-[22px] h-[22px]" />
              @if (item.path === '/admin' && feedback.newCount() > 0) {
                <span data-testid="admin-badge" class="absolute top-0.5 right-0.5 min-w-4 h-4 px-1 rounded-full bg-gw-red-dark text-white text-caption leading-4 text-center tabular-nums"
                      aria-hidden="true">{{ feedback.newCount() }}</span>
              }
            </a>
          }
          <button type="button" (click)="logout()" [title]="t('nav.logout')" [attr.aria-label]="t('nav.logout')"
                  class="w-11 h-11 flex items-center justify-center rounded-xl text-gw-muted hover:bg-gw-surface hover:text-gw-red-dark transition-colors">
            <app-icon name="logout" class="w-[22px] h-[22px]" />
          </button>
        </div>

      </aside>

      <!-- Main content -->
      <!-- relative: screen-reader-only (absolute) text must stay inside this scroll area, or it stretches the page and adds a second scrollbar -->
      <main class="relative flex-1 overflow-y-auto lg:pb-0" [class.pb-20]="mobileItems().length <= 5" [class.pb-24]="mobileItems().length > 5">
        @if (feedback.stripVisible()) { <app-early-access-strip /> }
        <router-outlet />
      </main>
      <app-toasts />
      <app-feedback-dialog />

      <!-- Mobile bottom nav — icon with its label underneath -->
      <nav class="lg:hidden fixed bottom-0 inset-x-0 bg-gw-surface/95 backdrop-blur-sm border-t border-gw-border flex z-50">
        @for (item of mobileItems(); track item.path) {
          <a [routerLink]="item.path"
             routerLinkActive="" #mrla="routerLinkActive" ariaCurrentWhenActive="page"
             [routerLinkActiveOptions]="{exact: item.path === '/'}"
             [class.text-gw-green-dark]="mrla.isActive"
             [class.text-gw-muted]="!mrla.isActive"
             class="flex-1 min-w-0 min-h-11 flex flex-col items-center justify-center gap-0.5 pt-1.5 pb-2 transition-colors">
            <span class="relative w-12 h-8 flex items-center justify-center rounded-full transition-colors"
                  [class.bg-gw-green-light]="mrla.isActive">
              <app-icon [name]="item.icon" class="w-[22px] h-[22px]" />
              @if (item.path === '/admin' && feedback.newCount() > 0) {
                <span data-testid="admin-badge" class="absolute top-0.5 right-0.5 min-w-4 h-4 px-1 rounded-full bg-gw-red-dark text-white text-caption leading-4 text-center tabular-nums"
                      aria-hidden="true">{{ feedback.newCount() }}</span>
              }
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
            @if (item.path === '/admin' && feedback.newCount() > 0) {
              <span class="sr-only">, {{ t('admin.feedback.newBadge', { n: feedback.newCount() }) }}</span>
            }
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
  readonly feedback = inject(FeedbackService);

  readonly mainItems = MAIN_ITEMS;

  /** Desktop rail footer: Admin for superusers, then Settings. */
  readonly railFooterItems = computed<NavItem[]>(() =>
    this.auth.isSuperuser() ? [ADMIN_ITEM, SETTINGS_ITEM] : [SETTINGS_ITEM]);

  /**
   * Mobile bottom nav: the four main tabs (plus Admin for superusers). Settings is reached from
   * the round button at the top of Home, as most apps do, which keeps the bar to four tabs.
   */
  readonly mobileItems = computed<NavItem[]>(() => (this.auth.isSuperuser() ? [...MAIN_ITEMS, ADMIN_ITEM] : MAIN_ITEMS));

  constructor() {
    // Superusers see how many feedback reports are new on the Admin item.
    effect(() => { if (this.auth.isSuperuser()) void this.feedback.refreshNewCount(); });
    // Usage counts: one page view per page type (see UsageService).
    const usage = inject(UsageService);
    const count = (url: string) => { const e = pageEvent(url); if (e) usage.page(e); };
    count(this.router.url);
    this.router.events.pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd), takeUntilDestroyed())
      .subscribe(e => count(e.urlAfterRedirects));
  }

  ngOnInit() {
    // Route push notification clicks to the plant page that triggered them.
    this.push.onClicks(({ notification }) => {
      const data = (notification as any)?.data;
      if (data?.url) {
        this.router.navigateByUrl(data.url);
      }
    });
  }

  /** Admin's rail label also says how many feedback reports are new (the badge itself is hidden from screen readers). */
  navLabel(item: NavItem, label: string, badge: string): string {
    return item.path === '/admin' && this.feedback.newCount() > 0 ? label + ', ' + badge : label;
  }

  logout() {
    this.auth.logout();
  }
}
