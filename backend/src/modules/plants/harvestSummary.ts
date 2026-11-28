import { HarvestRecommendation } from '../../models';

/** What the client may send. Every field is optional. */
export interface HarvestSummaryInput {
    taste?: number | null;
    fertility?: number | null;
    recommendation?: string | null;
    notes?: string | null;
}

export interface CleanHarvestSummary {
    taste?: number;
    fertility?: number;
    recommendation?: HarvestRecommendation;
    notes?: string;
}

const RECOMMENDATIONS: readonly string[] = ['yes', 'maybe', 'no'];

function rating(value: number | null | undefined, error: string): number | undefined {
    if (value === null || value === undefined) return undefined;
    if (!Number.isInteger(value) || value < 1 || value > 5) throw new Error(error);
    return value;
}

/**
 * Validates the fields that were provided (taste and fertility 1-5,
 * recommendation yes/maybe/no) and trims the notes. Returns null when no
 * field is left: "a summary with no fields is stored as none".
 */
export function cleanHarvestSummary(input: HarvestSummaryInput | null | undefined): CleanHarvestSummary | null {
    if (!input) return null;
    const out: CleanHarvestSummary = {};
    const taste = rating(input.taste, 'Invalid taste rating');
    if (taste !== undefined) out.taste = taste;
    const fertility = rating(input.fertility, 'Invalid fertility rating');
    if (fertility !== undefined) out.fertility = fertility;
    if (input.recommendation !== null && input.recommendation !== undefined) {
        if (!RECOMMENDATIONS.includes(input.recommendation)) throw new Error('Invalid recommendation');
        out.recommendation = input.recommendation as HarvestRecommendation;
    }
    const notes = input.notes?.trim();
    if (notes) out.notes = notes;
    return Object.keys(out).length > 0 ? out : null;
}

/** True when a stored summary has at least one field. */
export function hasHarvestSummary(s: Partial<CleanHarvestSummary> | null | undefined): boolean {
    return !!s && (s.taste != null || s.fertility != null || !!s.recommendation || !!s.notes);
}
