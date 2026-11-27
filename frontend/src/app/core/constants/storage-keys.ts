export const STORAGE_KEYS = {
  TOKEN: 'growwatch-token',
  TIER: 'growwatch-tier',
  ROLE: 'growwatch-role',
  LOCATION: 'growwatch-location',
  SETTINGS: 'growwatch-settings',
  DEBUG: 'growwatch-show-debug',
  /** Set to '1' once anyone has signed in on this device. Never cleared. */
  HAS_SIGNED_IN: 'growwatch-has-signed-in',
} as const;
