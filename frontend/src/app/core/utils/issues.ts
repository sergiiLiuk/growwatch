import type { PlantIssue } from '../services/plant-issue.service';

type Translate = (key: string, params?: Record<string, unknown>) => string;

/** The problem's name: the catalog text, or what the grower typed for "something else". */
export function issueName(issue: Pick<PlantIssue, 'key' | 'customName'>, t: Translate): string {
  return issue.key === 'other' ? (issue.customName ?? t('problems.somethingElse')) : t(`problems.item.${issue.key}.name`);
}

/** Open problems on active plantings whose follow-up time has come, oldest first. */
export function followUpsDue(issues: readonly PlantIssue[], activePlantIds: ReadonlySet<string>, now: Date = new Date()): PlantIssue[] {
  return issues
    .filter(i => i.status === 'open' && i.followUpAt !== null && i.followUpAt.getTime() <= now.getTime() && activePlantIds.has(i.plantId))
    .sort((a, b) => a.followUpAt!.getTime() - b.followUpAt!.getTime());
}

/** "Powdery mildew (resolved), Aphids (open)" for a finished planting's summary; '' when none. */
export function problemsLine(issues: readonly PlantIssue[], t: Translate): string {
  return issues
    .map(i => `${issueName(i, t)} (${t(i.status === 'resolved' ? 'problems.resolvedShort' : 'problems.openShort')})`)
    .join(', ');
}
