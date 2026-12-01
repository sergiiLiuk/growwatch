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
} as const;
