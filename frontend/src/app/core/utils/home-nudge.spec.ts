import { describe, expect, it } from 'vitest';
import { HomeNudgeInput, homeNudge } from './home-nudge';

const none: HomeNudgeInput = {
  locationMissing: false, hasReminders: false, pushEnabled: false, pushKnown: true, pushNudgeDismissed: false,
  emailVerified: true, installAvailable: false, feedbackDue: false,
};

describe('homeNudge', () => {
  it('shows nothing when there is nothing to suggest', () => {
    expect(homeNudge(none)).toBeNull();
  });

  it('shows one tip at a time, in a fixed order', () => {
    const all = { ...none, locationMissing: true, hasReminders: true, emailVerified: false, installAvailable: true, feedbackDue: true };
    expect(homeNudge(all)).toBe('location');
    expect(homeNudge({ ...all, locationMissing: false })).toBe('notifications');
    expect(homeNudge({ ...all, locationMissing: false, pushEnabled: true })).toBe('verify');
    expect(homeNudge({ ...all, locationMissing: false, pushEnabled: true, emailVerified: true })).toBe('install');
    expect(homeNudge({ ...all, locationMissing: false, pushEnabled: true, emailVerified: true, installAvailable: false })).toBe('feedback');
  });

  it('asks for notifications only with reminders, once the push state is known, and not after it was closed', () => {
    expect(homeNudge({ ...none, hasReminders: false })).toBeNull();
    expect(homeNudge({ ...none, hasReminders: true, pushKnown: false })).toBeNull();
    expect(homeNudge({ ...none, hasReminders: true, pushNudgeDismissed: true })).toBeNull();
    expect(homeNudge({ ...none, hasReminders: true })).toBe('notifications');
  });
});
