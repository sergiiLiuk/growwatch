/**
 * Plant problems (diseases and pests): the catalog and how candidates are ranked.
 * Texts (names, what it looks like, what to do) are in the translation files under
 * `problems.item.<key>`; advice is non-chemical only. Content review:
 * docs/superpowers/specs/2026-12-06-plant-problems-content.md
 */
export const SYMPTOMS = [
  'yellow_leaves', 'white_powder', 'sticky_leaves', 'holes_in_leaves', 'dark_spots', 'wilting', 'curled_leaves',
  'webbing', 'tiny_insects', 'grey_mould', 'fruit_rot', 'seedlings_collapse', 'no_fruit', 'mottled_leaves',
] as const;
export type Symptom = typeof SYMPTOMS[number];

export interface PlantProblem {
  key: string;
  emoji: string;
  /** What the grower may see; a problem is shown when any ticked symptom is here. */
  symptoms: readonly Symptom[];
  /** Number of "what to do" steps in the translation file (do1…doN). */
  steps: number;
}

/** In order of how common they are in a home greenhouse; ties in ranking follow this order. */
export const PROBLEMS: readonly PlantProblem[] = [
  { key: 'aphids', emoji: '🐛', symptoms: ['sticky_leaves', 'curled_leaves', 'tiny_insects', 'yellow_leaves'], steps: 3 },
  { key: 'whitefly', emoji: '🦟', symptoms: ['tiny_insects', 'sticky_leaves', 'yellow_leaves'], steps: 3 },
  { key: 'powdery_mildew', emoji: '🤍', symptoms: ['white_powder', 'curled_leaves', 'yellow_leaves'], steps: 3 },
  { key: 'spider_mites', emoji: '🕷️', symptoms: ['webbing', 'mottled_leaves', 'yellow_leaves', 'tiny_insects'], steps: 3 },
  { key: 'overwatering', emoji: '💧', symptoms: ['yellow_leaves', 'wilting'], steps: 3 },
  { key: 'drought_heat', emoji: '☀️', symptoms: ['wilting', 'curled_leaves'], steps: 3 },
  { key: 'lack_of_nutrients', emoji: '🌱', symptoms: ['yellow_leaves', 'mottled_leaves'], steps: 3 },
  { key: 'blossom_end_rot', emoji: '🍅', symptoms: ['fruit_rot', 'dark_spots'], steps: 3 },
  { key: 'late_blight', emoji: '🍂', symptoms: ['dark_spots', 'fruit_rot', 'wilting'], steps: 3 },
  { key: 'early_blight', emoji: '🎯', symptoms: ['dark_spots', 'yellow_leaves'], steps: 3 },
  { key: 'grey_mould', emoji: '🌫️', symptoms: ['grey_mould', 'fruit_rot', 'dark_spots', 'wilting'], steps: 3 },
  { key: 'leaf_mould', emoji: '🍃', symptoms: ['yellow_leaves', 'grey_mould', 'dark_spots'], steps: 3 },
  { key: 'fungus_gnats', emoji: '🪰', symptoms: ['tiny_insects', 'wilting', 'seedlings_collapse'], steps: 3 },
  { key: 'slugs_snails', emoji: '🐌', symptoms: ['holes_in_leaves', 'seedlings_collapse'], steps: 3 },
  { key: 'caterpillars', emoji: '🪱', symptoms: ['holes_in_leaves'], steps: 3 },
  { key: 'damping_off', emoji: '🌿', symptoms: ['seedlings_collapse', 'wilting'], steps: 3 },
  { key: 'blossom_drop', emoji: '🌼', symptoms: ['no_fruit'], steps: 3 },
  { key: 'virus', emoji: '🧬', symptoms: ['mottled_leaves', 'curled_leaves', 'yellow_leaves'], steps: 3 },
];

export const PROBLEM_BY_KEY = new Map(PROBLEMS.map(p => [p.key, p]));

/**
 * Problems for the ticked symptoms, best match first. A problem scores one point for each ticked
 * symptom it has, minus a little for each of its own symptoms that were not ticked (so a problem
 * fully explained by the ticks beats a broader one). Nothing ticked: none. Ties keep catalog order.
 */
export function rankProblems(ticked: readonly Symptom[]): PlantProblem[] {
  if (ticked.length === 0) return [];
  const chosen = new Set<Symptom>(ticked);
  return PROBLEMS
    .map((p, order) => {
      const hits = p.symptoms.filter(s => chosen.has(s)).length;
      return { p, order, hits, score: hits - 0.1 * (p.symptoms.length - hits) };
    })
    .filter(r => r.hits > 0)
    .sort((a, b) => b.score - a.score || a.order - b.order)
    .map(r => r.p);
}

/** Problems whose translated name contains the text (case-insensitive), in catalog order. */
export function searchProblems(query: string, nameOf: (key: string) => string): PlantProblem[] {
  const q = query.trim().toLocaleLowerCase();
  if (!q) return [];
  return PROBLEMS.filter(p => nameOf(p.key).toLocaleLowerCase().includes(q));
}

/** Days until Home asks about an open problem; keep in step with backend FOLLOW_UP_DAYS. */
export const FOLLOW_UP_DAYS = 3;
