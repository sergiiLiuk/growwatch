import dayjs, { Dayjs } from 'dayjs';
import type { Plant } from '../services/plant.service';
import type { PlantAction } from '../services/plant-action.service';
import { GrowthPhase, getSeasonInfo } from './season';

/** Translated pieces for the summary under the plant page's pinned bar. */
export interface PlantSummaryLabels {
  /** "1 plant" / "3 plants". */
  count: (n: number) => string;
  fromSeed: string;
  fromSeedlings: string;
  /** "planted 1 Apr". */
  planted: (date: string) => string;
  /** "Week 4 of 18". */
  week: (n: number, total: number) => string;
  phase: (phase: GrowthPhase) => string;
  /** Formats the planting date, e.g. with formatPlantedDate(d, lang). */
  date: (d: Date) => string;
}

export interface PlantSummary {
  /** "3 plants · Sungold · from seed · planted 1 Apr" (parts that are not set are left out). */
  details: string;
  /** "Week 4 of 18 · Seedling". */
  season: string;
  /** 0-1, for the progress bar. */
  progress: number;
}

export function buildPlantSummary(
  plant: Pick<Plant, 'type' | 'count' | 'variety' | 'startedFrom' | 'plantedDate'>,
  labels: PlantSummaryLabels,
  now: Dayjs = dayjs(),
): PlantSummary {
  const parts = [labels.count(plant.count)];
  const variety = plant.variety?.trim();
  if (variety) parts.push(variety);
  if (plant.startedFrom === 'seed') parts.push(labels.fromSeed);
  if (plant.startedFrom === 'seedling') parts.push(labels.fromSeedlings);
  parts.push(labels.planted(labels.date(plant.plantedDate)));

  const season = getSeasonInfo(plant.plantedDate, plant.type, now);
  return {
    details: parts.join(' · '),
    season: `${labels.week(season.week, season.totalWeeks)} · ${labels.phase(season.phase)}`,
    progress: season.progress,
  };
}

/** Entries the care log shows before "See all". */
export const CARE_LOG_PAGE = 10;

export interface CareLogView {
  /** The entries to show, newest first. */
  entries: PlantAction[];
  /** All entries. */
  total: number;
  /** Entries behind "See all". */
  hidden: number;
}

/**
 * One care log for every action type, notes included, newest first. `limit`
 * null shows everything. The input array is not changed.
 */
export function mergeCareLog(actions: readonly PlantAction[], limit: number | null): CareLogView {
  const sorted = [...actions].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  const entries = limit === null ? sorted : sorted.slice(0, limit);
  return { entries, total: sorted.length, hidden: sorted.length - entries.length };
}
