import { beforeEach, describe, expect, it, vi } from 'vitest';

// No real Web Push in tests: record what would be sent.
vi.mock('../src/services/pushSender', () => ({
    sendPushToUser: vi.fn(async () => ({ sent: 1, pruned: 0 })),
}));

import { sendPushToUser } from '../src/services/pushSender';
import { tick } from '../src/services/reminderScheduler';
import { createUser, exec } from './helpers';
import { PlantReminder } from '../src/models';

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

        await tick();

        expect(send).toHaveBeenCalledTimes(1);
        expect(send.mock.calls[0][1].url).toBe(`/plants/${active}`);
        const skipped = await PlantReminder.findOne({ plantId: archived }).lean();
        expect(skipped!.enabled).toBe(true);
        expect(skipped!.lastNotifiedAt ?? null).toBeNull();
        expect(skipped!.nextDueAt.getTime()).toBe(due.getTime());
    });
});
