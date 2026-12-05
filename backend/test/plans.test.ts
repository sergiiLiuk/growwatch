import { describe, expect, it } from 'vitest';
import { featuresFor, hasFeature, ALL_FEATURES } from '../src/plans';
import { createUser, exec, firstError } from './helpers';
import { User } from '../src/models';

describe('plans', () => {
    it('gives superusers and pro every feature, free and plus none', () => {
        expect(featuresFor({ role: 'superuser', subscriptionTier: 'free' })).toEqual(ALL_FEATURES);
        expect(featuresFor({ role: 'user', subscriptionTier: 'pro' })).toEqual(ALL_FEATURES);
        expect(featuresFor({ role: 'user', subscriptionTier: 'free' })).toEqual([]);
        expect(featuresFor({ role: 'user', subscriptionTier: 'plus' })).toEqual([]);
        expect(hasFeature({ role: 'user', subscriptionTier: 'pro' }, 'ai')).toBe(true);
        expect(hasFeature({ role: 'user', subscriptionTier: 'free' }, 'ai')).toBe(false);
    });

    it('gates the AI resolvers by feature', async () => {
        const free = await createUser('free@test.dk');
        const pro = await createUser('pro@test.dk');
        await User.updateOne({ _id: pro.userId }, { subscriptionTier: 'pro' });
        const queries = [
            `query { dailyBriefing { overview } }`,
            `query { smartTip(plantId: "x") { id } }`,
            `mutation { regenerateBriefing { id } }`,
        ];
        for (const q of queries) {
            expect(firstError(await exec(q, {}, free))).toBe('auth.featureNotIncluded');
            expect(firstError(await exec(q, {}, pro))).not.toBe('auth.featureNotIncluded');
        }
    });

    it('returns features on me', async () => {
        const u = await createUser('me@test.dk', 'superuser');
        const res = await exec(`query { me { features } }`, {}, u);
        expect(res.data.me.features).toEqual(['ai', 'seasonComparison', 'photos', 'seasonReport']);
    });
});
