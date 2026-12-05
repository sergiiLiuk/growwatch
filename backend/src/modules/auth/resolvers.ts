import * as crypto from 'crypto';
import { User, UserSettings, PasswordResetToken, EmailVerificationToken } from '../../models';
import { signToken, verifyPassword, hashPassword } from '../../auth';
import { sendPasswordResetEmail, sendEmailVerificationEmail } from '../../services/emailSender';
import type { EmailLocale } from '../../services/emailSender';
import { isDeliverableEmail } from '../../services/emailAddress';
import { Ctx, requireUser } from '../../graphql/context';
import { enforceAuthLimit } from '../../security/rateLimit';
import { featuresFor } from '../../plans';
import { touchLastActive } from '../../lastActive';

/**
 * Invalidate any prior unused verification tokens, mint a new one (24h expiry),
 * and send the verification email. Centralised so register, refresh, and
 * "Send again" all behave identically.
 */
async function issueVerificationEmail(userId: string, email: string, locale: EmailLocale): Promise<void> {
    await EmailVerificationToken.updateMany(
        { userId, usedAt: null },
        { $set: { usedAt: new Date() } }
    );
    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
    await EmailVerificationToken.create({ userId, tokenHash, expiresAt });
    const baseUrl = process.env.FRONTEND_URL || 'http://localhost:4200';
    const verifyUrl = `${baseUrl}/verify-email?token=${rawToken}`;
    await sendEmailVerificationEmail(email, verifyUrl, locale);
}

