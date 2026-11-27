import { describe, expect, it } from 'vitest';
import { createUser, exec, firstError } from './helpers';
import { Plant, PlantAction } from '../src/models';

const ADD = `mutation($name: String!) {
  addPlant(name: $name, type: TOMATO, plantedDate: "2026-04-01T00:00:00.000Z", count: 2) { id name code archived }
}`;
const LIST = `query { plants(includeArchived: true) { id name archived } }`;

describe('plants', () => {
    it('creates a plant with a per-type code and lists it for its owner', async () => {
        const a = await createUser('a@test.dk');
        const res = await exec(ADD, { name: 'Sungold' }, a);
        expect(res.errors).toBeUndefined();
        expect(res.data.addPlant.code).toBe('TOM-01');
        const list = await exec(LIST, {}, a);
        expect(list.data.plants.map((p: any) => p.name)).toEqual(['Sungold']);
    });

    it('scopes plants per user', async () => {
        const a = await createUser('a@test.dk');
        const b = await createUser('b@test.dk');
        const added = await exec(ADD, { name: 'Sungold' }, a);
        const id = added.data.addPlant.id;

        const listB = await exec(LIST, {}, b);
        expect(listB.data.plants).toEqual([]);

        const upd = await exec(
            `mutation($id: String!) { updatePlant(id: $id, name: "x", type: TOMATO, plantedDate: "2026-04-01", count: 1) { id } }`,
            { id }, b,
        );
        expect(firstError(upd)).toBe('Plant not found');

        const rm = await exec(`mutation($id: String!) { removePlant(id: $id) }`, { id }, b);
        expect(rm.data.removePlant).toBe(false);
    });

    it('rejects anonymous mutations', async () => {
        const res = await exec(ADD, { name: 'x' }, null);
        expect(firstError(res)).toBe('Unauthorized');
    });

    it('archives and restores a plant', async () => {
        const a = await createUser('a@test.dk');
        const id = (await exec(ADD, { name: 'Sungold' }, a)).data.addPlant.id;
        const arch = await exec(`mutation($id: String!) { setPlantArchived(id: $id, archived: true) { archived } }`, { id }, a);
        expect(arch.data.setPlantArchived.archived).toBe(true);
        const active = await exec(`query { plants { id } }`, {}, a);
        expect(active.data.plants).toEqual([]);
        const restore = await exec(`mutation($id: String!) { setPlantArchived(id: $id, archived: false) { archived } }`, { id }, a);
        expect(restore.data.setPlantArchived.archived).toBe(false);
    });

    it('removing a plant deletes its action log', async () => {
        const a = await createUser('a@test.dk');
        const id = (await exec(ADD, { name: 'Sungold' }, a)).data.addPlant.id;
        await exec(`mutation($id: String!) { logPlantAction(plantId: $id, type: water) { id } }`, { id }, a);
        expect(await PlantAction.countDocuments({ plantId: id })).toBe(1);
        await exec(`mutation($id: String!) { removePlant(id: $id) }`, { id }, a);
        expect(await PlantAction.countDocuments({ plantId: id })).toBe(0);
    });
});

const ADD_FULL = `mutation($type: PlantType!, $cropName: String, $variety: String, $startedFrom: StartedFrom) {
  addPlant(name: "n", type: $type, plantedDate: "2026-04-01T00:00:00.000Z", count: 3,
           cropName: $cropName, variety: $variety, startedFrom: $startedFrom) {
    id code type cropName variety startedFrom createdAt
  }
}`;
const UPDATE_FULL = `mutation($id: String!, $type: PlantType!, $cropName: String, $variety: String, $startedFrom: StartedFrom) {
  updatePlant(id: $id, name: "n2", type: $type, plantedDate: "2026-04-01", count: 3,
              cropName: $cropName, variety: $variety, startedFrom: $startedFrom) {
    id code type cropName variety startedFrom
  }
}`;
const UPDATE_BASIC = `mutation($id: String!, $type: PlantType!) {
  updatePlant(id: $id, name: "n3", type: $type, plantedDate: "2026-04-01", count: 1) {
    id type cropName variety startedFrom
  }
}`;
const LIST_FULL = `query { plants(includeArchived: true) { id name type cropName variety startedFrom createdAt } }`;

