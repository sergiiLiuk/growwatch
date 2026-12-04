import dayjs, { Dayjs } from 'dayjs';
import type { Plant, PlantType, PlantTypeOption, StartedFrom } from '../services/plant.service';
import type { PlantReminder, ReminderActionType } from '../services/reminder.service';

/** Max length of a typed crop name or variety (the backend enforces the same). */
export const PLANTING_TEXT_MAX = 40;

/** Time of day for new and re-enabled reminders (the backend uses the same default). */
export const DEFAULT_REMINDER_TIME = '08:00';

/** Time of day for the first watering reminder. */
export const FIRST_REMINDER_TIME = DEFAULT_REMINDER_TIME;

// ── Reminder choice ───────────────────────────────────────────────────────────

export type ReminderChoice = 'daily' | 'every2' | 'twiceWeek' | 'weekly' | 'off';
export const REMINDER_CHOICES: ReminderChoice[] = ['daily', 'every2', 'twiceWeek', 'weekly', 'off'];

const INTERVAL_DAYS: Record<ReminderChoice, number | null> = {
  daily: 1, every2: 2, twiceWeek: 3, weekly: 7, off: null,
};

/** Days between reminders for a choice; null means no reminder. */
export function reminderIntervalFor(choice: ReminderChoice): number | null {
  return INTERVAL_DAYS[choice];
}

// ── Add-a-planting form ───────────────────────────────────────────────────────

export interface ChosenCrop {
  type: PlantType;
  /** Typed name, only for OTHER. */
  cropName: string | null;
}

export interface PlantingForm {
  variety: string;
  count: number;
  /** YYYY-MM-DD, as used by <input type="date">. */
  date: string;
  startedFrom: StartedFrom | null;
  reminder: ReminderChoice;
}

export function defaultPlantingForm(today: Dayjs = dayjs()): PlantingForm {
  return { variety: '', count: 1, date: today.format('YYYY-MM-DD'), startedFrom: null, reminder: 'every2' };
}

/**
 * Varieties this user typed before for the same crop (an OTHER crop matches by
 * name, case-insensitive), most recent first, without duplicates.
 */
export function previousVarieties(
  planted: { type: string; cropName?: string | null; variety?: string | null; createdAt?: string | Date | null }[],
  crop: { type: string; cropName: string | null },
): string[] {
  const same = (p: { type: string; cropName?: string | null }) =>
    p.type === crop.type && (crop.type !== 'OTHER' || (p.cropName ?? '').trim().toLowerCase() === (crop.cropName ?? '').trim().toLowerCase());
  const seen = new Set<string>();
  const out: string[] = [];
  const sorted = [...planted].sort((a, b) => dayjs(b.createdAt ?? 0).valueOf() - dayjs(a.createdAt ?? 0).valueOf());
  for (const p of sorted) {
    const v = p.variety?.trim();
    if (!v || !same(p)) continue;
    const key = v.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(v);
  }
  return out;
}

/** "Tomatoes · Sungold", or just "Tomatoes" without a variety. */
export function displayName(cropLabel: string, variety?: string | null): string {
  const crop = cropLabel.trim();
  const v = variety?.trim();
  return v ? `${crop} · ${v}` : crop;
}

/**
 * Crop tiles for the picker: crops the user planted before (most recent
 * first), then the rest in catalogue order. OTHER is never included; the
 * picker always shows it last. `searchLabels` returns the translated labels a
 * crop can be found by.
 */
export function sortCropsForPicker(
  options: PlantTypeOption[],
  planted: Pick<Plant, 'type' | 'createdAt'>[],
  query: string,
  searchLabels: (type: PlantType) => string[],
): PlantType[] {
  const known = new Set(options.map(o => o.value));
  const latest = new Map<PlantType, number>();
  for (const p of planted) {
    if (p.type === 'OTHER' || !known.has(p.type)) continue;
    const at = p.createdAt ? dayjs(p.createdAt).valueOf() : 0;
    latest.set(p.type, Math.max(latest.get(p.type) ?? -1, at));
  }
  const recent = [...latest.entries()].sort((a, b) => b[1] - a[1]).map(([type]) => type);
  const rest = options.map(o => o.value).filter(type => !latest.has(type));
  const ordered = [...recent, ...rest];

  const q = query.trim().toLocaleLowerCase();
  if (!q) return ordered;
  return ordered.filter(type => searchLabels(type).some(label => label.toLocaleLowerCase().includes(q)));
}

