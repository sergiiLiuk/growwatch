import { vi } from 'vitest';
vi.mock('../src/services/emailSender', async (orig) => ({
    ...(await orig<typeof import('../src/services/emailSender')>()),
    sendFeedbackEmail: vi.fn(async () => 'sent' as const),
}));

import { beforeEach, describe, expect, it } from 'vitest';
import mongoose from 'mongoose';
import { createUser, exec, firstError } from './helpers';
import { Feedback, PlantAction, User, UserSettings } from '../src/models';
import { hashPassword } from '../src/auth';
import { cleanContext } from '../src/modules/feedback/context';
import { feedbackEmailContent, sendFeedbackEmail } from '../src/services/emailSender';
const sendMock = vi.mocked(sendFeedbackEmail);

describe('cleanContext', () => {
    it('keeps only known keys, trims and caps each at 200 characters', () => {
        const out = cleanContext({ page: ' /plants ', userAgent: 'x'.repeat(300), secret: 'drop me', viewport: '' });
        expect(out).toEqual({ page: '/plants', userAgent: 'x'.repeat(200) });
    });

    it('returns null for nothing usable', () => {
        expect(cleanContext(null)).toBeNull();
        expect(cleanContext({ other: 'x' })).toBeNull();
        expect(cleanContext('text')).toBeNull();
    });
});

describe('feedbackEmailContent', () => {
    const report = {
        id: 'abc123',
        type: 'problem' as const,
        email: 'grower@test.dk',
        message: 'Watering <b>failed</b>\nTwice',
        context: { page: '/plants/1', appVersion: '1.0.0' },
        createdAt: new Date('2026-12-04T10:00:00Z'),
    };

    it('builds subject, text and escaped HTML with a link to Admin', () => {
        const before = process.env.FRONTEND_URL;
        process.env.FRONTEND_URL = 'https://www.growwatch.app';
        const c = feedbackEmailContent(report);
        if (before === undefined) delete process.env.FRONTEND_URL; else process.env.FRONTEND_URL = before;
        expect(c.subject).toBe('[GrowWatch feedback] Problem from grower@test.dk');
        expect(c.text).toContain('Watering <b>failed</b>\nTwice');
        expect(c.text).toContain('page: /plants/1');
        expect(c.text).toContain('https://www.growwatch.app/admin#feedback');
        expect(c.html).toContain('Watering &lt;b&gt;failed&lt;/b&gt;');
        expect(c.html).not.toContain('<b>failed</b>');
    });

    it('says when no technical details were included', () => {
        expect(feedbackEmailContent({ ...report, context: null }).text).toContain('Technical details: not included');
    });
});

const SEND = `mutation($type: String!, $message: String!, $context: FeedbackContextInput) {
  sendFeedback(type: $type, message: $message, context: $context) }`;

