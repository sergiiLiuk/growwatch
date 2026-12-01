/** Collections whose document counts prove a backup restored. */
export const VERIFIED_COLLECTIONS = ['users', 'plants', 'plantactions', 'plantreminders'] as const;

export type Counts = Record<string, number | null>; // null = collection missing

export interface CountCheck {
    collection: string;
    live: number | null;
    restored: number | null;
    ok: boolean;
    reason?: string;
}

/**
 * Compare live and restored counts. Live may be higher (writes between the dump and the count);
 * restored may never be higher, never be empty when live has data, and no collection may be missing.
 */
export function compareCounts(live: Counts, restored: Counts): CountCheck[] {
    return VERIFIED_COLLECTIONS.map(collection => {
        const l = live[collection] ?? null;
        const r = restored[collection] ?? null;
        const base = { collection, live: l, restored: r };
        if (l === null) return { ...base, ok: false, reason: 'missing in live database' };
        if (r === null) return { ...base, ok: false, reason: 'missing in restored copy' };
        if (l === 0 && r > 0) return { ...base, ok: false, reason: 'restored copy has more documents than live' };
        if (l > 0 && r === 0) return { ...base, ok: false, reason: 'restored copy is empty' };
        if (r > l) return { ...base, ok: false, reason: 'restored copy has more documents than live' };
        return { ...base, ok: true };
    });
}

/** One log line per check. Success lines carry no numbers (CI logs of a public repo are readable by anyone). */
export function formatCheck(c: CountCheck): string {
    if (c.ok) return `OK ${c.collection}`;
    return `FAIL ${c.collection}: ${c.reason} (live ${c.live ?? 'n/a'}, restored ${c.restored ?? 'n/a'})`;
}
