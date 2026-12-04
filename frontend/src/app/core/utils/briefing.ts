import dayjs from 'dayjs';

/** A morning brief is about the morning: it stops showing at noon. */
export const MORNING_BRIEF_UNTIL_HOUR = 12;

/**
 * Whether a brief still fits the time of day. Only today's brief shows; a
 * morning brief only before noon, an evening brief for the rest of that day.
 * Between noon and the evening brief Home has the weather, warnings and jobs.
 */
export function briefingIsCurrent(b: { cycle: 'morning' | 'evening'; generatedAt: Date }, now: Date = new Date()): boolean {
  const n = dayjs(now);
  if (!dayjs(b.generatedAt).isSame(n, 'day')) return false;
  return b.cycle === 'evening' || n.hour() < MORNING_BRIEF_UNTIL_HOUR;
}
