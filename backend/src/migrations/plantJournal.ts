import mongoose from 'mongoose';
import { Plant, UserSettings } from '../models';

export interface MigrationReport {
    archivedAtBackfilled: number;
    plantFieldsUnset: number;
    settingsFieldsUnset: number;
    droppedCollections: string[];
}

const SENSOR_COLLECTIONS = ['hourlysensordatas', 'shellydevices', 'shellyaccounts', 'devices'];
const REMOVED_SETTINGS_FIELDS = ['tempMin', 'tempMax', 'humidityMin', 'humidityMax', 'digestTime', 'digestEnabled'];

export async function migratePlantJournal(opts: { dryRun: boolean }): Promise<MigrationReport> {
    const db = mongoose.connection.db!;
    const plants = Plant.collection;
    const settings = UserSettings.collection;

    const undated = await plants
        .find({ archived: true, $or: [{ archivedAt: { $exists: false } }, { archivedAt: null }] })
        .project({ harvestSummary: 1, updatedAt: 1 })
        .toArray();
    if (!opts.dryRun) {
        for (const p of undated) {
            const at = p.harvestSummary?.archivedAt ?? p.updatedAt ?? new Date();
            await plants.updateOne({ _id: p._id }, { $set: { archivedAt: at } });
        }
    }

    const plantFilter = { dailyLightHours: { $exists: true } };
    const plantFieldsUnset = opts.dryRun
        ? await plants.countDocuments(plantFilter)
        : (await plants.updateMany(plantFilter, { $unset: { dailyLightHours: '' } })).modifiedCount;

    const settingsFilter = { $or: REMOVED_SETTINGS_FIELDS.map(f => ({ [f]: { $exists: true } })) };
    const settingsUnset = Object.fromEntries(REMOVED_SETTINGS_FIELDS.map(f => [f, '']));
    const settingsFieldsUnset = opts.dryRun
        ? await settings.countDocuments(settingsFilter)
        : (await settings.updateMany(settingsFilter, { $unset: settingsUnset })).modifiedCount;

    const existing = (await db.listCollections({}, { nameOnly: true }).toArray()).map(c => c.name);
    const droppedCollections = SENSOR_COLLECTIONS.filter(n => existing.includes(n));
    if (!opts.dryRun) {
        for (const name of droppedCollections) await db.dropCollection(name);
    }

    return { archivedAtBackfilled: undated.length, plantFieldsUnset, settingsFieldsUnset, droppedCollections };
}
