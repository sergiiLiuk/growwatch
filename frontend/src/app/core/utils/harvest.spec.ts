import { describe, expect, it } from 'vitest';
import { amountKey, lastHarvestUnit, parseAmount, totalsFromActions, validAmount } from './harvest';

describe('harvest amounts', () => {
  it('sums harvest entries per unit, count first', () => {
    expect(totalsFromActions([
      { type: 'harvest', amount: 0.4, unit: 'kg' },
      { type: 'harvest', amount: 12, unit: 'count' },
      { type: 'harvest', amount: 0.25, unit: 'kg' },
      { type: 'harvest', amount: null, unit: null },
      { type: 'water', amount: 5, unit: 'count' },
    ])).toEqual([{ unit: 'count', total: 12 }, { unit: 'kg', total: 0.65 }]);
  });
  it('remembers the last unit used', () => {
    expect(lastHarvestUnit([{ type: 'harvest', amount: null, unit: null }, { type: 'harvest', amount: 1, unit: 'kg' }])).toBe('kg');
    expect(lastHarvestUnit([])).toBe('count');
  });
  it('parses and validates the amount field', () => {
    expect(parseAmount('')).toBeNull();
    expect(parseAmount('1,5')).toBe(1.5);
    expect(Number.isNaN(parseAmount('abc'))).toBe(true);
    expect(validAmount(1.5, 'count')).toBe(false);
    expect(validAmount(1.5, 'kg')).toBe(true);
    expect(validAmount(0, 'kg')).toBe(false);
    expect(validAmount(null, 'count')).toBe(true);
  });
  it('formats with the language decimal mark', () => {
    expect(amountKey(1.25, 'kg', 'da')).toEqual({ key: 'harvestAmount.kg', params: { n: '1,25' } });
    expect(amountKey(12, 'count', 'en')).toEqual({ key: 'harvestAmount.count', params: { n: '12' } });
  });
});
