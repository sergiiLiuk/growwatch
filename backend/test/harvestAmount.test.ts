import { describe, expect, it } from 'vitest';
import { createUser, exec, firstError } from './helpers';
import { cleanHarvestAmount } from '../src/modules/plants/harvestAmount';
import { plantCodePrefix, PLANT_TYPES } from '../src/plantTypes';

const ADD = `mutation { addPlant(name: "T", type: TOMATO, plantedDate: "2026-04-01", count: 1) { id } }`;
const LOG = `mutation($id: String!, $type: PlantActionType!, $amount: Float, $unit: HarvestUnit) {
  logPlantAction(plantId: $id, type: $type, amount: $amount, unit: $unit) { id amount unit }
}`;
const TOTALS = `query { plants { id harvestTotals { unit total } } }`;

describe('cleanHarvestAmount', () => {
    it('accepts no amount, whole counts and kg to 3 decimals', () => {
        expect(cleanHarvestAmount('harvest', null, null)).toBeNull();
        expect(cleanHarvestAmount('harvest', 12, 'count')).toEqual({ amount: 12, unit: 'count' });
        expect(cleanHarvestAmount('harvest', 1.23456, 'kg')).toEqual({ amount: 1.235, unit: 'kg' });
    });
    it('rejects bad amounts and non-harvest entries', () => {
        expect(() => cleanHarvestAmount('water', 1, 'count')).toThrow('plant.amountOnlyForHarvest');
        expect(() => cleanHarvestAmount('harvest', 1.5, 'count')).toThrow('plant.invalidHarvestAmount');
        expect(() => cleanHarvestAmount('harvest', 0, 'kg')).toThrow('plant.invalidHarvestAmount');
        expect(() => cleanHarvestAmount('harvest', 10000, 'kg')).toThrow('plant.invalidHarvestAmount');
        expect(() => cleanHarvestAmount('harvest', 1, 'lb')).toThrow('plant.invalidHarvestUnit');
    });
});

describe('plant code prefixes', () => {
    it('are unique per crop', () => {
        const prefixes = PLANT_TYPES.map(plantCodePrefix);
        expect(new Set(prefixes).size).toBe(prefixes.length);
    });
});

describe('harvest amounts', () => {
    it('logs amounts and sums them per planting and unit', async () => {
        const a = await createUser('a@test.dk');
        const id = (await exec(ADD, {}, a)).data.addPlant.id;
        await exec(LOG, { id, type: 'harvest', amount: 12, unit: 'count' }, a);
        await exec(LOG, { id, type: 'harvest', amount: 0.5, unit: 'kg' }, a);
        await exec(LOG, { id, type: 'harvest', amount: 0.25, unit: 'kg' }, a);
        await exec(LOG, { id, type: 'harvest' }, a);
        const res = await exec(TOTALS, {}, a);
        expect(res.data.plants[0].harvestTotals).toEqual([{ unit: 'count', total: 12 }, { unit: 'kg', total: 0.75 }]);
    });

    it('refuses an amount on a non-harvest entry', async () => {
        const a = await createUser('a@test.dk');
        const id = (await exec(ADD, {}, a)).data.addPlant.id;
        expect(firstError(await exec(LOG, { id, type: 'water', amount: 2, unit: 'count' }, a))).toBe('plant.amountOnlyForHarvest');
    });

    it('edits and clears an amount, only for the owner', async () => {
        const a = await createUser('a@test.dk');
        const b = await createUser('b@test.dk');
        const id = (await exec(ADD, {}, a)).data.addPlant.id;
        const actionId = (await exec(LOG, { id, type: 'harvest', amount: 3, unit: 'count' }, a)).data.logPlantAction.id;
        const UPDATE = `mutation($id: String!, $amount: Float, $unit: HarvestUnit) { updatePlantAction(id: $id, amount: $amount, unit: $unit) { amount unit } }`;
        expect(firstError(await exec(UPDATE, { id: actionId, amount: 1, unit: 'kg' }, b))).toBe('plant.actionNotFound');
        expect((await exec(UPDATE, { id: actionId, amount: 1.2, unit: 'kg' }, a)).data.updatePlantAction).toEqual({ amount: 1.2, unit: 'kg' });
        expect((await exec(UPDATE, { id: actionId, amount: null, unit: null }, a)).data.updatePlantAction).toEqual({ amount: null, unit: null });
    });
});
