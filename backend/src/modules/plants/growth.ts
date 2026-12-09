export interface GrowthArgs {
    sproutedDate?: string | null;
    plantedOutDate?: string | null;
    daysToHarvest?: number | null;
}

/** A milestone may be dated at most this far ahead (time zones). */
const FUTURE_SLACK_MS = 36 * 60 * 60 * 1000;

function milestone(value: string | null | undefined, now: Date): Date | null {
    if (value === null || value === undefined || value === '') return null;
    const d = new Date(value);
    if (Number.isNaN(d.getTime()) || d.getTime() > now.getTime() + FUTURE_SLACK_MS || d.getFullYear() < 2000) {
        throw new Error('plant.invalidGrowthDate');
    }
    return d;
}

/** Turns setPlantGrowth arguments into a Mongo update; null or missing clears a field. */
export function cleanGrowth(args: GrowthArgs, now: Date = new Date()): { $set: Record<string, unknown>; $unset: Record<string, ''> } {
    const $set: Record<string, unknown> = {};
    const $unset: Record<string, ''> = {};
    const sprouted = milestone(args.sproutedDate, now);
    const plantedOut = milestone(args.plantedOutDate, now);
    const days = args.daysToHarvest ?? null;
    if (days !== null && (!Number.isInteger(days) || days < 1 || days > 365)) throw new Error('plant.invalidDaysToHarvest');
    if (sprouted) $set.sproutedDate = sprouted; else $unset.sproutedDate = '';
    if (plantedOut) $set.plantedOutDate = plantedOut; else $unset.plantedOutDate = '';
    if (days !== null) $set.daysToHarvest = days; else $unset.daysToHarvest = '';
    return { $set, $unset };
}
