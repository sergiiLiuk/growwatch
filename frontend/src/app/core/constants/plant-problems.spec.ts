import { describe, expect, it } from 'vitest';
import en from '../../../../public/i18n/en.json';
import da from '../../../../public/i18n/da.json';
import { PROBLEMS, SYMPTOMS, rankProblems, searchProblems } from './plant-problems';

describe('rankProblems', () => {
  it('gives nothing until something is ticked', () => {
    expect(rankProblems([])).toEqual([]);
  });

  it('puts the problem that explains all ticks first', () => {
    expect(rankProblems(['white_powder'])[0].key).toBe('powdery_mildew');
    expect(rankProblems(['webbing', 'mottled_leaves'])[0].key).toBe('spider_mites');
    expect(rankProblems(['no_fruit']).map(p => p.key)).toEqual(['blossom_drop']);
  });

  it('ranks a problem with more matching symptoms above one with fewer', () => {
    const keys = rankProblems(['tiny_insects', 'sticky_leaves', 'curled_leaves']).map(p => p.key);
    expect(keys[0]).toBe('aphids');
    expect(keys.indexOf('aphids')).toBeLessThan(keys.indexOf('whitefly'));
  });

  it('leaves out problems with no ticked symptom', () => {
    expect(rankProblems(['holes_in_leaves']).map(p => p.key)).toEqual(['caterpillars', 'slugs_snails']);
  });
});

describe('searchProblems', () => {
  const names: Record<string, string> = { aphids: 'Aphids', whitefly: 'Whitefly', powdery_mildew: 'Powdery mildew' };
  it('finds by part of the name, any case', () => {
    expect(searchProblems(' MILD', k => names[k] ?? k).map(p => p.key)).toEqual(['powdery_mildew']);
    expect(searchProblems('', k => k)).toEqual([]);
  });
});

describe('catalog and texts agree', () => {
  const texts: Record<string, any> = { en: (en as any).problems, da: (da as any).problems };
  for (const lang of ['en', 'da']) {
    it(`${lang} has a name, description and every step for each problem, and a name for each symptom`, () => {
      const t = texts[lang];
      for (const p of PROBLEMS) {
        const item = t.item[p.key];
        expect(item?.name, p.key).toBeTruthy();
        expect(item?.looks, p.key).toBeTruthy();
        for (let n = 1; n <= p.steps; n++) expect(item[`do${n}`], `${p.key} do${n}`).toBeTruthy();
        expect(item[`do${p.steps + 1}`], `${p.key} has more steps than listed`).toBeUndefined();
      }
      for (const s of SYMPTOMS) expect(t.symptom[s], s).toBeTruthy();
      expect(Object.keys(t.item).sort()).toEqual(PROBLEMS.map(p => p.key).sort());
    });
  }
});
