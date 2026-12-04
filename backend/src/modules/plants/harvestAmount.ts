import { HARVEST_UNITS, HarvestUnit, PlantAction } from '../../models';

export const MAX_HARVEST_AMOUNT = 9999;

export interface CleanHarvestAmount {
    amount: number;
    unit: HarvestUnit;
}

/**
 * Validates an optional harvest amount. Returns null when no amount was sent.
 * An amount is only allowed on harvest entries, must be above 0 and at most
 * 9999; a count is a whole number, kg is kept to 3 decimals.
 */
export function cleanHarvestAmount(
    type: string,
    amount: number | null | undefined,
    unit: string | null | undefined,
): CleanHarvestAmount | null {
    if (amount === null || amount === undefined) return null;
    if (type !== 'harvest') throw new Error('plant.amountOnlyForHarvest');
    if (!unit || !HARVEST_UNITS.includes(unit as HarvestUnit)) throw new Error('plant.invalidHarvestUnit');
    if (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0 || amount > MAX_HARVEST_AMOUNT) {
        throw new Error('plant.invalidHarvestAmount');
    }
    if (unit === 'count') {
        if (!Number.isInteger(amount)) throw new Error('plant.invalidHarvestAmount');
        return { amount, unit };
    }
    return { amount: Math.round(amount * 1000) / 1000, unit: unit as HarvestUnit };
}

export interface HarvestTotal {
    unit: HarvestUnit;
    total: number;
}

/** Harvest totals per planting, per unit (count first, then kg). */
export async function harvestTotalsFor(userId: string, plantIds: string[]): Promise<Map<string, HarvestTotal[]>> {
    const out = new Map<string, HarvestTotal[]>();
    if (plantIds.length === 0) return out;
    const rows = await PlantAction.aggregate([
        { $match: { userId, plantId: { $in: plantIds }, type: 'harvest', amount: { $gt: 0 }, unit: { $in: HARVEST_UNITS } } },
        { $group: { _id: { plantId: '$plantId', unit: '$unit' }, total: { $sum: '$amount' } } },
    ]);
    for (const r of rows) {
        const list = out.get(r._id.plantId) ?? [];
        list.push({ unit: r._id.unit, total: Math.round(r.total * 1000) / 1000 });
        out.set(r._id.plantId, list);
    }
    for (const list of out.values()) list.sort((a, b) => HARVEST_UNITS.indexOf(a.unit) - HARVEST_UNITS.indexOf(b.unit));
    return out;
}

