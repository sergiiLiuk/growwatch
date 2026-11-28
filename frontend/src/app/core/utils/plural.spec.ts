import { describe, expect, it } from 'vitest';
import { pluralKey } from './plural';

describe('pluralKey', () => {
  it('uses the One key for exactly one', () => {
    expect(pluralKey('history.plantCount', 1)).toBe('history.plantCountOne');
    expect(pluralKey('history.plantCount', 0)).toBe('history.plantCount');
    expect(pluralKey('history.plantCount', 2)).toBe('history.plantCount');
  });
});
