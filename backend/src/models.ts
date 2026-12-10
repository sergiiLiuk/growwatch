import mongoose, { Schema, Document } from 'mongoose';
import { PLANT_TYPES, PlantType, STARTED_FROM, StartedFrom } from './plantTypes';

// ── User ────────────────────────────────────────────────────────────────────

export type SubscriptionTier = 'free' | 'plus' | 'pro';

export type UserRole = 'superuser' | 'user';

export interface IUser extends Document {
    email: string;
    /** Empty string for Google-only accounts that never set a local password. */
    passwordHash: string;
    /** Google `sub` (stable subject ID) — present when the account was created or linked via Google sign-in. */
    googleId?: string;
    role: UserRole;
    subscriptionTier: SubscriptionTier;
    emailVerified: boolean;
    /** Last time the user used the app; written at most once per 24 h (see lastActive.ts). */
    lastActiveAt?: Date;
}

const userSchema = new Schema<IUser>(
    {
        email: { type: String, required: true, unique: true },
        // Required only for accounts that don't use Google sign-in. Mongoose treats
        // an empty string as "missing" for plain `required: true`, so we use a
        // function-based check that lets Google-only accounts through.
        passwordHash: {
            type: String,
            default: '',
            required: function(this: IUser) { return !this.googleId; },
        },
        googleId: { type: String, index: true, sparse: true },
        role: { type: String, required: true, enum: ['superuser', 'user'], default: 'user' },
        subscriptionTier: { type: String, required: true, enum: ['free', 'plus', 'pro'], default: 'free' },
        emailVerified: { type: Boolean, required: true, default: false },
        lastActiveAt: { type: Date },
    },
    { timestamps: true }
);

export const User = mongoose.model<IUser>('User', userSchema);

// ── PasswordResetToken ──────────────────────────────────────────────────────

export interface IPasswordResetToken extends Document {
    userId: string;
    tokenHash: string;
    expiresAt: Date;
    usedAt?: Date | null;
}

const passwordResetTokenSchema = new Schema<IPasswordResetToken>(
    {
        userId: { type: String, required: true, index: true },
        tokenHash: { type: String, required: true, unique: true },
        expiresAt: { type: Date, required: true },
        usedAt: { type: Date, default: null },
    },
    { timestamps: true }
);

export const PasswordResetToken = mongoose.model<IPasswordResetToken>('PasswordResetToken', passwordResetTokenSchema);

// ── EmailVerificationToken ──────────────────────────────────────────────────

export interface IEmailVerificationToken extends Document {
    userId: string;
    tokenHash: string;
    expiresAt: Date;
    usedAt?: Date | null;
}

const emailVerificationTokenSchema = new Schema<IEmailVerificationToken>(
    {
        userId: { type: String, required: true, index: true },
        tokenHash: { type: String, required: true, unique: true },
        expiresAt: { type: Date, required: true },
        usedAt: { type: Date, default: null },
    },
    { timestamps: true }
);

export const EmailVerificationToken = mongoose.model<IEmailVerificationToken>('EmailVerificationToken', emailVerificationTokenSchema);

// ── Plant ───────────────────────────────────────────────────────────────────

export type WaterAmount = 1 | 2 | 3;
export type WateringFrequency = 'once_week' | 'twice_week' | 'once_two_weeks' | 'other';
export type FertilizerFrequency = 'once_week' | 'once_two_weeks' | 'once_month' | 'other';

export interface IPlantCare {
    waterAmount?: WaterAmount;
    waterFrequency?: WateringFrequency;
    waterFrequencyOther?: string;
    fertilizerFrequency?: FertilizerFrequency;
    fertilizerFrequencyOther?: string;
    fertilizerType?: string;
}

export type HarvestRecommendation = 'yes' | 'maybe' | 'no';

export interface IHarvestSummary {
    taste?: number;       // 1-5, optional
    fertility?: number;   // 1-5, optional
    recommendation?: HarvestRecommendation;
    notes?: string;
    archivedAt: Date;
}

