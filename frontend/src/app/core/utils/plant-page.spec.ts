import { describe, expect, it } from 'vitest';
import dayjs from 'dayjs';
import { CARE_LOG_PAGE, PlantSummaryLabels, buildPlantSummary, mergeCareLog } from './plant-page';
import { formatPlantedDate } from './planting';
import type { GrowthPhase } from './season';
import type { PlantAction, PlantActionType } from '../services/plant-action.service';

const NOW = dayjs('2026-04-22T12:00:00');
const PHASES_EN: Record<GrowthPhase, string> = { seedling: 'Seedling', growing: 'Growing', flowering: 'Flowering', harvest: 'Harvest soon', mature: 'Mature' };
const PHASES_DA: Record<GrowthPhase, string> = { seedling: 'Spire', growing: 'Vækst', flowering: 'Blomstring', harvest: 'Klar til høst', mature: 'Moden' };

const EN: PlantSummaryLabels = {
  count: n => (n === 1 ? '1 plant' : `${n} plants`),
  fromSeed: 'from seed',
  fromSeedlings: 'from seedlings',
  planted: date => `planted ${date}`,
  week: (n, total) => `Week ${n} of ${total}`,
  phase: p => PHASES_EN[p],
  date: d => formatPlantedDate(d, 'en', NOW),
};
const DA: PlantSummaryLabels = {
  count: n => (n === 1 ? '1 plante' : `${n} planter`),
  fromSeed: 'fra frø',
  fromSeedlings: 'fra småplanter',
  planted: date => `plantet ${date}`,
  week: (n, total) => `Uge ${n} af ${total}`,
  phase: p => PHASES_DA[p],
  date: d => formatPlantedDate(d, 'da', NOW),
};

const planting = (extra: Partial<Parameters<typeof buildPlantSummary>[0]> = {}) => ({
  type: 'TOMATO' as const, count: 3, variety: 'Sungold', startedFrom: 'seed' as const,
  plantedDate: new Date('2026-04-01T12:00:00'), ...extra,
});

describe('buildPlantSummary', () => {
  it('joins count, variety, start and planting date', () => {
    expect(buildPlantSummary(planting(), EN, NOW).details).toBe('3 plants · Sungold · from seed · planted 1 Apr');
  });

  it('says "from seedlings" for seedlings and uses the singular count', () => {
    expect(buildPlantSummary(planting({ count: 1, startedFrom: 'seedling' }), EN, NOW).details)
      .toBe('1 plant · Sungold · from seedlings · planted 1 Apr');
  });

  it('leaves out the parts that are not set', () => {
    expect(buildPlantSummary(planting({ variety: null, startedFrom: null }), EN, NOW).details).toBe('3 plants · planted 1 Apr');
    expect(buildPlantSummary(planting({ variety: '   ' }), EN, NOW).details).toBe('3 plants · from seed · planted 1 Apr');
  });

  it('gives the week of the season, the phase and the progress', () => {
    // Planted 3 weeks ago; tomatoes have an 18-week season.
    const s = buildPlantSummary(planting(), EN, NOW);
    expect(s.season).toBe('Week 4 of 18 · Seedling');
    expect(s.progress).toBeCloseTo(3 / 18);
  });

  it('uses the Danish labels', () => {
    const s = buildPlantSummary(planting({ startedFrom: 'seedling' }), DA, NOW);
    expect(s.details).toMatch(/^3 planter · Sungold · fra småplanter · plantet 1\. apr/);
    expect(s.season).toBe('Uge 4 af 18 · Spire');
  });
});

const entry = (id: string, type: PlantActionType, iso: string, note: string | null = null): PlantAction =>
  ({ id, plantId: 'p1', type, note, createdAt: new Date(iso) });

describe('mergeCareLog', () => {
  const log = [
    entry('w1', 'water', '2026-11-01T08:00:00Z'),
    entry('n1', 'note', '2026-11-03T08:00:00Z', 'First flower'),
    entry('f1', 'fertilize', '2026-11-02T08:00:00Z'),
  ];

  it('lists every type, notes included, newest first', () => {
    expect(mergeCareLog(log, CARE_LOG_PAGE).entries.map(a => a.id)).toEqual(['n1', 'f1', 'w1']);
  });

  it('shows 10 and counts the rest', () => {
    const many = Array.from({ length: 12 }, (_, i) => entry(`a${i}`, 'water', `2026-11-${String(i + 1).padStart(2, '0')}T08:00:00Z`));
    const view = mergeCareLog(many, CARE_LOG_PAGE);
    expect(CARE_LOG_PAGE).toBe(10);
    expect(view.entries).toHaveLength(10);
    expect(view.entries[0].id).toBe('a11');
    expect(view.total).toBe(12);
    expect(view.hidden).toBe(2);
  });

  it('shows everything without a limit', () => {
    const view = mergeCareLog(log, null);
    expect(view.entries).toHaveLength(3);
    expect(view.hidden).toBe(0);
  });

  it('does not reorder the list it is given', () => {
    mergeCareLog(log, CARE_LOG_PAGE);
    expect(log.map(a => a.id)).toEqual(['w1', 'n1', 'f1']);
  });
});
