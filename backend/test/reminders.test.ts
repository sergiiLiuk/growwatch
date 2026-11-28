import { describe, expect, it } from 'vitest';
import { createUser, exec, TestUser } from './helpers';
import { PlantAction, PlantReminder, UserSettings } from '../src/models';
import { computeNextDueAt } from '../src/modules/reminders/schedule';

const ADD = `mutation { addPlant(name: "Basil", type: BASIL, plantedDate: "2026-04-01", count: 1) { id } }`;
const SET = `mutation($plantId: String!, $type: ReminderActionType!, $days: Int!, $enabled: Boolean!, $time: String) {
  setPlantReminder(plantId: $plantId, actionType: $type, intervalDays: $days, enabled: $enabled, notifyTime: $time) {
    id notifyTime nextDueAt snoozedUntil enabled
  }
}`;
const LOG = `mutation($plantId: String!, $type: PlantActionType!) { logPlantAction(plantId: $plantId, type: $type) { id } }`;

const addPlant = async (u: TestUser) => (await exec(ADD, {}, u)).data.addPlant.id as string;
const withZone = (u: TestUser, timezone: string) => UserSettings.create({ userId: u.userId, timezone });
/** An action at a fixed time (the API always stamps "now"). */
const pastAction = (u: TestUser, plantId: string, type: string, iso: string) =>
    PlantAction.collection.insertOne({ plantId, userId: u.userId, type, createdAt: new Date(iso), updatedAt: new Date(iso) });
/** A result counted "from now" equals the value computed just before or just after the call. */
const expectFromNow = (iso: string, before: Date, after: Date, days: number, time: string, zone: string) =>
    expect([computeNextDueAt(days, before, time, zone), computeNextDueAt(days, after, time, zone)].map(d => d.toISOString())).toContain(iso);
const reminderOf = (plantId: string, actionType = 'water') => PlantReminder.findOne({ plantId, actionType }).lean();

describe("reminder times in the user's time zone", () => {
    it('setPlantReminder evaluates the time in the saved zone', async () => {
        const a = await createUser('a@test.dk');
        await withZone(a, 'America/New_York');
        const plantId = await addPlant(a);
        const before = new Date();
        const res = await exec(SET, { plantId, type: 'water', days: 1, enabled: true, time: '08:00' }, a);
        const after = new Date();
        expect(res.errors).toBeUndefined();
        expectFromNow(res.data.setPlantReminder.nextDueAt, before, after, 1, '08:00', 'America/New_York');
    });

    it('falls back to Europe/Copenhagen without a saved zone', async () => {
        const a = await createUser('a@test.dk');
        const plantId = await addPlant(a);
        const before = new Date();
        const res = await exec(SET, { plantId, type: 'water', days: 1, enabled: true, time: '08:00' }, a);
        const after = new Date();
        expectFromNow(res.data.setPlantReminder.nextDueAt, before, after, 1, '08:00', 'Europe/Copenhagen');
    });

    it('defaults the time to 08:00 when none is sent', async () => {
        const a = await createUser('a@test.dk');
        const plantId = await addPlant(a);
        const res = await exec(SET, { plantId, type: 'fertilize', days: 14, enabled: true, time: null }, a);
        expect(res.errors).toBeUndefined();
        expect(res.data.setPlantReminder.notifyTime).toBe('08:00');
    });

    it('counts a new or re-enabled reminder from the last matching action', async () => {
        const a = await createUser('a@test.dk');
        await withZone(a, 'UTC');
        const plantId = await addPlant(a);
        await pastAction(a, plantId, 'water', '2026-11-20T10:00:00Z');
        const first = await exec(SET, { plantId, type: 'water', days: 2, enabled: true, time: '08:00' }, a);
        expect(first.data.setPlantReminder.nextDueAt).toBe('2026-11-22T08:00:00.000Z');

        await exec(SET, { plantId, type: 'water', days: 2, enabled: false, time: '08:00' }, a);
        await PlantReminder.updateOne({ plantId }, { $set: { nextDueAt: new Date('2026-01-01T00:00:00Z') } });
        const again = await exec(SET, { plantId, type: 'water', days: 2, enabled: true, time: '08:00' }, a);
        expect(again.data.setPlantReminder.nextDueAt).toBe('2026-11-22T08:00:00.000Z');
    });

    it('logPlantAction resets the reminder in the saved zone', async () => {
        const a = await createUser('a@test.dk');
        await withZone(a, 'Asia/Tokyo');
        const plantId = await addPlant(a);
        await exec(SET, { plantId, type: 'water', days: 3, enabled: true, time: '07:30' }, a);
        const before = new Date();
        await exec(LOG, { plantId, type: 'water' }, a);
        const after = new Date();
        const r = await reminderOf(plantId);
        expectFromNow(r!.nextDueAt.toISOString(), before, after, 3, '07:30', 'Asia/Tokyo');
    });

    it('a daily reminder logged before its time is due tomorrow, not minutes later', async () => {
        const a = await createUser('a@test.dk');
        await withZone(a, 'UTC');
        const plantId = await addPlant(a);
        await exec(SET, { plantId, type: 'water', days: 1, enabled: true, time: '23:59' }, a);
        await exec(LOG, { plantId, type: 'water' }, a);
        const r = await reminderOf(plantId);
        const tomorrow = new Date(Date.now() + 24 * 3_600_000).toISOString().slice(0, 10);
        // Tolerate a run that straddles UTC midnight.
        const dayAfter = new Date(Date.now() + 48 * 3_600_000).toISOString().slice(0, 10);
        expect([tomorrow + 'T23:59:00.000Z', dayAfter + 'T23:59:00.000Z']).toContain(r!.nextDueAt.toISOString());
    });

    it('changing the time recomputes from the last matching action, not from now', async () => {
        const a = await createUser('a@test.dk');
        await withZone(a, 'UTC');
        const plantId = await addPlant(a);
        await pastAction(a, plantId, 'water', '2026-11-20T10:00:00Z');
        await exec(SET, { plantId, type: 'water', days: 2, enabled: true, time: '08:00' }, a);
        const res = await exec(SET, { plantId, type: 'water', days: 2, enabled: true, time: '09:00' }, a);
        expect(res.data.setPlantReminder.nextDueAt).toBe('2026-11-22T09:00:00.000Z');
    });
});

