import { describe, expect, it } from 'vitest';
import dayjs from 'dayjs';
import { upcomingWindow, canMarkDone } from './calendar';

describe('upcomingWindow', () => {
  it('runs from tomorrow 00:00 for 7 days, whatever week is shown', () => {
    const w = upcomingWindow(dayjs('2026-12-03T15:00:00'));
    expect(dayjs(w.from).format('YYYY-MM-DD HH:mm')).toBe('2026-12-04 00:00');
    expect(dayjs(w.to).format('YYYY-MM-DD HH:mm')).toBe('2026-12-10 23:59');
  });
});

describe('canMarkDone', () => {
  const now = dayjs('2026-12-03T15:00:00');
  const ev = (type: string, at: string, status: 'upcoming' | 'completed' = 'upcoming') => ({ type, status, scheduledAt: new Date(at) });
  it('is true for due water and fertilize reminders today or earlier', () => {
    expect(canMarkDone(ev('water', '2026-12-03T20:00:00'), now)).toBe(true);
    expect(canMarkDone(ev('fertilize', '2026-12-01T08:00:00'), now)).toBe(true);
  });
  it('is false for later days, notes and completed events', () => {
    expect(canMarkDone(ev('water', '2026-12-04T08:00:00'), now)).toBe(false);
    expect(canMarkDone(ev('note', '2026-12-03T08:00:00'), now)).toBe(false);
    expect(canMarkDone(ev('water', '2026-12-03T08:00:00', 'completed'), now)).toBe(false);
  });
});