export const resolvers = {
    Query: {
        me: async (_: any, __: any, ctx: Ctx) => {
            const authUser = requireUser(ctx);
            const user = await User.findById(authUser.userId).lean();
            if (!user) throw new Error('Unauthorized');
            return {
                token: '',
                email: user.email,
                role: user.role,
                userId: authUser.userId,
                subscriptionTier: user.subscriptionTier ?? 'free',
                emailVerified: user.emailVerified ?? false,
                features: featuresFor(user),
            };
        },
    },

    Mutation: {
        login: async (_: any, { email, password }: { email: string; password: string }, ctx: Ctx) => {
            enforceAuthLimit('login', ctx.ip);
            const trimmedEmail = email.trim().toLowerCase();
            const user = await User.findOne({ email: trimmedEmail });
            // Throw error messages as i18n keys so the frontend can translate
            // them. Differentiates the two failures (user enumeration is fine
            // here — the product surfaces it deliberately for clearer UX).
            if (!user) throw new Error('auth.userNotFound');
            if (!(await verifyPassword(password, user.passwordHash))) {
                throw new Error('auth.invalidPassword');
            }
            const userId = user._id.toString();
            const token = signToken({ userId, email: user.email, role: user.role });
            await touchLastActive(userId).catch(err => console.error('touchLastActive failed:', err));
            return { token, email: user.email, role: user.role, userId, subscriptionTier: user.subscriptionTier ?? 'free', emailVerified: user.emailVerified ?? false, features: featuresFor(user) };
        },
        requestPasswordReset: async (_: any, { email }: { email: string }, ctx: Ctx) => {
            enforceAuthLimit('reset', ctx.ip);
            const trimmedEmail = email.trim().toLowerCase();
            const user = await User.findOne({ email: trimmedEmail });
            // Always return true — never leak whether the account exists.
            if (!user) return true;
            const userId = user._id.toString();
            // Invalidate any prior unused tokens for this user.
            await PasswordResetToken.updateMany(
                { userId, usedAt: null },
                { $set: { usedAt: new Date() } }
            );
            const rawToken = crypto.randomBytes(32).toString('hex');
            const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
            const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hour
            await PasswordResetToken.create({ userId, tokenHash, expiresAt });
            const baseUrl = process.env.FRONTEND_URL || 'http://localhost:4200';
            const resetUrl = `${baseUrl}/reset-password?token=${rawToken}`;
            const settings = await UserSettings.findOne({ userId }).lean();
            const locale: EmailLocale = settings?.locale === 'en' ? 'en' : 'da';
            await sendPasswordResetEmail(trimmedEmail, resetUrl, locale);
            return true;
        },
        resetPassword: async (_: any, { token, newPassword }: { token: string; newPassword: string }) => {
            if (!token) throw new Error('auth.linkInvalid');
            if (!newPassword || newPassword.length < 8) {
                throw new Error('auth.passwordTooShort');
            }
            const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
            const record = await PasswordResetToken.findOne({ tokenHash });
            if (!record) throw new Error('auth.linkInvalid');
            if (record.usedAt) throw new Error('auth.linkUsed');
            if (record.expiresAt.getTime() < Date.now()) {
                throw new Error('auth.linkExpired');
            }
            const user = await User.findById(record.userId);
            if (!user) throw new Error('auth.linkInvalid');
            user.passwordHash = await hashPassword(newPassword);
            await user.save();
            record.usedAt = new Date();
            await record.save();
            return true;
        },
        requestEmailVerification: async (_: any, __: unknown, ctx: Ctx) => {
            const authUser = requireUser(ctx);
            const user = await User.findById(authUser.userId).lean();
            if (!user) throw new Error('Unauthorized');
            if (user.emailVerified) return true; // No-op if already verified.
            const settings = await UserSettings.findOne({ userId: authUser.userId }).lean();
            const locale: EmailLocale = settings?.locale === 'en' ? 'en' : 'da';
            await issueVerificationEmail(authUser.userId, user.email, locale);
            return true;
        },
        resendVerificationEmail: async (_: any, { email }: { email: string }, ctx: Ctx) => {
            enforceAuthLimit('verify', ctx.ip);
            // Unauthenticated re-send by address. The app now uses the signed-in
            // requestEmailVerification; this stays for API compatibility. Always
            // returns true so this can't be used to enumerate accounts.
            const trimmedEmail = email.trim().toLowerCase();
            const user = await User.findOne({ email: trimmedEmail });
            if (!user || user.emailVerified) return true;
            const settings = await UserSettings.findOne({ userId: user._id.toString() }).lean();
            const locale: EmailLocale = settings?.locale === 'en' ? 'en' : 'da';
            try {
                await issueVerificationEmail(user._id.toString(), user.email, locale);
            } catch (err) {
                console.error('resendVerificationEmail failed:', err);
                // Still return true — don't leak the failure.
            }
            return true;
        },
        verifyEmail: async (_: any, { token }: { token: string }) => {
            if (!token) throw new Error('auth.linkInvalid');
            const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
            const record = await EmailVerificationToken.findOne({ tokenHash });
            if (!record) throw new Error('auth.linkInvalid');
            if (record.usedAt) throw new Error('auth.linkUsed');
            if (record.expiresAt.getTime() < Date.now()) {
                throw new Error('auth.linkExpired');
            }
            const user = await User.findById(record.userId);
            if (!user) throw new Error('auth.linkInvalid');
            user.emailVerified = true;
            await user.save();
            record.usedAt = new Date();
            await record.save();
            return true;
        },
        register: async (_: any, { email, password, locale }: { email: string; password: string; locale?: string | null }, ctx: Ctx) => {
            enforceAuthLimit('register', ctx.ip);
            const trimmedEmail = email.trim().toLowerCase();
            if (!isDeliverableEmail(trimmedEmail)) {
                throw new Error('auth.invalidEmail');
            }
            if (!password || password.length < 8) {
                throw new Error('auth.passwordTooShort');
            }
            const existing = await User.findOne({ email: trimmedEmail });
            if (existing) throw new Error('auth.emailTaken');
            const passwordHash = await hashPassword(password);
            const doc: any = await User.create({
                email: trimmedEmail,
                passwordHash,
                role: 'user',
                subscriptionTier: 'free',
                emailVerified: false,
            });
            const userId = doc._id.toString();
            // Fire the verification email in the sign-up language ('en' or 'da';
            // anything else falls back to 'da'). Best effort; don't block signup.
            const emailLocale: EmailLocale = locale === 'en' ? 'en' : 'da';
            issueVerificationEmail(userId, doc.email, emailLocale).catch(err =>
                console.error('verification email on register failed:', err)
            );
            const token = signToken({ userId, email: doc.email, role: doc.role });
            await touchLastActive(userId).catch(err => console.error('touchLastActive failed:', err));
            return { token, email: doc.email, role: doc.role, userId, subscriptionTier: doc.subscriptionTier ?? 'free', emailVerified: false, features: featuresFor(doc) };
        },
    },
};
