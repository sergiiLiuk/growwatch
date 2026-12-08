import { beforeEach, describe, expect, it, vi } from 'vitest';

// No real Web Push in tests: record what would be sent.
vi.mock('../src/services/pushSender', () => ({
    sendPushToUser: vi.fn(async () => ({ sent: 1, pruned: 0, failed: 0, subscriptions: 1 })),
}));

import { sendPushToUser } from '../src/services/pushSender';
import { tick } from '../src/services/reminderScheduler';
import { createUser, exec } from './helpers';
import { PlantReminder, UserSettings } from '../src/models';

const send = vi.mocked(sendPushToUser);
const ADD = `mutation($name: String!) { addPlant(name: $name, type: MINT, plantedDate: "2026-04-01", count: 1) { id } }`;

describe('reminder scheduler', () => {
    beforeEach(() => send.mockClear());

    it('skips reminders of archived plantings and leaves them unchanged', async () => {
        const a = await createUser('a@test.dk');
        const active = (await exec(ADD, { name: 'Mint' }, a)).data.addPlant.id;
        const archived = (await exec(ADD, { name: 'Old mint' }, a)).data.addPlant.id;
        await exec(`mutation($id: String!) { setPlantArchived(id: $id, archived: true) { id } }`, { id: archived }, a);
        const due = new Date(Date.now() - 3_600_000);
        await PlantReminder.create([
            { plantId: active, userId: a.userId, actionType: 'water', intervalDays: 2, notifyTime: '08:00', nextDueAt: due, enabled: true },
            { plantId: archived, userId: a.userId, actionType: 'water', intervalDays: 2, notifyTime: '08:00', nextDueAt: due, enabled: true },
        ]);

        await tick(async () => {});

        expect(send).toHaveBeenCalledTimes(1);
        expect(send.mock.calls[0][1].url).toBe(`/plants/${active}`);
        const skipped = await PlantReminder.findOne({ plantId: archived }).lean();
        expect(skipped!.enabled).toBe(true);
        expect(skipped!.lastNotifiedAt ?? null).toBeNull();
        expect(skipped!.nextDueAt.getTime()).toBe(due.getTime());
    });

    it("sends the push in the user's language", async () => {
        const a = await createUser('a@test.dk');
        const b = await createUser('b@test.dk');
        await UserSettings.create({ userId: a.userId, locale: 'en' });
        const pa = (await exec(ADD, { name: 'Mint' }, a)).data.addPlant.id;
        const pb = (await exec(ADD, { name: 'Mynte' }, b)).data.addPlant.id;
        const due = new Date(Date.now() - 3_600_000);
        await PlantReminder.create([
            { plantId: pa, userId: a.userId, actionType: 'water', intervalDays: 2, notifyTime: '08:00', nextDueAt: due, enabled: true },
            { plantId: pb, userId: b.userId, actionType: 'water', intervalDays: 2, notifyTime: '08:00', nextDueAt: due, enabled: true },
        ]);
        await tick(async () => {});
        const titles = Object.fromEntries(send.mock.calls.map(([userId, p]: any) => [userId, p.title]));
        expect(titles[a.userId]).toBe('💧 Water Mint');
        expect(titles[b.userId]).toBe('💧 Vand Mynte');
    });

    it('still sends reminders when the weather tick throws', async () => {
        const a = await createUser('a@test.dk');
        const pa = (await exec(ADD, { name: 'Mint' }, a)).data.addPlant.id;
        await PlantReminder.create({ plantId: pa, userId: a.userId, actionType: 'water', intervalDays: 2, notifyTime: '08:00', nextDueAt: new Date(Date.now() - 3_600_000), enabled: true });
        await expect(tick(async () => { throw new Error('x'); })).resolves.toBeUndefined();
        expect(send).toHaveBeenCalledTimes(1);
    });
});
