import { describe, expect, it } from 'vitest';
import { createUser, exec, firstError } from './helpers';
import { cleanGrowth } from '../src/modules/plants/growth';

const ADD = `mutation { addPlant(name: "T", type: TOMATO, plantedDate: "2026-03-01", count: 1, startedFrom: seed) { id } }`;
const SET = `mutation($id: String!, $s: String, $o: String, $d: Int) {
  setPlantGrowth(id: $id, sproutedDate: $s, plantedOutDate: $o, daysToHarvest: $d) { id sproutedDate plantedOutDate daysToHarvest }
}`;
const NOW = new Date('2026-06-01T10:00:00Z');

describe('cleanGrowth', () => {
    it('sets given values and clears missing ones', () => {
        expect(cleanGrowth({ sproutedDate: '2026-03-08', daysToHarvest: 75 }, NOW)).toEqual({
            $set: { sproutedDate: new Date('2026-03-08'), daysToHarvest: 75 },
            $unset: { plantedOutDate: '' },
        });
    });
    it('rejects future dates and impossible day counts', () => {
        expect(() => cleanGrowth({ plantedOutDate: '2026-06-10' }, NOW)).toThrow('plant.invalidGrowthDate');
        expect(() => cleanGrowth({ sproutedDate: 'nope' }, NOW)).toThrow('plant.invalidGrowthDate');
        expect(() => cleanGrowth({ daysToHarvest: 0 }, NOW)).toThrow('plant.invalidDaysToHarvest');
        expect(() => cleanGrowth({ daysToHarvest: 12.5 }, NOW)).toThrow('plant.invalidDaysToHarvest');
        expect(() => cleanGrowth({ daysToHarvest: 400 }, NOW)).toThrow('plant.invalidDaysToHarvest');
    });
});

describe('setPlantGrowth', () => {
    it('saves and clears growth details on the owner\'s planting only', async () => {
        const a = await createUser('a@test.dk');
        const b = await createUser('b@test.dk');
        const id = (await exec(ADD, {}, a)).data.addPlant.id;
        const saved = (await exec(SET, { id, s: '2026-03-08', o: '2026-05-01', d: 75 }, a)).data.setPlantGrowth;
        expect(saved.sproutedDate).toContain('2026-03-08');
        expect(saved.plantedOutDate).toContain('2026-05-01');
        expect(saved.daysToHarvest).toBe(75);
        const cleared = (await exec(SET, { id, s: '2026-03-08' }, a)).data.setPlantGrowth;
        expect(cleared.plantedOutDate).toBeNull();
        expect(cleared.daysToHarvest).toBeNull();
        expect(firstError(await exec(SET, { id, d: 60 }, b))).toBe('plant.notFound');
    });
});
