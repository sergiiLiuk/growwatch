import { describe, expect, it } from 'vitest';
import { reminderStatus } from './reminders-card.component';

describe('reminderStatus', () => {
  const now = new Date('2026-12-08T12:00:00Z');
  const ago = (min: number) => new Date(now.getTime() - min * 60_000).toISOString();

  it('is ok when the last check is under 3 minutes old', () => {
    expect(reminderStatus({ pushConfigured: true, lastPassAt: ago(1) }, now)).toBe('ok');
  });
  it('is late after 3 minutes and stopped after 15', () => {
    expect(reminderStatus({ pushConfigured: true, lastPassAt: ago(5) }, now)).toBe('late');
    expect(reminderStatus({ pushConfigured: true, lastPassAt: ago(20) }, now)).toBe('down');
  });
  it('is stopped when there has been no check since the server started', () => {
    expect(reminderStatus({ pushConfigured: true, lastPassAt: null }, now)).toBe('down');
  });
  it('says push is off before anything else', () => {
    expect(reminderStatus({ pushConfigured: false, lastPassAt: ago(1) }, now)).toBe('off');
  });
});
