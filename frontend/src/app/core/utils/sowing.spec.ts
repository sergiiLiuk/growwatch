import dayjs from 'dayjs';
import { describe, expect, it } from 'vitest';
import { SOWING, cropWindows, sowingOverview, weeksLeft, windowProgress, yearSegments } from './sowing';

const LF = '05-10';

describe('cropWindows', () => {
  it('counts from last frost and moves planting out earlier in an unheated greenhouse', () => {
    const outdoor = cropWindows('TOMATO', LF, 'outdoor', 2027);
    const indoors = outdoor.find(w => w.step === 'indoors')!;
    expect(indoors.start.format('YYYY-MM-DD')).toBe('2027-03-01');
    expect(outdoor.find(w => w.step === 'plantOut')!.start.format('YYYY-MM-DD')).toBe('2027-05-17');
    const greenhouse = cropWindows('TOMATO', LF, 'unheated', 2027);
    expect(greenhouse.find(w => w.step === 'plantOut')!.start.format('YYYY-MM-DD')).toBe('2027-04-26');
    // Indoor sowing doesn't depend on the greenhouse.
    expect(greenhouse.find(w => w.step === 'indoors')!.start.isSame(indoors.start)).toBe(true);
  });

  it('has sane data: start before end, harvest days positive', () => {
    for (const [crop, d] of Object.entries(SOWING)) {
      for (const w of [d.indoors, d.direct, d.plantOut]) if (w) expect(w[0], crop).toBeLessThanOrEqual(w[1]);
      if (d.harvestDays) expect(d.harvestDays[0], crop).toBeGreaterThan(0);
    }
  });
});

describe('sowingOverview', () => {
  it('in early February shows chili and pepper now and tomato coming up, with my crops first', () => {
    const o = sowingOverview(LF, 'unheated', dayjs('2027-02-05'), new Set(['PEPPER']));
    expect(o.sowNow.map(w => w.crop)[0]).toBe('PEPPER');
    expect(o.sowNow.map(w => w.crop)).toContain('CHILI');
    expect(o.sowSoon.map(w => w.crop)).toContain('TOMATO');
    expect(o.next).toBeNull();
  });

  it('in December points to the next window across the new year', () => {
    const o = sowingOverview(LF, 'unheated', dayjs('2026-12-05'));
    expect(o.sowNow).toEqual([]);
    expect(o.next?.crop).toBe('CHILI');
    expect(o.next?.start.year()).toBe(2027);
  });

  it('lists planting out that is open or opening soon', () => {
    const o = sowingOverview(LF, 'unheated', dayjs('2027-04-20'));
    expect(o.plantOut.some(w => w.crop === 'TOMATO')).toBe(true);
  });
});

describe('window helpers and year view', () => {
  it('gives progress and weeks left', () => {
    const w = cropWindows('CHILI', LF, 'unheated', 2027).find(x => x.step === 'indoors')!;
    expect(windowProgress(w, w.start)).toBeGreaterThan(0);
    expect(windowProgress(w, w.end)).toBe(1);
    expect(weeksLeft(w, w.end)).toBe(0);
  });

  it('draws sow, plant-out and harvest segments inside the year', () => {
    const segs = yearSegments('TOMATO', LF, 'unheated', 2027);
    expect(segs.map(s => s.kind)).toEqual(['indoors', 'plantOut', 'harvest']);
    for (const s of segs) { expect(s.from).toBeGreaterThanOrEqual(0); expect(s.to).toBeLessThanOrEqual(1); expect(s.to).toBeGreaterThan(s.from); }
  });
});
