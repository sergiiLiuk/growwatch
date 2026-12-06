import { describe, expect, it } from 'vitest';
import type { PlantIssue } from '../services/plant-issue.service';
import { followUpsDue, issueName, problemsLine } from './issues';

const issue = (id: string, plantId: string, over: Partial<PlantIssue> = {}): PlantIssue => ({
  id, plantId, key: 'aphids', customName: null, symptoms: [], status: 'open',
  startedAt: new Date('2026-12-01'), resolvedAt: null, followUpAt: new Date('2026-12-04'), notes: [], ...over,
});
const t = (k: string) => ({ 'problems.item.aphids.name': 'Aphids', 'problems.somethingElse': 'Something else', 'problems.resolvedShort': 'resolved', 'problems.openShort': 'open' } as Record<string, string>)[k] ?? k;

describe('followUpsDue', () => {
  const now = new Date('2026-12-05T10:00:00');
  it('keeps open problems on active plantings whose time has come, oldest first', () => {
    const list = [
      issue('late', 'a', { followUpAt: new Date('2026-12-04') }),
      issue('early', 'a', { followUpAt: new Date('2026-12-02') }),
      issue('soon', 'a', { followUpAt: new Date('2026-12-08') }),
      issue('done', 'a', { status: 'resolved', followUpAt: null }),
      issue('archived', 'gone'),
    ];
    expect(followUpsDue(list, new Set(['a']), now).map(i => i.id)).toEqual(['early', 'late']);
  });
});

describe('names and summary line', () => {
  it('uses the typed name for "other"', () => {
    expect(issueName(issue('1', 'a'), t)).toBe('Aphids');
    expect(issueName(issue('2', 'a', { key: 'other', customName: 'Brown edges' }), t)).toBe('Brown edges');
  });
  it('lists problems with their status', () => {
    expect(problemsLine([issue('1', 'a', { status: 'resolved' }), issue('2', 'a', { key: 'other', customName: 'Brown edges' })], t))
      .toBe('Aphids (resolved), Brown edges (open)');
    expect(problemsLine([], t)).toBe('');
  });
});
