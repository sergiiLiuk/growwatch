import { describe, expect, it } from 'vitest';
import { createUser, exec, firstError } from './helpers';
import { PlantReminder, SmartTip } from '../src/models';

const ADD = `mutation($name: String!) { addPlant(name: $name, type: LETTUCE, plantedDate: "2026-04-01", count: 1) { id } }`;
const add = async (user: any, name: string) => (await exec(ADD, { name }, user)).data.addPlant.id as string;
const LIST = `query { plants(includeArchived: true) { id archived archivedAt } }`;

describe('history backend', () => {
    it('setPlantArchived sets archivedAt and restore clears it', async () => {
        const a = await createUser('a@test.dk');
        const id = await add(a, 'L1');
        const before = Date.now();
        const arch = await exec(`mutation($id: String!) { setPlantArchived(id: $id, archived: true) { archivedAt } }`, { id }, a);
        expect(new Date(arch.data.setPlantArchived.archivedAt).getTime()).toBeGreaterThanOrEqual(before - 1000);
        const restored = await exec(`mutation($id: String!) { setPlantArchived(id: $id, archived: false) { archivedAt } }`, { id }, a);
        expect(restored.data.setPlantArchived.archivedAt).toBeNull();
    });

    it('archivePlantWithSummary sets archivedAt', async () => {
        const a = await createUser('a@test.dk');
        const id = await add(a, 'L1');
        const res = await exec(
            `mutation($id: String!) { archivePlantWithSummary(id: $id, summary: { taste: 4, fertility: 3, recommendation: "yes" }) { archivedAt harvestSummary { taste } } }`,
            { id }, a,
        );
        expect(res.errors).toBeUndefined();
        expect(res.data.archivePlantWithSummary.archivedAt).toEqual(expect.any(String));
    });

    it('archivePlants archives only the caller\'s active plants and returns the count', async () => {
        const a = await createUser('a@test.dk');
        const b = await createUser('b@test.dk');
        const a1 = await add(a, 'L1');
        const a2 = await add(a, 'L2');
        const b1 = await add(b, 'B1');
        const res = await exec(`mutation($ids: [String!]!) { archivePlants(ids: $ids) }`, { ids: [a1, a2, b1, 'not-an-id'] }, a);
        expect(res.errors).toBeUndefined();
        expect(res.data.archivePlants).toBe(2);
        const mine = (await exec(LIST, {}, a)).data.plants;
        expect(mine.every((p: any) => p.archived && p.archivedAt)).toBe(true);
        const theirs = (await exec(LIST, {}, b)).data.plants;
        expect(theirs[0].archived).toBe(false);
        const again = await exec(`mutation($ids: [String!]!) { archivePlants(ids: $ids) }`, { ids: [a1] }, a);
        expect(again.data.archivePlants).toBe(0);
    });

    it('removePlant also deletes reminders and smart tips', async () => {
        const a = await createUser('a@test.dk');
        const id = await add(a, 'L1');
        await PlantReminder.create({ plantId: id, userId: a.userId, actionType: 'water', intervalDays: 2, nextDueAt: new Date(), enabled: true });
        await SmartTip.create({ plantId: id, userId: a.userId, text: 't', source: 'stub', generatedAt: new Date() });
        await exec(`mutation($id: String!) { removePlant(id: $id) }`, { id }, a);
        expect(await PlantReminder.countDocuments({ plantId: id })).toBe(0);
        expect(await SmartTip.countDocuments({ plantId: id })).toBe(0);
    });
});

const ARCHIVE = `mutation($id: String!, $summary: HarvestSummaryInput) {
  archivePlantWithSummary(id: $id, summary: $summary) {
    archived archivedAt harvestSummary { taste fertility recommendation notes }
  }
}`;
const RATE = `mutation($id: String!, $summary: HarvestSummaryInput!) {
  setHarvestSummary(id: $id, summary: $summary) {
    archived archivedAt harvestSummary { taste fertility recommendation notes }
  }
}`;

