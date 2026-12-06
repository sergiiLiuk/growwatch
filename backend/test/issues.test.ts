import { describe, expect, it } from 'vitest';
import { Plant, PlantIssue } from '../src/models';
import { cascadeDeleteUser } from '../src/modules/account/resolvers';
import { exportUserData } from '../src/modules/account/resolvers';
import { createUser, exec, firstError } from './helpers';

const FIELDS = 'id plantId key customName symptoms status startedAt resolvedAt followUpAt notes { at text }';
const REPORT = `mutation($p: String!, $k: String!, $s: [String!], $c: String) { reportPlantIssue(plantId: $p, key: $k, symptoms: $s, customName: $c) { ${FIELDS} } }`;

async function plantFor(userId: string, name = 'Tomatoes') {
    return (await Plant.create({ userId, name, type: 'TOMATO', plantedDate: new Date('2026-11-01'), count: 1 }))._id.toString();
}

describe('plant problems', () => {
    it('reports a problem as open with a follow-up in 3 days, and lists it', async () => {
        const a = await createUser('a@test.dk');
        const p = await plantFor(a.userId);
        const res = await exec(REPORT, { p, k: 'powdery_mildew', s: ['white_powder', 'curled_leaves'] }, a);
        expect(res.errors).toBeUndefined();
        const i = res.data.reportPlantIssue;
        expect(i).toMatchObject({ plantId: p, key: 'powdery_mildew', status: 'open', symptoms: ['white_powder', 'curled_leaves'], notes: [], resolvedAt: null });
        const days = (new Date(i.followUpAt).getTime() - new Date(i.startedAt).getTime()) / 86_400_000;
        expect(days).toBeCloseTo(3, 1);
        const list = await exec(`query($p: String) { plantIssues(plantId: $p) { id key } }`, { p }, a);
        expect(list.data.plantIssues).toEqual([{ id: i.id, key: 'powdery_mildew' }]);
    });

    it('needs a name for "other", rejects bad keys, and only works on your own plants', async () => {
        const a = await createUser('a@test.dk');
        const b = await createUser('b@test.dk');
        const p = await plantFor(a.userId);
        expect(firstError(await exec(REPORT, { p, k: 'other' }, a))).toBe('issue.nameRequired');
        const other = await exec(REPORT, { p, k: 'other', c: '  Strange   spots ' }, a);
        expect(other.data.reportPlantIssue).toMatchObject({ key: 'other', customName: 'Strange spots' });
        expect(firstError(await exec(REPORT, { p, k: 'Bad Key!' }, a))).toBe('issue.invalidKey');
        expect(firstError(await exec(REPORT, { p, k: 'aphids' }, b))).toBe('plant.notFound');
        expect(firstError(await exec(REPORT, { p, k: 'aphids' }, null))).toBe('Unauthorized');
    });

    it('adds trimmed notes within limits, resolves and reopens, and postpones the follow-up', async () => {
        const a = await createUser('a@test.dk');
        const p = await plantFor(a.userId);
        const id = (await exec(REPORT, { p, k: 'aphids' }, a)).data.reportPlantIssue.id;
        const note = await exec(`mutation($id: String!, $t: String!) { addPlantIssueNote(id: $id, text: $t) { notes { text } } }`, { id, t: '  Removed leaves  ' }, a);
        expect(note.data.addPlantIssueNote.notes).toEqual([{ text: 'Removed leaves' }]);
        expect(firstError(await exec(`mutation($id: String!) { addPlantIssueNote(id: $id, text: "   ") { id } }`, { id }, a))).toBe('issue.noteRequired');

        const resolved = await exec(`mutation($id: String!) { setPlantIssueStatus(id: $id, status: "resolved") { status resolvedAt followUpAt } }`, { id }, a);
        expect(resolved.data.setPlantIssueStatus).toMatchObject({ status: 'resolved', followUpAt: null });
        expect(resolved.data.setPlantIssueStatus.resolvedAt).not.toBeNull();
        const reopened = await exec(`mutation($id: String!) { setPlantIssueStatus(id: $id, status: "open") { status resolvedAt followUpAt } }`, { id }, a);
        expect(reopened.data.setPlantIssueStatus).toMatchObject({ status: 'open', resolvedAt: null });
        expect(reopened.data.setPlantIssueStatus.followUpAt).not.toBeNull();
        expect(firstError(await exec(`mutation($id: String!) { setPlantIssueStatus(id: $id, status: "gone") { id } }`, { id }, a))).toBe('issue.invalidStatus');

        await PlantIssue.updateOne({ _id: id }, { followUpAt: new Date(Date.now() - 1000) });
        const later = await exec(`mutation($id: String!) { postponePlantIssueFollowUp(id: $id) { followUpAt } }`, { id }, a);
        expect(new Date(later.data.postponePlantIssueFollowUp.followUpAt).getTime()).toBeGreaterThan(Date.now() + 2 * 86_400_000);
    });

    it('caps notes at 20 and keeps one grower out of another\'s problems', async () => {
        const a = await createUser('a@test.dk');
        const b = await createUser('b@test.dk');
        const p = await plantFor(a.userId);
        const id = (await exec(REPORT, { p, k: 'aphids' }, a)).data.reportPlantIssue.id;
        for (let n = 0; n < 20; n++) await exec(`mutation($id: String!) { addPlantIssueNote(id: $id, text: "n") { id } }`, { id }, a);
        expect(firstError(await exec(`mutation($id: String!) { addPlantIssueNote(id: $id, text: "21") { id } }`, { id }, a))).toBe('issue.noteLimit');
        expect(firstError(await exec(`mutation($id: String!) { setPlantIssueStatus(id: $id, status: "resolved") { id } }`, { id }, b))).toBe('issue.notFound');
        expect((await exec(`query { plantIssues { id } }`, {}, b)).data.plantIssues).toEqual([]);
        expect((await exec(`mutation($id: String!) { removePlantIssue(id: $id) }`, { id }, a)).data.removePlantIssue).toBe(true);
    });

    it('is deleted with the plant and the account, and is in the data export', async () => {
        const a = await createUser('a@test.dk');
        const p1 = await plantFor(a.userId);
        const p2 = await plantFor(a.userId, 'Basil');
        await exec(REPORT, { p: p1, k: 'aphids' }, a);
        await exec(REPORT, { p: p2, k: 'whitefly' }, a);
        expect(((await exportUserData(a.userId)) as any).plantIssues).toHaveLength(2);
        await exec(`mutation($id: String!) { removePlant(id: $id) }`, { id: p1 }, a);
        expect(await PlantIssue.countDocuments({ userId: a.userId })).toBe(1);
        await cascadeDeleteUser(a.userId);
        expect(await PlantIssue.countDocuments({ userId: a.userId })).toBe(0);
    });

    it('gives the owner counts per problem, for superusers only', async () => {
        const admin = await createUser('admin@test.dk', 'superuser');
        const a = await createUser('a@test.dk');
        const p = await plantFor(a.userId);
        const first = (await exec(REPORT, { p, k: 'aphids' }, a)).data.reportPlantIssue.id;
        await exec(REPORT, { p, k: 'aphids' }, a);
        await exec(REPORT, { p, k: 'whitefly' }, a);
        await exec(`mutation($id: String!) { setPlantIssueStatus(id: $id, status: "resolved") { id } }`, { id: first }, a);
        const stats = await exec(`query { adminPlantIssueStats { key count resolved } }`, {}, admin);
        expect(stats.data.adminPlantIssueStats).toEqual([{ key: 'aphids', count: 2, resolved: 1 }, { key: 'whitefly', count: 1, resolved: 0 }]);
        expect(firstError(await exec(`query { adminPlantIssueStats { key } }`, {}, a))).toMatch(/superuser/);
    });
});
