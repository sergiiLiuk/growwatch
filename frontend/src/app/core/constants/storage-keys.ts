export const STORAGE_KEYS = {
  TOKEN: 'growwatch-token',
  TIER: 'growwatch-tier',
  ROLE: 'growwatch-role',
  LOCATION: 'growwatch-location',
  SETTINGS: 'growwatch-settings',
  /** JSON array of plan features, a startup hint; the server is the source of truth. */
  FEATURES: 'growwatch-features',
  DEBUG: 'growwatch-show-debug',
  /** Set to '1' once anyone has signed in on this device. Never cleared. */
  HAS_SIGNED_IN: 'growwatch-has-signed-in',
  /** Set to '1' when the "Get the app on your phone" card was closed on this device. */
  INSTALL_HINT_DISMISSED: 'growwatch-install-dismissed',
  /** Set to '1' when the "Get your reminders on this phone" tip was closed on this device (push is per device). */
  PUSH_NUDGE_DISMISSED: 'growwatch-push-nudge-dismissed',
  /** The language chosen on this device ('en' | 'da'), for the signed-out pages and new accounts. */
  LANGUAGE: 'growwatch-lang',
} as const;
