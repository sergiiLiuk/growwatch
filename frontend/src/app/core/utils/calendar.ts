import dayjs, { Dayjs } from 'dayjs';

/** "Next 7 days": tomorrow 00:00 to the end of the 7th day, independent of the visible week. */
export function upcomingWindow(now: Dayjs = dayjs()): { from: Date; to: Date } {
  const from = now.add(1, 'day').startOf('day');
  return { from: from.toDate(), to: from.add(6, 'day').endOf('day').toDate() };
}

/** A reminder that is due (today or earlier) and is one you can log from the Calendar. */
export function canMarkDone(e: { type: string; status: string; scheduledAt: Date }, now: Dayjs = dayjs()): boolean {
  return e.status === 'upcoming'
    && (e.type === 'water' || e.type === 'fertilize')
    && !dayjs(e.scheduledAt).isAfter(now.endOf('day'));
}
