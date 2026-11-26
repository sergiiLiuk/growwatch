// Some legacy plant rows store dates as strings or { $date } objects. Coerce
// whatever Mongoose returns into a string for the GraphQL boundary; the
// frontend parses with dayjs and applies any fallback.
export function dateAsString(value: any): string {
    if (value instanceof Date) return value.toISOString();
    if (typeof value === 'string') return value;
    if (value && typeof value === 'object' && '$date' in value) return String((value as any).$date);
    return String(value ?? '');
}

export function toIso(value: any): string {
    return value instanceof Date ? value.toISOString() : String(value ?? new Date().toISOString());
}
