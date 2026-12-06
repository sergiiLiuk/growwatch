import { Injectable, computed, signal } from '@angular/core';
import { STORAGE_KEYS } from '../constants/storage-keys';

/** The browser's install offer (Chrome, Edge, Samsung Internet on Android). */
interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export type InstallMode = 'prompt' | 'ios';

/**
 * "Get the app on your phone": whether to suggest installing, and how. Android
 * browsers offer an install prompt; iPhone and iPad only allow Share → Add to
 * Home Screen. Nothing is suggested on desktop, when already installed, or after
 * the card was closed. "Closed" is kept per device (installing is per device).
 *
 * Created at app start so the browser's offer, which fires once, isn't missed.
 */
@Injectable({ providedIn: 'root' })
export class InstallService {
  private offer = signal<InstallPromptEvent | null>(null);
  private dismissed = signal(this.readDismissed());
  private installed = signal(isStandalone());

  readonly mode = computed<InstallMode | null>(() => {
    if (this.dismissed() || this.installed() || !isPhoneOrTablet()) return null;
    if (this.offer()) return 'prompt';
    return isIos() ? 'ios' : null;
  });

  /**
   * For Settings → Install app, which stays available after the Home card was closed:
   * 'menu' = the browser made no offer, so explain its menu. Null on desktop or when installed.
   */
  readonly settingsMode = computed<InstallMode | 'menu' | null>(() => {
    if (this.installed() || !isPhoneOrTablet()) return null;
    if (this.offer()) return 'prompt';
    return isIos() ? 'ios' : 'menu';
  });

  constructor() {
    window.addEventListener('beforeinstallprompt', e => {
      e.preventDefault(); // we show our own card instead of the browser's banner
      this.offer.set(e as InstallPromptEvent);
    });
    window.addEventListener('appinstalled', () => this.installed.set(true));
  }

  /** Opens the browser's install dialog. */
  async install(): Promise<void> {
    const offer = this.offer();
    if (!offer) return;
    await offer.prompt();
    const { outcome } = await offer.userChoice;
    this.offer.set(null); // an offer can be used once
    if (outcome === 'accepted') this.installed.set(true);
  }

  dismiss(): void {
    this.dismissed.set(true);
    try { localStorage.setItem(STORAGE_KEYS.INSTALL_HINT_DISMISSED, '1'); } catch { /* storage unavailable */ }
  }

  private readDismissed(): boolean {
    try { return localStorage.getItem(STORAGE_KEYS.INSTALL_HINT_DISMISSED) === '1'; } catch { return false; }
  }
}

export function isStandalone(): boolean {
  const nav = navigator as Navigator & { standalone?: boolean };
  return nav.standalone === true || (window.matchMedia?.('(display-mode: standalone)').matches ?? false);
}

/** iPad Safari reports itself as a Mac, but has a touch screen. */
export function isIos(): boolean {
  return /iphone|ipad|ipod/i.test(navigator.userAgent) || (/macintosh/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
}

function isPhoneOrTablet(): boolean {
  return isIos() || /android|mobile/i.test(navigator.userAgent);
}