describe('sendFeedback', () => {
    beforeEach(() => { sendMock.mockClear(); sendMock.mockImplementation(async () => 'sent'); });

    it('saves a trimmed report with whitelisted context and emails the owner', async () => {
        const u = await createUser('a@test.dk');
        const res = await exec(SEND, { type: 'problem', message: '  Water button does nothing  ', context: { page: '/plants', failedAction: 'logCare' } }, u);
        expect(res.errors).toBeUndefined();
        expect(res.data.sendFeedback).toBe(true);
        const doc = (await Feedback.findOne({ userId: u.userId }).lean())!;
        expect(doc.message).toBe('Water button does nothing');
        expect(doc.email).toBe('a@test.dk');
        expect(doc.status).toBe('new');
        expect(doc.context).toEqual({ page: '/plants', failedAction: 'logCare' });
        expect(sendMock).toHaveBeenCalledWith(expect.objectContaining({ type: 'problem', email: 'a@test.dk', message: 'Water button does nothing' }));
    });

    it('stores no context when none is sent', async () => {
        const u = await createUser('a@test.dk');
        await exec(SEND, { type: 'idea', message: 'Dark mode please' }, u);
        expect((await Feedback.findOne({ userId: u.userId }).lean())!.context).toBeUndefined();
    });

    it('rejects signed-out, too short, too long and unknown type', async () => {
        const u = await createUser('a@test.dk');
        expect(firstError(await exec(SEND, { type: 'problem', message: 'Hello there' }, null))).toBe('Unauthorized');
        expect(firstError(await exec(SEND, { type: 'problem', message: '  abc  ' }, u))).toBe('feedback.tooShort');
        expect(firstError(await exec(SEND, { type: 'problem', message: 'x'.repeat(2001) }, u))).toBe('feedback.tooLong');
        expect(firstError(await exec(SEND, { type: 'bug', message: 'Hello there' }, u))).toBe('feedback.invalidType');
        expect(await Feedback.countDocuments()).toBe(0);
    });

    it('refuses the 6th report within an hour; older reports do not count', async () => {
        const u = await createUser('a@test.dk');
        for (let i = 0; i < 5; i++) expect((await exec(SEND, { type: 'other', message: `Report ${i}` }, u)).errors).toBeUndefined();
        expect(firstError(await exec(SEND, { type: 'other', message: 'One more' }, u))).toBe('feedback.rateLimited');
        // Age the five reports past the hour (native driver: Mongoose treats createdAt as immutable).
        await Feedback.collection.updateMany({}, { $set: { createdAt: new Date(Date.now() - 61 * 60_000) } });
        expect((await exec(SEND, { type: 'other', message: 'Later report' }, u)).errors).toBeUndefined();
    });

    it('never keeps more than 5 reports an hour, even when sent at the same moment', async () => {
        const u = await createUser('a@test.dk');
        await Promise.all(Array.from({ length: 8 }, (_, i) => exec(SEND, { type: 'other', message: `Burst ${i}` }, u)));
        expect(await Feedback.countDocuments({ userId: u.userId })).toBeLessThanOrEqual(5);
        expect(sendMock.mock.calls.length).toBe(await Feedback.countDocuments({ userId: u.userId }));
    });

    it('keeps the report and returns true when the email fails', async () => {
        sendMock.mockImplementation(async () => { throw new Error('resend down'); });
        const u = await createUser('a@test.dk');
        const res = await exec(SEND, { type: 'problem', message: 'Still saved?' }, u);
        expect(res.data.sendFeedback).toBe(true);
        expect(await Feedback.countDocuments({ userId: u.userId })).toBe(1);
    });
});

describe('early-access strip and ask card', () => {
    it('hideFeedbackStrip hides the strip for 14 days and exposes the date in settings', async () => {
        const u = await createUser('a@test.dk');
        const res = await exec(`mutation { hideFeedbackStrip }`, {}, u);
        const until = new Date(res.data.hideFeedbackStrip).getTime();
        expect(Math.abs(until - (Date.now() + 14 * 86_400_000))).toBeLessThan(5000);
        const s = await exec(`query { myUserSettings { feedbackStripHiddenUntil feedbackAskedAt } }`, {}, u);
        expect(s.data.myUserSettings.feedbackStripHiddenUntil).toBe(res.data.hideFeedbackStrip);
        expect(s.data.myUserSettings.feedbackAskedAt).toBeNull();
    });

    it('markFeedbackAsked sets the date once', async () => {
        const u = await createUser('a@test.dk');
        await exec(`mutation { markFeedbackAsked }`, {}, u);
        const first = (await UserSettings.findOne({ userId: u.userId }).lean())!.feedbackAskedAt!;
        await new Promise(r => setTimeout(r, 10));
        await exec(`mutation { markFeedbackAsked }`, {}, u);
        expect((await UserSettings.findOne({ userId: u.userId }).lean())!.feedbackAskedAt!.getTime()).toBe(first.getTime());
    });

    it('feedbackAskDue: 7 days old, at least one care action, not asked yet', async () => {
        const u = await createUser('a@test.dk');
        const due = async () => (await exec(`query { feedbackAskDue }`, {}, u)).data.feedbackAskDue;
        const age = (days: number) => User.collection.updateOne(
            { _id: new mongoose.Types.ObjectId(u.userId) }, { $set: { createdAt: new Date(Date.now() - days * 86_400_000) } });

        await age(8);
        expect(await due()).toBe(false); // no care action yet
        await PlantAction.create({ userId: u.userId, plantId: 'p1', type: 'water' });
        expect(await due()).toBe(true);
        await age(6);
        expect(await due()).toBe(false); // too new
        await age(8);
        await exec(`mutation { markFeedbackAsked }`, {}, u);
        expect(await due()).toBe(false); // already answered
    });
});

