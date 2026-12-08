import type { BedOption } from '../services/place.service';
import type { Plant } from '../services/plant.service';

/** One tappable bed in Quick log: its label and the plantings in it. */
export interface BedGroup {
  /** A bed id, or 'none' for plantings that are in no bed. */
  key: string;
  /** The bed's name; with several greenhouses, "Greenhouse · Bed". Empty for 'none' (the caller translates it). */
  label: string;
  ids: string[];
}

/**
 * Groups plantings by bed, in the beds' display order, for "log a whole bed in one tap".
 * Only beds that hold a planting are listed; plantings in no bed (or in a bed that no
 * longer exists) form a last 'none' group. Returns [] when no planting is in a bed, so
 * a user who doesn't use beds sees no chips at all.
 */
export function bedGroups(plants: readonly Pick<Plant, 'id' | 'bedId'>[], beds: readonly BedOption[]): BedGroup[] {
  const byBed = new Map<string, string[]>();
  const none: string[] = [];
  const known = new Set(beds.map(b => b.id));
  for (const p of plants) {
    if (p.bedId && known.has(p.bedId)) {
      const list = byBed.get(p.bedId) ?? [];
      list.push(p.id);
      byBed.set(p.bedId, list);
    } else {
      none.push(p.id);
    }
  }
  if (byBed.size === 0) return [];
  const several = new Set(beds.map(b => b.greenhouseId)).size > 1;
  const groups: BedGroup[] = beds
    .filter(b => byBed.has(b.id))
    .map(b => ({ key: b.id, label: several ? `${b.greenhouseName} · ${b.name}` : b.name, ids: byBed.get(b.id)! }));
  if (none.length > 0) groups.push({ key: 'none', label: '', ids: none });
  return groups;
}

/** True when the selection is exactly this group (so its chip shows as pressed). */
export function isExactly(selected: ReadonlySet<string>, ids: readonly string[]): boolean {
  return selected.size === ids.length && ids.every(id => selected.has(id));
}
