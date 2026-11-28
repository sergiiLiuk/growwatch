import { describe, expect, it } from 'vitest';
import { printSchema } from 'graphql';
import { buildSchema } from '../src/graphql/schema';

describe('schema after sensor removal', () => {
    const sdl = printSchema(buildSchema());
    it.each([
        'SensorData', 'HourlySensorData', 'LightStatusInfo', 'LightStatusEnum',
        'ShellyDevice', 'ShellyAccountInfo', 'type Subscription',
        'sensorData', 'latestSensorData', 'hourlyData', 'hourlyDataRange',
        'myShellyDevices', 'shellyAccount', 'connectShellyAccount',
        'disconnectShellyAccount', 'renameShellyDevice', 'removeShellyDevice',
        'disableAllReminders',
    ])('does not contain %s', (name) => {
        expect(sdl).not.toContain(name);
    });
});
