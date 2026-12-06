import { Plant, User, UserSettings, PlantAction, DailyBriefing, PlantReminder, PushSubscription, PasswordResetToken, EmailVerificationToken, SmartTip, AiUsage, WaitlistEntry, Feedback, Greenhouse, Bed, UsageDaily, PlantIssue } from '../../models';
import { forgetAccount } from '../../graphql/authContext';
import { verifyPassword } from '../../auth';
import { Ctx, requireUser } from '../../graphql/context';
import { enforceAuthLimit } from '../../security/rateLimit';

/**
 * Hard-delete a user and every per-user document they own. Used by both
 * deleteMyAccount (self-serve) and adminDeleteUser (superuser). Done in
 * parallel — none depend on each other; the User doc is removed last so a
 * partial failure leaves the account intact and retryable.
 */
export async function cascadeDeleteUser(userId: string): Promise<void> {
    await Promise.all([
        Plant.deleteMany({ userId }),
        PlantAction.deleteMany({ userId }),
        PlantReminder.deleteMany({ userId }),
        PushSubscription.deleteMany({ userId }),
        PasswordResetToken.deleteMany({ userId }),
        EmailVerificationToken.deleteMany({ userId }),
        DailyBriefing.deleteMany({ userId }),
        SmartTip.deleteMany({ userId }),
        AiUsage.deleteMany({ userId }),
        UserSettings.deleteMany({ userId }),
        WaitlistEntry.deleteMany({ userId }),
        Feedback.deleteMany({ userId }),
        Greenhouse.deleteMany({ userId }),
        Bed.deleteMany({ userId }),
        PlantIssue.deleteMany({ userId }),
        UsageDaily.updateMany({ users: userId }, { $pull: { users: userId } }),
    ]);
    await User.deleteOne({ _id: userId });
    forgetAccount(userId);
}

/**
 * Build a portable JSON snapshot of everything we hold for a user (GDPR Art. 20).
 * Excludes auth secrets (passwordHash), short-lived tokens, push keys, and
 * internal AI billing rows — none qualify as the user's own personal data.
 */
export async function exportUserData(userId: string): Promise<Record<string, unknown>> {
    const [user, settings, plants, plantActions, reminders, dailyBriefings, smartTips, waitlist, feedback, greenhouses, beds, plantIssues] = await Promise.all([
        User.findById(userId).select('-passwordHash -__v').lean(),
        UserSettings.findOne({ userId }).select('-__v').lean(),
        Plant.find({ userId }).select('-__v').lean(),
        PlantAction.find({ userId }).select('-__v').lean(),
        PlantReminder.find({ userId }).select('-__v').lean(),
        DailyBriefing.find({ userId }).select('-__v').lean(),
        SmartTip.find({ userId }).select('-__v').lean(),
        WaitlistEntry.findOne({ userId }).select('-__v -_id -userId').lean(),
        Feedback.find({ userId }).select('-__v -userId -email').sort({ createdAt: 1 }).lean(),
        Greenhouse.find({ userId }).select('-__v').sort({ order: 1 }).lean(),
        Bed.find({ userId }).select('-__v').sort({ order: 1 }).lean(),
        PlantIssue.find({ userId }).select('-__v').sort({ startedAt: 1 }).lean(),
    ]);
    return {
        exportedAt: new Date().toISOString(),
        format: 'growwatch-export-v2',
        user,
        settings,
        plants,
        plantActions,
        reminders,
        dailyBriefings,
        smartTips,
        waitlist,
        feedback,
        greenhouses,
        beds,
        plantIssues,
    };
}

export const resolvers = {
    Query: {
        exportMyData: async (_: any, __: any, ctx: Ctx) => {
            const authUser = requireUser(ctx);
            const user = await User.findById(authUser.userId).lean();
            if (!user) throw new Error('account.notFound');
            const data = await exportUserData(authUser.userId);
            return JSON.stringify(data, null, 2);
        },
        myAccountHasPassword: async (_: any, __: any, ctx: Ctx) => {
            const authUser = requireUser(ctx);
            const user = await User.findById(authUser.userId).lean();
            if (!user) throw new Error('account.notFound');
            return !!user.passwordHash;
        },
    },

    Mutation: {
        deleteMyAccount: async (
            _: any,
            { password, confirmEmail }: { password?: string | null; confirmEmail?: string | null },
            ctx: Ctx,
        ) => {
            const authUser = requireUser(ctx);
            const user = await User.findById(authUser.userId);
            if (!user) throw new Error('account.notFound');
            if (user.passwordHash) {
                enforceAuthLimit('deleteAccount', ctx.ip);
                if (!password || !(await verifyPassword(password, user.passwordHash))) {
                    throw new Error('auth.invalidPassword');
                }
            } else {
                // Google-only accounts have no password to check. The signed-in
                // session authenticates; typing the address confirms intent.
                const typed = (confirmEmail ?? '').trim().toLowerCase();
                if (!typed || typed !== user.email.toLowerCase()) {
                    throw new Error('account.emailMismatch');
                }
            }
            await cascadeDeleteUser(authUser.userId);
            return true;
        },
    },
};
