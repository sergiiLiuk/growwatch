import mongoose from 'mongoose';
import { Feedback, FEEDBACK_MESSAGE_MAX, FEEDBACK_MESSAGE_MIN, FEEDBACK_TYPES, FeedbackType, PlantAction, User, UserSettings } from '../../models';
import { Ctx, requireSuperuser, requireUser } from '../../graphql/context';
import { toIso } from '../../graphql/dates';
import { sendFeedbackEmail } from '../../services/emailSender';
import { reportError } from '../../monitoring';
import { cleanContext } from './context';

const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;
/** Reports one user may send per rolling hour. */
const RATE_LIMIT = 5;
const STRIP_HIDE_MS = 14 * DAY_MS;
/** Ask after 3 days of use: early enough that testers' answers arrive within a 14-day test. */
const ASK_AFTER_MS = 3 * DAY_MS;
const PAGE_DEFAULT = 50;
const PAGE_MAX = 100;

function mapFeedback(doc: any) {
    return {
        id: String(doc._id),
        email: doc.email,
        type: doc.type,
        message: doc.message,
        context: doc.context ?? null,
        status: doc.status,
        createdAt: toIso(doc.createdAt),
        doneAt: doc.doneAt ? toIso(doc.doneAt) : null,
    };
}

export const resolvers = {
    Query: {
        feedbackAskDue: async (_: any, __: any, ctx: Ctx) => {
            const user = requireUser(ctx);
            const [account, settings, acted] = await Promise.all([
                User.findById(user.userId).select('createdAt').lean(),
                UserSettings.findOne({ userId: user.userId }).select('feedbackAskedAt').lean(),
                PlantAction.exists({ userId: user.userId }),
            ]);
            if (!account || settings?.feedbackAskedAt || !acted) return false;
            return Date.now() - new Date((account as any).createdAt).getTime() >= ASK_AFTER_MS;
        },

        feedback: async (_: any, args: { status?: string | null; offset?: number | null; limit?: number | null }, ctx: Ctx) => {
            requireSuperuser(ctx);
            const filter: Record<string, string> = args.status === 'new' || args.status === 'done' ? { status: args.status } : {};
            const offset = Math.max(0, args.offset ?? 0);
            const limit = Math.min(PAGE_MAX, Math.max(1, args.limit ?? PAGE_DEFAULT));
            const docs = await Feedback.find(filter).sort({ createdAt: -1 }).skip(offset).limit(limit).lean();
            return docs.map(mapFeedback);
        },

        feedbackNewCount: async (_: any, __: any, ctx: Ctx) => {
            requireSuperuser(ctx);
            return Feedback.countDocuments({ status: 'new' });
        },
    },

    Mutation: {
        sendFeedback: async (_: any, args: { type: string; message: string; context?: unknown }, ctx: Ctx) => {
            const user = requireUser(ctx);
            if (!FEEDBACK_TYPES.includes(args.type as FeedbackType)) throw new Error('feedback.invalidType');
            const type = args.type as FeedbackType;
            const message = (args.message ?? '').trim();
            if (message.length < FEEDBACK_MESSAGE_MIN) throw new Error('feedback.tooShort');
            if (message.length > FEEDBACK_MESSAGE_MAX) throw new Error('feedback.tooLong');

            const lastHour = () => ({ userId: user.userId, createdAt: { $gt: new Date(Date.now() - HOUR_MS) } });
            if (await Feedback.countDocuments(lastHour()) >= RATE_LIMIT) throw new Error('feedback.rateLimited');

            const account = await User.findById(user.userId).select('email').lean();
            const email = account?.email ?? user.email;
            const context = cleanContext(args.context);
            const doc = await Feedback.create({
                userId: user.userId, email, type, message, status: 'new',
                ...(context ? { context } : {}),
            });
            // Reports sent at the same moment all pass the count above. Keep this one only if it is
            // among the first RATE_LIMIT of the hour (ids grow with time), so a burst cannot exceed it.
            const position = await Feedback.countDocuments({ ...lastHour(), _id: { $lte: doc._id } });
            if (position > RATE_LIMIT) {
                await Feedback.deleteOne({ _id: doc._id });
                throw new Error('feedback.rateLimited');
            }

            // The report is saved; an email problem must never fail the request.
            try {
                await sendFeedbackEmail({ id: String(doc._id), type: doc.type, email, message, context, createdAt: doc.createdAt });
            } catch (err) {
                console.error('Feedback email failed:', err);
                reportError(err, { feedbackId: String(doc._id) });
            }
            return true;
        },

        hideFeedbackStrip: async (_: any, __: any, ctx: Ctx) => {
            const user = requireUser(ctx);
            const until = new Date(Date.now() + STRIP_HIDE_MS);
            await UserSettings.updateOne(
                { userId: user.userId },
                { $set: { feedbackStripHiddenUntil: until }, $setOnInsert: { userId: user.userId } },
                { upsert: true },
            );
            return until.toISOString();
        },

        markFeedbackAsked: async (_: any, __: any, ctx: Ctx) => {
            const user = requireUser(ctx);
            const settings = await UserSettings.findOne({ userId: user.userId }).select('feedbackAskedAt').lean();
            if (!settings?.feedbackAskedAt) {
                await UserSettings.updateOne(
                    { userId: user.userId },
                    { $set: { feedbackAskedAt: new Date() }, $setOnInsert: { userId: user.userId } },
                    { upsert: true },
                );
            }
            return true;
        },

        setFeedbackStatus: async (_: any, args: { id: string; status: string }, ctx: Ctx) => {
            requireSuperuser(ctx);
            if (args.status !== 'new' && args.status !== 'done') throw new Error('feedback.invalidStatus');
            if (!mongoose.isValidObjectId(args.id)) throw new Error('feedback.notFound');
            const update = args.status === 'done'
                ? { $set: { status: 'done', doneAt: new Date() } }
                : { $set: { status: 'new' }, $unset: { doneAt: '' } };
            const doc = await Feedback.findByIdAndUpdate(args.id, update, { returnDocument: 'after' }).lean();
            if (!doc) throw new Error('feedback.notFound');
            return mapFeedback(doc);
        },
    },
};
