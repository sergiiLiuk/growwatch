import dayjs, { Dayjs } from 'dayjs';
import type { PlantType, StartedFrom } from '../services/plant.service';
import { SOWING } from './sowing';

/**
 * Growing progress for one planting: how far it is from planting to its first harvest.
 * The estimate counts the crop's typical days to harvest (sowing.ts, or the seed packet's
 * number when the grower entered one) from the right starting point, which the grower can
 * sharpen by marking when the seeds sprouted and when the seedlings were planted out.
 */
export type GrowthStage = 'notStarted' | 'sprouting' | 'growing' | 'soon' | 'ready' | 'late' | 'harvesting';

/** What the harvest window counts from. */
export type GrowthAnchor =
  /** The day the grower marked as planted out. */
  | 'plantedOut'
  /** Sown straight where it grows: the sowing day. */
  | 'sown'
  /** Sown indoors, not marked as planted out yet: sowing day plus the usual raising time. */
  | 'raising'
  /** Bought or raised plants: the planting day. */
  | 'planted';

export interface GrowthInput {
  type: PlantType;
  startedFrom: StartedFrom | null;
  plantedDate: Date;
  sproutedDate: Date | null;
  plantedOutDate: Date | null;
  /** From the seed packet; overrides the crop's typical range. */
  daysToHarvest: number | null;
  /** The first harvest logged for this planting, if any. */
  firstHarvest: Date | null;
}

export interface GrowthView {
  stage: GrowthStage;
  /** Days since sowing or planting, counting that day as day 1 (0 or less before it). */
  day: number;
  /** First-harvest window; null when the crop has no data and no packet number was entered. */
  window: { from: Dayjs; to: Dayjs } | null;
  /** 0–1: today's place on the bar, which runs from planting to the end of the window. */
  progress: number;
  /** 0–1: where the harvest window starts on the bar. */
  windowStart: number;
  /** Where the days in `harvestDays` are counted from, and that day. */
  anchor: GrowthAnchor;
  anchorDate: Dayjs;
  /** The days to first harvest used, and where they came from. */
  harvestDays: [number, number] | null;
  source: 'packet' | 'crop' | null;
  /** The one milestone worth asking about now. */
  ask: 'sprouted' | 'plantedOut' | null;
}

/** Days after the window opens that still count as "harvest soon" before it (two weeks ahead). */
export const SOON_BEFORE_DAYS = 14;
/** Days a packet number is stretched by: packets give one number, real plants vary. */
export const PACKET_SPREAD_DAYS = 7;
/** Seeds not marked as sprouted after this many days stop asking (they did or they didn't). */
export const ASK_SPROUTED_UNTIL_DAY = 30;

const mid = (r: [number, number]) => (r[0] + r[1]) / 2;

/** Usual days from sowing indoors to planting out, for crops raised indoors only. */
export function raisingDays(type: PlantType): number | null {
  const d = SOWING[type];
  if (!d?.indoors || !d.plantOut || d.direct) return null;
  return Math.round((mid(d.plantOut) - mid(d.indoors)) * 7);
}

export function growthView(input: GrowthInput, today: Dayjs = dayjs()): GrowthView {
  const day0 = today.startOf('day');
  const planted = dayjs(input.plantedDate).startOf('day');
  const day = day0.diff(planted, 'day') + 1;
  const fromSeed = input.startedFrom === 'seed';
  const raising = fromSeed ? raisingDays(input.type) : null;

  let anchor: GrowthAnchor = fromSeed ? 'sown' : 'planted';
  let anchorDate = planted;
  if (input.plantedOutDate) {
    anchor = 'plantedOut';
    anchorDate = dayjs(input.plantedOutDate).startOf('day');
  } else if (raising !== null) {
    anchor = 'raising';
    anchorDate = planted.add(raising, 'day');
  }

  const packet = input.daysToHarvest;
  const crop = SOWING[input.type]?.harvestDays ?? null;
  const harvestDays: [number, number] | null = packet ? [packet, packet + PACKET_SPREAD_DAYS] : crop;
  const source = packet ? 'packet' : crop ? 'crop' : null;
  const window = harvestDays ? { from: anchorDate.add(harvestDays[0], 'day'), to: anchorDate.add(harvestDays[1], 'day') } : null;

  const harvested = !!input.firstHarvest;
  let ask: GrowthView['ask'] = null;
  if (fromSeed && !harvested && day >= 1) {
    if (!input.sproutedDate && !input.plantedOutDate && day <= ASK_SPROUTED_UNTIL_DAY) ask = 'sprouted';
    else if (raising !== null && !input.plantedOutDate) ask = 'plantedOut';
  }

  let stage: GrowthStage;
  if (harvested) stage = 'harvesting';
  else if (day < 1) stage = 'notStarted';
  else if (ask === 'sprouted') stage = 'sprouting';
  else if (!window || day0.isBefore(window.from.subtract(SOON_BEFORE_DAYS, 'day'))) stage = 'growing';
  else if (day0.isBefore(window.from)) stage = 'soon';
  else if (!day0.isAfter(window.to)) stage = 'ready';
  else stage = 'late';

  const span = window ? Math.max(1, window.to.diff(planted, 'day')) : 1;
  const clamp = (n: number) => Math.min(1, Math.max(0, n));
  const progress = harvested ? 1 : window ? clamp(day0.diff(planted, 'day') / span) : 0;
  const windowStart = window ? clamp(window.from.diff(planted, 'day') / span) : 1;

  return { stage, day, window, progress, windowStart, anchor, anchorDate, harvestDays, source, ask };
}
