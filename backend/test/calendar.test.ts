import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createUser, exec, TestUser } from './helpers';
import { PlantAction, PlantReminder, UserSettings } from '../src/models';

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
    // Pin "now" so fixed reminder dates stay in the future.
    beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-10-01T00:00:00Z')); });
    afterEach(() => { vi.useRealTimers(); });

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

    it('keeps 08:00 local across the October DST change', async () => {
        const a = await createUser('a@test.dk');
        await UserSettings.create({ userId: a.userId, timezone: 'Europe/Copenhagen' });
        const plantId = await add(a, 'Lettuce');
        await PlantReminder.create({ plantId, userId: a.userId, actionType: 'water', intervalDays: 1, notifyTime: '08:00', nextDueAt: new Date('2026-10-24T06:00:00Z'), enabled: true });
        const res = await exec(EVENTS, { from: '2026-10-24T00:00:00.000Z', to: '2026-10-27T00:00:00.000Z' }, a);
        expect(upcoming(res.data.plantEvents)).toEqual(['2026-10-24T06:00:00.000Z', '2026-10-25T07:00:00.000Z', '2026-10-26T07:00:00.000Z']);
    });

    it('steps legacy reminders without a time by 24 h', async () => {
        const a = await createUser('a@test.dk');
        const plantId = await add(a, 'Lettuce');
        await PlantReminder.collection.insertOne({ plantId, userId: a.userId, actionType: 'water', intervalDays: 1, nextDueAt: new Date('2026-10-24T06:00:00Z'), enabled: true });
        const res = await exec(EVENTS, { from: '2026-10-24T00:00:00.000Z', to: '2026-10-26T12:00:00.000Z' }, a);
        expect(upcoming(res.data.plantEvents)).toEqual(['2026-10-24T06:00:00.000Z', '2026-10-25T06:00:00.000Z', '2026-10-26T06:00:00.000Z']);
    });

    it('continues at the local notify time after a snooze that starts at 14:00', async () => {
        const a = await createUser('a@test.dk');
        await UserSettings.create({ userId: a.userId, timezone: 'Europe/Copenhagen' });
        const plantId = await add(a, 'Lettuce');
        await remind(a, plantId, { intervalDays: 1, snoozedUntil: new Date('2026-12-03T13:00:00Z') });
        const res = await exec(EVENTS, { from: '2026-12-02T00:00:00.000Z', to: '2026-12-05T12:00:00.000Z' }, a);
        // 13:00Z = 14:00 CET snooze; later occurrences at 08:00 CET = 07:00Z
        expect(upcoming(res.data.plantEvents)).toEqual(['2026-12-03T13:00:00.000Z', '2026-12-04T07:00:00.000Z', '2026-12-05T07:00:00.000Z']);
    });

    it('shows an overdue short-interval reminder once, today, and nothing on past days', async () => {
        vi.setSystemTime(new Date('2026-12-08T12:00:00Z'));
        const a = await createUser('a@test.dk');
        await UserSettings.create({ userId: a.userId, timezone: 'Europe/Copenhagen' });
        const plantId = await add(a, 'Lettuce');
        await remind(a, plantId, { intervalDays: 2, nextDueAt: new Date('2026-12-03T07:00:00Z') });
        const res = await exec(EVENTS, { from: '2026-12-01T00:00:00.000Z', to: '2026-12-08T23:59:59.000Z' }, a);
        expect(upcoming(res.data.plantEvents)).toEqual(['2026-12-08T07:00:00.000Z']);
    });

    it('shows a long-interval reminder overdue since before the window once, today', async () => {
        vi.setSystemTime(new Date('2026-12-08T12:00:00Z'));
        const a = await createUser('a@test.dk');
        await UserSettings.create({ userId: a.userId, timezone: 'Europe/Copenhagen' });
        const plantId = await add(a, 'Lettuce');
        await remind(a, plantId, { intervalDays: 14, nextDueAt: new Date('2026-11-10T07:00:00Z') });
        const res = await exec(EVENTS, { from: '2026-12-07T00:00:00.000Z', to: '2026-12-13T23:59:59.000Z' }, a);
        expect(upcoming(res.data.plantEvents)).toEqual(['2026-12-08T07:00:00.000Z']);
    });
});
