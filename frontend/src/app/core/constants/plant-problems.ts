/**
 * Plant problems (diseases and pests): the catalog of common ones to pick by name.
 * Texts (name and the "what to do" steps) are in the translation files under
 * `problems.item.<key>`; advice is non-chemical only. Content review:
 * docs/superpowers/specs/2026-12-06-plant-problems-content.md
 */
export interface PlantProblem {
  key: string;
  emoji: string;
  /** Number of "what to do" steps in the translation file (do1…doN). */
  steps: number;
}

/** In order of how common they are in a home greenhouse; shown in this order. */
export const PROBLEMS: readonly PlantProblem[] = [
  { key: 'aphids', emoji: '🐛', steps: 3 },
  { key: 'whitefly', emoji: '🦟', steps: 3 },
  { key: 'powdery_mildew', emoji: '🤍', steps: 3 },
  { key: 'spider_mites', emoji: '🕷️', steps: 3 },
  { key: 'overwatering', emoji: '💧', steps: 3 },
  { key: 'drought_heat', emoji: '☀️', steps: 3 },
  { key: 'lack_of_nutrients', emoji: '🌱', steps: 3 },
  { key: 'blossom_end_rot', emoji: '🍅', steps: 3 },
  { key: 'late_blight', emoji: '🍂', steps: 3 },
  { key: 'early_blight', emoji: '🎯', steps: 3 },
  { key: 'grey_mould', emoji: '🌫️', steps: 3 },
  { key: 'leaf_mould', emoji: '🍃', steps: 3 },
  { key: 'fungus_gnats', emoji: '🪰', steps: 3 },
  { key: 'slugs_snails', emoji: '🐌', steps: 3 },
  { key: 'caterpillars', emoji: '🪱', steps: 3 },
  { key: 'damping_off', emoji: '🌿', steps: 3 },
  { key: 'blossom_drop', emoji: '🌼', steps: 3 },
  { key: 'virus', emoji: '🧬', steps: 3 },
];

export const PROBLEM_BY_KEY = new Map(PROBLEMS.map(p => [p.key, p]));

/** Problems whose translated name contains the text (case-insensitive); all of them, in catalog order, when the text is empty. */
export function searchProblems(query: string, nameOf: (key: string) => string): PlantProblem[] {
  const q = query.trim().toLocaleLowerCase();
  if (!q) return [...PROBLEMS];
  return PROBLEMS.filter(p => nameOf(p.key).toLocaleLowerCase().includes(q));
}

/** Days until Home asks about an open problem; keep in step with backend FOLLOW_UP_DAYS. */
export const FOLLOW_UP_DAYS = 3;
