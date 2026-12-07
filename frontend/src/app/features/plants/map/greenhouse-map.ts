import type { Plant } from '../../../core/services/plant.service';
import type { Greenhouse } from '../../../core/services/place.service';
import { groupByBed } from '../places/places';

type MapPlant = Pick<Plant, 'id' | 'type' | 'cropName' | 'bedId' | 'count'>;

/** One crop on a bed tile: all plantings of that crop added up. */
export interface MapCrop<P> {
  /** Crop type, plus the typed name for OTHER, so two different "other" crops stay apart. */
  key: string;
  plant: P;
  plants: number;
}

export interface MapBed<P> {
  id: string;
  name: string;
  plantings: P[];
  /** Crops in the bed, most plants first. */
  crops: MapCrop<P>[];
  /** Plants in the bed (sum of each planting's count). */
  plants: number;
}

export interface MapGreenhouse<P> {
  id: string;
  name: string;
  beds: MapBed<P>[];
}

export interface GreenhouseMap<P> {
  greenhouses: MapGreenhouse<P>[];
  /** Plantings without a bed (or whose bed was deleted). */
  notPlaced: MapBed<P> | null;
}

function cropsOf<P extends MapPlant>(plantings: P[]): MapCrop<P>[] {
  const byKey = new Map<string, MapCrop<P>>();
  for (const p of plantings) {
    const key = p.type === 'OTHER' ? `OTHER:${(p.cropName ?? '').trim().toLowerCase()}` : p.type;
    const c = byKey.get(key);
    if (c) c.plants += p.count || 1;
    else byKey.set(key, { key, plant: p, plants: p.count || 1 });
  }
  return [...byKey.values()].sort((a, b) => b.plants - a.plants);
}

const sum = (list: MapPlant[]) => list.reduce((n, p) => n + (p.count || 1), 0);

/**
 * What the greenhouse map draws: each greenhouse with its beds in their saved
 * order, each bed with its current plantings summed by crop, then the
 * plantings that are not in any bed.
 */
export function buildGreenhouseMap<P extends MapPlant>(plants: P[], greenhouses: Greenhouse[]): GreenhouseMap<P> {
  const groups = groupByBed(plants, greenhouses);
  const byBed = new Map(groups.filter(g => g.bedId).map(g => [g.bedId!, g.plants]));
  const unplaced = groups.find(g => g.bedId === null)?.plants ?? [];
  return {
    greenhouses: greenhouses.map(g => ({
      id: g.id,
      name: g.name,
      beds: g.beds.map(b => {
        const inBed = byBed.get(b.id) ?? [];
        return { id: b.id, name: b.name, plantings: inBed, crops: cropsOf(inBed), plants: sum(inBed) };
      }),
    })),
    notPlaced: unplaced.length
      ? { id: 'not-placed', name: '', plantings: unplaced, crops: cropsOf(unplaced), plants: sum(unplaced) }
      : null,
  };
}

/** One drawn plant in a bed: which crop, and a stable key for the list. */
export interface MapSpot<P> { key: string; plant: P; }

/**
 * The plants to draw in a bed, one per plant, crops kept together (biggest
 * first) so a bed reads like rows. At most `cap` are drawn; `more` is the rest.
 * Each crop gets a fair share of the space so a small crop is never pushed out.
 */
export function bedSpots<P extends MapPlant>(bed: Pick<MapBed<P>, 'crops' | 'plants'>, cap: number): { spots: MapSpot<P>[]; more: number } {
  const shares = bed.crops.map(c => ({ c, n: 0 }));
  let left = Math.min(cap, bed.plants);
  // Round-robin one plant at a time, so every crop shows before any crop gets a second.
  while (left > 0) {
    let placed = false;
    for (const s of shares) {
      if (left > 0 && s.n < s.c.plants) { s.n++; left--; placed = true; }
    }
    if (!placed) break;
  }
  const spots = shares.flatMap(s => Array.from({ length: s.n }, (_, i) => ({ key: `${s.c.key}-${i}`, plant: s.c.plant })));
  return { spots, more: bed.plants - spots.length };
}

/** Totals per crop across all plantings, most plants first: the map's legend. */
export function cropTotals<P extends MapPlant>(plants: P[]): MapCrop<P>[] {
  return cropsOf(plants);
}