export interface IPlant extends Document {
    name: string;
    type: PlantType;
    plantedDate: Date;
    count: number;
    monitored: boolean;
    archived: boolean;
    archivedAt?: Date | null;
    code?: string;
    userId?: string;
    care?: IPlantCare;
    harvestSummary?: IHarvestSummary;
    /** Free-text crop name; only set when `type` is OTHER. */
    cropName?: string;
    variety?: string;
    startedFrom?: StartedFrom;
    /** The bed this planting grows in (see Bed); unset = not placed yet. */
    bedId?: string;
    /** Growth milestones the grower marked; they sharpen the harvest estimate. */
    sproutedDate?: Date;
    plantedOutDate?: Date;
    /** Days to first harvest from the seed packet; overrides the crop's typical range. */
    daysToHarvest?: number;
    createdAt?: Date;
}

const plantSchema = new Schema<IPlant>(
    {
        name: { type: String, required: true },
        type: { type: String, required: true, enum: PLANT_TYPES as unknown as string[] },
        plantedDate: { type: Date, required: true },
        count: { type: Number, required: true, default: 1 },
        monitored: { type: Boolean, required: true, default: true },
        archived: { type: Boolean, required: true, default: false },
        archivedAt: { type: Date, default: null },
        code: { type: String, index: true },
        userId: { type: String, index: true },
        care: {
            waterAmount: { type: Number, min: 1, max: 3 },
            waterFrequency: { type: String, enum: ['once_week', 'twice_week', 'once_two_weeks', 'other'] },
            waterFrequencyOther: { type: String },
            fertilizerFrequency: { type: String, enum: ['once_week', 'once_two_weeks', 'once_month', 'other'] },
            fertilizerFrequencyOther: { type: String },
            fertilizerType: { type: String },
        },
        harvestSummary: {
            taste: { type: Number, min: 1, max: 5 },
            fertility: { type: Number, min: 1, max: 5 },
            recommendation: { type: String, enum: ['yes', 'maybe', 'no'] },
            notes: { type: String },
            archivedAt: { type: Date },
        },
        cropName: { type: String, maxlength: 40 },
        variety: { type: String, maxlength: 40 },
        startedFrom: { type: String, enum: STARTED_FROM as unknown as string[] },
        bedId: { type: String, index: true },
        sproutedDate: { type: Date },
        plantedOutDate: { type: Date },
        daysToHarvest: { type: Number, min: 1, max: 365 },
    },
    { timestamps: true }
);

plantSchema.index({ userId: 1, code: 1 });

export const Plant = mongoose.model<IPlant>('Plant', plantSchema);

// ── Greenhouse and Bed ──────────────────────────────────────────────────────
// Where plantings grow. A user has zero or more greenhouses, each with beds
// in a user-chosen order. A planting points at its bed (Plant.bedId); the
// greenhouse is always read through the bed. userId stays on both so that
// sharing a greenhouse later only needs a members list here.

export interface IGreenhouse extends Document {
    userId: string;
    name: string;
    order: number;
    createdAt: Date;
    updatedAt: Date;
}

const greenhouseSchema = new Schema<IGreenhouse>(
    {
        userId: { type: String, required: true, index: true },
        name: { type: String, required: true, maxlength: 40 },
        order: { type: Number, required: true, default: 0 },
    },
    { timestamps: true }
);

greenhouseSchema.index({ userId: 1, order: 1 });

export const Greenhouse = mongoose.model<IGreenhouse>('Greenhouse', greenhouseSchema);

export interface IBed extends Document {
    userId: string;
    greenhouseId: string;
    name: string;
    order: number;
    createdAt: Date;
    updatedAt: Date;
}

const bedSchema = new Schema<IBed>(
    {
        userId: { type: String, required: true, index: true },
        greenhouseId: { type: String, required: true },
        name: { type: String, required: true, maxlength: 40 },
        order: { type: Number, required: true, default: 0 },
    },
    { timestamps: true }
);

bedSchema.index({ userId: 1, greenhouseId: 1, order: 1 });

export const Bed = mongoose.model<IBed>('Bed', bedSchema);

// ── PlantAction ─────────────────────────────────────────────────────────────

export type PlantActionType = 'water' | 'fertilize' | 'prune' | 'harvest' | 'bloom' | 'note';
export type HarvestUnit = 'count' | 'kg';
export const HARVEST_UNITS: readonly HarvestUnit[] = ['count', 'kg'];

