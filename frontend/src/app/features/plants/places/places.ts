import type { Plant, PlantType } from '../../../core/services/plant.service';
import type { Greenhouse } from '../../../core/services/place.service';

/** Same limit as the backend (cleanPlaceName). */
export const PLACE_NAME_MAX = 40;

export interface BedGroup<P> {
  /** Bed id, or null for "Not placed yet". */
  bedId: string | null;
  name: string | null;
  greenhouseName: string | null;
  plants: P[];
  /** Crops in this bed with the number of plantings, most first. */
  crops: { type: PlantType; count: number }[];
}

/**
 * Splits plantings into one group per bed (in greenhouse, then bed order),
 * then "not placed". Empty beds are kept so the Plants page can show them;
 * an empty "not placed" group is left out. A planting whose bed no longer
 * exists counts as not placed. Order inside a group is the order given.
 */
export function groupByBed<P extends Pick<Plant, 'type' | 'bedId'>>(plants: P[], greenhouses: Greenhouse[]): BedGroup<P>[] {
  const known = new Set(greenhouses.flatMap(g => g.beds.map(b => b.id)));
  const crops = (list: P[]) => {
    const counts = new Map<PlantType, number>();
    for (const p of list) counts.set(p.type, (counts.get(p.type) ?? 0) + 1);
    return [...counts].map(([type, count]) => ({ type, count })).sort((a, b) => b.count - a.count);
  };
  const groups: BedGroup<P>[] = greenhouses.flatMap(g => g.beds.map(b => {
    const inBed = plants.filter(p => p.bedId === b.id);
    return { bedId: b.id, name: b.name, greenhouseName: g.name, plants: inBed, crops: crops(inBed) };
  }));
  const unplaced = plants.filter(p => !p.bedId || !known.has(p.bedId));
  if (unplaced.length) groups.push({ bedId: null, name: null, greenhouseName: null, plants: unplaced, crops: crops(unplaced) });
  return groups;
}

/** The bed used for the most recently added planting, to pre-select when adding the next one. */
export function lastUsedBed(plants: Pick<Plant, 'bedId' | 'createdAt'>[], bedIds: Set<string>): string | null {
  let best: { id: string; t: number } | null = null;
  for (const p of plants) {
    if (!p.bedId || !bedIds.has(p.bedId)) continue;
    const t = p.createdAt ? new Date(p.createdAt).getTime() : 0;
    if (!best || t > best.t) best = { id: p.bedId, t };
  }
  return best?.id ?? null;
}