const REMOVE = `mutation($id: String!) { removePlantAction(id: $id) }`;

describe('removePlantAction rolls the reminder back', () => {
    it('recomputes from the previous matching action and clears the snooze', async () => {
        const a = await createUser('a@test.dk');
        await withZone(a, 'UTC');
        const plantId = await addPlant(a);
        await pastAction(a, plantId, 'water', '2026-11-20T10:00:00Z');
        await exec(SET, { plantId, type: 'water', days: 2, enabled: true, time: '08:00' }, a);
        const logged = (await exec(LOG, { plantId, type: 'water' }, a)).data.logPlantAction.id;
        await PlantReminder.updateOne({ plantId }, { $set: { snoozedUntil: new Date(Date.now() + 86_400_000) } });

        const res = await exec(REMOVE, { id: logged }, a);
        expect(res.data.removePlantAction).toBe(true);
        const r = await reminderOf(plantId);
        expect(r!.nextDueAt.toISOString()).toBe('2026-11-22T08:00:00.000Z');
        expect(r!.snoozedUntil ?? null).toBeNull();
    });

    it('counts from now when no matching action is left', async () => {
        const a = await createUser('a@test.dk');
        await withZone(a, 'UTC');
        const plantId = await addPlant(a);
        await exec(SET, { plantId, type: 'water', days: 2, enabled: true, time: '08:00' }, a);
        const logged = (await exec(LOG, { plantId, type: 'water' }, a)).data.logPlantAction.id;
        await PlantReminder.updateOne({ plantId }, { $set: { nextDueAt: new Date('2030-01-01T00:00:00Z') } });
        const before = new Date();
        await exec(REMOVE, { id: logged }, a);
        const after = new Date();
        const r = await reminderOf(plantId);
        expectFromNow(r!.nextDueAt.toISOString(), before, after, 2, '08:00', 'UTC');
    });

    it('also rolls back a note reminder', async () => {
        const a = await createUser('a@test.dk');
        await withZone(a, 'UTC');
        const plantId = await addPlant(a);
        await pastAction(a, plantId, 'note', '2026-11-21T09:00:00Z');
        await exec(SET, { plantId, type: 'note', days: 7, enabled: true, time: '08:00' }, a);
        const logged = (await exec(LOG, { plantId, type: 'note' }, a)).data.logPlantAction.id;
        await exec(REMOVE, { id: logged }, a);
        const r = await reminderOf(plantId, 'note');
        expect(r!.nextDueAt.toISOString()).toBe('2026-11-28T08:00:00.000Z');
    });

    it('leaves the reminder alone when another action type is deleted', async () => {
        const a = await createUser('a@test.dk');
        const plantId = await addPlant(a);
        await exec(SET, { plantId, type: 'water', days: 2, enabled: true, time: '08:00' }, a);
        const before = (await reminderOf(plantId))!.nextDueAt.toISOString();
        const pruned = (await exec(LOG, { plantId, type: 'prune' }, a)).data.logPlantAction.id;
        await exec(REMOVE, { id: pruned }, a);
        expect((await reminderOf(plantId))!.nextDueAt.toISOString()).toBe(before);
    });

    it("only removes the caller's own entries", async () => {
        const a = await createUser('a@test.dk');
        const b = await createUser('b@test.dk');
        const plantId = await addPlant(a);
        const logged = (await exec(LOG, { plantId, type: 'water' }, a)).data.logPlantAction.id;
        const res = await exec(REMOVE, { id: logged }, b);
        expect(res.data.removePlantAction).toBe(false);
        expect(await PlantAction.countDocuments({ plantId })).toBe(1);
    });
});

