import mongoose from 'mongoose';
import { Plant, PlantAction, PlantActionType, PlantReminder, SmartTip, PlantIssue } from '../../models';
import { PlantType, plantCodePrefix } from '../../plantTypes';
import { plantingUpdate, PlantingArgs } from './plantingFields';
import { dateAsString, toIso } from '../../graphql/dates';
import { Ctx, requireUser } from '../../graphql/context';
import { addLocalDays, atLocalTime, computeNextDueAt, localDayNumber, NOTIFY_TIME_PATTERN } from '../reminders/schedule';
import { isReminderAction, nextDueFromLastAction } from '../reminders/recompute';
import { userTimeZone } from '../reminders/userTimeZone';
import { HarvestSummaryInput, cleanHarvestSummary, hasHarvestSummary } from './harvestSummary';
import { cleanHarvestAmount, harvestTotalsFor } from './harvestAmount';
import { cleanGrowth, GrowthArgs } from './growth';
import { assertOwnBed } from '../places/resolvers';

function mapPlant(doc: any) {
    return {
        id: doc._id.toString(),
        name: doc.name,
        type: doc.type,
        plantedDate: dateAsString(doc.plantedDate),
        count: doc.count ?? 1,
        monitored: doc.monitored ?? true,
        archived: doc.archived ?? false,
        archivedAt: doc.archivedAt ? dateAsString(doc.archivedAt) : null,
        code: doc.code ?? null,
        cropName: doc.cropName ?? null,
        variety: doc.variety ?? null,
        startedFrom: doc.startedFrom ?? null,
        bedId: doc.bedId ?? null,
        sproutedDate: doc.sproutedDate ? dateAsString(doc.sproutedDate) : null,
        plantedOutDate: doc.plantedOutDate ? dateAsString(doc.plantedOutDate) : null,
        daysToHarvest: doc.daysToHarvest ?? null,
        createdAt: doc.createdAt ? toIso(doc.createdAt) : null,
        care: doc.care && (doc.care.waterAmount || doc.care.waterFrequency || doc.care.fertilizerFrequency || doc.care.fertilizerType)
            ? {
                waterAmount: doc.care.waterAmount ?? null,
                waterFrequency: doc.care.waterFrequency ?? null,
                waterFrequencyOther: doc.care.waterFrequencyOther ?? null,
                fertilizerFrequency: doc.care.fertilizerFrequency ?? null,
                fertilizerFrequencyOther: doc.care.fertilizerFrequencyOther ?? null,
                fertilizerType: doc.care.fertilizerType ?? null,
            }
            : null,
        harvestSummary: hasHarvestSummary(doc.harvestSummary)
            ? {
                taste: doc.harvestSummary.taste ?? null,
                fertility: doc.harvestSummary.fertility ?? null,
                recommendation: doc.harvestSummary.recommendation ?? null,
                notes: doc.harvestSummary.notes ?? null,
                archivedAt: dateAsString(doc.harvestSummary.archivedAt ?? doc.archivedAt ?? new Date()),
            }
            : null,
    };
}

interface PlantCareInput {
    waterAmount?: number;
    waterFrequency?: string;
    waterFrequencyOther?: string;
    fertilizerFrequency?: string;
    fertilizerFrequencyOther?: string;
    fertilizerType?: string;
}

/**
 * Builds a human-friendly identifier for a new plant, scoped per user per code prefix (not per type, so a planting that changed crop keeps its number).
 * Format: <3-letter type prefix>-<zero-padded sequence>, e.g. TOM-01.
 * Sequence never reuses — if TOM-01/02/03 exist and 02 is deleted, the next
 * tomato is still TOM-04.
 */