export interface IPlantAction extends Document {
    plantId: string;
    userId: string;
    type: PlantActionType;
    note?: string;
    /** Harvest entries only: how much was picked, in `unit`. */
    amount?: number;
    unit?: HarvestUnit;
    createdAt: Date;
    updatedAt: Date;
}

const plantActionSchema = new Schema<IPlantAction>(
    {
        plantId: { type: String, required: true, index: true },
        userId: { type: String, required: true, index: true },
        type: { type: String, required: true, enum: ['water', 'fertilize', 'prune', 'harvest', 'bloom', 'note'] },
        note: { type: String },
        amount: { type: Number, min: 0, max: 9999 },
        unit: { type: String, enum: HARVEST_UNITS as unknown as string[] },
    },
    { timestamps: true }
);

plantActionSchema.index({ userId: 1, plantId: 1, createdAt: -1 });

export const PlantAction = mongoose.model<IPlantAction>('PlantAction', plantActionSchema);

// ── SmartTip ────────────────────────────────────────────────────────────────

export interface ISmartTip extends Document {
    plantId: string;
    userId: string;
    text: string;
    source: string;
    cycle?: BriefingCycle;
    generatedAt: Date;
}

const smartTipSchema = new Schema<ISmartTip>(
    {
        plantId: { type: String, required: true },
        userId: { type: String, required: true },
        text: { type: String, required: true },
        source: { type: String, required: true },
        cycle: { type: String, enum: ['morning', 'evening'] },
        generatedAt: { type: Date, required: true },
    },
    { timestamps: true }
);

smartTipSchema.index({ userId: 1, plantId: 1 }, { unique: true });

export const SmartTip = mongoose.model<ISmartTip>('SmartTip', smartTipSchema);

// ── UserSettings ────────────────────────────────────────────────────────────
// One row per user. Holds per-user UI/alert thresholds that don't belong on the
// User record (which is auth-only). Created lazily on first write.

export interface IUserSettings extends Document {
    userId: string;
    /** Display name shown in greetings. Trimmed to 40 chars on save. */
    name?: string;
    frostThreshold?: number;
    heatThreshold?: number;
    windThreshold?: number;
    alertsEnabled?: boolean;
    locale?: string;           // 'en' | 'da' (extensible)
    smartTipsEnabled?: boolean;
    morningTipTime?: string;   // 'HH:MM'
    eveningTipTime?: string;   // 'HH:MM'
    timezone?: string;         // IANA zone (e.g. 'Europe/Copenhagen'); morning/evening times resolve against it
    location?: { lat: number; lng: number; city?: string };
    lastSmartTipRun?: { morning?: Date; evening?: Date };
    lastManualRefreshAt?: Date;
    /** Local calendar day (YYYY-MM-DD) of the last evening-before weather check (see services/weatherPush.ts). */
    lastWeatherPushOn?: string;
    /** Home hides the "Set a watering reminder" card until this time ("Not now"). */
    reminderNudgeSnoozedUntil?: Date;
    /** Home hides the "All caught up" card until this time (the next reminder; ✕ on the card). */
    caughtUpHiddenUntil?: Date;
    /** "Not now" on the Plants page beds card; it never shows again. */
    bedsNudgeDismissedAt?: Date;
    /** Sow & plant: where the grower grows. Unset until asked (the app then assumes 'unheated'). */
    growingSetup?: 'unheated' | 'heated' | 'outdoor';
    /** Sow & plant: the grower's own last frost date ("MM-DD"), overriding the estimate. */
    lastFrostOverride?: string;
    /** Sow & plant: last frost estimated from weather history ("MM-DD"), for the location it was computed at. */
    lastFrostEstimate?: { value: string; lat: number; lng: number; threshold?: number };
    /** The early-access strip stays hidden until this time (✕ on the strip). */
    feedbackStripHiddenUntil?: Date;
    /** Set once the Home "GrowWatch is new" card was answered; it never shows again. */
    feedbackAskedAt?: Date;
    /** Greenhouse jobs marked done on Home, kept for 7 days (see services/greenhouseJobs.ts). */
    jobsDone?: { job: string; day: string }[];
    createdAt: Date;
    updatedAt: Date;
}

