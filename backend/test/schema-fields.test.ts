import { describe, expect, it } from 'vitest';
import { buildSchema } from '../src/graphql/schema';

const QUERY_FIELDS = [
    'adminFunnel', 'adminUsage', 'allUsers', 'dailyBriefing', 'exportMyData', 'feedback', 'feedbackAskDue', 'feedbackNewCount', 'me', 'myAccountHasPassword', 'mySowingSettings', 'myUserSettings', 'myWaitlist', 'plantActions',
    'plantEvents', 'plantReminders', 'plants', 'smartTip', 'vapidPublicKey', 'greenhouses', 'greenhouseJobs',
];
const MUTATION_FIELDS = [
    'addPlant', 'adminCreateUser', 'adminDeleteUser', 'adminUpdateUser', 'archivePlantWithSummary', 'archivePlants',
    'deleteMyAccount', 'dismissBedsNudge', 'hideCaughtUp', 'hideFeedbackStrip', 'joinWaitlist', 'leaveWaitlist', 'logPlantAction', 'login', 'markFeedbackAsked', 'regenerateBriefing',
    'register', 'removePlant', 'removePlantAction', 'removePlantReminder', 'requestEmailVerification',
    'requestPasswordReset', 'resendVerificationEmail', 'resetPassword', 'sendFeedback', 'sendTestEmail', 'setFeedbackStatus', 'setHarvestSummary', 'setPlantArchived',
    'setGrowingSetup', 'setLastFrostOverride', 'setPlantMonitored', 'setPlantReminder', 'setSubscriptionTier', 'snoozeReminder', 'snoozeReminderNudge',
    'subscribeToPush', 'trackUsage', 'unsubscribeFromPush', 'updatePlant', 'updateUserSettings', 'verifyEmail',
    'updatePlantAction', 'addGreenhouse', 'renameGreenhouse', 'removeGreenhouse', 'addBed', 'renameBed', 'removeBed', 'reorderBeds', 'movePlants',
    'markGreenhouseJobDone', 'unmarkGreenhouseJobDone',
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
