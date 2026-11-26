import { describe, expect, it } from 'vitest';
import { createUser, exec, firstError } from './helpers';
import { PlantAction } from '../src/models';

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
