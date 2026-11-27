import { describe, expect, it } from 'vitest';
import { groupArchivedPlants, archiveDate } from './history';
import type { Plant } from '../services/plant.service';

function plant(id: string, archivedAt: string | null, extra: Partial<Plant> = {}): Plant {
  return {
    id, name: id, type: 'TOMATO', plantedDate: new Date('2026-03-01'), count: 1,
    monitored: true, archived: true, archivedAt: archivedAt ? new Date(archivedAt) : null,
    code: null, care: null, harvestSummary: null,
    cropName: null, variety: null, startedFrom: null, createdAt: null, ...extra,
  };
}

describe('groupArchivedPlants', () => {
  it('groups by year desc, then month desc, newest plant first', () => {
    const groups = groupArchivedPlants([
      plant('a', '2025-09-10T10:00:00'),
      plant('b', '2026-07-01T10:00:00'),
      plant('c', '2026-07-20T10:00:00'),
      plant('d', '2026-06-05T10:00:00'),
    ]);
    expect(groups.map(g => g.year)).toEqual([2026, 2025]);
    expect(groups[0].count).toBe(3);
    expect(groups[0].months.map(m => m.month)).toEqual([6, 5]);
    expect(groups[0].months[0].plants.map(p => p.id)).toEqual(['c', 'b']);
    expect(groups[1].months[0].plants.map(p => p.id)).toEqual(['a']);
  });

  it('ignores active plants', () => {
    expect(groupArchivedPlants([plant('x', null, { archived: false })])).toEqual([]);
  });

  it('falls back to the harvest summary date, then the planted date', () => {
    const fromSummary = plant('s', null, {
      harvestSummary: { taste: 4, fertility: 4, recommendation: 'yes', notes: null, archivedAt: '2026-08-15T00:00:00.000Z' },
    });
    const fromPlanted = plant('p', null, { plantedDate: new Date('2024-05-01') });
    expect(archiveDate(fromSummary).toISOString()).toBe('2026-08-15T00:00:00.000Z');
    expect(archiveDate(fromPlanted).getFullYear()).toBe(2024);
  });
});
