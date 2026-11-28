import { describe, expect, it } from 'vitest';
import { addLocalDays, atLocalTime, computeNextDueAt, resolveTimeZone, zonedTimeToUtc, zoneOffsetMs } from '../src/modules/reminders/schedule';

const CPH = 'Europe/Copenhagen';
const at = (iso: string) => new Date(iso);
const due = (days: number, from: string, time: string | null, zone?: string, anchor?: 'action' | 'now') =>
    computeNextDueAt(days, at(from), time, zone, anchor).toISOString();

describe('time-zone helpers', () => {
    it('reads the Copenhagen offset in summer and in winter', () => {
        expect(zoneOffsetMs(at('2026-06-10T12:00:00Z'), CPH)).toBe(2 * 3_600_000);
        expect(zoneOffsetMs(at('2026-01-10T12:00:00Z'), CPH)).toBe(3_600_000);
    });

    it('falls back to Europe/Copenhagen for an unknown or missing zone', () => {
        expect(resolveTimeZone('Mars/Base')).toBe(CPH);
        expect(resolveTimeZone(null)).toBe(CPH);
        expect(resolveTimeZone(undefined)).toBe(CPH);
        expect(resolveTimeZone('Asia/Tokyo')).toBe('Asia/Tokyo');
    });

    it('turns a local wall-clock time into an instant, with day overflow', () => {
        expect(zonedTimeToUtc(2026, 6, 11, 0, 0, CPH).toISOString()).toBe('2026-06-10T22:00:00.000Z');
        expect(zonedTimeToUtc(2026, 1, 32, 8, 0, CPH).toISOString()).toBe('2026-02-01T07:00:00.000Z');
    });

    it('moves a time inside the spring-forward gap forward by the gap', () => {
        // 2026-03-29 02:00 CET jumps to 03:00 CEST; 02:30 becomes 03:30 CEST.
        expect(zonedTimeToUtc(2026, 3, 29, 2, 30, CPH).toISOString()).toBe('2026-03-29T01:30:00.000Z');
        // 2026-03-08 in New York: 02:30 becomes 03:30 EDT.
        expect(zonedTimeToUtc(2026, 3, 8, 2, 30, 'America/New_York').toISOString()).toBe('2026-03-08T07:30:00.000Z');
    });

    it('uses the earlier instant for a time that happens twice in autumn', () => {
        // 2026-10-25 03:00 CEST falls back to 02:00 CET; 02:30 happens twice.
        expect(zonedTimeToUtc(2026, 10, 25, 2, 30, CPH).toISOString()).toBe('2026-10-25T00:30:00.000Z');
        expect(zonedTimeToUtc(2026, 10, 25, 3, 30, CPH).toISOString()).toBe('2026-10-25T02:30:00.000Z');
    });
});

