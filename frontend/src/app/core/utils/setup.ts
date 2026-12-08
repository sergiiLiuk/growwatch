import type { GrowingSetup } from './sowing';
import type { PlantType } from '../services/plant.service';

/** Answers collected by the guided setup (/setup) before anything is saved. */
export interface SetupAnswers {
  growingSetup: GrowingSetup;
  placeName: string;
  bedCount: number;
  crops: PlantType[];
  /** Crop → index of its bed (0-based). Crops not listed go to the first bed. */
  bedOf: Partial<Record<PlantType, number>>;
}

export const MAX_SETUP_BEDS = 6;
export const DEFAULT_SETUP_BEDS = 2;

export type SetupStep = 'welcome' | 'where' | 'beds' | 'crops' | 'place' | 'reminders' | 'done';

/**
 * The steps a user walks through, in order. The welcome screen shows only straight after
 * sign-up; "Which bed?" only when there is more than one bed and at least one crop, and the
 * reminders step only when there is a crop to remind about.
 */
export function setupSteps(o: { welcome: boolean; bedCount: number; cropCount: number }): SetupStep[] {
  const steps: SetupStep[] = [];
  if (o.welcome) steps.push('welcome');
  steps.push('where', 'beds', 'crops');
  if (o.bedCount > 1 && o.cropCount > 0) steps.push('place');
  if (o.cropCount > 0) steps.push('reminders');
  steps.push('done');
  return steps;
}

/** Bed index for each crop, clamped to the beds that exist (a lowered bed count moves crops to bed 1). */
export function bedIndexFor(answers: Pick<SetupAnswers, 'bedCount' | 'bedOf'>, crop: PlantType): number {
  const i = answers.bedOf[crop] ?? 0;
  return i >= 0 && i < answers.bedCount ? i : 0;
}

/** Steps counted in "Step n of m": the welcome and done screens are not steps. */
export function countedSteps(steps: SetupStep[]): SetupStep[] {
  return steps.filter(s => s !== 'welcome' && s !== 'done');
}
