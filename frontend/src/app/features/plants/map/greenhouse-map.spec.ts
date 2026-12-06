import { describe, expect, it } from 'vitest';
import { bedSpots, buildGreenhouseMap } from './greenhouse-map';

const greenhouses = [
  { id: 'g1', name: 'Greenhouse', order: 0, beds: [
    { id: 'b1', greenhouseId: 'g1', name: 'Left', order: 0 },
    { id: 'b2', greenhouseId: 'g1', name: 'Right', order: 1 },
  ] },
];
const p = (id: string, type: string, bedId: string | null, count = 1, cropName: string | null = null) =>
  ({ id, type, bedId, count, cropName }) as never;

describe('buildGreenhouseMap', () => {
  it('sums plants by crop per bed, keeps empty beds and collects plantings without a bed', () => {
    const map = buildGreenhouseMap([
      p('a', 'TOMATO', 'b1', 4), p('b', 'TOMATO', 'b1', 2), p('c', 'BASIL', 'b1', 8),
      p('d', 'CUCUMBER', null, 2), p('e', 'PEPPER', 'gone'),
    ], greenhouses);

    const [left, right] = map.greenhouses[0].beds;
    expect(left.plants).toBe(14);
    expect(left.crops.map(c => [c.key, c.plants])).toEqual([['BASIL', 8], ['TOMATO', 6]]);
    expect(right.plantings).toEqual([]);
    expect(right.crops).toEqual([]);
    expect(map.notPlaced?.plantings.map(x => (x as { id: string }).id)).toEqual(['d', 'e']);
    expect(map.notPlaced?.plants).toBe(3);
  });

  it('keeps different "other" crops apart and has no not-placed group when every planting is in a bed', () => {
    const map = buildGreenhouseMap([
      p('a', 'OTHER', 'b2', 1, 'Okra'), p('b', 'OTHER', 'b2', 1, 'okra '), p('c', 'OTHER', 'b2', 1, 'Ginger'),
    ], greenhouses);
    expect(map.greenhouses[0].beds[1].crops.map(c => [c.key, c.plants])).toEqual([['OTHER:okra', 2], ['OTHER:ginger', 1]]);
    expect(map.notPlaced).toBeNull();
  });
});

describe('bedSpots', () => {
  it('draws one spot per plant, every crop first, then caps and counts the rest', () => {
    const map = buildGreenhouseMap([p('a', 'TOMATO', 'b1', 10), p('b', 'BASIL', 'b1', 1), p('c', 'PEPPER', 'b1', 2)], greenhouses);
    const { spots, more } = bedSpots(map.greenhouses[0].beds[0], 6);
    const types = spots.map(s => (s.plant as { type: string }).type);
    expect(types).toEqual(['TOMATO', 'TOMATO', 'TOMATO', 'PEPPER', 'PEPPER', 'BASIL']);
    expect(more).toBe(7);
  });

  it('draws everything when it fits', () => {
    const map = buildGreenhouseMap([p('a', 'TOMATO', 'b1', 2)], greenhouses);
    expect(bedSpots(map.greenhouses[0].beds[0], 12)).toMatchObject({ more: 0 });
    expect(bedSpots(map.greenhouses[0].beds[0], 12).spots).toHaveLength(2);
  });
});
