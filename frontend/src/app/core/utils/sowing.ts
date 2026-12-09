import dayjs, { Dayjs } from 'dayjs';
import type { PlantType } from '../services/plant.service';

/**
 * Sow & plant: when to sow and plant each crop, counted in weeks from the
 * outdoor last frost date. Data: docs/superpowers/specs/2026-12-05-sowing-data-draft.md (checked against
 * Frøsnapperen's Danish sowing calendar; still to be reviewed by the owner). `direct` and `plantOut` are outdoor windows;
 * a greenhouse moves them earlier (see SETUP_SHIFT_WEEKS).
 */
export interface CropSowing {
  /** Sow indoors (windowsill, propagator). */
  indoors?: [number, number];
  /** Sow straight where it grows: outdoors, or in the greenhouse. */
  direct?: [number, number];
  /** Plant out seedlings or bought plants. */
  plantOut?: [number, number];
  /** Days from planting out (or direct sowing) to the first harvest, min–max. */
  harvestDays?: [number, number];
}

export const SOWING: Partial<Record<PlantType, CropSowing>> = {
  CHILI: { indoors: [-18, -10], plantOut: [2, 4], harvestDays: [90, 150] },
  PEPPER: { indoors: [-14, -8], plantOut: [2, 4], harvestDays: [80, 120] },
  EGGPLANT: { indoors: [-14, -9], plantOut: [2, 4], harvestDays: [90, 130] },
  TOMATO: { indoors: [-10, -6], plantOut: [1, 3], harvestDays: [70, 110] },
  PHYSALIS: { indoors: [-10, -8], plantOut: [2, 4], harvestDays: [90, 120] },
  CELERY: { indoors: [-10, -7], plantOut: [1, 3], harvestDays: [100, 130] },
  CUCUMBER: { indoors: [-4, -2], plantOut: [1, 3], harvestDays: [50, 70] },
  MELON: { indoors: [-5, -3], plantOut: [2, 4], harvestDays: [80, 100] },
  WATERMELON: { indoors: [-5, -3], plantOut: [2, 4], harvestDays: [80, 100] },
  ZUCCHINI: { indoors: [-4, -2], direct: [1, 3], plantOut: [1, 3], harvestDays: [45, 60] },
  SQUASH: { indoors: [-4, -2], direct: [1, 3], plantOut: [1, 3], harvestDays: [80, 110] },
  BASIL: { indoors: [-8, -5], plantOut: [2, 4], harvestDays: [30, 60] },
  BEAN: { indoors: [-3, -1], direct: [2, 6], plantOut: [1, 3], harvestDays: [55, 70] },
  PEA: { indoors: [-14, -6], direct: [-6, -2], plantOut: [-4, -2], harvestDays: [60, 75] },
  LETTUCE: { indoors: [-12, -4], direct: [-4, 12], plantOut: [-3, 0], harvestDays: [40, 60] },
  SPINACH: { indoors: [-12, -8], direct: [-6, -2], harvestDays: [40, 50] },
  ARUGULA: { direct: [-4, 14], harvestDays: [25, 40] },
  RADISH: { direct: [-5, 10], harvestDays: [25, 35] },
  KALE: { indoors: [-14, -4], direct: [-2, 4], plantOut: [-3, 2], harvestDays: [60, 90] },
  CHARD: { indoors: [-6, -4], direct: [-2, 8], plantOut: [-1, 2], harvestDays: [50, 60] },
  PAK_CHOI: { direct: [-4, 0], harvestDays: [40, 50] },
  SPRING_ONION: { direct: [-4, 8], harvestDays: [60, 80] },
  PARSLEY: { indoors: [-10, -6], direct: [-2, 6], plantOut: [0, 3], harvestDays: [70, 90] },
  CILANTRO: { direct: [0, 12], harvestDays: [40, 55] },
  DILL: { direct: [0, 10], harvestDays: [40, 60] },
  CHIVE: { indoors: [-8, -6], direct: [-2, 6], plantOut: [0, 3], harvestDays: [80, 90] },
  OREGANO: { indoors: [-8, -6], plantOut: [1, 4], harvestDays: [80, 90] },
  THYME: { indoors: [-8, -6], plantOut: [1, 4], harvestDays: [80, 90] },
  LEMON_BALM: { indoors: [-8, -6], plantOut: [1, 4], harvestDays: [70, 90] },
  MINT: { plantOut: [0, 8] },
  ROSEMARY: { plantOut: [1, 6] },
  STRAWBERRY: { plantOut: [-4, 2], harvestDays: [60, 90] },
  GRAPES: { plantOut: [0, 4] },
  FIG: { plantOut: [0, 4] },
  PEACH: { plantOut: [0, 4] },
  POTATO: { plantOut: [-3, 2], harvestDays: [70, 110] },
  CARROT: { direct: [-4, 6], harvestDays: [70, 100] },
  BEETROOT: { direct: [-2, 6], harvestDays: [55, 80] },
  ONION: { indoors: [-12, -8], plantOut: [-4, 0], harvestDays: [90, 120] },
  GARLIC: { plantOut: [-6, -2], harvestDays: [100, 130] },
  LEEK: { indoors: [-14, -10], plantOut: [0, 4], harvestDays: [100, 150] },
  CABBAGE: { indoors: [-8, -4], plantOut: [-2, 2], harvestDays: [70, 110] },
  BROCCOLI: { indoors: [-8, -4], plantOut: [-2, 2], harvestDays: [60, 90] },
  CAULIFLOWER: { indoors: [-8, -5], plantOut: [-2, 2], harvestDays: [70, 100] },
  KOHLRABI: { indoors: [-8, -4], direct: [-2, 8], plantOut: [-3, 1], harvestDays: [45, 60] },
  BUSH_BEAN: { indoors: [-3, -1], direct: [2, 8], plantOut: [1, 3], harvestDays: [50, 65] },
  BROAD_BEAN: { indoors: [-10, -6], direct: [-8, -3], plantOut: [-5, -2], harvestDays: [80, 100] },
  SWEET_CORN: { indoors: [-4, -2], plantOut: [2, 4], harvestDays: [70, 100] },
  RHUBARB: { plantOut: [-6, -2] },
  RASPBERRY: { plantOut: [-6, 0] },
  CURRANT: { plantOut: [-6, -1] },
  GOOSEBERRY: { plantOut: [-6, -1] },
  BLUEBERRY: { plantOut: [-6, 0] },
};

