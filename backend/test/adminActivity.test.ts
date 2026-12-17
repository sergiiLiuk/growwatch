import { describe, expect, it } from 'vitest';
import { Types } from 'mongoose';
import { UsageDaily, User, UserSettings } from '../src/models';
import { dailyActivity } from '../src/modules/admin/activity';
import { createUser, exec } from './helpers';

const NOW = new Date('2026-12-17T15:00:00Z');

async function usage(day: string, users: string[]) {
    await UsageDaily.create({ day, name: 'page.home', count: users.length, users, date: new Date(`${day}T00:00:00Z`) });
}

describe('admin daily activity', () => {
    it('returns every day of the period, oldest first, with zeros for quiet days', async () => {
        const rows = await dailyActivity(NOW, 3);
        expect(rows).toEqual([
            { day: '2026-12-15', signups: 0, active: 0 },
            { day: '2026-12-16', signups: 0, active: 0 },
            { day: '2026-12-17', signups: 0, active: 0 },
        ]);
    });

    it('counts sign-ups by creation day and distinct active users per day, leaving superusers out', async () => {
        const admin = await createUser('admin@test.dk', 'superuser');
        const a = await createUser('a@test.dk');
        const b = await createUser('b@test.dk');
        await User.collection.updateOne({ _id: new Types.ObjectId(a.userId) }, { $set: { createdAt: new Date('2026-12-16T08:00:00Z') } });
        await User.collection.updateOne({ _id: new Types.ObjectId(b.userId) }, { $set: { createdAt: new Date('2026-12-16T23:30:00Z') } });
        await User.collection.updateOne({ _id: new Types.ObjectId(admin.userId) }, { $set: { createdAt: new Date('2026-12-16T09:00:00Z') } });
        await usage('2026-12-16', [a.userId, admin.userId]);
        await UsageDaily.create({ day: '2026-12-16', name: 'page.sow', count: 2, users: [a.userId, b.userId], date: new Date('2026-12-16T00:00:00Z') });
        await usage('2026-12-17', [b.userId]);
        await usage('2026-12-10', [a.userId]); // outside the 3-day window

        const rows = await dailyActivity(NOW, 3);
        expect(rows).toEqual([
            { day: '2026-12-15', signups: 0, active: 0 },
            { day: '2026-12-16', signups: 2, active: 2 },
            { day: '2026-12-17', signups: 0, active: 1 },
        ]);
    });

    it('is superuser only', async () => {
        const u = await createUser('a@test.dk');
        const res = await exec(`query { adminDailyActivity(days: 30) { day signups active } }`, {}, u);
        expect(res.errors?.[0].message).toMatch(/superuser/);
        const admin = await createUser('admin@test.dk', 'superuser');
        const ok = await exec(`query { adminDailyActivity(days: 30) { day signups active } }`, {}, admin);
        expect(ok.data.adminDailyActivity).toHaveLength(30);
    });
});

describe('admin user list', () => {
    it('shows whether the email is verified and the saved language', async () => {
        const admin = await createUser('admin@test.dk', 'superuser');
        const a = await createUser('a@test.dk');
        await User.updateOne({ _id: a.userId }, { emailVerified: false });
        await UserSettings.create({ userId: a.userId, locale: 'da' });
        const res = await exec(`query { allUsers { email emailVerified locale } }`, {}, admin);
        const rows = res.data.allUsers as { email: string; emailVerified: boolean; locale: string | null }[];
        expect(rows.find(r => r.email === 'a@test.dk')).toEqual({ email: 'a@test.dk', emailVerified: false, locale: 'da' });
        expect(rows.find(r => r.email === 'admin@test.dk')).toEqual({ email: 'admin@test.dk', emailVerified: true, locale: null });
    });
});
