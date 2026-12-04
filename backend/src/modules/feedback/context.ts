/** The technical details a feedback report may carry. Anything else is dropped. */
export const CONTEXT_KEYS = ['appVersion', 'page', 'userAgent', 'viewport', 'language', 'failedAction'] as const;
export type ContextKey = typeof CONTEXT_KEYS[number];
export type FeedbackContext = Partial<Record<ContextKey, string>>;

const MAX_VALUE = 200;

/** Whitelisted, trimmed, capped copy of `raw`; null when nothing is left. */
export function cleanContext(raw: unknown): FeedbackContext | null {
    if (!raw || typeof raw !== 'object') return null;
    const out: FeedbackContext = {};
    for (const key of CONTEXT_KEYS) {
        const value = (raw as Record<string, unknown>)[key];
        if (typeof value === 'string' && value.trim()) out[key] = value.trim().slice(0, MAX_VALUE);
    }
    return Object.keys(out).length > 0 ? out : null;
}