describe('removePlantAction edge cases', () => {
    it('leaves the reminder alone when an older entry is deleted', async () => {
        const a = await createUser('a@test.dk');
        await withZone(a, 'UTC');
        const plantId = await addPlant(a);
        await pastAction(a, plantId, 'water', '2026-11-20T10:00:00Z');
        const older = (await PlantAction.findOne({ plantId }).lean())!._id.toString();
        await exec(SET, { plantId, type: 'water', days: 2, enabled: true, time: '08:00' }, a);
        await exec(LOG, { plantId, type: 'water' }, a);
        const snooze = new Date(Date.now() + 86_400_000);
        await PlantReminder.updateOne({ plantId }, { $set: { snoozedUntil: snooze } });
        const before = (await reminderOf(plantId))!.nextDueAt.toISOString();
        expect((await exec(REMOVE, { id: older }, a)).data.removePlantAction).toBe(true);
        const r = await reminderOf(plantId);
        expect(r!.nextDueAt.toISOString()).toBe(before);
        expect(r!.snoozedUntil!.getTime()).toBe(snooze.getTime());
    });

    it('stamps lastNotifiedAt when the rollback is already due', async () => {
        const a = await createUser('a@test.dk');
        await withZone(a, 'UTC');
        const plantId = await addPlant(a);
        await pastAction(a, plantId, 'water', '2026-11-20T10:00:00Z');
        await exec(SET, { plantId, type: 'water', days: 2, enabled: true, time: '08:00' }, a);
        const logged = (await exec(LOG, { plantId, type: 'water' }, a)).data.logPlantAction.id;
        await exec(REMOVE, { id: logged }, a);
        expect((await reminderOf(plantId))!.lastNotifiedAt).toBeTruthy();
    });

    it('leaves a disabled reminder untouched', async () => {
        const a = await createUser('a@test.dk');
        const plantId = await addPlant(a);
        await exec(SET, { plantId, type: 'water', days: 2, enabled: false, time: '08:00' }, a);
        const logged = (await exec(LOG, { plantId, type: 'water' }, a)).data.logPlantAction.id;
        await PlantReminder.updateOne({ plantId }, { $set: { nextDueAt: new Date('2030-01-01T00:00:00Z') } });
        await exec(REMOVE, { id: logged }, a);
        expect((await reminderOf(plantId))!.nextDueAt.toISOString()).toBe('2030-01-01T00:00:00.000Z');
    });

    it('returns false for a malformed id', async () => {
        const a = await createUser('a@test.dk');
        const res = await exec(REMOVE, { id: 'nope' }, a);
        expect(res.errors).toBeUndefined();
        expect(res.data.removePlantAction).toBe(false);
    });
});
