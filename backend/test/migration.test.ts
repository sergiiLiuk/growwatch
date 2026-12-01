import { describe, expect, it } from 'vitest';
import mongoose from 'mongoose';
import { migratePlantJournal } from '../src/migrations/plantJournal';
import { Plant, PlantReminder, UserSettings } from '../src/models';

async function seed() {
    const plants = Plant.collection;
    const summaryAt = new Date('2026-07-10T10:00:00Z');
    const updatedAt = new Date('2026-08-01T10:00:00Z');
    const existingAt = new Date('2026-06-01T10:00:00Z');
    await plants.insertMany([
        { name: 'withSummary', archived: true, harvestSummary: { archivedAt: summaryAt }, updatedAt, dailyLightHours: 12 },
        { name: 'plainArchived', archived: true, updatedAt, dailyLightHours: 14 },
        { name: 'alreadyDated', archived: true, archivedAt: existingAt, updatedAt },
        { name: 'active', archived: false, updatedAt, dailyLightHours: 12 },
    ]);
    await UserSettings.collection.insertOne({ userId: 'u1', tempMin: 10, digestEnabled: true, frostThreshold: 2 });
    await UserSettings.collection.insertMany([
        { userId: 'legacy', location: { lat: 55.68, lng: 12.57, city: 'Copenhagen' } },
        { userId: 'real', location: { lat: 56.15, lng: 10.2, city: 'Aarhus' } },
    ]);
    await mongoose.connection.db!.collection('hourlysensordatas').insertOne({ x: 1 });
    // Shelly collections used explicit names with an underscore.
    await mongoose.connection.db!.collection('shelly_devices').insertOne({ x: 1 });
    await mongoose.connection.db!.collection('shelly_accounts').insertOne({ x: 1 });
    return { summaryAt, updatedAt, existingAt };
}

describe('migratePlantJournal', () => {
    it('dry run reports without changing anything', async () => {
        await seed();
        const report = await migratePlantJournal({ dryRun: true });
        expect(report).toEqual({ archivedAtBackfilled: 2, plantFieldsUnset: 3, settingsFieldsUnset: 1, legacyLocationsCleared: 1, droppedCollections: ['hourlysensordatas', 'shelly_devices', 'shelly_accounts'], remindersTimeDefaulted: 0, remindersRecomputed: 0 });
        expect(await UserSettings.collection.countDocuments({ 'location.lat': 55.68 })).toBe(1);
        expect(await Plant.collection.countDocuments({ dailyLightHours: { $exists: true } })).toBe(3);
    });

    it('backfills archivedAt, unsets removed fields, drops sensor collections, and is idempotent', async () => {
        const { summaryAt, updatedAt, existingAt } = await seed();
        await migratePlantJournal({ dryRun: false });

        const byName = async (name: string) => Plant.collection.findOne({ name });
        expect((await byName('withSummary'))!.archivedAt).toEqual(summaryAt);
        expect((await byName('plainArchived'))!.archivedAt).toEqual(updatedAt);
        expect((await byName('alreadyDated'))!.archivedAt).toEqual(existingAt);
        expect((await byName('active'))!.archivedAt).toBeUndefined();
        expect(await Plant.collection.countDocuments({ dailyLightHours: { $exists: true } })).toBe(0);

        const s = await UserSettings.collection.findOne({ userId: 'u1' });
        expect(s).not.toHaveProperty('tempMin');
        expect(s).not.toHaveProperty('digestEnabled');
        expect(s!.frostThreshold).toBe(2);

        expect(await UserSettings.collection.findOne({ userId: 'legacy' })).not.toHaveProperty('location');
        expect((await UserSettings.collection.findOne({ userId: 'real' }))!.location).toEqual({ lat: 56.15, lng: 10.2, city: 'Aarhus' });

        const names = (await mongoose.connection.db!.listCollections().toArray()).map(c => c.name);
        expect(names).not.toContain('hourlysensordatas');
        expect(names).not.toContain('shelly_devices');
        expect(names).not.toContain('shelly_accounts');

        const second = await migratePlantJournal({ dryRun: false });
        expect(second).toEqual({ archivedAtBackfilled: 0, plantFieldsUnset: 0, settingsFieldsUnset: 0, legacyLocationsCleared: 0, droppedCollections: [], remindersTimeDefaulted: 0, remindersRecomputed: 0 });
        expect((await UserSettings.collection.findOne({ userId: 'real' }))!.location).toEqual({ lat: 56.15, lng: 10.2, city: 'Aarhus' });
    });
});

