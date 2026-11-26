import dayjs from 'dayjs';
import type { Plant } from '../services/plant.service';

export interface HistoryMonth {
  /** 0-based month, as returned by dayjs().month() */
  month: number;
  plants: Plant[];
}

export interface HistoryYear {
  year: number;
  count: number;
  months: HistoryMonth[];
}

/** When the plant was archived. Older rows may lack archivedAt; fall back sensibly. */
export function archiveDate(p: Plant): Date {
  if (p.archivedAt) return p.archivedAt;
  const fromSummary = p.harvestSummary?.archivedAt ? dayjs(p.harvestSummary.archivedAt) : null;
  if (fromSummary?.isValid()) return fromSummary.toDate();
  return p.plantedDate;
}

export function groupArchivedPlants(plants: Plant[]): HistoryYear[] {
  const archived = plants
    .filter(p => p.archived)
    .sort((a, b) => archiveDate(b).getTime() - archiveDate(a).getTime());

  const years: HistoryYear[] = [];
  for (const p of archived) {
    const d = dayjs(archiveDate(p));
    let year = years.find(y => y.year === d.year());
    if (!year) {
      year = { year: d.year(), count: 0, months: [] };
      years.push(year);
    }
    let month = year.months.find(m => m.month === d.month());
    if (!month) {
      month = { month: d.month(), plants: [] };
      year.months.push(month);
    }
    month.plants.push(p);
    year.count++;
  }
  return years;
}
