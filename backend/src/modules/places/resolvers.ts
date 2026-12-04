import mongoose from 'mongoose';
import { Bed, Greenhouse, Plant } from '../../models';
import { Ctx, requireUser } from '../../graphql/context';

export const PLACE_NAME_MAX = 40;
/** Plenty for a home grower; stops a runaway client from filling the collection. */
const MAX_GREENHOUSES = 20;
const MAX_BEDS_PER_GREENHOUSE = 50;

/** Trimmed name, 1–40 characters, or `place.nameRequired`. */
export function cleanPlaceName(name: string | null | undefined): string {
    const n = (name ?? '').trim().replace(/\s+/g, ' ');
    if (!n) throw new Error('place.nameRequired');
    return n.slice(0, PLACE_NAME_MAX);
}

function mapBed(b: any) {
    return { id: b._id.toString(), greenhouseId: b.greenhouseId, name: b.name, order: b.order ?? 0 };
}

function mapGreenhouse(g: any, beds: any[]) {
    return {
        id: g._id.toString(),
        name: g.name,
        order: g.order ?? 0,
        beds: beds.filter(b => b.greenhouseId === g._id.toString()).map(mapBed),
    };
}

async function ownGreenhouse(userId: string, id: string) {
    if (!mongoose.isValidObjectId(id)) throw new Error('place.notFound');
    const g = await Greenhouse.findOne({ _id: id, userId });
    if (!g) throw new Error('place.notFound');
    return g;
}

async function ownBed(userId: string, id: string) {
    if (!mongoose.isValidObjectId(id)) throw new Error('place.notFound');
    const b = await Bed.findOne({ _id: id, userId });
    if (!b) throw new Error('place.notFound');
    return b;
}

/** Throws place.notFound unless the bed exists and belongs to the user. Null/undefined passes. */
export async function assertOwnBed(userId: string, bedId: string | null | undefined): Promise<void> {
    if (bedId === null || bedId === undefined || bedId === '') return;
    await ownBed(userId, bedId);
}

async function nextOrder(model: any, filter: Record<string, unknown>): Promise<number> {
    const last = await model.findOne(filter).sort({ order: -1 }).select('order').lean();
    return last ? (last.order ?? 0) + 1 : 0;
}

/** The user's first greenhouse, created (named `name`) when there is none. */
async function firstGreenhouse(userId: string, name: string) {
    const existing = await Greenhouse.findOne({ userId }).sort({ order: 1, createdAt: 1 });
    if (existing) return existing;
    return Greenhouse.create({ userId, name, order: 0 });
}

export const resolvers = {
    Query: {
        greenhouses: async (_: any, __: any, ctx: Ctx) => {
            if (!ctx.user) return [];
            const userId = ctx.user.userId;
            const [greenhouses, beds] = await Promise.all([
                Greenhouse.find({ userId }).sort({ order: 1, createdAt: 1 }).lean(),
                Bed.find({ userId }).sort({ order: 1, createdAt: 1 }).lean(),
            ]);
            return greenhouses.map(g => mapGreenhouse(g, beds));
        },
    },

    Mutation: {
        addGreenhouse: async (_: any, { name }: { name: string }, ctx: Ctx) => {
            const user = requireUser(ctx);
            const clean = cleanPlaceName(name);
            if ((await Greenhouse.countDocuments({ userId: user.userId })) >= MAX_GREENHOUSES) throw new Error('place.tooMany');
            const g = await Greenhouse.create({ userId: user.userId, name: clean, order: await nextOrder(Greenhouse, { userId: user.userId }) });
            return mapGreenhouse(g, []);
        },

        renameGreenhouse: async (_: any, { id, name }: { id: string; name: string }, ctx: Ctx) => {
            const user = requireUser(ctx);
            const clean = cleanPlaceName(name);
            const g = await ownGreenhouse(user.userId, id);
            g.name = clean;
            await g.save();
            const beds = await Bed.find({ userId: user.userId, greenhouseId: id }).sort({ order: 1, createdAt: 1 }).lean();
            return mapGreenhouse(g, beds);
        },

        removeGreenhouse: async (_: any, { id }: { id: string }, ctx: Ctx) => {
            const user = requireUser(ctx);
            const g = await ownGreenhouse(user.userId, id);
            const bedIds = (await Bed.find({ userId: user.userId, greenhouseId: id }).select('_id').lean()).map(b => b._id.toString());
            if (bedIds.length) await Plant.updateMany({ userId: user.userId, bedId: { $in: bedIds } }, { $unset: { bedId: '' } });
            await Bed.deleteMany({ userId: user.userId, greenhouseId: id });
            await g.deleteOne();
            return true;
        },

        addBed: async (_: any, { name, greenhouseId }: { name: string; greenhouseId?: string | null }, ctx: Ctx) => {
            const user = requireUser(ctx);
            const clean = cleanPlaceName(name);
            const g = greenhouseId
                ? await ownGreenhouse(user.userId, greenhouseId)
                : await firstGreenhouse(user.userId, 'My greenhouse');
            const gid = g._id.toString();
            if ((await Bed.countDocuments({ userId: user.userId, greenhouseId: gid })) >= MAX_BEDS_PER_GREENHOUSE) throw new Error('place.tooMany');
            const b = await Bed.create({ userId: user.userId, greenhouseId: gid, name: clean, order: await nextOrder(Bed, { userId: user.userId, greenhouseId: gid }) });
            return mapBed(b);
        },

        renameBed: async (_: any, { id, name }: { id: string; name: string }, ctx: Ctx) => {
            const user = requireUser(ctx);
            const clean = cleanPlaceName(name);
            const b = await ownBed(user.userId, id);
            b.name = clean;
            await b.save();
            return mapBed(b);
        },

        removeBed: async (_: any, { id }: { id: string }, ctx: Ctx) => {
            const user = requireUser(ctx);
            const b = await ownBed(user.userId, id);
            await Plant.updateMany({ userId: user.userId, bedId: id }, { $unset: { bedId: '' } });
            await b.deleteOne();
            return true;
        },

        reorderBeds: async (_: any, { greenhouseId, ids }: { greenhouseId: string; ids: string[] }, ctx: Ctx) => {
            const user = requireUser(ctx);
            await ownGreenhouse(user.userId, greenhouseId);
            const beds = await Bed.find({ userId: user.userId, greenhouseId }).sort({ order: 1, createdAt: 1 });
            const listed = ids.filter((id, i) => ids.indexOf(id) === i && beds.some(b => b._id.toString() === id));
            const rest = beds.filter(b => !listed.includes(b._id.toString())).map(b => b._id.toString());
            const order = [...listed, ...rest];
            await Promise.all(beds.map(b => {
                b.order = order.indexOf(b._id.toString());
                return b.save();
            }));
            return beds.sort((a, b) => a.order - b.order).map(mapBed);
        },

        movePlants: async (_: any, { ids, bedId }: { ids: string[]; bedId?: string | null }, ctx: Ctx) => {
            const user = requireUser(ctx);
            await assertOwnBed(user.userId, bedId);
            const valid = ids.filter(id => mongoose.isValidObjectId(id));
            if (valid.length === 0) return 0;
            const update = bedId ? { $set: { bedId } } : { $unset: { bedId: '' } };
            const res = await Plant.updateMany({ _id: { $in: valid }, userId: user.userId }, update);
            return res.modifiedCount;
        },
    },
};