async function generatePlantCode(userId: string, type: PlantType): Promise<string> {
    const prefix = plantCodePrefix(type);
    const existing = await Plant.find({ userId, code: { $regex: `^${prefix}-` } })
        .select('code').lean();
    let maxSeq = 0;
    for (const p of existing) {
        const match = /^[A-Z]{3}-(\d+)$/.exec((p as any).code ?? '');
        if (match) maxSeq = Math.max(maxSeq, parseInt(match[1], 10));
    }
    const next = maxSeq + 1;
    return `${prefix}-${String(next).padStart(2, '0')}`;
}

function mapPlantAction(doc: any) {
    return {
        id: doc._id.toString(),
        plantId: doc.plantId,
        type: doc.type,
        note: doc.note ?? null,
        amount: doc.amount ?? null,
        unit: doc.unit ?? null,
        createdAt: toIso(doc.createdAt),
    };
}

export const resolvers = {
    Query: {
        plants: async (_: any, { includeArchived }: { includeArchived?: boolean }, ctx: Ctx) => {
            if (!ctx.user) return [];
            const query: any = { userId: ctx.user.userId };
            if (!includeArchived) query.archived = { $ne: true };
            const docs = await Plant.find(query).sort({ createdAt: 1 }).lean();
            const totals = await harvestTotalsFor(ctx.user.userId, docs.map(d => d._id.toString()));
            return docs.map(d => ({ ...mapPlant(d), harvestTotals: totals.get(d._id.toString()) ?? [] }));
        },
        plantActions: async (_: any, { plantId, limit }: { plantId?: string; limit?: number }, ctx: Ctx) => {
            const user = requireUser(ctx);
            const filter: any = { userId: user.userId };
            if (plantId) filter.plantId = plantId;
            const docs = await PlantAction.find(filter)
                .sort({ createdAt: -1 })
                .limit(limit ?? 100)
                .lean();
            return docs.map(mapPlantAction);
        },
        plantEvents: async (_: any, { from, to }: { from: string; to: string }, ctx: Ctx) => {
            const user = requireUser(ctx);
            const userId = user.userId;
            const fromDate = new Date(from);
            const toDate = new Date(to);
            if (isNaN(fromDate.getTime()) || isNaN(toDate.getTime()) || fromDate > toDate) {
                throw new Error('Invalid date range');
            }

            const [plants, actions, reminders, zone] = await Promise.all([
                // Archived plantings are left out of the calendar entirely.
                Plant.find({ userId, archived: { $ne: true } }).select('name type').lean(),
                PlantAction.find({
                    userId,
                    createdAt: { $gte: fromDate, $lte: toDate },
                }).sort({ createdAt: 1 }).lean(),
                PlantReminder.find({ userId, enabled: true }).lean(),
                userTimeZone(userId),
            ]);

            const plantMap = new Map<string, { name: string; type: string }>();
            for (const p of plants) plantMap.set((p as any)._id.toString(), { name: p.name, type: p.type });

            const events: any[] = [];
            const now = new Date();

            // Past actions → "completed" events
            for (const a of actions) {
                const meta = plantMap.get(a.plantId);
                if (!meta) continue;
                events.push({
                    id: `action-${(a as any)._id.toString()}`,
                    plantId: a.plantId,
                    plantName: meta.name,
                    plantType: meta.type,
                    type: a.type,
                    scheduledAt: a.createdAt.toISOString(),
                    status: 'completed',
                    note: a.note ?? null,
                });
            }

            // Project reminder occurrences forward into the window
            for (const r of reminders) {
                const meta = plantMap.get(r.plantId);
                if (!meta) continue;
                // A snooze that ends after the due time moves the next occurrence.
                const dueAt = new Date(r.nextDueAt);
                const first = r.snoozedUntil && new Date(r.snoozedUntil) > dueAt ? new Date(r.snoozedUntil) : dueAt;
                const timed = typeof r.notifyTime === 'string' && NOTIFY_TIME_PATTERN.test(r.notifyTime);
                // An overdue reminder is shown once, today; it never invents past occurrences.
                const overdue = first < now;
                const origin = overdue ? (timed ? atLocalTime(now, r.notifyTime!, zone) : now) : first;
                // Each later occurrence: the same local time N days on (no DST drift);
                // legacy rows without a time step by N x 24 h.
                const nth = (k: number) => k === 0 ? origin
                    : timed ? addLocalDays(origin, k * r.intervalDays, r.notifyTime!, zone)
                    : new Date(origin.getTime() + k * r.intervalDays * 86_400_000);
                // Cap projections at 50 to avoid runaway loops on absurd ranges
                for (let k = 0, cursor = origin; cursor <= toDate && k < (r.once ? 1 : 50); cursor = nth(++k)) {
                    if (cursor >= fromDate) {
                        events.push({
                            id: `reminder-${(r as any)._id.toString()}-${cursor.toISOString()}`,
                            plantId: r.plantId,
                            plantName: meta.name,
                            plantType: meta.type,
                            type: r.actionType,
                            scheduledAt: cursor.toISOString(),
                            status: 'upcoming',
                            note: null,
                        });
                    }
                }
            }

            return events.sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt));
        },
    },

    Mutation: {
        addPlant: async (_: any, args: { name: string; type: PlantType; plantedDate: string; count: number; care?: PlantCareInput; bedId?: string | null } & PlantingArgs, ctx: Ctx) => {
            const user = requireUser(ctx);
            const { name, type, plantedDate, count, care } = args;
            const fields = plantingUpdate(type, args);
            await assertOwnBed(user.userId, args.bedId);
            const code = await generatePlantCode(user.userId, type);
            const doc = await Plant.create({
                name, type, plantedDate: new Date(plantedDate), count, monitored: true, code,
                userId: user.userId, care: care as any, ...fields.set,
                ...(args.bedId ? { bedId: args.bedId } : {}),
            });
            return mapPlant(doc);
        },
        updatePlant: async (_: any, args: { id: string; name: string; type: PlantType; plantedDate: string; count: number; care?: PlantCareInput } & PlantingArgs, ctx: Ctx) => {
            const user = requireUser(ctx);
            const { id, name, type, plantedDate, count, care } = args;
            const current = await Plant.findOne({ _id: id, userId: user.userId }).select('cropName').lean();
            if (!current) throw new Error('plant.notFound');
            const fields = plantingUpdate(type, args, current as { cropName?: string | null });
            const set: Record<string, unknown> = { name, type, plantedDate: new Date(plantedDate), count, ...fields.set };
            if (care !== undefined) set.care = care;
            const update: Record<string, unknown> = { $set: set };
            if (Object.keys(fields.unset).length > 0) update.$unset = fields.unset;
            // The code is never touched here, so changing the crop keeps it.
            const doc = await Plant.findOneAndUpdate({ _id: id, userId: user.userId }, update, { new: true });
            if (!doc) throw new Error('plant.notFound');
            return mapPlant(doc);
        },
        archivePlantWithSummary: async (_: any, { id, summary }: { id: string; summary?: HarvestSummaryInput | null }, ctx: Ctx) => {
            const user = requireUser(ctx);
            // Validates before anything is written, so a bad rating leaves the planting active.
            const clean = cleanHarvestSummary(summary);
            if (!mongoose.isValidObjectId(id)) throw new Error('plant.notFound');
            const now = new Date();
            const set: Record<string, unknown> = { archived: true, archivedAt: now };
            // Without ratings no summary is written; an earlier one (from a previous archive) is kept.
            if (clean) set.harvestSummary = { ...clean, archivedAt: now };
            const doc = await Plant.findOneAndUpdate({ _id: id, userId: user.userId }, { $set: set }, { new: true });
            if (!doc) throw new Error('plant.notFound');
            return mapPlant(doc);
        },
        setHarvestSummary: async (_: any, { id, summary }: { id: string; summary: HarvestSummaryInput }, ctx: Ctx) => {
            const user = requireUser(ctx);
            const clean = cleanHarvestSummary(summary);
            if (!mongoose.isValidObjectId(id)) throw new Error('plant.notFound');
            const current = await Plant.findOne({ _id: id, userId: user.userId }).select('archived archivedAt').lean();
            if (!current) throw new Error('plant.notFound');
            if (!current.archived) throw new Error('plant.notArchived');
            // Rating later keeps the planting's archivedAt; an empty summary removes it.
            const update = clean
                ? { $set: { harvestSummary: { ...clean, archivedAt: current.archivedAt ?? new Date() } } }
                : { $unset: { harvestSummary: '' } };
            const doc = await Plant.findOneAndUpdate({ _id: id, userId: user.userId }, update, { new: true });
            if (!doc) throw new Error('plant.notFound');
            return mapPlant(doc);
        },
        setPlantGrowth: async (_: any, { id, ...args }: { id: string } & GrowthArgs, ctx: Ctx) => {
            const user = requireUser(ctx);
            if (!mongoose.isValidObjectId(id)) throw new Error('plant.notFound');
            const doc = await Plant.findOneAndUpdate({ _id: id, userId: user.userId }, cleanGrowth(args), { new: true });
            if (!doc) throw new Error('plant.notFound');
            return mapPlant(doc);
        },
        setPlantMonitored: async (_: any, { id, monitored }: { id: string; monitored: boolean }, ctx: Ctx) => {
            const user = requireUser(ctx);
            const doc = await Plant.findOneAndUpdate(
                { _id: id, userId: user.userId },
                { monitored },
                { new: true }
            );
            if (!doc) throw new Error('plant.notFound');
            return mapPlant(doc);
        },
        setPlantArchived: async (_: any, { id, archived }: { id: string; archived: boolean }, ctx: Ctx) => {
            const user = requireUser(ctx);
            const doc = await Plant.findOneAndUpdate(
                { _id: id, userId: user.userId },
                { archived, archivedAt: archived ? new Date() : null },
                { new: true }
            );
            if (!doc) throw new Error('plant.notFound');
            return mapPlant(doc);
        },
        archivePlants: async (_: any, { ids }: { ids: string[] }, ctx: Ctx) => {
            const user = requireUser(ctx);
            const validIds = ids.filter(id => mongoose.isValidObjectId(id));
            if (validIds.length === 0) return 0;
            const result = await Plant.updateMany(
                { _id: { $in: validIds }, userId: user.userId, archived: { $ne: true } },
                { $set: { archived: true, archivedAt: new Date() } },
            );
            return result.modifiedCount;
        },
        removePlant: async (_: any, { id }: { id: string }, ctx: Ctx) => {
            const user = requireUser(ctx);
            const result = await Plant.findOneAndDelete({ _id: id, userId: user.userId });
            // Cascade: remove the plant's action log, reminders and cached tip
            await Promise.all([
                PlantAction.deleteMany({ plantId: id, userId: user.userId }),
                PlantReminder.deleteMany({ plantId: id, userId: user.userId }),
                SmartTip.deleteMany({ plantId: id, userId: user.userId }),
                PlantIssue.deleteMany({ plantId: id, userId: user.userId }),
            ]);
            return result !== null;
        },
        logPlantAction: async (_: any, { plantId, type, note, amount, unit }: { plantId: string; type: PlantActionType; note?: string; amount?: number | null; unit?: string | null }, ctx: Ctx) => {
            const user = requireUser(ctx);
            const harvest = cleanHarvestAmount(type, amount, unit);
            const plant = await Plant.findOne({ _id: plantId, userId: user.userId });
            if (!plant) throw new Error('plant.notFound');
            const doc = await PlantAction.create({ plantId, userId: user.userId, type, note: note ?? undefined, ...(harvest ?? {}) });

            // If this action matches a reminder, reset its timer. "Mark done."
            if (isReminderAction(type)) {
                const reminder = await PlantReminder.findOne({
                    plantId, userId: user.userId, actionType: type, enabled: true,
                });
                if (reminder?.once) {
                    // A one-time reminder is done when this care is logged on or after its day;
                    // logged earlier, it stays for its day. Undo (removePlantAction) switches it back on.
                    const zone = await userTimeZone(user.userId);
                    if (localDayNumber(new Date(), zone) >= localDayNumber(reminder.nextDueAt, zone)) {
                        reminder.enabled = false;
                        reminder.doneByActionId = doc._id.toString();
                        reminder.snoozedUntil = undefined;
                        reminder.lastNotifiedAt = undefined;
                        await reminder.save();
                    }
                } else if (reminder) {
                    reminder.nextDueAt = computeNextDueAt(reminder.intervalDays, new Date(), reminder.notifyTime, await userTimeZone(user.userId), 'action');
                    reminder.snoozedUntil = undefined;
                    reminder.lastNotifiedAt = undefined;
                    await reminder.save();
                }
            }
            return mapPlantAction(doc);
        },
        /** Edits the note and, on a harvest entry, the amount (null amount clears it). */
        updatePlantAction: async (_: any, { id, note, amount, unit }: { id: string; note?: string | null; amount?: number | null; unit?: string | null }, ctx: Ctx) => {
            const user = requireUser(ctx);
            if (!mongoose.isValidObjectId(id)) throw new Error('plant.actionNotFound');
            const doc = await PlantAction.findOne({ _id: id, userId: user.userId });
            if (!doc) throw new Error('plant.actionNotFound');
            const harvest = cleanHarvestAmount(doc.type, amount, unit);
            if (note !== undefined) {
                const trimmed = note?.trim();
                doc.note = trimmed ? trimmed : undefined;
            }
            if (amount !== undefined) {
                doc.amount = harvest?.amount;
                doc.unit = harvest?.unit;
            }
            await doc.save();
            return mapPlantAction(doc);
        },
        removePlantAction: async (_: any, { id }: { id: string }, ctx: Ctx) => {
            const user = requireUser(ctx);
            if (!mongoose.isValidObjectId(id)) return false;
            const removed = await PlantAction.findOneAndDelete({ _id: id, userId: user.userId }).lean();
            if (!removed) return false;
            // Deleting (or undoing) a water/fertilize/note entry rolls its reminder
            // back: count again from the newest remaining entry of that type, or now.
            const removedType = removed.type;
            // A one-time reminder this entry completed comes back on, still on its day.
            const reopened = await PlantReminder.findOneAndUpdate(
                { userId: user.userId, doneByActionId: removed._id.toString() },
                { $set: { enabled: true, lastNotifiedAt: new Date() }, $unset: { doneByActionId: '' } },
            );
            if (reopened) return true;
            if (isReminderAction(removedType) && !(await PlantAction.exists({
                plantId: removed.plantId, userId: user.userId, type: removedType, createdAt: { $gt: removed.createdAt },
            }))) {
                const reminder = await PlantReminder.findOne({
                    plantId: removed.plantId, userId: user.userId, actionType: removedType, enabled: true, once: { $ne: true },
                });
                if (reminder) {
                    reminder.nextDueAt = await nextDueFromLastAction(reminder, await userTimeZone(user.userId));
                    reminder.snoozedUntil = undefined;
                    // Already due: the user is in the app, so skip a duplicate push after Undo.
                    if (reminder.nextDueAt.getTime() <= Date.now()) reminder.lastNotifiedAt = new Date();
                    await reminder.save();
                }
            }
            return true;
        },
    },
    Plant: {
        /** The plants query fills this in one batch; other results look it up. */
        harvestTotals: async (p: any, _: any, ctx: Ctx) => {
            if (Array.isArray(p.harvestTotals)) return p.harvestTotals;
            if (!ctx.user) return [];
            return (await harvestTotalsFor(ctx.user.userId, [p.id])).get(p.id) ?? [];
        },
    },
};
