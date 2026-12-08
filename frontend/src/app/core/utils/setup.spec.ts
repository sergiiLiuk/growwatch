import { describe, expect, it } from 'vitest';
import { bedIndexFor, countedSteps, setupSteps } from './setup';

describe('setupSteps', () => {
  it('starts with the welcome screen only after sign-up', () => {
    expect(setupSteps({ welcome: true, bedCount: 1, cropCount: 2 })[0]).toBe('welcome');
    expect(setupSteps({ welcome: false, bedCount: 1, cropCount: 2 })[0]).toBe('where');
  });

  it('asks "Which bed?" only with several beds and at least one crop', () => {
    expect(setupSteps({ welcome: false, bedCount: 2, cropCount: 3 })).toContain('place');
    expect(setupSteps({ welcome: false, bedCount: 1, cropCount: 3 })).not.toContain('place');
    expect(setupSteps({ welcome: false, bedCount: 3, cropCount: 0 })).not.toContain('place');
  });

  it('skips reminders when no crop was chosen', () => {
    expect(setupSteps({ welcome: false, bedCount: 2, cropCount: 0 })).toEqual(['where', 'beds', 'crops', 'done']);
  });

  it('does not count the welcome and done screens as steps', () => {
    expect(countedSteps(setupSteps({ welcome: true, bedCount: 2, cropCount: 1 }))).toEqual(['where', 'beds', 'crops', 'place', 'reminders']);
  });
});

describe('bedIndexFor', () => {
  it('uses the chosen bed, or the first bed when none was chosen or the bed no longer exists', () => {
    expect(bedIndexFor({ bedCount: 3, bedOf: { TOMATO: 2 } }, 'TOMATO')).toBe(2);
    expect(bedIndexFor({ bedCount: 3, bedOf: {} }, 'TOMATO')).toBe(0);
    expect(bedIndexFor({ bedCount: 2, bedOf: { TOMATO: 2 } }, 'TOMATO')).toBe(0);
  });
});