describe('admin feedback list', () => {
    const LIST = `query($s: String) { feedback(status: $s) { id type message status doneAt email } }`;

    it('is refused for normal users', async () => {
        const u = await createUser('a@test.dk');
        expect(firstError(await exec(LIST, {}, u))).toMatch(/Forbidden/);
        expect(firstError(await exec(`query { feedbackNewCount }`, {}, u))).toMatch(/Forbidden/);
        expect(firstError(await exec(`mutation { setFeedbackStatus(id: "000000000000000000000000", status: "done") { id } }`, {}, u))).toMatch(/Forbidden/);
    });

    it('filters by status, counts new, and toggles status with doneAt', async () => {
        const u = await createUser('a@test.dk');
        const admin = await createUser('boss@test.dk', 'superuser');
        await exec(SEND, { type: 'problem', message: 'First report' }, u);
        await exec(SEND, { type: 'idea', message: 'Second report' }, u);

        const all = (await exec(LIST, {}, admin)).data.feedback;
        expect(all.map((f: any) => f.message)).toEqual(['Second report', 'First report']);
        expect((await exec(`query { feedbackNewCount }`, {}, admin)).data.feedbackNewCount).toBe(2);

        const id = all[1].id;
        const done = await exec(`mutation($id: ID!) { setFeedbackStatus(id: $id, status: "done") { status doneAt } }`, { id }, admin);
        expect(done.data.setFeedbackStatus.status).toBe('done');
        expect(done.data.setFeedbackStatus.doneAt).toEqual(expect.any(String));
        expect((await exec(LIST, { s: 'new' }, admin)).data.feedback).toHaveLength(1);
        expect((await exec(LIST, { s: 'done' }, admin)).data.feedback[0].id).toBe(id);

        const back = await exec(`mutation($id: ID!) { setFeedbackStatus(id: $id, status: "new") { status doneAt } }`, { id }, admin);
        expect(back.data.setFeedbackStatus).toEqual({ status: 'new', doneAt: null });
        expect(firstError(await exec(`mutation { setFeedbackStatus(id: "nope", status: "done") { id } }`, {}, admin))).toBe('feedback.notFound');
    });
});

describe('feedback and the account', () => {
    it('is removed when the account is deleted', async () => {
        const u = await createUser('a@test.dk');
        await User.updateOne({ _id: u.userId }, { passwordHash: await hashPassword('secret-123') });
        await exec(SEND, { type: 'idea', message: 'Before I go' }, u);
        const res = await exec(`mutation { deleteMyAccount(password: "secret-123") }`, {}, u);
        expect(res.errors).toBeUndefined();
        expect(await Feedback.countDocuments({ userId: u.userId })).toBe(0);
    });

    it('is included in the data export', async () => {
        const u = await createUser('a@test.dk');
        await exec(SEND, { type: 'idea', message: 'Export me', context: { page: '/' } }, u);
        const data = JSON.parse((await exec(`query { exportMyData }`, {}, u)).data.exportMyData);
        expect(data.feedback).toHaveLength(1);
        expect(data.feedback[0]).toMatchObject({ type: 'idea', message: 'Export me', status: 'new', context: { page: '/' } });
        expect(data.feedback[0].userId).toBeUndefined();
        expect(data.feedback[0].email).toBeUndefined();
    });
});
