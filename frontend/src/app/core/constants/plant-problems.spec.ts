import { describe, expect, it } from 'vitest';
import en from '../../../../public/i18n/en.json';
import da from '../../../../public/i18n/da.json';
import { PROBLEMS, searchProblems } from './plant-problems';

describe('searchProblems', () => {
  const names: Record<string, string> = { aphids: 'Aphids', whitefly: 'Whitefly', powdery_mildew: 'Powdery mildew' };
  it('finds by part of the name, any case', () => {
    expect(searchProblems(' MILD', k => names[k] ?? k).map(p => p.key)).toEqual(['powdery_mildew']);
    expect(searchProblems('', k => k)).toHaveLength(PROBLEMS.length);
    expect(searchProblems('zzz', k => names[k] ?? k)).toEqual([]);
  });
});

describe('catalog and texts agree', () => {
  const texts: Record<string, any> = { en: (en as any).problems, da: (da as any).problems };
  for (const lang of ['en', 'da']) {
    it(`${lang} has a name and every step for each problem`, () => {
      const t = texts[lang];
      for (const p of PROBLEMS) {
        const item = t.item[p.key];
        expect(item?.name, p.key).toBeTruthy();
        for (let n = 1; n <= p.steps; n++) expect(item[`do${n}`], `${p.key} do${n}`).toBeTruthy();
        expect(item[`do${p.steps + 1}`], `${p.key} has more steps than listed`).toBeUndefined();
      }
      expect(Object.keys(t.item).sort()).toEqual(PROBLEMS.map(p => p.key).sort());
    });
  }
});
