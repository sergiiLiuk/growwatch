import { describe, expect, it } from 'vitest';
import { printSchema } from 'graphql';
import { buildSchema } from '../src/graphql/schema';
import { createUser, exec } from './helpers';

describe('settings + plant fields after sensor removal', () => {
    const sdl = printSchema(buildSchema());

    it.each(['dailyLightHours', 'tempMin', 'tempMax', 'humidityMin', 'humidityMax', 'digestTime', 'digestEnabled'])(
        'schema no longer exposes %s', (field) => {
            expect(sdl).not.toContain(field);
        },
    );

    it('still saves weather thresholds', async () => {
        const a = await createUser('a@test.dk');
        const res = await exec(`mutation { updateUserSettings(frostThreshold: 1, alertsEnabled: false) { frostThreshold alertsEnabled } }`, {}, a);
        expect(res.errors).toBeUndefined();
        expect(res.data.updateUserSettings).toEqual({ frostThreshold: 1, alertsEnabled: false });
        const read = await exec(`query { myUserSettings { frostThreshold alertsEnabled } }`, {}, a);
        expect(read.data.myUserSettings).toEqual({ frostThreshold: 1, alertsEnabled: false });
    });
});