const userSettingsSchema = new Schema<IUserSettings>(
    {
        userId: { type: String, required: true, unique: true, index: true },
        name: { type: String, maxlength: 40 },
        frostThreshold: { type: Number },
        heatThreshold: { type: Number },
        windThreshold: { type: Number },
        alertsEnabled: { type: Boolean },
        locale: { type: String },
        smartTipsEnabled: { type: Boolean },
        morningTipTime: { type: String },
        eveningTipTime: { type: String },
        timezone: { type: String },
        location: {
            lat: { type: Number },
            lng: { type: Number },
            city: { type: String },
        },
        lastSmartTipRun: {
            morning: { type: Date },
            evening: { type: Date },
        },
        lastManualRefreshAt: { type: Date },
        lastWeatherPushOn: { type: String },
        reminderNudgeSnoozedUntil: { type: Date },
        caughtUpHiddenUntil: { type: Date },
        bedsNudgeDismissedAt: { type: Date },
        growingSetup: { type: String, enum: ['unheated', 'heated', 'outdoor'] },
        lastFrostOverride: { type: String },
        lastFrostEstimate: { type: { _id: false, value: String, lat: Number, lng: Number, threshold: Number }, default: undefined },
        feedbackStripHiddenUntil: { type: Date },
        feedbackAskedAt: { type: Date },
        jobsDone: { type: [{ _id: false, job: { type: String }, day: { type: String } }], default: undefined },
    },
    { timestamps: true }
);

export const UserSettings = mongoose.model<IUserSettings>('UserSettings', userSettingsSchema);

// ── AiUsage ─────────────────────────────────────────────────────────────────
// One row per Claude call so we can spot abuse and total spend without
// logging into the Anthropic dashboard. Pruned/aggregated later if it grows.

export interface IAiUsage extends Document {
    userId: string;
    cycle?: 'morning' | 'evening' | 'manual';
    source: string;
    plantCount: number;
    success: boolean;
    error?: string;
    createdAt: Date;
}

const aiUsageSchema = new Schema<IAiUsage>(
    {
        userId: { type: String, required: true, index: true },
        cycle: { type: String, enum: ['morning', 'evening', 'manual'] },
        source: { type: String, required: true },
        plantCount: { type: Number, required: true, default: 0 },
        success: { type: Boolean, required: true, default: true },
        error: { type: String },
    },
    { timestamps: true }
);

aiUsageSchema.index({ userId: 1, createdAt: -1 });

export const AiUsage = mongoose.model<IAiUsage>('AiUsage', aiUsageSchema);

// ── PlantReminder ───────────────────────────────────────────────────────────
// One row per plant per actionType. Storing intervalDays + nextDueAt rather
// than a cron expression keeps the model simple and makes "logging the
// action resets the timer" trivial — bump nextDueAt by intervalDays.

export type ReminderActionType = 'water' | 'fertilize' | 'note';

export interface IPlantReminder extends Document {
    plantId: string;
    userId: string;
    actionType: ReminderActionType;
    intervalDays: number;
    /** HH:mm in the user's time zone (UserSettings.timezone, fallback Europe/Copenhagen). Legacy rows without it use "from + intervalDays × 24 h". */
    notifyTime?: string;
    nextDueAt: Date;
    snoozedUntil?: Date;
    lastNotifiedAt?: Date;
    enabled: boolean;
    /** One-time reminder: fires on nextDueAt only and switches itself off when that care is logged on or after its day. intervalDays is kept for switching back to repeating. */
    once?: boolean;
    /** The care entry that completed a one-time reminder; deleting that entry switches the reminder back on. */
    doneByActionId?: string;
    createdAt: Date;
    updatedAt: Date;
}

const plantReminderSchema = new Schema<IPlantReminder>(
    {
        plantId: { type: String, required: true, index: true },
        userId: { type: String, required: true, index: true },
        actionType: { type: String, required: true, enum: ['water', 'fertilize', 'note'] },
        intervalDays: { type: Number, required: true, min: 1, max: 365 },
        notifyTime: { type: String, match: /^([01]\d|2[0-3]):[0-5]\d$/ },
        nextDueAt: { type: Date, required: true },
        snoozedUntil: { type: Date },
        lastNotifiedAt: { type: Date },
        enabled: { type: Boolean, required: true, default: true },
        once: { type: Boolean, default: false },
        doneByActionId: { type: String },
    },
    { timestamps: true }
);

