import { describe, it, expect } from 'vitest';
import { briefingIsCurrent } from './briefing';

const at = (h: number, m = 0, d = 4) => new Date(2026, 11, d, h, m);

describe('briefingIsCurrent', () => {
  it('shows a morning brief until noon', () => {
    expect(briefingIsCurrent({ cycle: 'morning', generatedAt: at(7) }, at(11, 59))).toBe(true);
    expect(briefingIsCurrent({ cycle: 'morning', generatedAt: at(7) }, at(15, 31))).toBe(false);
  });
  it('shows an evening brief for the rest of the day', () => {
    expect(briefingIsCurrent({ cycle: 'evening', generatedAt: at(20) }, at(23, 30))).toBe(true);
  });
  it('hides a brief from an earlier day', () => {
    expect(briefingIsCurrent({ cycle: 'evening', generatedAt: at(20, 0, 3) }, at(8))).toBe(false);
  });
});
