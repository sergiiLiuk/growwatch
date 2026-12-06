import mongoose from 'mongoose';
import { Plant, PlantIssue } from '../../models';
import { Ctx, requireSuperuser, requireUser } from '../../graphql/context';

/** Days until Home asks whether a problem is better, and again after "Still there". */
export const FOLLOW_UP_DAYS = 3;
export const NOTE_MAX = 500;
export const NOTES_MAX = 20;
export const CUSTOM_NAME_MAX = 60;
/** Plenty for a home grower; stops a runaway client from filling the collection. */
const MAX_ISSUES_PER_PLANT = 50;
const KEY = /^[a-z][a-z0-9_]{1,39}$/;
const DAY_MS = 86_400_000;

function iso(d: Date | null | undefined) { return d ? new Date(d).toISOString() : null; }

function mapIssue(i: any) {
    return {
        id: i._id.toString(),
        plantId: i.plantId,
        key: i.key,
        customName: i.customName ?? null,
        symptoms: i.symptoms ?? [],
        status: i.status,
        startedAt: iso(i.startedAt)!,
        resolvedAt: iso(i.resolvedAt),
        followUpAt: i.status === 'open' ? iso(i.followUpAt) : null,
        notes: (i.notes ?? []).map((n: any) => ({ at: iso(n.at)!, text: n.text })),
    };
}

async function ownIssue(userId: string, id: string) {
    if (!mongoose.isValidObjectId(id)) throw new Error('issue.notFound');
    const i = await PlantIssue.findOne({ _id: id, userId });
    if (!i) throw new Error('issue.notFound');
    return i;
}

const cleanText = (s: string | null | undefined, max: number) => (s ?? '').trim().replace(/[ \t]+/g, ' ').slice(0, max);

export const resolvers = {
    Query: {
        plantIssues: async (_: any, { plantId }: { plantId?: string | null }, ctx: Ctx) => {
            const user = requireUser(ctx);
            const list = await PlantIssue.find({ userId: user.userId, ...(plantId ? { plantId } : {}) }).sort({ startedAt: -1 }).lean();
            return list.map(mapIssue);
        },
        adminPlantIssueStats: async (_: any, __: any, ctx: Ctx) => {
            requireSuperuser(ctx);
            const rows = await PlantIssue.aggregate([
                { $group: { _id: '$key', count: { $sum: 1 }, resolved: { $sum: { $cond: [{ $eq: ['$status', 'resolved'] }, 1, 0] } } } },
                { $sort: { count: -1, _id: 1 } },
            ]);
            return rows.map((r: any) => ({ key: r._id, count: r.count, resolved: r.resolved }));
        },
    },
    Mutation: {
        reportPlantIssue: async (_: any, { plantId, key, symptoms, customName }: { plantId: string; key: string; symptoms?: string[] | null; customName?: string | null }, ctx: Ctx) => {
            const user = requireUser(ctx);
            if (!KEY.test(key)) throw new Error('issue.invalidKey');
            const plant = mongoose.isValidObjectId(plantId) ? await Plant.findOne({ _id: plantId, userId: user.userId }).lean() : null;
            if (!plant) throw new Error('plant.notFound');
            const name = cleanText(customName, CUSTOM_NAME_MAX);
            if (key === 'other' && !name) throw new Error('issue.nameRequired');
            if (await PlantIssue.countDocuments({ userId: user.userId, plantId }) >= MAX_ISSUES_PER_PLANT) throw new Error('issue.limit');
            const now = new Date();
            const doc = await PlantIssue.create({
                userId: user.userId,
                plantId,
                key,
                customName: key === 'other' ? name : undefined,
                symptoms: (symptoms ?? []).filter(s => KEY.test(s)).slice(0, 20),
                status: 'open',
                startedAt: now,
                followUpAt: new Date(now.getTime() + FOLLOW_UP_DAYS * DAY_MS),
                notes: [],
            });
            return mapIssue(doc);
        },
        addPlantIssueNote: async (_: any, { id, text }: { id: string; text: string }, ctx: Ctx) => {
            const user = requireUser(ctx);
            const i = await ownIssue(user.userId, id);
            const t = cleanText(text, NOTE_MAX);
            if (!t) throw new Error('issue.noteRequired');
            if (i.notes.length >= NOTES_MAX) throw new Error('issue.noteLimit');
            i.notes.push({ at: new Date(), text: t } as any);
            await i.save();
            return mapIssue(i);
        },
        setPlantIssueStatus: async (_: any, { id, status }: { id: string; status: string }, ctx: Ctx) => {
            const user = requireUser(ctx);
            if (status !== 'open' && status !== 'resolved') throw new Error('issue.invalidStatus');
            const i = await ownIssue(user.userId, id);
            i.status = status;
            if (status === 'resolved') { i.resolvedAt = new Date(); i.followUpAt = undefined; }
            else { i.resolvedAt = undefined; i.followUpAt = new Date(Date.now() + FOLLOW_UP_DAYS * DAY_MS); }
            await i.save();
            return mapIssue(i);
        },
        postponePlantIssueFollowUp: async (_: any, { id }: { id: string }, ctx: Ctx) => {
            const user = requireUser(ctx);
            const i = await ownIssue(user.userId, id);
            if (i.status === 'open') { i.followUpAt = new Date(Date.now() + FOLLOW_UP_DAYS * DAY_MS); await i.save(); }
            return mapIssue(i);
        },
        removePlantIssue: async (_: any, { id }: { id: string }, ctx: Ctx) => {
            const user = requireUser(ctx);
            const i = await ownIssue(user.userId, id);
            await i.deleteOne();
            return true;
        },
    },
};
