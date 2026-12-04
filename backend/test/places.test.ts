import { describe, expect, it } from 'vitest';
import { createUser, exec, firstError } from './helpers';
import { Plant } from '../src/models';

const LIST = `query { greenhouses { id name beds { id name order } } }`;
const ADD_BED = `mutation($name: String!, $g: String) { addBed(name: $name, greenhouseId: $g) { id greenhouseId name order } }`;
const ADD_PLANT = `mutation($bed: String) { addPlant(name: "T", type: TOMATO, plantedDate: "2026-04-01", count: 1, bedId: $bed) { id bedId } }`;

describe('greenhouses and beds', () => {
    it('creates a first greenhouse with the first bed and keeps bed order', async () => {
        const a = await createUser('a@test.dk');
        const b1 = (await exec(ADD_BED, { name: 'Bed 1' }, a)).data.addBed;
        const b2 = (await exec(ADD_BED, { name: '  Bed   2 ' }, a)).data.addBed;
        expect(b2.greenhouseId).toBe(b1.greenhouseId);
        const list = (await exec(LIST, {}, a)).data.greenhouses;
        expect(list).toHaveLength(1);
        expect(list[0].name).toBe('My greenhouse');
        expect(list[0].beds.map((b: any) => b.name)).toEqual(['Bed 1', 'Bed 2']);

        const re = await exec(`mutation($g: String!, $ids: [String!]!) { reorderBeds(greenhouseId: $g, ids: $ids) { name order } }`, { g: b1.greenhouseId, ids: [b2.id] }, a);
        expect(re.data.reorderBeds.map((b: any) => b.name)).toEqual(['Bed 2', 'Bed 1']);
    });

    it('rejects empty names and other users’ beds', async () => {
        const a = await createUser('a@test.dk');
        const b = await createUser('b@test.dk');
        expect(firstError(await exec(ADD_BED, { name: '   ' }, a))).toBe('place.nameRequired');
        const bed = (await exec(ADD_BED, { name: 'Bed' }, a)).data.addBed;
        expect(firstError(await exec(ADD_PLANT, { bed: bed.id }, b))).toBe('place.notFound');
        expect(firstError(await exec(`mutation($id: String!) { removeBed(id: $id) }`, { id: bed.id }, b))).toBe('place.notFound');
        expect((await exec(LIST, {}, b)).data.greenhouses).toEqual([]);
    });

    it('places, moves and unplaces plantings; removing a bed keeps its plantings', async () => {
        const a = await createUser('a@test.dk');
        const bed1 = (await exec(ADD_BED, { name: 'Bed 1' }, a)).data.addBed;
        const bed2 = (await exec(ADD_BED, { name: 'Bed 2' }, a)).data.addBed;
        const p = (await exec(ADD_PLANT, { bed: bed1.id }, a)).data.addPlant;
        expect(p.bedId).toBe(bed1.id);

        const moved = await exec(`mutation($ids: [String!]!, $bed: String) { movePlants(ids: $ids, bedId: $bed) }`, { ids: [p.id], bed: bed2.id }, a);
        expect(moved.data.movePlants).toBe(1);
        expect((await Plant.findById(p.id).lean())!.bedId).toBe(bed2.id);

        await exec(`mutation($id: String!) { removeBed(id: $id) }`, { id: bed2.id }, a);
        const after = await Plant.findById(p.id).lean();
        expect(after).not.toBeNull();
        expect(after!.bedId).toBeUndefined();
    });

    it('removing a greenhouse removes its beds and unplaces their plantings', async () => {
        const a = await createUser('a@test.dk');
        const bed = (await exec(ADD_BED, { name: 'Bed' }, a)).data.addBed;
        const p = (await exec(ADD_PLANT, { bed: bed.id }, a)).data.addPlant;
        await exec(`mutation($id: String!) { removeGreenhouse(id: $id) }`, { id: bed.greenhouseId }, a);
        expect((await exec(LIST, {}, a)).data.greenhouses).toEqual([]);
        expect((await Plant.findById(p.id).lean())!.bedId).toBeUndefined();
    });
});
