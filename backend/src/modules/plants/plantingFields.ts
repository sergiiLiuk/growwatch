import { PlantType, StartedFrom } from '../../plantTypes';

export const PLANTING_TEXT_MAX = 40;

/**
 * Trims free text, caps it at 40 characters and turns empty text into null.
 * `undefined` means the client did not send the field.
 */
export function cleanText(value: string | null | undefined): string | null | undefined {
    if (value === undefined) return undefined;
    if (value === null) return null;
    const trimmed = value.trim().slice(0, PLANTING_TEXT_MAX);
    return trimmed.length > 0 ? trimmed : null;
}

export interface PlantingArgs {
    cropName?: string | null;
    variety?: string | null;
    startedFrom?: StartedFrom | null;
}

export interface PlantingUpdate {
    set: Record<string, unknown>;
    unset: Record<string, ''>;
}

/**
 * Builds the `$set` / `$unset` for cropName, variety and startedFrom.
 * - A field that was not sent is left alone; `null` clears it.
 * - cropName is only kept for OTHER. On update, an OTHER planting without a
 *   cropName in the request keeps its stored one (`current`).
 * Throws `plant.cropNameRequired` when an OTHER planting would have no name.
 */
export function plantingUpdate(type: PlantType, args: PlantingArgs, current?: { cropName?: string | null }): PlantingUpdate {
    const set: Record<string, unknown> = {};
    const unset: Record<string, ''> = {};
    const put = (field: string, value: unknown) => {
        if (value === null) unset[field] = '';
        else set[field] = value;
    };

    if (type === 'OTHER') {
        const sent = cleanText(args.cropName);
        const cropName = sent !== undefined ? sent : current?.cropName ?? null;
        if (!cropName) throw new Error('plant.cropNameRequired');
        set.cropName = cropName;
    } else {
        unset.cropName = '';
    }

    const variety = cleanText(args.variety);
    if (variety !== undefined) put('variety', variety);
    if (args.startedFrom !== undefined) put('startedFrom', args.startedFrom);

    return { set, unset };
}