export type GrowingSetup = 'unheated' | 'heated' | 'outdoor';
/** How many weeks earlier a greenhouse makes direct sowing and planting out. */
export const SETUP_SHIFT_WEEKS: Record<GrowingSetup, number> = { unheated: 3, heated: 6, outdoor: 0 };

export type SowStep = 'indoors' | 'direct' | 'plantOut';
export interface SowWindow {
  crop: PlantType;
  step: SowStep;
  start: Dayjs;
  /** Last day of the window (inclusive). */
  end: Dayjs;
}

/** The last frost date ("MM-DD") in a given year. */
export function lastFrostIn(year: number, mmdd: string): Dayjs {
  return dayjs(`${year}-${mmdd}`);
}

/** One crop's windows in one year, with the growing setup applied. */
export function cropWindows(crop: PlantType, mmdd: string, setup: GrowingSetup, year: number): SowWindow[] {
  const data = SOWING[crop];
  if (!data) return [];
  const lf = lastFrostIn(year, mmdd);
  const shift = SETUP_SHIFT_WEEKS[setup];
  const make = (step: SowStep, w: [number, number] | undefined, s: number): SowWindow[] =>
    w ? [{ crop, step, start: lf.add(w[0] - s, 'week'), end: lf.add(w[1] - s, 'week').add(6, 'day') }] : [];
  return [...make('indoors', data.indoors, 0), ...make('direct', data.direct, shift), ...make('plantOut', data.plantOut, shift)];
}

