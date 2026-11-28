import { describe, expect, it } from 'vitest';
import dayjs from 'dayjs';
import { applyLanguage } from './language.service';

describe('applyLanguage', () => {
  it('sets the dayjs locale and the page language', () => {
    applyLanguage('da');
    expect(dayjs('2026-12-01').format('MMMM dddd')).toBe('december tirsdag');
    expect(document.documentElement.lang).toBe('da');
    applyLanguage('en');
    expect(dayjs('2026-12-01').format('MMMM dddd')).toBe('December Tuesday');
    expect(document.documentElement.lang).toBe('en');
  });
});