// ── Home status card ──────────────────────────────────────────────────────────

export interface NextReminder {
  plantId: string;
  plantName: string;
  actionType: ReminderActionType;
  dueAt: Date;
}

export type HomeStep =
  | { kind: 'hidden' }
  | { kind: 'noPlantings' }
  | { kind: 'noReminders'; plant: Plant }
  | { kind: 'caughtUp'; next: NextReminder | null }
  | { kind: 'attention' };

export interface HomeStepInput {
  /** Active (not archived) plantings. */
  plants: Plant[];
  plantsLoading: boolean;
  plantsError: boolean;
  /** null while reminders have not loaded (or failed to load). */
  reminders: PlantReminder[] | null;
  /** Reminders due today or overdue. */
  dueCount: number;
  /** "Not now" on the set-a-reminder card hides it until this time. */
  nudgeSnoozedUntil?: Date | null;
  /** ✕ on the caught-up card hides it until this time: the reminder it named. */
  caughtUpHiddenUntil?: Date | null;
  now?: Date;
}

/** Which status card Home shows. Never claims "all caught up" before both lists have loaded. */
export function homeNextStep(input: HomeStepInput): HomeStep {
  const { plants, reminders } = input;
  if (plants.length === 0) {
    return input.plantsLoading || input.plantsError ? { kind: 'hidden' } : { kind: 'noPlantings' };
  }
  if (reminders === null) return { kind: 'hidden' };

  const byId = new Map(plants.map(p => [p.id, p]));
  const active = reminders.filter(r => r.enabled && byId.has(r.plantId));
  if (active.length === 0) {
    const now = input.now ?? new Date();
    if (input.nudgeSnoozedUntil && input.nudgeSnoozedUntil.getTime() > now.getTime()) return { kind: 'hidden' };
    const newest = [...plants].sort((a, b) => (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0))[0];
    return { kind: 'noReminders', plant: newest };
  }
  if (input.dueCount > 0) return { kind: 'attention' };

  const dueAt = (r: PlantReminder) =>
    r.snoozedUntil && r.snoozedUntil.getTime() > r.nextDueAt.getTime() ? r.snoozedUntil : r.nextDueAt;
  const soonest = [...active].sort((a, b) => dueAt(a).getTime() - dueAt(b).getTime())[0];
  // Hidden until the reminder it named comes round; a sooner reminder brings it back.
  const hiddenUntil = input.caughtUpHiddenUntil?.getTime();
  if (hiddenUntil !== undefined && hiddenUntil > (input.now ?? new Date()).getTime() && dueAt(soonest).getTime() >= hiddenUntil) {
    return { kind: 'hidden' };
  }
  return {
    kind: 'caughtUp',
    next: {
      plantId: soonest.plantId,
      plantName: byId.get(soonest.plantId)!.name,
      actionType: soonest.actionType,
      dueAt: dueAt(soonest),
    },
  };
}

// ── Date labels ───────────────────────────────────────────────────────────────

const LOCALES: Record<string, string> = { en: 'en-GB', da: 'da-DK' };
const localeFor = (lang: string) => LOCALES[lang] ?? lang;

/** "1 Apr", or "1 Apr 2025" for another year. */
export function formatPlantedDate(date: Date, lang: string, now: Dayjs = dayjs()): string {
  const d = dayjs(date);
  const opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' };
  if (d.year() !== now.year()) opts.year = 'numeric';
  return new Intl.DateTimeFormat(localeFor(lang), opts).format(d.toDate());
}

/** "Saturday" within the coming week, otherwise "10 Dec". */
export function formatReminderDay(date: Date, lang: string, now: Dayjs = dayjs()): string {
  const d = dayjs(date);
  const days = d.startOf('day').diff(now.startOf('day'), 'day');
  const opts: Intl.DateTimeFormatOptions = days >= 0 && days < 7
    ? { weekday: 'long' }
    : { day: 'numeric', month: 'short' };
  return new Intl.DateTimeFormat(localeFor(lang), opts).format(d.toDate());
}