export interface SowingOverview {
  /** Sowing (indoors or direct) open today. */
  sowNow: SowWindow[];
  /** Sowing that opens within the next 4 weeks. */
  sowSoon: SowWindow[];
  /** Planting out open today or opening within 4 weeks. */
  plantOut: SowWindow[];
  /** When nothing is open or near: the next window to open. */
  next: SowWindow | null;
}

/** Days ahead that count as "coming up". */
export const SOON_DAYS = 28;

/**
 * Groups this year's and next year's windows around `today`. Crops in `mine`
 * (the grower's own) come first, then the rest by start date.
 */
export function sowingOverview(mmdd: string, setup: GrowingSetup, today: Dayjs, mine: ReadonlySet<PlantType> = new Set()): SowingOverview {
  const day = today.startOf('day');
  const soon = day.add(SOON_DAYS, 'day');
  const crops = Object.keys(SOWING) as PlantType[];
  const all = [day.year(), day.year() + 1].flatMap(y => crops.flatMap(c => cropWindows(c, mmdd, setup, y)));
  const open = (w: SowWindow) => !w.start.isAfter(day) && !w.end.isBefore(day);
  const opening = (w: SowWindow) => w.start.isAfter(day) && !w.start.isAfter(soon);
  const order = (a: SowWindow, b: SowWindow) =>
    Number(mine.has(b.crop)) - Number(mine.has(a.crop)) || a.start.valueOf() - b.start.valueOf();
  const isSow = (w: SowWindow) => w.step !== 'plantOut';
  const sowNow = all.filter(w => isSow(w) && open(w)).sort(order);
  const sowSoon = all.filter(w => isSow(w) && opening(w)).sort(order);
  const plantOut = all.filter(w => !isSow(w) && (open(w) || opening(w))).sort(order);
  const next = sowNow.length || sowSoon.length || plantOut.length
    ? null
    : all.filter(w => w.start.isAfter(day)).sort((a, b) => a.start.valueOf() - b.start.valueOf())[0] ?? null;
  return { sowNow, sowSoon, plantOut, next };
}

/** 0–1: how far today is through an open window. */
export function windowProgress(w: SowWindow, today: Dayjs): number {
  const total = w.end.diff(w.start, 'day') + 1;
  return Math.min(1, Math.max(0, (today.startOf('day').diff(w.start, 'day') + 1) / total));
}

/** Whole weeks left in an open window (0 = ends this week). */
export function weeksLeft(w: SowWindow, today: Dayjs): number {
  return Math.max(0, Math.floor(w.end.diff(today.startOf('day'), 'day') / 7));
}

export interface YearSegment { kind: SowStep | 'harvest'; from: number; to: number }

/**
 * A crop's year as segments of 0–1 (1 January to 31 December), for the year view.
 * Harvest runs from planting out (or direct sowing, or indoor sowing) plus the shortest
 * harvest time to the window's end plus the longest, clipped to the year.
 */
export function yearSegments(crop: PlantType, mmdd: string, setup: GrowingSetup, year: number): YearSegment[] {
  const start = dayjs(`${year}-01-01`);
  const days = start.add(1, 'year').diff(start, 'day');
  const pos = (d: Dayjs) => Math.min(1, Math.max(0, d.diff(start, 'day') / days));
  const wins = cropWindows(crop, mmdd, setup, year);
  const segs: YearSegment[] = wins.map(w => ({ kind: w.step, from: pos(w.start), to: pos(w.end.add(1, 'day')) }));
  const h = SOWING[crop]?.harvestDays;
  const base = wins.find(w => w.step === 'plantOut') ?? wins.find(w => w.step === 'direct') ?? wins.find(w => w.step === 'indoors');
  if (h && base) {
    const from = pos(base.start.add(h[0], 'day'));
    const to = pos(base.end.add(h[1], 'day'));
    if (to > from) segs.push({ kind: 'harvest', from, to });
  }
  return segs;
}

/** Crops with sowing data, for the year view. */
export const SOWING_CROPS = Object.keys(SOWING) as PlantType[];
