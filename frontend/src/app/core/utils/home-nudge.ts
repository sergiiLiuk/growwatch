/** The one tip Home shows below today's tasks; see homeNudge. */
export type HomeNudge = 'location' | 'notifications' | 'verify' | 'install' | 'feedback' | null;

export interface HomeNudgeInput {
  /** No saved location: weather, frost warnings and sowing dates can't work yet. */
  locationMissing: boolean;
  /** At least one active reminder exists, so notifications would carry something. */
  hasReminders: boolean;
  /** This device already receives push. */
  pushEnabled: boolean;
  /** The push state is settled (the service worker answered), so the card won't flash. */
  pushKnown: boolean;
  /** The notifications tip was closed on this device. */
  pushNudgeDismissed: boolean;
  emailVerified: boolean;
  /** The install card has something to offer on this device. */
  installAvailable: boolean;
  /** The one-time feedback ask is due. */
  feedbackDue: boolean;
}

/**
 * Home shows at most one tip at a time, most useful first: a location (without it nothing
 * local works), then notifications (reminders that never arrive are the worst failure), then
 * confirming the email, installing the app, and finally the feedback ask.
 */
export function homeNudge(i: HomeNudgeInput): HomeNudge {
  if (i.locationMissing) return 'location';
  if (i.hasReminders && i.pushKnown && !i.pushEnabled && !i.pushNudgeDismissed) return 'notifications';
  if (!i.emailVerified) return 'verify';
  if (i.installAvailable) return 'install';
  if (i.feedbackDue) return 'feedback';
  return null;
}
