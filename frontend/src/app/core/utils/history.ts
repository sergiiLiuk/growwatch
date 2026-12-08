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

/** One bed's finished plantings in a year; `label` is null for plantings in no bed (the caller translates it). */
export interface HistoryBed {
  key: string;
  label: string | null;
  plants: Plant[];
}

export interface HistoryYearByBed {
  year: number;
  count: number;
  beds: HistoryBed[];
}

/**
 * History by bed: per year (newest first), each bed's finished plantings in the beds' display
 * order, newest archive first; plantings in no bed (or a bed since deleted) come last.
 * With several greenhouses a bed's label names its greenhouse too ("Big · Left").
 */
export function groupArchivedByBed(
  plants: Plant[],
  beds: readonly { id: string; name: string; greenhouseId: string; greenhouseName: string }[],
): HistoryYearByBed[] {
  const several = new Set(beds.map(b => b.greenhouseId)).size > 1;
  const order = new Map(beds.map((b, i) => [b.id, i]));
  return groupArchivedPlants(plants).map(y => {
    const all = y.months.flatMap(m => m.plants);
    const byKey = new Map<string, Plant[]>();
    for (const p of all) {
      const key = p.bedId && order.has(p.bedId) ? p.bedId : 'none';
      byKey.set(key, [...(byKey.get(key) ?? []), p]);
    }
    const groups: HistoryBed[] = [...byKey.entries()]
      .sort(([a], [b]) => (a === 'none' ? 1 : b === 'none' ? -1 : order.get(a)! - order.get(b)!))
      .map(([key, list]) => {
        const bed = beds.find(b => b.id === key);
        return { key, label: bed ? (several ? `${bed.greenhouseName} · ${bed.name}` : bed.name) : null, plants: list };
      });
    return { year: y.year, count: y.count, beds: groups };
  });
}

/** True when any finished planting is in a bed, so grouping by bed is worth offering. */
export function anyInBed(plants: Plant[], beds: readonly { id: string }[]): boolean {
  const ids = new Set(beds.map(b => b.id));
  return plants.some(p => p.archived && !!p.bedId && ids.has(p.bedId));
}
