import { UserSettings, DailyBriefing, SmartTip } from '../../models';
import { SmartTipService, StubLlmProvider, LlmProvider } from '../../services/smartTip';
import { toIso } from '../../graphql/dates';
import { Ctx, requireSuperuser } from '../../graphql/context';

function mapSmartTip(doc: any) {
    return {
        id: doc._id.toString(),
        plantId: doc.plantId,
        text: doc.text,
        source: doc.source,
        cycle: doc.cycle ?? null,
        generatedAt: toIso(doc.generatedAt),
    };
}

// Set by index.ts at boot — chooses Claude vs stub based on ANTHROPIC_API_KEY.
let smartTipService: SmartTipService = new SmartTipService(new StubLlmProvider());
export function setLlmProvider(provider: LlmProvider) {
    smartTipService = new SmartTipService(provider);
}
export function getSmartTipService(): SmartTipService {
    return smartTipService;
}

function mapBriefing(doc: any) {
    return {
        id: doc._id.toString(),
        cycle: doc.cycle,
        overview: doc.overview,
        source: doc.source,
        generatedAt: toIso(doc.generatedAt),
    };
}

export const resolvers = {
    Query: {
        smartTip: async (_: any, { plantId }: { plantId: string }, ctx: Ctx) => {
            const user = requireSuperuser(ctx);
            // Read-only: latest stored tip for this plant. Generation is driven by the briefing scheduler.
            const doc = await SmartTip.findOne({ plantId, userId: user.userId }).lean();
            return doc ? mapSmartTip(doc) : null;
        },
        dailyBriefing: async (_: any, __: any, ctx: Ctx) => {
            const user = requireSuperuser(ctx);
            const doc = await DailyBriefing.findOne({ userId: user.userId }).lean();
            return doc ? mapBriefing(doc) : null;
        },
    },

    Mutation: {
        regenerateBriefing: async (_: any, __: any, ctx: Ctx) => {
            const user = requireSuperuser(ctx);

            const settings = await UserSettings.findOne({ userId: user.userId }).lean();
            const last = settings?.lastManualRefreshAt;
            const COOLDOWN_MS = 5 * 60 * 1000;
            if (last && Date.now() - new Date(last).getTime() < COOLDOWN_MS) {
                const waitSec = Math.ceil((COOLDOWN_MS - (Date.now() - new Date(last).getTime())) / 1000);
                throw new Error(`Please wait ${waitSec}s before refreshing again`);
            }

            await smartTipService.regenerateForUser(user.userId, 'manual');
            await UserSettings.updateOne(
                { userId: user.userId },
                { $set: { lastManualRefreshAt: new Date() } },
            );
            const doc = await DailyBriefing.findOne({ userId: user.userId }).lean();
            return doc ? mapBriefing(doc) : null;
        },
    },
};
