import mongoose from 'mongoose';
import { Plant, PlantAction, PlantActionType, PlantReminder, SmartTip } from '../../models';
import { PlantType } from '../../plantTypes';
import { plantingUpdate, PlantingArgs } from './plantingFields';
import { dateAsString, toIso } from '../../graphql/dates';
import { Ctx, requireUser } from '../../graphql/context';
import { computeNextDueAt } from '../reminders/schedule';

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
        harvestSummary: doc.harvestSummary && doc.harvestSummary.taste
            ? {
                taste: doc.harvestSummary.taste,
                fertility: doc.harvestSummary.fertility,
                recommendation: doc.harvestSummary.recommendation,
                notes: doc.harvestSummary.notes ?? null,
                archivedAt: dateAsString(doc.harvestSummary.archivedAt ?? new Date()),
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

interface HarvestSummaryInput {
    taste: number;
    fertility: number;
    recommendation: 'yes' | 'maybe' | 'no';
    notes?: string;
}

/**
 * Builds a human-friendly identifier for a new plant, scoped per user per code prefix (not per type, so a planting that changed crop keeps its number).
 * Format: <3-letter type prefix>-<zero-padded sequence>, e.g. TOM-01.
 * Sequence never reuses — if TOM-01/02/03 exist and 02 is deleted, the next
 * tomato is still TOM-04.
 */
async function generatePlantCode(userId: string, type: PlantType): Promise<string> {
    const prefix = type.slice(0, 3).toUpperCase();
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
            return docs.map(mapPlant);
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

            const [plants, actions, reminders] = await Promise.all([
                Plant.find({ userId }).select('name type').lean(),
                PlantAction.find({
                    userId,
                    createdAt: { $gte: fromDate, $lte: toDate },
                }).sort({ createdAt: 1 }).lean(),
                PlantReminder.find({ userId, enabled: true }).lean(),
            ]);

            const plantMap = new Map<string, { name: string; type: string }>();
            for (const p of plants) plantMap.set((p as any)._id.toString(), { name: p.name, type: p.type });

            const events: any[] = [];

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
                let cursor = new Date(r.nextDueAt);
                const step = r.intervalDays * 86_400_000;
                // Cap projections at 50 to avoid runaway loops on absurd ranges
                let safety = 0;
                while (cursor <= toDate && safety < 50) {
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
                    cursor = new Date(cursor.getTime() + step);
                    safety++;
                }
            }

            return events.sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt));
        },
    },

    Mutation: {
        addPlant: async (_: any, args: { name: string; type: PlantType; plantedDate: string; count: number; care?: PlantCareInput } & PlantingArgs, ctx: Ctx) => {
            const user = requireUser(ctx);
            const { name, type, plantedDate, count, care } = args;
            const fields = plantingUpdate(type, args);
            const code = await generatePlantCode(user.userId, type);
            const doc = await Plant.create({
                name, type, plantedDate: new Date(plantedDate), count, monitored: true, code,
                userId: user.userId, care: care as any, ...fields.set,
            });
            return mapPlant(doc);
        },
        updatePlant: async (_: any, args: { id: string; name: string; type: PlantType; plantedDate: string; count: number; care?: PlantCareInput } & PlantingArgs, ctx: Ctx) => {
            const user = requireUser(ctx);
            const { id, name, type, plantedDate, count, care } = args;
            const current = await Plant.findOne({ _id: id, userId: user.userId }).select('cropName').lean();
            if (!current) throw new Error('Plant not found');
            const fields = plantingUpdate(type, args, current as { cropName?: string | null });
            const set: Record<string, unknown> = { name, type, plantedDate: new Date(plantedDate), count, ...fields.set };
            if (care !== undefined) set.care = care;
            const update: Record<string, unknown> = { $set: set };
            if (Object.keys(fields.unset).length > 0) update.$unset = fields.unset;
            // The code is never touched here, so changing the crop keeps it.
            const doc = await Plant.findOneAndUpdate({ _id: id, userId: user.userId }, update, { new: true });
            if (!doc) throw new Error('Plant not found');
            return mapPlant(doc);
        },
        archivePlantWithSummary: async (_: any, { id, summary }: { id: string; summary: HarvestSummaryInput }, ctx: Ctx) => {
            const user = requireUser(ctx);
            if (summary.taste < 1 || summary.taste > 5) throw new Error('Invalid taste rating');
            if (summary.fertility < 1 || summary.fertility > 5) throw new Error('Invalid fertility rating');
            if (!['yes', 'maybe', 'no'].includes(summary.recommendation)) throw new Error('Invalid recommendation');
            const now = new Date();
            const doc = await Plant.findOneAndUpdate(
                { _id: id, userId: user.userId },
                {
                    archived: true,
                    archivedAt: now,
                    harvestSummary: {
                        taste: summary.taste,
                        fertility: summary.fertility,
                        recommendation: summary.recommendation,
                        notes: summary.notes,
                        archivedAt: now,
                    },
                },
                { new: true }
            );
            if (!doc) throw new Error('Plant not found');
            return mapPlant(doc);
        },
        setPlantMonitored: async (_: any, { id, monitored }: { id: string; monitored: boolean }, ctx: Ctx) => {
            const user = requireUser(ctx);
            const doc = await Plant.findOneAndUpdate(
                { _id: id, userId: user.userId },
                { monitored },
                { new: true }
            );
            if (!doc) throw new Error('Plant not found');
            return mapPlant(doc);
        },
        setPlantArchived: async (_: any, { id, archived }: { id: string; archived: boolean }, ctx: Ctx) => {
            const user = requireUser(ctx);
            const doc = await Plant.findOneAndUpdate(
                { _id: id, userId: user.userId },
                { archived, archivedAt: archived ? new Date() : null },
                { new: true }
            );
            if (!doc) throw new Error('Plant not found');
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
            ]);
            return result !== null;
        },
        logPlantAction: async (_: any, { plantId, type, note }: { plantId: string; type: PlantActionType; note?: string }, ctx: Ctx) => {
            const user = requireUser(ctx);
            const plant = await Plant.findOne({ _id: plantId, userId: user.userId });
            if (!plant) throw new Error('Plant not found');
            const doc = await PlantAction.create({ plantId, userId: user.userId, type, note: note ?? undefined });

            // If this action matches a reminder, reset its timer. "Mark done."
            if (type === 'water' || type === 'fertilize' || type === 'note') {
                const reminder = await PlantReminder.findOne({
                    plantId, userId: user.userId, actionType: type, enabled: true,
                });
                if (reminder) {
                    reminder.nextDueAt = computeNextDueAt(reminder.intervalDays, new Date(), reminder.notifyTime);
                    reminder.snoozedUntil = undefined;
                    reminder.lastNotifiedAt = undefined;
                    await reminder.save();
                }
            }
            return mapPlantAction(doc);
        },
        removePlantAction: async (_: any, { id }: { id: string }, ctx: Ctx) => {
            const user = requireUser(ctx);
            const result = await PlantAction.findOneAndDelete({ _id: id, userId: user.userId });
            return result !== null;
        },
    },
};
