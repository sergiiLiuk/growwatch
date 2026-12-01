import { describe, expect, it } from 'vitest';
import { compareCounts, formatCheck, VERIFIED_COLLECTIONS } from '../src/ops/backupVerify';

const all = (n: number | null) => Object.fromEntries(VERIFIED_COLLECTIONS.map(c => [c, n]));

describe('compareCounts', () => {
    it('passes when counts are equal', () => {
        expect(compareCounts(all(5), all(5)).every(r => r.ok)).toBe(true);
    });
    it('passes when live has a few more (writes after the dump) and restored is not empty', () => {
        expect(compareCounts({ ...all(5), users: 6 }, all(5)).every(r => r.ok)).toBe(true);
    });
    it('fails when restored has more than live', () => {
        const r = compareCounts(all(5), { ...all(5), plants: 6 }).find(x => x.collection === 'plants')!;
        expect(r.ok).toBe(false);
    });
    it('fails when restored is empty but live is not', () => {
        const r = compareCounts(all(5), { ...all(5), plantactions: 0 }).find(x => x.collection === 'plantactions')!;
        expect(r.ok).toBe(false);
        expect(r.reason).toMatch(/empty/);
    });
    it('passes when both are empty', () => {
        expect(compareCounts(all(0), all(0)).every(r => r.ok)).toBe(true);
    });
    it('fails when a collection is missing on either side', () => {
        expect(compareCounts({ ...all(1), users: null }, all(1)).find(x => x.collection === 'users')!.ok).toBe(false);
        expect(compareCounts(all(1), { ...all(1), plantreminders: null }).find(x => x.collection === 'plantreminders')!.ok).toBe(false);
    });
});

describe('compareCounts reasons and formatting', () => {
    it('fails when live is 0 but restored has documents', () => {
        const r = compareCounts({ ...all(0) }, { ...all(0), users: 2 }).find(x => x.collection === 'users')!;
        expect(r.ok).toBe(false);
        expect(r.reason).toMatch(/more documents than live/);
    });
    it('explains missing and extra collections', () => {
        expect(compareCounts({ ...all(1), users: null }, all(1)).find(x => x.collection === 'users')!.reason).toMatch(/missing in live/);
        expect(compareCounts(all(1), { ...all(1), plants: null }).find(x => x.collection === 'plants')!.reason).toMatch(/missing in restored/);
        expect(compareCounts(all(5), { ...all(5), plants: 6 }).find(x => x.collection === 'plants')!.reason).toMatch(/more documents than live/);
    });
    it('success lines contain no digits; failure lines carry the numbers', () => {
        const ok = compareCounts(all(1234), all(1234)).map(formatCheck);
        expect(ok.every(l => !/\d/.test(l))).toBe(true);
        const fail = formatCheck(compareCounts(all(7), { ...all(7), users: 0 }).find(x => x.collection === 'users')!);
        expect(fail).toMatch(/^FAIL users: .*empty.*7.*0/);
    });
});
