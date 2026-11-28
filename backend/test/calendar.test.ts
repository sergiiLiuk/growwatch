import { describe, expect, it } from 'vitest';
import { createUser, exec, TestUser } from './helpers';
import { PlantAction, PlantReminder } from '../src/models';

const EVENTS = `query($from: String!, $to: String!) {
  plantEvents(from: $from, to: $to) { plantId type status scheduledAt }
}`;
const RANGE = { from: '2026-12-01T00:00:00.000Z', to: '2026-12-15T00:00:00.000Z' };
const add = async (u: TestUser, name: string) =>
    (await exec(`mutation($name: String!) { addPlant(name: $name, type: LETTUCE, plantedDate: "2026-04-01", count: 1) { id } }`, { name }, u)).data.addPlant.id as string;
const remind = (u: TestUser, plantId: string, extra: Record<string, unknown> = {}) =>
    PlantReminder.create({ plantId, userId: u.userId, actionType: 'water', intervalDays: 7, notifyTime: '08:00', nextDueAt: new Date('2026-12-02T07:00:00Z'), enabled: true, ...extra });
const upcoming = (events: any[]) => events.filter(e => e.status === 'upcoming').map(e => e.scheduledAt);

describe('plantEvents (calendar)', () => {
    it('leaves archived plantings out', async () => {
        const a = await createUser('a@test.dk');
        const active = await add(a, 'Lettuce');
        const archived = await add(a, 'Old lettuce');
        await exec(`mutation($id: String!) { setPlantArchived(id: $id, archived: true) { id } }`, { id: archived }, a);
        for (const plantId of [active, archived]) {
            await remind(a, plantId);
            await PlantAction.collection.insertOne({ plantId, userId: a.userId, type: 'water', createdAt: new Date('2026-12-01T10:00:00Z') });
        }

        const res = await exec(EVENTS, RANGE, a);
        expect(res.errors).toBeUndefined();
        const events = res.data.plantEvents;
        expect(events.every((e: any) => e.plantId === active)).toBe(true);
        expect(events.filter((e: any) => e.status === 'completed')).toHaveLength(1);
        expect(upcoming(events)).toEqual(['2026-12-02T07:00:00.000Z', '2026-12-09T07:00:00.000Z']);
    });

    it('starts projections at an active snooze', async () => {
        const a = await createUser('a@test.dk');
        const plantId = await add(a, 'Lettuce');
        await remind(a, plantId, { snoozedUntil: new Date('2026-12-04T07:00:00Z') });
        const res = await exec(EVENTS, RANGE, a);
        expect(upcoming(res.data.plantEvents)).toEqual(['2026-12-04T07:00:00.000Z', '2026-12-11T07:00:00.000Z']);
    });

    it('ignores a snooze that ends before the due time', async () => {
        const a = await createUser('a@test.dk');
        const plantId = await add(a, 'Lettuce');
        await remind(a, plantId, { snoozedUntil: new Date('2026-11-30T07:00:00Z') });
        const res = await exec(EVENTS, RANGE, a);
        expect(upcoming(res.data.plantEvents)).toEqual(['2026-12-02T07:00:00.000Z', '2026-12-09T07:00:00.000Z']);
    });
});