describe('optional harvest summary (pass 3B)', () => {
    it('archives without a summary', async () => {
        const a = await createUser('a@test.dk');
        const id = await add(a, 'L1');
        const res = await exec(ARCHIVE, { id }, a);
        expect(res.errors).toBeUndefined();
        expect(res.data.archivePlantWithSummary).toMatchObject({ archived: true, harvestSummary: null });
        expect(res.data.archivePlantWithSummary.archivedAt).toEqual(expect.any(String));
    });

    it('stores only the fields that were given', async () => {
        const a = await createUser('a@test.dk');
        const id = await add(a, 'L1');
        const res = await exec(ARCHIVE, { id, summary: { taste: 4, notes: '  sweet  ' } }, a);
        expect(res.errors).toBeUndefined();
        expect(res.data.archivePlantWithSummary.harvestSummary).toEqual({ taste: 4, fertility: null, recommendation: null, notes: 'sweet' });
    });

    it('treats a summary with no values as none', async () => {
        const a = await createUser('a@test.dk');
        const id = await add(a, 'L1');
        const res = await exec(ARCHIVE, { id, summary: { notes: '   ' } }, a);
        expect(res.data.archivePlantWithSummary.harvestSummary).toBeNull();
    });

    it('validates the values that were given and leaves the planting active on error', async () => {
        const a = await createUser('a@test.dk');
        const id = await add(a, 'L1');
        expect(firstError(await exec(ARCHIVE, { id, summary: { fertility: 9 } }, a))).toBe('Invalid fertility rating');
        expect(firstError(await exec(ARCHIVE, { id, summary: { taste: 0 } }, a))).toBe('Invalid taste rating');
        expect(firstError(await exec(ARCHIVE, { id, summary: { recommendation: 'perhaps' } }, a))).toBe('Invalid recommendation');
        const list = (await exec(LIST, {}, a)).data.plants;
        expect(list[0].archived).toBe(false);
    });

    it('keeps an earlier summary when archived again without one', async () => {
        const a = await createUser('a@test.dk');
        const id = await add(a, 'L1');
        await exec(ARCHIVE, { id, summary: { taste: 5 } }, a);
        await exec(`mutation($id: String!) { setPlantArchived(id: $id, archived: false) { id } }`, { id }, a);
        const res = await exec(ARCHIVE, { id }, a);
        expect(res.data.archivePlantWithSummary.harvestSummary.taste).toBe(5);
    });

    it('setHarvestSummary rates an archived planting and keeps archivedAt', async () => {
        const a = await createUser('a@test.dk');
        const id = await add(a, 'L1');
        const archivedAt = (await exec(ARCHIVE, { id }, a)).data.archivePlantWithSummary.archivedAt;
        const res = await exec(RATE, { id, summary: { taste: 3, fertility: 4, recommendation: 'maybe' } }, a);
        expect(res.errors).toBeUndefined();
        expect(res.data.setHarvestSummary).toEqual({
            archived: true, archivedAt,
            harvestSummary: { taste: 3, fertility: 4, recommendation: 'maybe', notes: null },
        });
    });

    it('setHarvestSummary rejects an active planting and bad ids', async () => {
        const a = await createUser('a@test.dk');
        const id = await add(a, 'L1');
        expect(firstError(await exec(RATE, { id, summary: { taste: 1 } }, a))).toBe('Plant not archived');
        expect(firstError(await exec(RATE, { id: 'nope', summary: { taste: 1 } }, a))).toBe('Plant not found');
        expect(firstError(await exec(ARCHIVE, { id: 'nope' }, a))).toBe('Plant not found');
    });

    it('setHarvestSummary is owner-scoped', async () => {
        const a = await createUser('a@test.dk');
        const b = await createUser('b@test.dk');
        const id = await add(a, 'L1');
        await exec(ARCHIVE, { id }, a);
        expect(firstError(await exec(RATE, { id, summary: { taste: 1 } }, b))).toBe('Plant not found');
        const res = await exec(`query { plants(includeArchived: true) { harvestSummary { taste } } }`, {}, a);
        expect(res.data.plants[0].harvestSummary).toBeNull();
    });
});
