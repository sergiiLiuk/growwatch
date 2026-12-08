/**
 * The only usage events the app records. Anything else sent by a client is ignored.
 * Pages are page types (never ids); features are taps on a few key controls.
 */
export const USAGE_EVENTS = [
    // Page views
    'page.home', 'page.plants', 'page.plant', 'page.addPlanting', 'page.beds', 'page.calendar', 'page.sow',
    'page.history', 'page.forecast', 'page.settings',
    // Sow & plant
    'sow.sowTap', 'sow.plantTap', 'sow.yearCrop', 'sow.frostChange', 'sow.setupChange',
    // Home
    'home.taskDone', 'home.jobDone', 'home.hideCaughtUp', 'home.sowTap', 'home.installTap', 'home.installDismiss',
    // Plants
    'plants.quickLog', 'plants.quickLogBed', 'plants.moveToBed', 'plants.bedsNudgeAdd', 'plants.bedsNudgeDismiss',
    // Plant problems
    'problem.openSheet', 'problem.reported', 'problem.resolved', 'home.problemStillThere', 'home.problemGone',
    // Guided setup
    'setup.started', 'setup.finished', 'setup.skipped',
    // Add planting
    'addPlanting.saved', 'addPlanting.newBed',
] as const;

export type UsageEvent = typeof USAGE_EVENTS[number];
export const isUsageEvent = (name: string): name is UsageEvent => (USAGE_EVENTS as readonly string[]).includes(name);
/** Most events accepted in one call (a client batches about 30 seconds). */
export const MAX_BATCH = 50;