describe('computeNextDueAt', () => {
    it('daily: today when the time is still ahead (Copenhagen, summer)', () => {
        expect(due(1, '2026-06-10T05:00:00Z', '08:00', CPH)).toBe('2026-06-10T06:00:00.000Z');
    });

    it('anchor action: daily is always the next local day, even before the time', () => {
        expect(due(1, '2026-06-10T05:59:00Z', '08:00', CPH, 'action')).toBe('2026-06-11T06:00:00.000Z');
        expect(due(1, '2026-06-10T21:30:00Z', '08:00', CPH, 'action')).toBe('2026-06-11T06:00:00.000Z');
        expect(due(1, '2026-06-10T21:30:00Z', '08:00', CPH, 'now')).toBe('2026-06-11T06:00:00.000Z');
    });

    it('daily: tomorrow when the time has passed or is now', () => {
        expect(due(1, '2026-06-10T07:00:00Z', '08:00', CPH)).toBe('2026-06-11T06:00:00.000Z');
        expect(due(1, '2026-06-10T06:00:00Z', '08:00', CPH)).toBe('2026-06-11T06:00:00.000Z');
    });

    it('evaluates the time in the given zone, not the server zone', () => {
        expect(due(1, '2026-06-10T07:00:00Z', '08:00', 'UTC')).toBe('2026-06-10T08:00:00.000Z');
        expect(due(1, '2026-06-10T12:00:00Z', '08:00', 'America/New_York')).toBe('2026-06-11T12:00:00.000Z');
    });

    it('multi-day: the time on the local day N days later', () => {
        expect(due(3, '2026-06-10T18:00:00Z', '08:00', CPH)).toBe('2026-06-13T06:00:00.000Z');
        expect(due(2, '2026-01-15T12:00:00Z', '08:00', CPH)).toBe('2026-01-17T07:00:00.000Z');
        expect(due(3, '2026-01-30T12:00:00Z', '08:00', CPH)).toBe('2026-02-02T07:00:00.000Z');
    });

    it('counts days from the local date, which can differ from the UTC date', () => {
        // 22:30 UTC on 10 June is already 00:30 on 11 June in Copenhagen.
        expect(due(2, '2026-06-10T22:30:00Z', '08:00', CPH)).toBe('2026-06-13T06:00:00.000Z');
        expect(due(2, '2026-06-10T22:30:00Z', '08:00', 'UTC')).toBe('2026-06-12T08:00:00.000Z');
    });

    it('keeps 08:00 local across the spring change (last Sunday of March)', () => {
        expect(due(1, '2026-03-28T08:00:00Z', '08:00', CPH)).toBe('2026-03-29T06:00:00.000Z');
        expect(due(3, '2026-03-27T10:00:00Z', '08:00', CPH)).toBe('2026-03-30T06:00:00.000Z');
    });

    it('keeps 08:00 local across the autumn change (last Sunday of October)', () => {
        expect(due(1, '2026-10-24T07:00:00Z', '08:00', CPH)).toBe('2026-10-25T07:00:00.000Z');
        expect(due(2, '2026-10-24T07:00:00Z', '08:00', CPH)).toBe('2026-10-26T07:00:00.000Z');
    });

    it('applies the DST rule to a reminder time in the gap or the overlap', () => {
        expect(due(1, '2026-03-28T12:00:00Z', '02:30', CPH)).toBe('2026-03-29T01:30:00.000Z');
        expect(due(1, '2026-10-24T12:00:00Z', '02:30', CPH)).toBe('2026-10-25T00:30:00.000Z');
    });

    it('defaults to Europe/Copenhagen, also for an unknown zone', () => {
        expect(due(1, '2026-06-10T05:00:00Z', '08:00')).toBe('2026-06-10T06:00:00.000Z');
        expect(due(1, '2026-06-10T05:00:00Z', '08:00', 'Mars/Base')).toBe('2026-06-10T06:00:00.000Z');
    });

    it('adds exact days when there is no valid time (legacy rows)', () => {
        expect(due(3, '2026-06-10T10:15:00Z', null, CPH)).toBe('2026-06-13T10:15:00.000Z');
        expect(due(3, '2026-06-10T10:15:00Z', '8am', CPH)).toBe('2026-06-13T10:15:00.000Z');
    });
});

describe('atLocalTime', () => {
    it('keeps the local day and sets the time in the zone', () => {
        // 23:30 UTC on 20 Nov is 00:30 on 21 Nov in Copenhagen (CET).
        expect(atLocalTime(at('2026-11-20T23:30:00Z'), '08:00', CPH).toISOString()).toBe('2026-11-21T07:00:00.000Z');
        expect(atLocalTime(at('2026-11-21T07:00:00Z'), '08:00', CPH).toISOString()).toBe('2026-11-21T07:00:00.000Z');
    });
    it('uses the summer offset after DST starts and handles the gap', () => {
        expect(atLocalTime(at('2026-03-30T10:00:00Z'), '08:00', CPH).toISOString()).toBe('2026-03-30T06:00:00.000Z');
        // 02:30 does not exist on 2026-03-29 in Copenhagen: moves to 03:30 CEST.
        expect(atLocalTime(at('2026-03-29T12:00:00Z'), '02:30', CPH).toISOString()).toBe('2026-03-29T01:30:00.000Z');
    });
});

describe('addLocalDays', () => {
    it('keeps the local time across the October DST change in Copenhagen', () => {
        const from = new Date('2026-10-24T06:00:00Z');
        expect(addLocalDays(from, 2, '08:00', 'Europe/Copenhagen').toISOString()).toBe('2026-10-26T07:00:00.000Z');
    });
    it('keeps the local time across the March DST change', () => {
        expect(addLocalDays(new Date('2026-03-28T07:00:00Z'), 2, '08:00', 'Europe/Copenhagen').toISOString()).toBe('2026-03-30T06:00:00.000Z');
    });
});
