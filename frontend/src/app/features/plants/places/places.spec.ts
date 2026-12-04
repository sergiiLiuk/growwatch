import { describe, expect, it } from 'vitest';
import { groupByBed, lastUsedBed } from './places';

const greenhouses = [
  { id: 'g1', name: 'Greenhouse', order: 0, beds: [
    { id: 'b1', greenhouseId: 'g1', name: 'Bed 1', order: 0 },
    { id: 'b2', greenhouseId: 'g1', name: 'Bed 2', order: 1 },
  ] },
];

describe('groupByBed', () => {
  it('groups by bed in order, keeps empty beds, puts unknown and missing beds under not placed', () => {
    const plants = [
      { id: 'a', type: 'TOMATO' as const, bedId: 'b1' },
      { id: 'b', type: 'TOMATO' as const, bedId: 'b1' },
      { id: 'c', type: 'BASIL' as const, bedId: 'b1' },
      { id: 'd', type: 'CUCUMBER' as const, bedId: null },
      { id: 'e', type: 'PEPPER' as const, bedId: 'gone' },
    ];
    const groups = groupByBed(plants, greenhouses);
    expect(groups.map(g => g.bedId)).toEqual(['b1', 'b2', null]);
    expect(groups[0].crops).toEqual([{ type: 'TOMATO', count: 2 }, { type: 'BASIL', count: 1 }]);
    expect(groups[1].plants).toEqual([]);
    expect(groups[2].plants.map(p => p.id)).toEqual(['d', 'e']);
  });
  it('leaves out an empty not-placed group', () => {
    expect(groupByBed([{ type: 'TOMATO' as const, bedId: 'b2' }], greenhouses).map(g => g.bedId)).toEqual(['b1', 'b2']);
  });
});

describe('lastUsedBed', () => {
  it('returns the bed of the newest placed planting that still exists', () => {
    const plants = [
      { bedId: 'b1', createdAt: new Date('2026-04-01') },
      { bedId: 'b2', createdAt: new Date('2026-05-01') },
      { bedId: 'gone', createdAt: new Date('2026-06-01') },
      { bedId: null, createdAt: new Date('2026-07-01') },
    ];
    expect(lastUsedBed(plants, new Set(['b1', 'b2']))).toBe('b2');
    expect(lastUsedBed([], new Set())).toBeNull();
  });
});
