import { describe, expect, it, vi } from 'vitest';
import { createUser, exec, TestUser } from './helpers';
import { PlantReminder, UserSettings } from '../src/models';
import { retimeOne } from '../src/modules/reminders/retime';
let failRetime = false;vi.mock('../src/modules/reminders/retime', async (orig) => {    const actual = await orig<typeof import('../src/modules/reminders/retime')>();    return { ...actual, retimeReminders: async (...args: Parameters<typeof actual.retimeReminders>) => {        if (failRetime) throw new Error('boom');        return actual.retimeReminders(...args);    } };});

const SET_ZONE = `mutation($tz: String) { updateUserSettings(timezone: $tz) { timezone } }`;
const ADD = `mutation { addPlant(name: "Basil", type: BASIL, plantedDate: "2026-04-01", count: 1) { id } }`;
const addPlant = async (u: TestUser) => (await exec(ADD, {}, u)).data.addPlant.id as string;

describe('retimeOne', () => {
    it('keeps the local date and time in the new zone', () => {
        // 2 Dec 08:00 Copenhagen (07:00Z) -> 2 Dec 08:00 Lisbon (08:00Z)
        expect(retimeOne(new Date('2026-12-02T07:00:00Z'), '08:00', 'Europe/Copenhagen', 'Europe/Lisbon').toISOString()).toBe('2026-12-02T08:00:00.000Z');
    });
    it('uses the new zone offset on a DST date', () => {
        // 25 Oct 08:00 CET Copenhagen (07:00Z) -> 25 Oct 08:00 New York (EDT, 12:00Z)
        expect(retimeOne(new Date('2026-10-25T07:00:00Z'), '08:00', 'Europe/Copenhagen', 'America/New_York').toISOString()).toBe('2026-10-25T12:00:00.000Z');
    });
});

describe('updateUserSettings timezone change', () => {
    it('re-times enabled reminders and leaves legacy rows alone', async () => {
        const a = await createUser('a@test.dk');
        await UserSettings.create({ userId: a.userId, timezone: 'Europe/Copenhagen' });
        const plantId = await addPlant(a);
        await PlantReminder.create({ plantId, userId: a.userId, actionType: 'water', intervalDays: 2, notifyTime: '08:00', nextDueAt: new Date('2026-12-02T07:00:00Z'), enabled: true });
        await PlantReminder.collection.insertOne({ plantId, userId: a.userId, actionType: 'fertilize', intervalDays: 14, nextDueAt: new Date('2026-12-05T10:00:00Z'), enabled: true });

        const res = await exec(SET_ZONE, { tz: 'Europe/Lisbon' }, a);
        expect(res.errors).toBeUndefined();
        expect((await PlantReminder.findOne({ plantId, actionType: 'water' }).lean())!.nextDueAt.toISOString()).toBe('2026-12-02T08:00:00.000Z');
        expect((await PlantReminder.findOne({ plantId, actionType: 'fertilize' }).lean())!.nextDueAt.toISOString()).toBe('2026-12-05T10:00:00.000Z');
    });

    it('writes nothing when the zone is unchanged or invalid', async () => {
        const a = await createUser('a@test.dk');
        await UserSettings.create({ userId: a.userId, timezone: 'Europe/Copenhagen' });
        const plantId = await addPlant(a);
        const due = new Date('2026-12-02T07:00:00Z');
        await PlantReminder.create({ plantId, userId: a.userId, actionType: 'water', intervalDays: 2, notifyTime: '08:00', nextDueAt: due, enabled: true });
        await exec(SET_ZONE, { tz: 'Europe/Copenhagen' }, a);
        await exec(SET_ZONE, { tz: 'Not/AZone' }, a);
        expect((await PlantReminder.findOne({ plantId }).lean())!.nextDueAt.toISOString()).toBe(due.toISOString());
    });

    it('treats a first zone as a change from Europe/Copenhagen', async () => {
        const a = await createUser('a@test.dk');
        const plantId = await addPlant(a);
        await PlantReminder.create({ plantId, userId: a.userId, actionType: 'water', intervalDays: 2, notifyTime: '08:00', nextDueAt: new Date('2026-12-02T07:00:00Z'), enabled: true });
        await exec(SET_ZONE, { tz: 'Europe/Lisbon' }, a);
        expect((await PlantReminder.findOne({ plantId }).lean())!.nextDueAt.toISOString()).toBe('2026-12-02T08:00:00.000Z');
    });
});

describe('updateUserSettings timezone reset and failures', () => {
    it('re-times to Copenhagen when the zone is reset to null', async () => {
        const a = await createUser('a@test.dk');
        await UserSettings.create({ userId: a.userId, timezone: 'Europe/Lisbon' });
        const plantId = await addPlant(a);
        await PlantReminder.create({ plantId, userId: a.userId, actionType: 'water', intervalDays: 2, notifyTime: '08:00', nextDueAt: new Date('2026-12-02T08:00:00Z'), enabled: true });
        const res = await exec(SET_ZONE, { tz: null }, a);
        expect(res.errors).toBeUndefined();
        expect((await PlantReminder.findOne({ plantId }).lean())!.nextDueAt.toISOString()).toBe('2026-12-02T07:00:00.000Z');
    });

    it('still returns the saved settings when re-timing fails', async () => {
        const a = await createUser('a@test.dk');
        await UserSettings.create({ userId: a.userId, timezone: 'Europe/Copenhagen' });
        failRetime = true;
        const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            const res = await exec(SET_ZONE, { tz: 'Europe/Lisbon' }, a);
            expect(res.errors).toBeUndefined();
            expect(res.data.updateUserSettings.timezone).toBe('Europe/Lisbon');
        } finally {
            failRetime = false;
            spy.mockRestore();
        }
    });
});
