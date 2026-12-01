import { describe, expect, it } from 'vitest';
import { createUser, exec, firstError, TestUser } from './helpers';
import { PlantAction, PlantReminder, UserSettings } from '../src/models';

const ADD = `mutation { addPlant(name: "Basil", type: BASIL, plantedDate: "2026-04-01", count: 1) { id } }`;
const SET = `mutation($plantId: String!, $type: ReminderActionType!, $days: Int!, $enabled: Boolean!, $time: String, $once: Boolean, $startOn: String) {
  setPlantReminder(plantId: $plantId, actionType: $type, intervalDays: $days, enabled: $enabled, notifyTime: $time, once: $once, startOn: $startOn) {
    id intervalDays notifyTime nextDueAt enabled once
  }
}`;
const LOG = `mutation($plantId: String!, $type: PlantActionType!) { logPlantAction(plantId: $plantId, type: $type) { id } }`;
const REMOVE = `mutation($id: String!) { removePlantAction(id: $id) }`;
const EVENTS = `query($from: String!, $to: String!) { plantEvents(from: $from, to: $to) { type scheduledAt status } }`;

const addPlant = async (u: TestUser) => (await exec(ADD, {}, u)).data.addPlant.id as string;
const utc = (u: TestUser) => UserSettings.create({ userId: u.userId, timezone: 'UTC' });
const reminderOf = (plantId: string, actionType = 'water') => PlantReminder.findOne({ plantId, actionType }).lean();

describe('reminder start day', () => {
    it('starts on the chosen local day at the reminder time', async () => {
        const a = await createUser('a@test.dk');
        await utc(a);
        const plantId = await addPlant(a);
        const res = await exec(SET, { plantId, type: 'water', days: 3, enabled: true, time: '07:30', startOn: '2099-03-10' }, a);
        expect(res.errors).toBeUndefined();
        expect(res.data.setPlantReminder.nextDueAt).toBe('2099-03-10T07:30:00.000Z');
        expect(res.data.setPlantReminder.once).toBe(false);
    });

    it('uses the saved time zone for the start day', async () => {
        const a = await createUser('a@test.dk');
        await UserSettings.create({ userId: a.userId, timezone: 'Europe/Copenhagen' });
        const plantId = await addPlant(a);
        const res = await exec(SET, { plantId, type: 'water', days: 3, enabled: true, time: '08:00', startOn: '2099-07-01' }, a);
        expect(res.data.setPlantReminder.nextDueAt).toBe('2099-07-01T06:00:00.000Z');
    });

    it('moves an existing reminder to the new day and clears its snooze', async () => {
        const a = await createUser('a@test.dk');
        await utc(a);
        const plantId = await addPlant(a);
        await exec(SET, { plantId, type: 'water', days: 3, enabled: true, time: '08:00' }, a);
        await PlantReminder.updateOne({ plantId }, { $set: { snoozedUntil: new Date('2099-01-01T00:00:00Z') } });
        const res = await exec(SET, { plantId, type: 'water', days: 3, enabled: true, time: '08:00', startOn: '2099-05-02' }, a);
        expect(res.data.setPlantReminder.nextDueAt).toBe('2099-05-02T08:00:00.000Z');
        expect((await reminderOf(plantId))!.snoozedUntil ?? null).toBeNull();
    });

    it('rejects a start day in the past or in the wrong format', async () => {
        const a = await createUser('a@test.dk');
        const plantId = await addPlant(a);
        for (const startOn of ['2000-01-01', '2099-13-40', 'tomorrow']) {
            const res = await exec(SET, { plantId, type: 'water', days: 3, enabled: true, time: '08:00', startOn }, a);
            expect(firstError(res)).toBe('reminder.invalidStart');
        }
        expect(await reminderOf(plantId)).toBeNull();
    });
});