describe('plantings (pass 2 fields)', () => {
    it('stores variety and startedFrom and returns them from plants', async () => {
        const a = await createUser('a@test.dk');
        const res = await exec(ADD_FULL, { type: 'TOMATO', variety: 'Sungold', startedFrom: 'seedling' }, a);
        expect(res.errors).toBeUndefined();
        expect(res.data.addPlant).toMatchObject({ type: 'TOMATO', cropName: null, variety: 'Sungold', startedFrom: 'seedling' });
        expect(typeof res.data.addPlant.createdAt).toBe('string');
        const list = await exec(LIST_FULL, {}, a);
        expect(list.data.plants[0]).toMatchObject({ variety: 'Sungold', startedFrom: 'seedling' });
    });

    it('gives OTHER plantings an OTH code and keeps the crop name', async () => {
        const a = await createUser('a@test.dk');
        const first = await exec(ADD_FULL, { type: 'OTHER', cropName: 'Carrot' }, a);
        expect(first.errors).toBeUndefined();
        expect(first.data.addPlant).toMatchObject({ code: 'OTH-01', type: 'OTHER', cropName: 'Carrot' });
        const second = await exec(ADD_FULL, { type: 'OTHER', cropName: 'Leek' }, a);
        expect(second.data.addPlant.code).toBe('OTH-02');
    });

    it('rejects OTHER without a crop name', async () => {
        const a = await createUser('a@test.dk');
        expect(firstError(await exec(ADD_FULL, { type: 'OTHER' }, a))).toBe('plant.cropNameRequired');
        expect(firstError(await exec(ADD_FULL, { type: 'OTHER', cropName: '   ' }, a))).toBe('plant.cropNameRequired');
    });

    it('ignores cropName for listed crops', async () => {
        const a = await createUser('a@test.dk');
        const res = await exec(ADD_FULL, { type: 'BASIL', cropName: 'Something' }, a);
        expect(res.data.addPlant.cropName).toBeNull();
    });

    it('trims text, caps it at 40 characters and stores empty text as null', async () => {
        const a = await createUser('a@test.dk');
        const trimmed = await exec(ADD_FULL, { type: 'TOMATO', variety: '  Sungold  ' }, a);
        expect(trimmed.data.addPlant.variety).toBe('Sungold');
        const long = await exec(ADD_FULL, { type: 'OTHER', cropName: 'x'.repeat(50) }, a);
        expect(long.data.addPlant.cropName).toHaveLength(40);
        const empty = await exec(ADD_FULL, { type: 'TOMATO', variety: '' }, a);
        expect(empty.data.addPlant.variety).toBeNull();
    });

    it('updatePlant can change the crop and keeps the code', async () => {
        const a = await createUser('a@test.dk');
        const id = (await exec(ADD_FULL, { type: 'TOMATO' }, a)).data.addPlant.id;
        const res = await exec(UPDATE_FULL, { id, type: 'PEPPER' }, a);
        expect(res.errors).toBeUndefined();
        expect(res.data.updatePlant).toMatchObject({ type: 'PEPPER', code: 'TOM-01' });
    });

    it('updatePlant to OTHER needs a crop name, and keeps the stored one when none is sent', async () => {
        const a = await createUser('a@test.dk');
        const tomato = (await exec(ADD_FULL, { type: 'TOMATO' }, a)).data.addPlant.id;
        expect(firstError(await exec(UPDATE_FULL, { id: tomato, type: 'OTHER' }, a))).toBe('plant.cropNameRequired');

        const carrot = (await exec(ADD_FULL, { type: 'OTHER', cropName: 'Carrot' }, a)).data.addPlant.id;
        const kept = await exec(UPDATE_BASIC, { id: carrot, type: 'OTHER' }, a);
        expect(kept.errors).toBeUndefined();
        expect(kept.data.updatePlant.cropName).toBe('Carrot');
    });

    it('updatePlant away from OTHER clears the crop name', async () => {
        const a = await createUser('a@test.dk');
        const id = (await exec(ADD_FULL, { type: 'OTHER', cropName: 'Carrot' }, a)).data.addPlant.id;
        const res = await exec(UPDATE_FULL, { id, type: 'TOMATO', cropName: 'Carrot' }, a);
        expect(res.data.updatePlant).toMatchObject({ type: 'TOMATO', cropName: null });
    });

    it('updatePlant clears variety and startedFrom when sent as null, and keeps them when not sent', async () => {
        const a = await createUser('a@test.dk');
        const id = (await exec(ADD_FULL, { type: 'TOMATO', variety: 'Sungold', startedFrom: 'seed' }, a)).data.addPlant.id;
        const kept = await exec(UPDATE_BASIC, { id, type: 'TOMATO' }, a);
        expect(kept.data.updatePlant).toMatchObject({ variety: 'Sungold', startedFrom: 'seed' });
        const cleared = await exec(UPDATE_FULL, { id, type: 'TOMATO', variety: null, startedFrom: null }, a);
        expect(cleared.data.updatePlant).toMatchObject({ variety: null, startedFrom: null });
    });

    it('does not reuse a code after the crop of a planting changed', async () => {
        const a = await createUser('a@test.dk');
        const id = (await exec(ADD_FULL, { type: 'TOMATO' }, a)).data.addPlant.id;
        await exec(UPDATE_FULL, { id, type: 'PEPPER' }, a);
        const next = await exec(ADD_FULL, { type: 'TOMATO' }, a);
        expect(next.data.addPlant.code).toBe('TOM-02');
    });

    it('loads plantings created before pass 2', async () => {
        const a = await createUser('a@test.dk');
        await Plant.collection.insertOne({
            name: 'Old tomato', type: 'TOMATO', plantedDate: new Date('2026-03-01'), count: 1,
            monitored: true, archived: false, userId: a.userId,
        });
        const list = await exec(LIST_FULL, {}, a);
        expect(list.errors).toBeUndefined();
        expect(list.data.plants[0]).toMatchObject({
            name: 'Old tomato', cropName: null, variety: null, startedFrom: null, createdAt: null,
        });
    });
});
