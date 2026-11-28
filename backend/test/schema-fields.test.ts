import { describe, expect, it } from 'vitest';
import { buildSchema } from '../src/graphql/schema';

const QUERY_FIELDS = [
    'allUsers', 'dailyBriefing', 'exportMyData', 'me', 'myAccountHasPassword', 'myUserSettings', 'plantActions',
    'plantEvents', 'plantReminders', 'plants', 'smartTip', 'vapidPublicKey',
];
const MUTATION_FIELDS = [
    'addPlant', 'adminCreateUser', 'adminDeleteUser', 'adminUpdateUser', 'archivePlantWithSummary', 'archivePlants',
    'deleteMyAccount', 'disableAllReminders', 'logPlantAction', 'login', 'regenerateBriefing',
    'register', 'removePlant', 'removePlantAction', 'removePlantReminder', 'requestEmailVerification',
    'requestPasswordReset', 'resendVerificationEmail', 'resetPassword', 'setHarvestSummary', 'setPlantArchived',
    'setPlantMonitored', 'setPlantReminder', 'setSubscriptionTier', 'snoozeReminder',
    'subscribeToPush', 'unsubscribeFromPush', 'updatePlant', 'updateUserSettings', 'verifyEmail',
];

describe('API surface', () => {
    const schema = buildSchema();
    it('exposes exactly the expected queries', () => {
        expect(Object.keys(schema.getQueryType()!.getFields()).sort()).toEqual([...QUERY_FIELDS].sort());
    });
    it('exposes exactly the expected mutations', () => {
        expect(Object.keys(schema.getMutationType()!.getFields()).sort()).toEqual([...MUTATION_FIELDS].sort());
    });
    it('has no subscriptions', () => {
        expect(schema.getSubscriptionType()).toBeFalsy();
    });
});