describe('migratePlantJournal — reminder times (pass 3B)', () => {
    async function seedReminders() {
        await UserSettings.collection.insertOne({ userId: 'u-ny', timezone: 'America/New_York' });
        await PlantReminder.collection.insertMany([
            // Enabled, no time; due 21 Nov 09:00 EST (14:00Z).
            { userId: 'u-ny', plantId: 'p1', actionType: 'water', intervalDays: 2, enabled: true, nextDueAt: new Date('2026-11-21T14:00:00Z') },
            // Valid time, no saved zone (Copenhagen): due 1 Nov 09:00 CET, moves to 18:00 the same day.
            { userId: 'u-none', plantId: 'p2', actionType: 'water', intervalDays: 3, notifyTime: '18:00', enabled: true, nextDueAt: new Date('2026-11-01T08:00:00Z') },
            // Disabled: untouched.
            { userId: 'u-ny', plantId: 'p3', actionType: 'fertilize', intervalDays: 14, enabled: false, nextDueAt: new Date('2026-10-01T09:00:00Z') },
            // Invalid time: defaulted.
            { userId: 'u-ny', plantId: 'p4', actionType: 'water', intervalDays: 1, notifyTime: '25:99', enabled: true, nextDueAt: new Date('2026-11-22T20:00:00Z') },
        ]);
    }
    const byPlant = (plantId: string) => PlantReminder.collection.findOne({ plantId });

    it('dry run counts without writing', async () => {
        await seedReminders();
        const report = await migratePlantJournal({ dryRun: true });
        expect(report.remindersTimeDefaulted).toBe(2);
        expect(report.remindersRecomputed).toBe(3);
        const p1 = await byPlant('p1');
        expect(p1!.notifyTime).toBeUndefined();
        expect(p1!.nextDueAt).toEqual(new Date('2026-11-21T14:00:00Z'));
        expect((await byPlant('p4'))!.notifyTime).toBe('25:99');
    });

    it('keeps each due day, moves it to the time in the user zone, and is idempotent', async () => {
        await seedReminders();
        const report = await migratePlantJournal({ dryRun: false });
        expect(report.remindersTimeDefaulted).toBe(2);
        expect(report.remindersRecomputed).toBe(3);

        const p1 = await byPlant('p1');
        expect(p1!.notifyTime).toBe('08:00');
        expect(p1!.nextDueAt).toEqual(new Date('2026-11-21T13:00:00Z')); // 21 Nov 08:00 EST

        const p2 = await byPlant('p2');
        expect(p2!.notifyTime).toBe('18:00');
        expect(p2!.nextDueAt).toEqual(new Date('2026-11-01T17:00:00Z')); // 1 Nov 18:00 CET

        const p3 = await byPlant('p3');
        expect(p3!.notifyTime).toBeUndefined();
        expect(p3!.nextDueAt).toEqual(new Date('2026-10-01T09:00:00Z'));

        const p4 = await byPlant('p4');
        expect(p4!.notifyTime).toBe('08:00');
        expect(p4!.nextDueAt).toEqual(new Date('2026-11-22T13:00:00Z'));

        const second = await migratePlantJournal({ dryRun: false });
        expect(second.remindersTimeDefaulted).toBe(0);
        expect(second.remindersRecomputed).toBe(0);
    });
});
