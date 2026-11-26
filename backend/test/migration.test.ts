import { describe, expect, it } from 'vitest';
import mongoose from 'mongoose';
import { migratePlantJournal } from '../src/migrations/plantJournal';
import { Plant, UserSettings } from '../src/models';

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
    await mongoose.connection.db!.collection('hourlysensordatas').insertOne({ x: 1 });
    return { summaryAt, updatedAt, existingAt };
}

describe('migratePlantJournal', () => {
    it('dry run reports without changing anything', async () => {
        await seed();
        const report = await migratePlantJournal({ dryRun: true });
        expect(report).toEqual({ archivedAtBackfilled: 2, plantFieldsUnset: 3, settingsFieldsUnset: 1, droppedCollections: ['hourlysensordatas'] });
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

        const names = (await mongoose.connection.db!.listCollections().toArray()).map(c => c.name);
        expect(names).not.toContain('hourlysensordatas');

        const second = await migratePlantJournal({ dryRun: false });
        expect(second).toEqual({ archivedAtBackfilled: 0, plantFieldsUnset: 0, settingsFieldsUnset: 0, droppedCollections: [] });
    });
});
