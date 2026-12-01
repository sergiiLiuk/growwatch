export const environment = {
  production: false,
  backendHttpUrl: '/api/graphql',
  /** Google OAuth Web Client ID — used by the GSI button. Empty string disables Google sign-in. */
  googleClientId: '624463698783-tsi4s5d2je43fold02ejh5ghvuu2711f.apps.googleusercontent.com',
  /** Sentry DSN for browser error reports; empty disables reporting. */
  sentryDsn: '',
  /** Shown in Settings -> About. Production builds use package.json's version plus the commit (scripts/set-env.js). */
  appVersion: 'dev'
};