describe('one-time reminders', () => {
    it('is stored as once and keeps the repeat interval for later', async () => {
        const a = await createUser('a@test.dk');
        const plantId = await addPlant(a);
        const res = await exec(SET, { plantId, type: 'fertilize', days: 14, enabled: true, time: '08:00', once: true, startOn: '2099-04-04' }, a);
        expect(res.data.setPlantReminder).toMatchObject({ once: true, intervalDays: 14, enabled: true });
    });

    it('switches itself off when that care is logged on or after its day, and comes back on undo', async () => {
        const a = await createUser('a@test.dk');
        await utc(a);
        const plantId = await addPlant(a);
        await exec(SET, { plantId, type: 'water', days: 3, enabled: true, time: '08:00', once: true }, a);
        const due = new Date(Date.now() - 60_000);
        await PlantReminder.updateOne({ plantId }, { $set: { nextDueAt: due } });

        const logged = await exec(LOG, { plantId, type: 'water' }, a);
        const done = await reminderOf(plantId);
        expect(done!.enabled).toBe(false);
        expect(done!.nextDueAt.toISOString()).toBe(due.toISOString());

        await exec(REMOVE, { id: logged.data.logPlantAction.id }, a);
        const back = await reminderOf(plantId);
        expect(back!.enabled).toBe(true);
        expect(back!.nextDueAt.toISOString()).toBe(due.toISOString());
    });

    it('stays on when that care is logged before its day', async () => {
        const a = await createUser('a@test.dk');
        await utc(a);
        const plantId = await addPlant(a);
        await exec(SET, { plantId, type: 'water', days: 3, enabled: true, time: '08:00', once: true, startOn: '2099-06-01' }, a);
        await exec(LOG, { plantId, type: 'water' }, a);
        const r = await reminderOf(plantId);
        expect(r!.enabled).toBe(true);
        expect(r!.nextDueAt.toISOString()).toBe('2099-06-01T08:00:00.000Z');
    });

    it('keeps its day when an unrelated entry of the same type is deleted', async () => {
        const a = await createUser('a@test.dk');
        await utc(a);
        const plantId = await addPlant(a);
        await exec(SET, { plantId, type: 'water', days: 3, enabled: true, time: '08:00', once: true, startOn: '2099-06-01' }, a);
        const logged = await exec(LOG, { plantId, type: 'water' }, a);
        await exec(REMOVE, { id: logged.data.logPlantAction.id }, a);
        expect((await reminderOf(plantId))!.nextDueAt.toISOString()).toBe('2099-06-01T08:00:00.000Z');
    });

    it('shows once in the calendar, a repeating one keeps repeating', async () => {
        const a = await createUser('a@test.dk');
        await utc(a);
        const plantId = await addPlant(a);
        await exec(SET, { plantId, type: 'water', days: 2, enabled: true, time: '08:00', once: true, startOn: '2099-06-01' }, a);
        await exec(SET, { plantId, type: 'fertilize', days: 2, enabled: true, time: '08:00', startOn: '2099-06-01' }, a);
        const res = await exec(EVENTS, { from: '2099-05-30T00:00:00Z', to: '2099-06-10T00:00:00Z' }, a);
        const water = res.data.plantEvents.filter((e: any) => e.type === 'water');
        const feed = res.data.plantEvents.filter((e: any) => e.type === 'fertilize');
        expect(water.map((e: any) => e.scheduledAt)).toEqual(['2099-06-01T08:00:00.000Z']);
        expect(feed.length).toBe(5);
    });

    it('a repeating reminder still counts on after logging', async () => {
        const a = await createUser('a@test.dk');
        await utc(a);
        const plantId = await addPlant(a);
        await exec(SET, { plantId, type: 'water', days: 3, enabled: true, time: '08:00' }, a);
        await exec(LOG, { plantId, type: 'water' }, a);
        expect((await reminderOf(plantId))!.enabled).toBe(true);
        expect(await PlantAction.countDocuments({ plantId })).toBe(1);
    });
});
