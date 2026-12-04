export const PLANT_TYPES = [
    'TOMATO', 'PEPPER', 'CUCUMBER', 'ZUCCHINI', 'EGGPLANT',
    'LETTUCE', 'SPINACH', 'KALE', 'ARUGULA', 'RADISH',
    'BASIL', 'MINT', 'PARSLEY', 'CILANTRO', 'CHIVE', 'OREGANO', 'THYME', 'ROSEMARY',
    'STRAWBERRY', 'GRAPES', 'MELON', 'WATERMELON',
    // Nordic greenhouse crops (added 2026-12)
    'CHILI', 'SQUASH', 'PHYSALIS', 'BEAN', 'PEA',
    'CHARD', 'PAK_CHOI', 'SPRING_ONION', 'CELERY',
    'DILL', 'LEMON_BALM', 'FIG', 'PEACH',
    // A crop not in the list; its name is stored in `cropName`.
    'OTHER',
] as const;

export type PlantType = typeof PLANT_TYPES[number];

export const STARTED_FROM = ['seed', 'seedling'] as const;
export type StartedFrom = typeof STARTED_FROM[number];
