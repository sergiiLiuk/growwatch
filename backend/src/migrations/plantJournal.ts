import mongoose from 'mongoose';
import { Plant, PlantReminder, UserSettings } from '../models';
import { DEFAULT_NOTIFY_TIME, NOTIFY_TIME_PATTERN, resolveTimeZone } from '../modules/reminders/schedule';
import { retimeOne } from '../modules/reminders/retime';

export interface MigrationReport {
    archivedAtBackfilled: number;
    plantFieldsUnset: number;
    settingsFieldsUnset: number;
    legacyLocationsCleared: number;
    droppedCollections: string[];
    /** Enabled reminders without a valid time that get 08:00. */
    remindersTimeDefaulted: number;
    /** Enabled reminders whose notifyTime or nextDueAt changed. */
    remindersRecomputed: number;
}

// The Shelly models set explicit collection names with an underscore; the
// underscore-free names are kept in case an older deploy created them.
const SENSOR_COLLECTIONS = ['hourlysensordatas', 'shelly_devices', 'shelly_accounts', 'shellydevices', 'shellyaccounts', 'devices'];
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

    // The old app defaulted to Copenhagen when location access failed and saved it.
    const legacyLocationFilter = { 'location.lat': 55.68, 'location.lng': 12.57 };
    const legacyLocationsCleared = opts.dryRun
        ? await settings.countDocuments(legacyLocationFilter)
        : (await settings.updateMany(legacyLocationFilter, { $unset: { location: '' } })).modifiedCount;

    const existing = (await db.listCollections({}, { nameOnly: true }).toArray()).map(c => c.name);
    const droppedCollections = SENSOR_COLLECTIONS.filter(n => existing.includes(n));
    if (!opts.dryRun) {
        for (const name of droppedCollections) await db.dropCollection(name);
    }

    // Pass 3B: every enabled reminder gets a valid time (08:00 when missing or
    // invalid) and keeps its current due day: nextDueAt becomes that local day
    // (in the user's zone) at the time. The due day is kept (a reminder due later
    // today may move to earlier today and become due). Idempotent: a second run
    // changes nothing.
    const enabledReminders = await PlantReminder.collection.find({ enabled: true }).toArray();
    const userIds = [...new Set(enabledReminders.map(r => String(r.userId)))];
    const zoneRows = await settings.find({ userId: { $in: userIds } }).project({ userId: 1, timezone: 1 }).toArray();
    const zones = new Map(zoneRows.map(z => [String(z.userId), resolveTimeZone(z.timezone)]));
    let remindersTimeDefaulted = 0;
    let remindersRecomputed = 0;
    for (const r of enabledReminders) {
        const valid = typeof r.notifyTime === 'string' && NOTIFY_TIME_PATTERN.test(r.notifyTime);
        const notifyTime: string = valid ? r.notifyTime : DEFAULT_NOTIFY_TIME;
        if (!valid) remindersTimeDefaulted++;
        const zone = zones.get(String(r.userId)) ?? resolveTimeZone(null);
        const current = r.nextDueAt instanceof Date ? r.nextDueAt : null;
        const nextDueAt = current ? retimeOne(current, notifyTime, zone, zone) : null;
        const set: Record<string, unknown> = {};
        if (!valid) set.notifyTime = notifyTime;
        if (nextDueAt && nextDueAt.getTime() !== current!.getTime()) set.nextDueAt = nextDueAt;
        if (Object.keys(set).length === 0) continue;
        remindersRecomputed++;
        if (!opts.dryRun) await PlantReminder.collection.updateOne({ _id: r._id }, { $set: set });
    }

    return {
        archivedAtBackfilled: undated.length, plantFieldsUnset, settingsFieldsUnset, legacyLocationsCleared, droppedCollections,
        remindersTimeDefaulted, remindersRecomputed,
    };
}