// One reminder per (user, plant, actionType) — toggling enabled keeps the row.
plantReminderSchema.index({ userId: 1, plantId: 1, actionType: 1 }, { unique: true });

export const PlantReminder = mongoose.model<IPlantReminder>('PlantReminder', plantReminderSchema);

// ── PushSubscription ────────────────────────────────────────────────────────
// One row per browser/device that's opted in. The endpoint is unique within
// the push service, so we use it as the natural dedupe key per user.

export interface IPushSubscription extends Document {
    userId: string;
    endpoint: string;
    p256dh: string;
    auth: string;
    createdAt: Date;
}

const pushSubscriptionSchema = new Schema<IPushSubscription>(
    {
        userId: { type: String, required: true, index: true },
        endpoint: { type: String, required: true },
        p256dh: { type: String, required: true },
        auth: { type: String, required: true },
    },
    { timestamps: true }
);

pushSubscriptionSchema.index({ userId: 1, endpoint: 1 }, { unique: true });

export const PushSubscription = mongoose.model<IPushSubscription>('PushSubscription', pushSubscriptionSchema);

// ── DailyBriefing ───────────────────────────────────────────────────────────

export type BriefingCycle = 'morning' | 'evening';

export interface IDailyBriefing extends Document {
    userId: string;
    cycle: BriefingCycle;
    overview: string;
    source: string;
    generatedAt: Date;
}

const dailyBriefingSchema = new Schema<IDailyBriefing>(
    {
        userId: { type: String, required: true, unique: true, index: true },
        cycle: { type: String, required: true, enum: ['morning', 'evening'] },
        overview: { type: String, required: true },
        source: { type: String, required: true },
        generatedAt: { type: Date, required: true },
    },
    { timestamps: true }
);

export const DailyBriefing = mongoose.model<IDailyBriefing>('DailyBriefing', dailyBriefingSchema);

// ─── Pro waitlist ───────────────────────────────────────────────────────────
/** `seasons` is no longer offered but kept so earlier answers stay valid. */
export type ProFeatureKey = 'photos' | 'shared' | 'report' | 'gardens' | 'ai' | 'seasons';

export interface IWaitlistEntry extends Document {
    userId: string;
    joinedAt: Date;
    consentAt: Date;
    /** The first of `features` (kept for entries from before several could be picked). */
    topFeature: ProFeatureKey | null;
    /** Every feature the user picked as mattering to them; unset on old entries. */
    features?: ProFeatureKey[];
    /** Free-text "what would you most like in Pro", at most WISH_MAX_LENGTH characters. */
    wish?: string | null;
    locale?: string;
}

export const WISH_MAX_LENGTH = 500;

const waitlistEntrySchema = new Schema<IWaitlistEntry>({
    userId: { type: String, required: true, unique: true },
    joinedAt: { type: Date, required: true },
    consentAt: { type: Date, required: true },
    topFeature: { type: String, enum: ['photos', 'shared', 'report', 'gardens', 'ai', 'seasons', null], default: null },
    features: { type: [{ type: String, enum: ['photos', 'shared', 'report', 'gardens', 'ai', 'seasons'] }], default: undefined },
    wish: { type: String, maxlength: WISH_MAX_LENGTH, default: null },
    locale: { type: String },
});

export const WaitlistEntry = mongoose.model<IWaitlistEntry>('WaitlistEntry', waitlistEntrySchema);

// ─── Feedback (early access) ────────────────────────────────────────────────
export type FeedbackType = 'problem' | 'idea' | 'other';
export type FeedbackStatus = 'new' | 'done';
export const FEEDBACK_TYPES: FeedbackType[] = ['problem', 'idea', 'other'];
export const FEEDBACK_MESSAGE_MIN = 5;
export const FEEDBACK_MESSAGE_MAX = 2000;

export interface IFeedback extends Document {
    userId: string;
    /** The sender's email when the report was sent. */
    email: string;
    type: FeedbackType;
    message: string;
    /** Whitelisted technical details (see modules/feedback/context.ts); absent when the user opted out. */
    context?: Record<string, string>;
    status: FeedbackStatus;
    doneAt?: Date;
    createdAt: Date;
    updatedAt: Date;
}

