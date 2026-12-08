import { describe, expect, it } from 'vitest';
import { bedGroups, isExactly } from './bed-groups';
import type { BedOption } from '../services/place.service';

const bed = (id: string, name: string, greenhouseId = 'g1', greenhouseName = 'Greenhouse', order = 0): BedOption =>
  ({ id, name, greenhouseId, greenhouseName, order });

describe('bedGroups', () => {
  const beds = [bed('l', 'Left'), bed('r', 'Right'), bed('b', 'Back')];

  it('groups plantings by bed in bed order, skips empty beds, and puts plantings without a bed last', () => {
    const plants = [{ id: '1', bedId: 'r' }, { id: '2', bedId: 'l' }, { id: '3', bedId: null }, { id: '4', bedId: 'l' }];
    expect(bedGroups(plants, beds)).toEqual([
      { key: 'l', label: 'Left', ids: ['2', '4'] },
      { key: 'r', label: 'Right', ids: ['1'] },
      { key: 'none', label: '', ids: ['3'] },
    ]);
  });

  it('shows nothing when no planting is in a bed', () => {
    expect(bedGroups([{ id: '1', bedId: null }, { id: '2' }], beds)).toEqual([]);
  });

  it('treats a planting in a deleted bed as having no bed', () => {
    expect(bedGroups([{ id: '1', bedId: 'l' }, { id: '2', bedId: 'gone' }], beds).map(g => g.key)).toEqual(['l', 'none']);
  });

  it('names the greenhouse too when there are several', () => {
    const two = [bed('a', 'Left', 'g1', 'Big'), bed('b', 'Left', 'g2', 'Small')];
    expect(bedGroups([{ id: '1', bedId: 'a' }, { id: '2', bedId: 'b' }], two).map(g => g.label)).toEqual(['Big · Left', 'Small · Left']);
  });
});

describe('isExactly', () => {
  it('is true only for the same set', () => {
    expect(isExactly(new Set(['1', '2']), ['2', '1'])).toBe(true);
    expect(isExactly(new Set(['1', '2', '3']), ['1', '2'])).toBe(false);
    expect(isExactly(new Set(['1']), ['1', '2'])).toBe(false);
  });
});
