export const PLANT_TYPES = [
    'TOMATO', 'PEPPER', 'CUCUMBER', 'ZUCCHINI', 'EGGPLANT',
    'LETTUCE', 'SPINACH', 'KALE', 'ARUGULA', 'RADISH',
    'BASIL', 'MINT', 'PARSLEY', 'CILANTRO', 'CHIVE', 'OREGANO', 'THYME', 'ROSEMARY',
    'STRAWBERRY', 'GRAPES', 'MELON', 'WATERMELON',
    // Nordic greenhouse crops (added 2026-12)
    'CHILI', 'SQUASH', 'PHYSALIS', 'BEAN', 'PEA',
    'CHARD', 'PAK_CHOI', 'SPRING_ONION', 'CELERY',
    'DILL', 'LEMON_BALM', 'FIG', 'PEACH',
    // Common Nordic garden crops (added 2026-12)
    'POTATO', 'CARROT', 'BEETROOT', 'ONION', 'GARLIC', 'LEEK', 'CABBAGE', 'BROCCOLI', 'CAULIFLOWER', 'KOHLRABI', 'BUSH_BEAN', 'BROAD_BEAN', 'SWEET_CORN', 'RHUBARB', 'RASPBERRY', 'CURRANT', 'GOOSEBERRY', 'BLUEBERRY',
    // A crop not in the list; its name is stored in `cropName`.
    'OTHER',
] as const;

export type PlantType = typeof PLANT_TYPES[number];

export const STARTED_FROM = ['seed', 'seedling'] as const;
export type StartedFrom = typeof STARTED_FROM[number];

/** Code prefixes that differ from the first three letters, so no two crops share one (CHIVE/CHILI, PEA/PEACH). */
const CODE_PREFIX_OVERRIDES: Partial<Record<PlantType, string>> = { CHILI: 'CHL', PEACH: 'PCH', BROAD_BEAN: 'BRB' };

/** Three-letter prefix of a planting code, e.g. TOMATO → TOM. */
export function plantCodePrefix(type: PlantType): string {
    return CODE_PREFIX_OVERRIDES[type] ?? type.slice(0, 3).toUpperCase();
}