const feedbackSchema = new Schema<IFeedback>(
    {
        userId: { type: String, required: true, index: true },
        email: { type: String, required: true },
        type: { type: String, enum: FEEDBACK_TYPES, required: true },
        message: { type: String, required: true, maxlength: FEEDBACK_MESSAGE_MAX },
        context: { type: Schema.Types.Mixed },
        status: { type: String, enum: ['new', 'done'], default: 'new' },
        doneAt: { type: Date },
    },
    { timestamps: true },
);
feedbackSchema.index({ status: 1, createdAt: -1 });
feedbackSchema.index({ userId: 1, createdAt: -1 });

export const Feedback = mongoose.model<IFeedback>('Feedback', feedbackSchema);

// ── Plant problems (diseases and pests) ───────────────────────────────────────
// One document per problem on a planting. `key` is a catalog key from the app
// (e.g. powdery_mildew) or 'other' with a name the grower typed.
export interface IPlantIssue extends Document {
    userId: string;
    plantId: string;
    key: string;
    customName?: string;
    symptoms: string[];
    status: 'open' | 'resolved';
    startedAt: Date;
    resolvedAt?: Date;
    followUpAt?: Date;
    notes: { at: Date; text: string }[];
}

const plantIssueSchema = new Schema<IPlantIssue>({
    userId: { type: String, required: true, index: true },
    plantId: { type: String, required: true, index: true },
    key: { type: String, required: true, maxlength: 40, index: true },
    customName: { type: String, maxlength: 60 },
    symptoms: { type: [String], default: [] },
    status: { type: String, enum: ['open', 'resolved'], default: 'open' },
    startedAt: { type: Date, required: true },
    resolvedAt: { type: Date },
    followUpAt: { type: Date },
    notes: { type: [{ _id: false, at: { type: Date, required: true }, text: { type: String, required: true, maxlength: 500 } }], default: [] },
});

export const PlantIssue = mongoose.model<IPlantIssue>('PlantIssue', plantIssueSchema);

// ── Usage (first-party, cookieless page and feature counts) ──────────────────
// One document per UTC day and event name: how often it happened and which
// users did it (for "how many users"). No pages content, no plant ids. Kept
// about 13 months; account deletion removes the user from `users`.
export interface IUsageDaily extends Document {
    day: string;        // YYYY-MM-DD (UTC)
    name: string;       // one of USAGE_EVENTS
    count: number;
    users: string[];
    date: Date;         // start of the day, for the TTL
}

const usageDailySchema = new Schema<IUsageDaily>({
    day: { type: String, required: true },
    name: { type: String, required: true },
    count: { type: Number, default: 0 },
    users: { type: [String], default: [] },
    date: { type: Date, required: true },
});
usageDailySchema.index({ day: 1, name: 1 }, { unique: true });
usageDailySchema.index({ date: 1 }, { expireAfterSeconds: 400 * 86_400 });
usageDailySchema.index({ users: 1 });

export const UsageDaily = mongoose.model<IUsageDaily>('UsageDaily', usageDailySchema);

// One document per UTC day: what the reminder scheduler did. Counts only, no user
// or plant ids, so nothing personal. Kept about 3 months; shown on Admin.
export interface ISchedulerStat extends Document {
    day: string;          // YYYY-MM-DD (UTC)
    notified: number;     // reminders that reached at least one device
    sent: number;         // pushes accepted by the push services
    undelivered: number;  // due reminders of users with no device registered for push
    failed: number;       // reminders whose every send failed (retried, or given up after 6 h)
    date: Date;           // start of the day, for the TTL
}

const schedulerStatSchema = new Schema<ISchedulerStat>({
    day: { type: String, required: true, unique: true },
    notified: { type: Number, default: 0 },
    sent: { type: Number, default: 0 },
    undelivered: { type: Number, default: 0 },
    failed: { type: Number, default: 0 },
    date: { type: Date, required: true },
});
schedulerStatSchema.index({ date: 1 }, { expireAfterSeconds: 100 * 86_400 });

export const SchedulerStat = mongoose.model<ISchedulerStat>('SchedulerStat', schedulerStatSchema);
