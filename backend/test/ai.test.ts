import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createUser, exec, firstError } from './helpers';
import { setLlmProvider } from '../src/modules/ai/resolvers';
import type { BriefingContext, LlmProvider } from '../src/services/smartTip';
import { PlantReminder } from '../src/models';

class CapturingProvider implements LlmProvider {
    readonly source = 'test';
    last: BriefingContext | null = null;
    async generateBriefing(ctx: BriefingContext) {
        this.last = ctx;
        return { overview: 'ok', plantTips: Object.fromEntries(ctx.plants.map(p => [p.id, 'tip'])) };
    }
}

describe('AI features', () => {
    let provider: CapturingProvider;

    beforeEach(() => {
        vi.stubGlobal('fetch', vi.fn(async () => ({ json: async () => ({}) })));
        provider = new CapturingProvider();
        setLlmProvider(provider);
    });
    afterEach(() => vi.unstubAllGlobals());

    it('rejects regular users', async () => {
        const u = await createUser('u@test.dk');
        expect(firstError(await exec(`query { dailyBriefing { id } }`, {}, u))).toBe('Forbidden: superuser only');
        expect(firstError(await exec(`query { smartTip(plantId: "x") { id } }`, {}, u))).toBe('Forbidden: superuser only');
        expect(firstError(await exec(`mutation { regenerateBriefing { id } }`, {}, u))).toBe('Forbidden: superuser only');
    });

    it('builds a sensor-free context with care plan and due reminders for superusers', async () => {
        const s = await createUser('s@test.dk', 'superuser');
        const added = await exec(
            `mutation { addPlant(name: "Sungold", type: TOMATO, plantedDate: "2026-04-01", count: 1, care: { waterFrequency: "twice_week" }) { id } }`,
            {}, s,
        );
        const plantId = added.data.addPlant.id;
        await PlantReminder.create({ plantId, userId: s.userId, actionType: 'water', intervalDays: 3, nextDueAt: new Date(Date.now() - 3600_000), enabled: true });

        const res = await exec(`mutation { regenerateBriefing { overview } }`, {}, s);
        expect(res.errors).toBeUndefined();
        expect(res.data.regenerateBriefing.overview).toBe('ok');

        const ctx = provider.last!;
        expect(ctx).not.toHaveProperty('sensors');
        expect(ctx.plants[0].care).toEqual({ waterFrequency: 'twice_week' });
        expect(ctx.dueReminders).toEqual([{ plantId, plantName: 'Sungold', actionType: 'water', overdueDays: 0 }]);
    });
});
