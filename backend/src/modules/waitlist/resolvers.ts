import { UserSettings, WaitlistEntry, WISH_MAX_LENGTH } from '../../models';
import { Ctx, requireUser } from '../../graphql/context';
import { toIso } from '../../graphql/dates';

/** Picked features; entries from before multi-select only have topFeature. */
export function entryFeatures(doc: { features?: string[] | null; topFeature?: string | null }): string[] {
    if (doc.features?.length) return doc.features;
    return doc.topFeature ? [doc.topFeature] : [];
}

function mapEntry(doc: any) {
    return { joinedAt: toIso(doc.joinedAt), topFeature: doc.topFeature ?? null, features: entryFeatures(doc), wish: doc.wish ?? null };
}

/** Trimmed wish, or null when blank. Throws the translation key when too long. */
function cleanWish(raw: string | null | undefined): string | null {
    const wish = (raw ?? '').trim();
    if (wish.length > WISH_MAX_LENGTH) throw new Error('pro.wishTooLong');
    return wish || null;
}

export const resolvers = {
    Query: {
        myWaitlist: async (_: any, __: any, ctx: Ctx) => {
            const user = requireUser(ctx);
            const doc = await WaitlistEntry.findOne({ userId: user.userId }).lean();
            return doc ? mapEntry(doc) : null;
        },
    },
    Mutation: {
        joinWaitlist: async (_: any, { topFeature, features: rawFeatures, wish: rawWish }: { topFeature?: string | null; features?: string[] | null; wish?: string | null }, ctx: Ctx) => {
            const user = requireUser(ctx);
            const features = rawFeatures ? [...new Set(rawFeatures)] : (topFeature ? [topFeature] : []);
            const wish = cleanWish(rawWish);
            const now = new Date();
            const settings = await UserSettings.findOne({ userId: user.userId }).select('locale').lean();
            const filter = { userId: user.userId };
            const doc = await WaitlistEntry.findOneAndUpdate(
                filter,
                {
                    $set: { topFeature: features[0] ?? null, features, wish, consentAt: now, locale: settings?.locale },
                    $setOnInsert: { joinedAt: now },
                },
                { upsert: true, returnDocument: 'after', lean: true },
            ).catch(async (err: any) => {
                // Concurrent first-time joins can race on the unique index; the other write won.
                if (err?.code === 11000) return WaitlistEntry.findOne(filter).lean();
                throw err;
            });
            return mapEntry(doc);
        },
        leaveWaitlist: async (_: any, __: any, ctx: Ctx) => {
            const user = requireUser(ctx);
            await WaitlistEntry.deleteMany({ userId: user.userId });
            return true;
        },
    },
};
