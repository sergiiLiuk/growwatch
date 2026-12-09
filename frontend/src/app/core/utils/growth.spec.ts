import dayjs from 'dayjs';
import { describe, expect, it } from 'vitest';
import { GrowthInput, growthView, raisingDays } from './growth';

const base: GrowthInput = {
  type: 'TOMATO', startedFrom: 'seedling', plantedDate: new Date('2026-05-01'),
  sproutedDate: null, plantedOutDate: null, daysToHarvest: null, firstHarvest: null,
};
const on = (d: string) => dayjs(d);

describe('raisingDays', () => {
  it('is the usual time from indoor sowing to planting out, for crops raised indoors only', () => {
    expect(raisingDays('TOMATO')).toBe(70); // sow −10…−6 weeks, plant out +1…+3 weeks
    expect(raisingDays('RADISH')).toBeNull(); // sown straight in the bed
    expect(raisingDays('BEAN')).toBeNull(); // can go either way
  });
});

describe('growthView', () => {
  it('counts bought plants from the planting day with the crop\'s typical range', () => {
    const v = growthView(base, on('2026-05-10'));
    expect(v.day).toBe(10);
    expect(v.anchor).toBe('planted');
    expect(v.source).toBe('crop');
    expect(v.window!.from.format('YYYY-MM-DD')).toBe('2026-07-10'); // +70
    expect(v.window!.to.format('YYYY-MM-DD')).toBe('2026-08-19'); // +110
    expect(v.stage).toBe('growing');
    expect(v.ask).toBeNull();
  });

  it('moves through soon, ready and late, and harvesting once a harvest is logged', () => {
    expect(growthView(base, on('2026-07-01')).stage).toBe('soon');
    expect(growthView(base, on('2026-07-20')).stage).toBe('ready');
    expect(growthView(base, on('2026-08-25')).stage).toBe('late');
    const h = growthView({ ...base, firstHarvest: new Date('2026-07-15') }, on('2026-07-20'));
    expect(h.stage).toBe('harvesting');
    expect(h.progress).toBe(1);
  });

  it('adds the raising time for seeds sown indoors, until they are marked as planted out', () => {
    const seed = { ...base, startedFrom: 'seed' as const, plantedDate: new Date('2026-03-01') };
    const raising = growthView({ ...seed, sproutedDate: new Date('2026-03-08') }, on('2026-04-01'));
    expect(raising.anchor).toBe('raising');
    expect(raising.anchorDate.format('YYYY-MM-DD')).toBe('2026-05-10');
    expect(raising.ask).toBe('plantedOut');
    const out = growthView({ ...seed, sproutedDate: new Date('2026-03-08'), plantedOutDate: new Date('2026-05-20') }, on('2026-06-01'));
    expect(out.anchor).toBe('plantedOut');
    expect(out.window!.from.format('YYYY-MM-DD')).toBe('2026-07-29');
    expect(out.ask).toBeNull();
  });

  it('asks about sprouting in the first month after sowing', () => {
    const seed = { ...base, type: 'RADISH' as const, startedFrom: 'seed' as const, plantedDate: new Date('2026-04-01') };
    const v = growthView(seed, on('2026-04-05'));
    expect(v.stage).toBe('sprouting');
    expect(v.ask).toBe('sprouted');
    expect(v.anchor).toBe('sown');
    expect(growthView(seed, on('2026-05-05')).ask).toBeNull();
  });

  it('uses the seed packet\'s number when given', () => {
    const v = growthView({ ...base, daysToHarvest: 60 }, on('2026-05-10'));
    expect(v.source).toBe('packet');
    expect(v.harvestDays).toEqual([60, 67]);
    expect(v.window!.from.format('YYYY-MM-DD')).toBe('2026-06-30');
  });

  it('has no window for crops without data, and waits for plantings dated in the future', () => {
    const mint = growthView({ ...base, type: 'MINT' }, on('2026-05-10'));
    expect(mint.window).toBeNull();
    expect(mint.source).toBeNull();
    expect(mint.stage).toBe('growing');
    expect(growthView(base, on('2026-04-20')).stage).toBe('notStarted');
  });

  it('places today and the window on the bar', () => {
    const v = growthView(base, on('2026-06-25')); // day 55 of 110
    expect(v.progress).toBeCloseTo(55 / 110);
    expect(v.windowStart).toBeCloseTo(70 / 110);
  });
});
