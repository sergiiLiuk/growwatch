# UX Pass 2: Crop-First "Add a Planting" and the Activation Path — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the add-plant sheet with a two-step crop-first page at `/plants/new` that also sets the first watering reminder, send new accounts straight to it, and make Home show the next useful step.

**Architecture:** The backend gains an `OTHER` crop with a free-text `cropName`, plus optional `variety` and `startedFrom`, and returns `createdAt`. On the frontend, the rules (display name, crop order, reminder intervals, Home state, date labels) live in one pure, unit-tested file, `core/utils/planting.ts`. A route page holds the two steps and the save sequence; two child components draw the steps. Plants, the edit sheet, Home and the sign-up flow are then rewired, and the onboarding slides are deleted.

**Tech Stack:** Angular 21 standalone components with signals, Tailwind CSS v4, Transloco, Apollo Client, dayjs; Node, Apollo Server, Mongoose; Vitest on both sides.

**Source:** [Pass 2 design](../specs/2026-11-26-ux-pass-2-add-planting-design.md). Closes audit findings 5, 11, 12, 13, 16, 17, 18.

## Rules for this plan

- **No git commits.** The repository owner commits manually. Each task ends with a checkpoint (tests and build), not a commit.
- **i18n:** every new key goes into both `frontend/public/i18n/en.json` and `frontend/public/i18n/da.json`. All new keys are added in Task 2 so later tasks can use them. The unused-key check is run at the end (Task 9), because keys added in Task 2 are only used by later tasks.
- **Dates:** use `dayjs` for date arithmetic. `Intl.DateTimeFormat` is used only to turn a date into localised text.
- **Frontend tests must be run from PowerShell**, not Git Bash (path casing breaks Vitest there): `cd frontend; npx ng test --watch=false`.
- **Backend tests:** `cd backend && npm test`.
- Line numbers refer to the working tree on branch `refactor/plant-journal` as of 2026-11-27. If a line has moved, search for the quoted code.

## Decisions made while planning

- **Lists show the stored `name`.** New plantings store the generated display name, so no list needs to compute it.
- **Step 2 has its own URL (`/plants/new?step=2`).** The Android back button then returns to step 1 instead of leaving the flow. The chosen crop stays in component state. If `step=2` is opened with no crop (for example after a refresh), the URL is reset to step 1.
- **The notification permission request starts first in the tap handler, before the saves.** Browsers may ignore a permission request made after awaiting network calls. The request then runs at the same time as the saves.
- **The edit sheet keeps a name field.** It is refilled when the crop or variety changes, and can still be overridden. This keeps renaming possible for plantings created before pass 2.
- **The backend treats an omitted `cropName`, `variety` or `startedFrom` on `updatePlant` as "keep the stored value", and `null` as "clear".** The care-plan modal sends only care changes, so its saves don't wipe these fields. The frontend `update()` still always sends the full state.
- **Text longer than 40 characters is cut to 40 by the backend.** The inputs have `maxlength="40"`, so users never hit this.

## File structure

| File | Change | Responsibility |
|---|---|---|
| `backend/src/plantTypes.ts` | modify | `OTHER`, `STARTED_FROM` |
| `backend/src/models.ts` | modify | `cropName`, `variety`, `startedFrom` on the plant schema |
| `backend/src/modules/plants/plantingFields.ts` | create | Pure: cleans the new fields and builds `$set`/`$unset`; throws `plant.cropNameRequired` |
| `backend/src/modules/plants/typeDefs.ts` | modify | Enum, fields, mutation arguments |
| `backend/src/modules/plants/resolvers.ts` | modify | `addPlant` and `updatePlant` use `plantingFields`; `mapPlant` returns the new fields |
| `backend/test/plants.test.ts` | modify | New tests |
| `frontend/src/app/core/services/plant.service.ts` | modify | Types, `PlantInput`, `plantInputFrom`, `add`/`update`, `pluralLabel`, `cropLabel` |
| `frontend/src/app/core/constants/plant-styles.ts` | modify | `OTHER` style |
| `frontend/src/app/core/utils/season.ts` | modify | `OTHER` season length |
| `frontend/src/app/core/utils/planting.ts` | create | Pure rules: `displayName`, `sortCropsForPicker`, `reminderIntervalFor`, `defaultPlantingForm`, `homeNextStep`, `formatPlantedDate`, `formatReminderDay` |
| `frontend/src/app/core/utils/planting.spec.ts` | create | Unit tests |
| `frontend/src/app/features/plants/add-planting/add-planting.page.ts` | create | Route component: step state, form state, save sequence |
| `frontend/src/app/features/plants/add-planting/crop-picker.component.ts` | create | Step 1 |
| `frontend/src/app/features/plants/add-planting/planting-details.component.ts` | create | Step 2 |
| `frontend/src/app/app.routes.ts` | modify | `/plants/new` before `/plants/:id` |
| `frontend/src/app/features/plants/plants.component.ts` | modify | Remove add sheet; links to `/plants/new`; new card details |
| `frontend/src/app/features/plants/plant-edit-modal.component.ts` | rewrite | Crop, crop name, variety, name |
| `frontend/src/app/features/plants/plant-care-modal.component.ts` | modify | New `update()` signature |
| `frontend/src/app/features/plants/plant-detail.component.ts` | modify | Crop label for `OTHER` |
| `frontend/src/app/features/home/home.component.ts` | modify | Next-step card, reminder load state, no onboarding |
| `frontend/src/app/features/onboarding/onboarding.component.ts` | delete | |
| `frontend/src/app/core/services/auth.service.ts` | modify | Remove onboarding reset; `loginWithGoogle` returns `isNewUser` |
| `frontend/src/app/core/constants/storage-keys.ts` | modify | Remove `ONBOARDED` |
| `frontend/src/app/features/auth/register.component.ts`, `login.component.ts` | modify | Welcome redirect |
| `frontend/src/app/core/utils/history.spec.ts` | modify | Plant fixture gains new fields |
| `frontend/public/i18n/en.json`, `da.json` | modify | New keys; removed keys |
| `frontend/scripts/find-unused-i18n.mjs` | modify | Dynamic prefixes |
| `CLAUDE.md` | modify | Remove `growwatch-onboarded` from the storage-key list |

---

### Task 1: Backend — plantings fields and the `OTHER` crop

**Files:**
- Modify: `backend/src/plantTypes.ts`
- Modify: `backend/src/models.ts:109-151`
- Create: `backend/src/modules/plants/plantingFields.ts`
- Modify: `backend/src/modules/plants/typeDefs.ts`
- Modify: `backend/src/modules/plants/resolvers.ts`
- Test: `backend/test/plants.test.ts`

- [ ] **Step 1: Write the failing tests**

Append to `backend/test/plants.test.ts` (keep the existing tests; add `Plant` to the existing models import, giving `import { Plant, PlantAction } from '../src/models';`):

```ts
const ADD_FULL = `mutation($type: PlantType!, $cropName: String, $variety: String, $startedFrom: StartedFrom) {
  addPlant(name: "n", type: $type, plantedDate: "2026-04-01T00:00:00.000Z", count: 3,
           cropName: $cropName, variety: $variety, startedFrom: $startedFrom) {
    id code type cropName variety startedFrom createdAt
  }
}`;
const UPDATE_FULL = `mutation($id: String!, $type: PlantType!, $cropName: String, $variety: String, $startedFrom: StartedFrom) {
  updatePlant(id: $id, name: "n2", type: $type, plantedDate: "2026-04-01", count: 3,
              cropName: $cropName, variety: $variety, startedFrom: $startedFrom) {
    id code type cropName variety startedFrom
  }
}`;
const UPDATE_BASIC = `mutation($id: String!, $type: PlantType!) {
  updatePlant(id: $id, name: "n3", type: $type, plantedDate: "2026-04-01", count: 1) {
    id type cropName variety startedFrom
  }
}`;
const LIST_FULL = `query { plants(includeArchived: true) { id name type cropName variety startedFrom createdAt } }`;

describe('plantings (pass 2 fields)', () => {
    it('stores variety and startedFrom and returns them from plants', async () => {
        const a = await createUser('a@test.dk');
        const res = await exec(ADD_FULL, { type: 'TOMATO', variety: 'Sungold', startedFrom: 'seedling' }, a);
        expect(res.errors).toBeUndefined();
        expect(res.data.addPlant).toMatchObject({ type: 'TOMATO', cropName: null, variety: 'Sungold', startedFrom: 'seedling' });
        expect(typeof res.data.addPlant.createdAt).toBe('string');
        const list = await exec(LIST_FULL, {}, a);
        expect(list.data.plants[0]).toMatchObject({ variety: 'Sungold', startedFrom: 'seedling' });
    });

    it('gives OTHER plantings an OTH code and keeps the crop name', async () => {
        const a = await createUser('a@test.dk');
        const first = await exec(ADD_FULL, { type: 'OTHER', cropName: 'Carrot' }, a);
        expect(first.errors).toBeUndefined();
        expect(first.data.addPlant).toMatchObject({ code: 'OTH-01', type: 'OTHER', cropName: 'Carrot' });
        const second = await exec(ADD_FULL, { type: 'OTHER', cropName: 'Leek' }, a);
        expect(second.data.addPlant.code).toBe('OTH-02');
    });

    it('rejects OTHER without a crop name', async () => {
        const a = await createUser('a@test.dk');
        expect(firstError(await exec(ADD_FULL, { type: 'OTHER' }, a))).toBe('plant.cropNameRequired');
        expect(firstError(await exec(ADD_FULL, { type: 'OTHER', cropName: '   ' }, a))).toBe('plant.cropNameRequired');
    });

    it('ignores cropName for listed crops', async () => {
        const a = await createUser('a@test.dk');
        const res = await exec(ADD_FULL, { type: 'BASIL', cropName: 'Something' }, a);
        expect(res.data.addPlant.cropName).toBeNull();
    });

    it('trims text, caps it at 40 characters and stores empty text as null', async () => {
        const a = await createUser('a@test.dk');
        const trimmed = await exec(ADD_FULL, { type: 'TOMATO', variety: '  Sungold  ' }, a);
        expect(trimmed.data.addPlant.variety).toBe('Sungold');
        const long = await exec(ADD_FULL, { type: 'OTHER', cropName: 'x'.repeat(50) }, a);
        expect(long.data.addPlant.cropName).toHaveLength(40);
        const empty = await exec(ADD_FULL, { type: 'TOMATO', variety: '' }, a);
        expect(empty.data.addPlant.variety).toBeNull();
    });

    it('updatePlant can change the crop and keeps the code', async () => {
        const a = await createUser('a@test.dk');
        const id = (await exec(ADD_FULL, { type: 'TOMATO' }, a)).data.addPlant.id;
        const res = await exec(UPDATE_FULL, { id, type: 'PEPPER' }, a);
        expect(res.errors).toBeUndefined();
        expect(res.data.updatePlant).toMatchObject({ type: 'PEPPER', code: 'TOM-01' });
    });

    it('updatePlant to OTHER needs a crop name, and keeps the stored one when none is sent', async () => {
        const a = await createUser('a@test.dk');
        const tomato = (await exec(ADD_FULL, { type: 'TOMATO' }, a)).data.addPlant.id;
        expect(firstError(await exec(UPDATE_FULL, { id: tomato, type: 'OTHER' }, a))).toBe('plant.cropNameRequired');

        const carrot = (await exec(ADD_FULL, { type: 'OTHER', cropName: 'Carrot' }, a)).data.addPlant.id;
        const kept = await exec(UPDATE_BASIC, { id: carrot, type: 'OTHER' }, a);
        expect(kept.errors).toBeUndefined();
        expect(kept.data.updatePlant.cropName).toBe('Carrot');
    });

    it('updatePlant away from OTHER clears the crop name', async () => {
        const a = await createUser('a@test.dk');
        const id = (await exec(ADD_FULL, { type: 'OTHER', cropName: 'Carrot' }, a)).data.addPlant.id;
        const res = await exec(UPDATE_FULL, { id, type: 'TOMATO', cropName: 'Carrot' }, a);
        expect(res.data.updatePlant).toMatchObject({ type: 'TOMATO', cropName: null });
    });

    it('updatePlant clears variety and startedFrom when sent as null, and keeps them when not sent', async () => {
        const a = await createUser('a@test.dk');
        const id = (await exec(ADD_FULL, { type: 'TOMATO', variety: 'Sungold', startedFrom: 'seed' }, a)).data.addPlant.id;
        const kept = await exec(UPDATE_BASIC, { id, type: 'TOMATO' }, a);
        expect(kept.data.updatePlant).toMatchObject({ variety: 'Sungold', startedFrom: 'seed' });
        const cleared = await exec(UPDATE_FULL, { id, type: 'TOMATO', variety: null, startedFrom: null }, a);
        expect(cleared.data.updatePlant).toMatchObject({ variety: null, startedFrom: null });
    });

    it('loads plantings created before pass 2', async () => {
        const a = await createUser('a@test.dk');
        await Plant.collection.insertOne({
            name: 'Old tomato', type: 'TOMATO', plantedDate: new Date('2026-03-01'), count: 1,
            monitored: true, archived: false, userId: a.userId,
        });
        const list = await exec(LIST_FULL, {}, a);
        expect(list.errors).toBeUndefined();
        expect(list.data.plants[0]).toMatchObject({
            name: 'Old tomato', cropName: null, variety: null, startedFrom: null, createdAt: null,
        });
    });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `cd backend && npx vitest run test/plants.test.ts`
Expected: FAIL. The new tests report GraphQL validation errors such as `Unknown argument "cropName"` or `Unknown type "StartedFrom"`; the existing five tests still pass.

- [ ] **Step 3: Add the type values**

Replace `backend/src/plantTypes.ts` with:

```ts
export const PLANT_TYPES = [
    'TOMATO', 'PEPPER', 'CUCUMBER', 'ZUCCHINI', 'EGGPLANT',
    'LETTUCE', 'SPINACH', 'KALE', 'ARUGULA', 'RADISH',
    'BASIL', 'MINT', 'PARSLEY', 'CILANTRO', 'CHIVE', 'OREGANO', 'THYME', 'ROSEMARY',
    'STRAWBERRY', 'GRAPES', 'MELON', 'WATERMELON',
    // A crop not in the list; its name is stored in `cropName`.
    'OTHER',
] as const;

export type PlantType = typeof PLANT_TYPES[number];

export const STARTED_FROM = ['seed', 'seedling'] as const;
export type StartedFrom = typeof STARTED_FROM[number];
```

- [ ] **Step 4: Extend the Mongoose schema**

In `backend/src/models.ts`:

Change the import on line 2 to `import { PLANT_TYPES, PlantType, STARTED_FROM, StartedFrom } from './plantTypes';`.

In `interface IPlant`, after `harvestSummary?: IHarvestSummary;`, add:

```ts
    /** Free-text crop name; only set when `type` is OTHER. */
    cropName?: string;
    variety?: string;
    startedFrom?: StartedFrom;
    createdAt?: Date;
```

In `plantSchema`, after the `harvestSummary: { ... },` block, add:

```ts
        cropName: { type: String, maxlength: 40 },
        variety: { type: String, maxlength: 40 },
        startedFrom: { type: String, enum: STARTED_FROM as unknown as string[] },
```

- [ ] **Step 5: Create the pure field helper**

Create `backend/src/modules/plants/plantingFields.ts`:

```ts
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
```

- [ ] **Step 6: Extend the GraphQL schema**

In `backend/src/modules/plants/typeDefs.ts`:

Add `OTHER` as the last value of `enum PlantType` (after `WATERMELON`).

After the `PlantType` enum, add:

```graphql
  enum StartedFrom {
    seed
    seedling
  }
```

In `type Plant`, after `harvestSummary: HarvestSummary`, add:

```graphql
    cropName: String
    variety: String
    startedFrom: StartedFrom
    createdAt: String
```

Replace the `addPlant` and `updatePlant` lines in `type Mutation` with:

```graphql
    addPlant(name: String!, type: PlantType!, plantedDate: String!, count: Int!, care: PlantCareInput,
             cropName: String, variety: String, startedFrom: StartedFrom): Plant!
    updatePlant(id: String!, name: String!, type: PlantType!, plantedDate: String!, count: Int!, care: PlantCareInput,
                cropName: String, variety: String, startedFrom: StartedFrom): Plant!
```

- [ ] **Step 7: Use the helper in the resolvers**

In `backend/src/modules/plants/resolvers.ts`:

Add the import `import { plantingUpdate, PlantingArgs } from './plantingFields';`.

In `mapPlant`, after the `code: doc.code ?? null,` line, add:

```ts
        cropName: doc.cropName ?? null,
        variety: doc.variety ?? null,
        startedFrom: doc.startedFrom ?? null,
        createdAt: doc.createdAt ? toIso(doc.createdAt) : null,
```

Replace the `addPlant` and `updatePlant` resolvers with:

```ts
        addPlant: async (_: any, args: { name: string; type: PlantType; plantedDate: string; count: number; care?: PlantCareInput } & PlantingArgs, ctx: Ctx) => {
            const user = requireUser(ctx);
            const { name, type, plantedDate, count, care } = args;
            const fields = plantingUpdate(type, args);
            const code = await generatePlantCode(user.userId, type);
            const doc = await Plant.create({
                name, type, plantedDate: new Date(plantedDate), count, monitored: true, code,
                userId: user.userId, care: care as any, ...fields.set,
            });
            return mapPlant(doc);
        },
        updatePlant: async (_: any, args: { id: string; name: string; type: PlantType; plantedDate: string; count: number; care?: PlantCareInput } & PlantingArgs, ctx: Ctx) => {
            const user = requireUser(ctx);
            const { id, name, type, plantedDate, count, care } = args;
            const current = await Plant.findOne({ _id: id, userId: user.userId }).select('cropName').lean();
            if (!current) throw new Error('Plant not found');
            const fields = plantingUpdate(type, args, current as { cropName?: string | null });
            const set: Record<string, unknown> = { name, type, plantedDate: new Date(plantedDate), count, ...fields.set };
            if (care !== undefined) set.care = care;
            const update: Record<string, unknown> = { $set: set };
            if (Object.keys(fields.unset).length > 0) update.$unset = fields.unset;
            // The code is never touched here, so changing the crop keeps it.
            const doc = await Plant.findOneAndUpdate({ _id: id, userId: user.userId }, update, { new: true });
            if (!doc) throw new Error('Plant not found');
            return mapPlant(doc);
        },
```

- [ ] **Step 8: Run the tests to verify they pass**

Run: `cd backend && npm test`
Expected: PASS. The full suite was 58 tests; with the 10 new ones it is 68, and none fail.

- [ ] **Step 9: Checkpoint**

Run: `cd backend && npm run build`
Expected: exits 0 with no TypeScript errors. No commit.

---

### Task 2: Frontend — data layer and all new translation keys

**Files:**
- Modify: `frontend/src/app/core/services/plant.service.ts`
- Modify: `frontend/src/app/core/constants/plant-styles.ts`
- Modify: `frontend/src/app/core/utils/season.ts`
- Modify: `frontend/src/app/features/plants/plant-care-modal.component.ts:67`
- Modify: `frontend/src/app/features/plants/plant-edit-modal.component.ts:117`
- Modify: `frontend/src/app/features/plants/plants.component.ts:488`
- Modify: `frontend/src/app/features/plants/plant-detail.component.ts:103,779`
- Modify: `frontend/src/app/core/utils/history.spec.ts:6-10`
- Modify: `frontend/public/i18n/en.json`, `frontend/public/i18n/da.json`
- Modify: `frontend/scripts/find-unused-i18n.mjs:18-22`

- [ ] **Step 1: Extend the types in `plant.service.ts`**

Change the `PlantType` union to end with `| 'STRAWBERRY' | 'GRAPES' | 'MELON' | 'WATERMELON' | 'OTHER';`.

After the union, add:

```ts
export type StartedFrom = 'seed' | 'seedling';
```

Above `export const PLANT_TYPE_OPTIONS`, add this comment line:

```ts
/** The crop list shown in pickers. OTHER is not listed here; pickers add it last. */
```

In `interface Plant`, after `harvestSummary: HarvestSummary | null;`, add:

```ts
  /** Only set for OTHER. */
  cropName: string | null;
  variety: string | null;
  startedFrom: StartedFrom | null;
  /** When the planting was added (null for very old records). */
  createdAt: Date | null;
```

Replace `PLANT_FIELDS` with:

```ts
const PLANT_FIELDS = `id name type plantedDate count monitored archived archivedAt code
  cropName variety startedFrom createdAt
  care { waterAmount waterFrequency waterFrequencyOther fertilizerFrequency fertilizerFrequencyOther fertilizerType }
  harvestSummary { taste fertility recommendation notes archivedAt }`;
```

Replace `ADD_PLANT` and `UPDATE_PLANT` with:

```ts
const ADD_PLANT = gql`
  mutation AddPlant($name: String!, $type: PlantType!, $plantedDate: String!, $count: Int!, $care: PlantCareInput,
                    $cropName: String, $variety: String, $startedFrom: StartedFrom) {
    addPlant(name: $name, type: $type, plantedDate: $plantedDate, count: $count, care: $care,
             cropName: $cropName, variety: $variety, startedFrom: $startedFrom) { ${PLANT_FIELDS} }
  }
`;

const UPDATE_PLANT = gql`
  mutation UpdatePlant($id: String!, $name: String!, $type: PlantType!, $plantedDate: String!, $count: Int!, $care: PlantCareInput,
                       $cropName: String, $variety: String, $startedFrom: StartedFrom) {
    updatePlant(id: $id, name: $name, type: $type, plantedDate: $plantedDate, count: $count, care: $care,
                cropName: $cropName, variety: $variety, startedFrom: $startedFrom) { ${PLANT_FIELDS} }
  }
`;
```

In `interface RawPlant`, add `cropName: string | null; variety: string | null; startedFrom: StartedFrom | null; createdAt: string | null;`.

After `stripCare`, add:

```ts
/** Everything addPlant/updatePlant need. */
export interface PlantInput {
  name: string;
  type: PlantType;
  plantedDate: Date;
  count: number;
  care: PlantCare | null;
  cropName: string | null;
  variety: string | null;
  startedFrom: StartedFrom | null;
}

/** The current values of a planting, for an update that changes only some of them. */
export function plantInputFrom(p: Plant): PlantInput {
  return {
    name: p.name, type: p.type, plantedDate: p.plantedDate, count: p.count, care: p.care,
    cropName: p.cropName, variety: p.variety, startedFrom: p.startedFrom,
  };
}

function plantVariables(input: PlantInput) {
  return {
    name: input.name.trim(),
    type: input.type,
    plantedDate: dayjs(input.plantedDate).toISOString(),
    count: input.count,
    care: stripCare(input.care),
    cropName: input.type === 'OTHER' ? input.cropName?.trim() || null : null,
    variety: input.variety?.trim() || null,
    startedFrom: input.startedFrom,
  };
}
```

In `mapPlants`, inside the returned object after `harvestSummary: p.harvestSummary ?? null,`, add:

```ts
        cropName: p.cropName ?? null,
        variety: p.variety ?? null,
        startedFrom: p.startedFrom ?? null,
        createdAt: p.createdAt && dayjs(p.createdAt).isValid() ? dayjs(p.createdAt).toDate() : null,
```

Replace the `add` and `update` methods with:

```ts
  add(input: PlantInput): Observable<Plant> {
    return defer(() =>
      this.client.mutate<{ addPlant: RawPlant }>({
        mutation: ADD_PLANT,
        variables: plantVariables(input),
      }).then(result => {
        const mapped = this.mapPlants([result.data!.addPlant])[0];
        this.allPlants.update(ps => [...ps, mapped]);
        return mapped;
      })
    );
  }

  update(id: string, input: PlantInput): Observable<Plant> {
    return defer(() =>
      this.client.mutate<{ updatePlant: RawPlant }>({
        mutation: UPDATE_PLANT,
        variables: { id, ...plantVariables(input) },
      }).then(result => {
        const mapped = this.mapPlants([result.data!.updatePlant])[0];
        this.allPlants.update(ps => ps.map(p => p.id === id ? mapped : p));
        return mapped;
      })
    );
  }
```

After `getTypeLabel`, add:

```ts
  /** Plural crop label used in display names and headings: "Tomatoes", or the typed name for OTHER. */
  pluralLabel(type: PlantType, cropName: string | null): string {
    if (type === 'OTHER') return cropName?.trim() || this.transloco.translate('plantTypes.OTHER');
    return this.transloco.translate(`cropPlural.${type}`);
  }

  /** Singular crop label for a planting: "Tomato", or the typed name for OTHER. */
  cropLabel(p: Pick<Plant, 'type' | 'cropName'>): string {
    if (p.type === 'OTHER') return p.cropName?.trim() || this.transloco.translate('plantTypes.OTHER');
    return this.getTypeLabel(p.type);
  }
```

- [ ] **Step 2: Add `OTHER` to the per-type tables**

In `frontend/src/app/core/constants/plant-styles.ts`, after the `WATERMELON` line, add:

```ts
  OTHER:      { emoji: '🌱', bg: 'bg-gray-50'   },
```

In `frontend/src/app/core/utils/season.ts`, change the fruit line to `STRAWBERRY: 16, GRAPES: 20, MELON: 14, WATERMELON: 14,` followed by a new line:

```ts
  // Unknown crop: a middle-of-the-road season
  OTHER: 12,
```

- [ ] **Step 3: Update the callers of `add` and `update`**

`plant-care-modal.component.ts`: change the import to `import { PlantService, Plant, PlantCare, plantInputFrom } from '../../core/services/plant.service';` and replace line 67 with:

```ts
    this.plantService.update(p.id, { ...plantInputFrom(p), care: this.care() })
```

`plant-edit-modal.component.ts` (rewritten in Task 6; this keeps it compiling): add `plantInputFrom` to the plant service import and replace line 117 with:

```ts
    this.plantService.update(p.id, { ...plantInputFrom(p), name: this.name(), plantedDate: dayjs(this.date()).toDate(), count: this.count() })
```

`plants.component.ts` (the add sheet is removed in Task 5; this keeps it compiling): replace line 488 with:

```ts
    this.plantService.add({ name: this.formName(), type, plantedDate: dayjs(this.formDate()).toDate(), count: this.formCount(), care: this.formCare(), cropName: null, variety: null, startedFrom: null })
```

`plant-detail.component.ts`: on line 103 replace `{{ getTypeLabel(p.type) }}` with `{{ plantService.cropLabel(p) }}`. On line 779 replace `type: this.plantService.getTypeLabel(p.type)` with `type: this.plantService.cropLabel(p)`. If `plantService` is declared `private` in that component, make it public (`plantService = inject(PlantService);`) so the template can use it.

- [ ] **Step 4: Update the test fixture**

In `frontend/src/app/core/utils/history.spec.ts`, inside `plant()`, change `code: null, care: null, harvestSummary: null, ...extra,` to:

```ts
    code: null, care: null, harvestSummary: null,
    cropName: null, variety: null, startedFrom: null, createdAt: null, ...extra,
```

- [ ] **Step 5: Add all new translation keys**

Merge these into `frontend/public/i18n/en.json`. New namespaces become new top-level objects; keys in existing namespaces are added to them:

```json
{
  "plantTypes": { "OTHER": "Other" },
  "cropPlural": {
    "TOMATO": "Tomatoes", "PEPPER": "Peppers", "CUCUMBER": "Cucumbers", "ZUCCHINI": "Zucchini",
    "EGGPLANT": "Eggplants", "LETTUCE": "Lettuce", "SPINACH": "Spinach", "KALE": "Kale",
    "ARUGULA": "Arugula", "RADISH": "Radishes", "BASIL": "Basil", "MINT": "Mint",
    "PARSLEY": "Parsley", "CILANTRO": "Cilantro", "CHIVE": "Chives", "OREGANO": "Oregano",
    "THYME": "Thyme", "ROSEMARY": "Rosemary", "STRAWBERRY": "Strawberries", "GRAPES": "Grapes",
    "MELON": "Melons", "WATERMELON": "Watermelons"
  },
  "addPlanting": {
    "title": "What are you growing?",
    "welcomeTitle": "Welcome! What are you growing?",
    "stepOf": "Step {{ n }} of 2",
    "back": "Back",
    "skip": "Skip for now",
    "searchPlaceholder": "Search crops…",
    "noMatches": "No crops match. Use “Other…” to add your own.",
    "other": "Other…",
    "otherLabel": "What crop?",
    "otherHint": "Name your crop",
    "continue": "Continue",
    "variety": "Variety (optional)",
    "varietyPlaceholder": "e.g. Sungold",
    "howMany": "How many plants",
    "howManyHint": "Plants of the same kind, planted together",
    "fewer": "Fewer plants",
    "more": "More plants",
    "plantedOn": "Planted on",
    "startedFrom": "Started from",
    "seed": "Seed",
    "seedling": "Seedling",
    "remind": "Remind me to water",
    "reminderHint": "At 08:00",
    "reminder": {
      "daily": "Daily", "every2": "Every 2 days", "twiceWeek": "Twice a week", "weekly": "Weekly", "off": "Off"
    },
    "add": "Add {{ crop }}",
    "adding": "Adding…",
    "added": "{{ crop }} added.",
    "addedNext": "{{ crop }} added. Next watering: {{ when }}",
    "addedInApp": "{{ crop }} added. Reminders will show in the app.",
    "reminderFailed": "{{ crop }} added, but the reminder couldn't be set. You can set it on this page."
  },
  "plants": {
    "addPlantingButton": "+ Add planting",
    "addAnotherPlanting": "+ Add another planting",
    "addFirstPlanting": "Add your first planting",
    "plantedOnDate": "planted {{ date }}",
    "crop": "Crop",
    "cropName": "Crop name",
    "variety": "Variety (optional)"
  },
  "home": {
    "firstPlantingTitle": "Add your first planting",
    "firstPlantingBody": "Tell us what you're growing and we'll remind you when to water.",
    "firstPlantingButton": "What are you growing?",
    "setReminderTitle": "Set a watering reminder",
    "setReminderBody": "{{ name }} has no reminder yet.",
    "setReminderButton": "Set reminder",
    "nextWater": "Next: water {{ name }} on {{ day }}.",
    "nextFertilize": "Next: fertilize {{ name }} on {{ day }}.",
    "nextNote": "Next: note for {{ name }} on {{ day }}."
  }
}
```

Merge the same structure into `frontend/public/i18n/da.json`:

```json
{
  "plantTypes": { "OTHER": "Andet" },
  "cropPlural": {
    "TOMATO": "Tomater", "PEPPER": "Peberfrugter", "CUCUMBER": "Agurker", "ZUCCHINI": "Squash",
    "EGGPLANT": "Auberginer", "LETTUCE": "Salat", "SPINACH": "Spinat", "KALE": "Grønkål",
    "ARUGULA": "Rucola", "RADISH": "Radiser", "BASIL": "Basilikum", "MINT": "Mynte",
    "PARSLEY": "Persille", "CILANTRO": "Koriander", "CHIVE": "Purløg", "OREGANO": "Oregano",
    "THYME": "Timian", "ROSEMARY": "Rosmarin", "STRAWBERRY": "Jordbær", "GRAPES": "Vindruer",
    "MELON": "Meloner", "WATERMELON": "Vandmeloner"
  },
  "addPlanting": {
    "title": "Hvad dyrker du?",
    "welcomeTitle": "Velkommen! Hvad dyrker du?",
    "stepOf": "Trin {{ n }} af 2",
    "back": "Tilbage",
    "skip": "Spring over for nu",
    "searchPlaceholder": "Søg efter afgrøder…",
    "noMatches": "Ingen afgrøder passer. Brug “Andet…” for at tilføje din egen.",
    "other": "Andet…",
    "otherLabel": "Hvilken afgrøde?",
    "otherHint": "Giv din afgrøde et navn",
    "continue": "Fortsæt",
    "variety": "Sort (valgfri)",
    "varietyPlaceholder": "f.eks. Sungold",
    "howMany": "Hvor mange planter",
    "howManyHint": "Planter af samme slags, plantet sammen",
    "fewer": "Færre planter",
    "more": "Flere planter",
    "plantedOn": "Plantet den",
    "startedFrom": "Startet fra",
    "seed": "Frø",
    "seedling": "Småplante",
    "remind": "Mind mig om at vande",
    "reminderHint": "Kl. 08:00",
    "reminder": {
      "daily": "Dagligt", "every2": "Hver 2. dag", "twiceWeek": "To gange om ugen", "weekly": "Ugentligt", "off": "Fra"
    },
    "add": "Tilføj {{ crop }}",
    "adding": "Tilføjer…",
    "added": "{{ crop }} tilføjet.",
    "addedNext": "{{ crop }} tilføjet. Næste vanding: {{ when }}",
    "addedInApp": "{{ crop }} tilføjet. Påmindelser vises i appen.",
    "reminderFailed": "{{ crop }} tilføjet, men påmindelsen kunne ikke oprettes. Du kan oprette den på denne side."
  },
  "plants": {
    "addPlantingButton": "+ Tilføj plantning",
    "addAnotherPlanting": "+ Tilføj endnu en plantning",
    "addFirstPlanting": "Tilføj din første plantning",
    "plantedOnDate": "plantet {{ date }}",
    "crop": "Afgrøde",
    "cropName": "Afgrødens navn",
    "variety": "Sort (valgfri)"
  },
  "home": {
    "firstPlantingTitle": "Tilføj din første plantning",
    "firstPlantingBody": "Fortæl os, hvad du dyrker, så minder vi dig om at vande.",
    "firstPlantingButton": "Hvad dyrker du?",
    "setReminderTitle": "Opret en vandingspåmindelse",
    "setReminderBody": "{{ name }} har ingen påmindelse endnu.",
    "setReminderButton": "Opret påmindelse",
    "nextWater": "Næste: vand {{ name }} {{ day }}.",
    "nextFertilize": "Næste: gød {{ name }} {{ day }}.",
    "nextNote": "Næste: note til {{ name }} {{ day }}."
  }
}
```

Merge with a short Node script so key order inside existing namespaces is kept: read both JSON files, deep-merge the objects above, and write them back with `JSON.stringify(obj, null, 2) + '\n'`.

- [ ] **Step 6: Register the dynamic prefixes**

In `frontend/scripts/find-unused-i18n.mjs`, add `'cropPlural.'` and `'addPlanting.reminder.'` to `DYNAMIC_PREFIXES`. Leave `'onboarding.'` in place for now; Task 8 removes it.

- [ ] **Step 7: Checkpoint**

Run (PowerShell): `cd frontend; npx ng test --watch=false`
Expected: all tests pass.

Run: `cd frontend && npm run build`
Expected: build succeeds. The existing 524 kB bundle-budget warning and calendar icon warning may appear; there are no errors. No commit.

---

### Task 3: Frontend — pure planting rules

**Files:**
- Create: `frontend/src/app/core/utils/planting.ts`
- Test: `frontend/src/app/core/utils/planting.spec.ts`

- [ ] **Step 1: Write the failing tests**

Create `frontend/src/app/core/utils/planting.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import dayjs from 'dayjs';
import {
  displayName, sortCropsForPicker, reminderIntervalFor, REMINDER_CHOICES, defaultPlantingForm,
  homeNextStep, formatPlantedDate, formatReminderDay,
} from './planting';
import type { Plant, PlantTypeOption } from '../services/plant.service';
import type { PlantReminder } from '../services/reminder.service';

function plant(id: string, extra: Partial<Plant> = {}): Plant {
  return {
    id, name: id, type: 'TOMATO', plantedDate: new Date('2026-03-01'), count: 1,
    monitored: true, archived: false, archivedAt: null, code: null, care: null, harvestSummary: null,
    cropName: null, variety: null, startedFrom: null, createdAt: null, ...extra,
  };
}

function reminder(id: string, plantId: string, extra: Partial<PlantReminder> = {}): PlantReminder {
  return {
    id, plantId, actionType: 'water', intervalDays: 2, notifyTime: '08:00',
    nextDueAt: new Date('2026-11-30T08:00:00'), snoozedUntil: null, enabled: true, ...extra,
  };
}

const OPTIONS: PlantTypeOption[] = [
  { value: 'TOMATO', label: 'Tomato', group: 'Fruiting vegetables' },
  { value: 'PEPPER', label: 'Pepper', group: 'Fruiting vegetables' },
  { value: 'LETTUCE', label: 'Lettuce', group: 'Leafy greens' },
  { value: 'BASIL', label: 'Basil', group: 'Herbs' },
];
const LABELS: Record<string, string[]> = {
  TOMATO: ['Tomato', 'Tomatoes'], PEPPER: ['Pepper', 'Peppers'],
  LETTUCE: ['Lettuce', 'Lettuce'], BASIL: ['Basil', 'Basil'],
};
const labels = (t: string) => LABELS[t] ?? [t];

describe('displayName', () => {
  it('joins the crop and variety', () => {
    expect(displayName('Tomatoes', 'Sungold')).toBe('Tomatoes · Sungold');
  });
  it('uses the crop alone without a variety', () => {
    expect(displayName('Tomatoes', null)).toBe('Tomatoes');
    expect(displayName('Tomatoes', '   ')).toBe('Tomatoes');
  });
  it('works with a typed crop name', () => {
    expect(displayName('Carrot', 'Nantes')).toBe('Carrot · Nantes');
    expect(displayName(' Carrot ', '')).toBe('Carrot');
  });
});

describe('sortCropsForPicker', () => {
  it('keeps the catalogue order when nothing was planted', () => {
    expect(sortCropsForPicker(OPTIONS, [], '', labels)).toEqual(['TOMATO', 'PEPPER', 'LETTUCE', 'BASIL']);
  });
  it('puts planted crops first, most recent first', () => {
    const planted = [
      plant('a', { type: 'LETTUCE', createdAt: new Date('2026-05-01') }),
      plant('b', { type: 'BASIL', createdAt: new Date('2026-06-01') }),
      plant('c', { type: 'LETTUCE', createdAt: new Date('2026-04-01') }),
    ];
    expect(sortCropsForPicker(OPTIONS, planted, '', labels)).toEqual(['BASIL', 'LETTUCE', 'TOMATO', 'PEPPER']);
  });
  it('treats plantings without createdAt as the oldest', () => {
    const planted = [plant('a', { type: 'PEPPER' }), plant('b', { type: 'BASIL', createdAt: new Date('2026-06-01') })];
    expect(sortCropsForPicker(OPTIONS, planted, '', labels)).toEqual(['BASIL', 'PEPPER', 'TOMATO', 'LETTUCE']);
  });
  it('never lists OTHER and ignores crops missing from the catalogue', () => {
    const planted = [plant('a', { type: 'OTHER', cropName: 'Carrot' }), plant('b', { type: 'MINT' })];
    expect(sortCropsForPicker(OPTIONS, planted, '', labels)).toEqual(['TOMATO', 'PEPPER', 'LETTUCE', 'BASIL']);
  });
  it('filters on singular and plural labels, ignoring case', () => {
    expect(sortCropsForPicker(OPTIONS, [], 'toma', labels)).toEqual(['TOMATO']);
    expect(sortCropsForPicker(OPTIONS, [], 'PEPPERS', labels)).toEqual(['PEPPER']);
    expect(sortCropsForPicker(OPTIONS, [], '  ', labels)).toHaveLength(4);
    expect(sortCropsForPicker(OPTIONS, [], 'zzz', labels)).toEqual([]);
  });
});

describe('reminderIntervalFor', () => {
  it('maps each choice to days', () => {
    expect(REMINDER_CHOICES.map(reminderIntervalFor)).toEqual([1, 2, 3, 7, null]);
  });
});

describe('defaultPlantingForm', () => {
  it('defaults to one plant, today, no start type, every 2 days', () => {
    expect(defaultPlantingForm(dayjs('2026-11-27'))).toEqual({
      variety: '', count: 1, date: '2026-11-27', startedFrom: null, reminder: 'every2',
    });
  });
});

describe('homeNextStep', () => {
  const base = { plants: [] as Plant[], plantsLoading: false, plantsError: false, reminders: [] as PlantReminder[] | null, dueCount: 0 };

  it('shows nothing while plants load or after a failed first load', () => {
    expect(homeNextStep({ ...base, plantsLoading: true }).kind).toBe('hidden');
    expect(homeNextStep({ ...base, plantsError: true }).kind).toBe('hidden');
  });
  it('asks for a first planting when there are none', () => {
    expect(homeNextStep(base).kind).toBe('noPlantings');
  });
  it('shows nothing while reminders load', () => {
    expect(homeNextStep({ ...base, plants: [plant('a')], reminders: null }).kind).toBe('hidden');
  });
  it('asks for a reminder on the most recently added planting', () => {
    const plants = [
      plant('old', { createdAt: new Date('2026-04-01') }),
      plant('new', { createdAt: new Date('2026-06-01') }),
      plant('legacy'),
    ];
    const disabled = reminder('r', 'old', { enabled: false });
    const orphan = reminder('o', 'gone');
    const step = homeNextStep({ ...base, plants, reminders: [disabled, orphan] });
    expect(step).toEqual({ kind: 'noReminders', plant: plants[1] });
  });
  it('needs attention when something is due', () => {
    const step = homeNextStep({ ...base, plants: [plant('a')], reminders: [reminder('r', 'a')], dueCount: 1 });
    expect(step.kind).toBe('attention');
  });
  it('is caught up and names the soonest reminder, counting snoozes', () => {
    const plants = [plant('a', { name: 'Tomatoes' }), plant('b', { name: 'Basil' })];
    const reminders = [
      reminder('r1', 'a', { nextDueAt: new Date('2026-11-29T08:00:00'), snoozedUntil: new Date('2026-12-05T08:00:00') }),
      reminder('r2', 'b', { nextDueAt: new Date('2026-12-01T08:00:00'), actionType: 'fertilize' }),
    ];
    expect(homeNextStep({ ...base, plants, reminders })).toEqual({
      kind: 'caughtUp',
      next: { plantId: 'b', plantName: 'Basil', actionType: 'fertilize', dueAt: new Date('2026-12-01T08:00:00') },
    });
  });
});

describe('formatPlantedDate', () => {
  const now = dayjs('2026-11-27');
  it('shows day and short month this year', () => {
    expect(formatPlantedDate(new Date('2026-04-01T12:00:00'), 'en', now)).toBe('1 Apr');
  });
  it('adds the year for other years', () => {
    expect(formatPlantedDate(new Date('2025-04-01T12:00:00'), 'en', now)).toBe('1 Apr 2025');
  });
  it('uses Danish month names', () => {
    expect(formatPlantedDate(new Date('2026-04-01T12:00:00'), 'da', now)).toMatch(/apr/i);
  });
});

describe('formatReminderDay', () => {
  const now = dayjs('2026-11-27T10:00:00'); // a Friday
  it('uses the weekday within the next week', () => {
    expect(formatReminderDay(new Date('2026-11-28T08:00:00'), 'en', now)).toBe('Saturday');
    expect(formatReminderDay(new Date('2026-11-28T08:00:00'), 'da', now)).toBe('lørdag');
  });
  it('uses the date further ahead', () => {
    expect(formatReminderDay(new Date('2026-12-10T08:00:00'), 'en', now)).toBe('10 Dec');
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run (PowerShell): `cd frontend; npx ng test --watch=false`
Expected: FAIL. `planting.spec.ts` cannot resolve `./planting`.

- [ ] **Step 3: Implement the rules**

Create `frontend/src/app/core/utils/planting.ts`:

```ts
import dayjs, { Dayjs } from 'dayjs';
import type { Plant, PlantType, PlantTypeOption, StartedFrom } from '../services/plant.service';
import type { PlantReminder, ReminderActionType } from '../services/reminder.service';

/** Max length of a typed crop name or variety (the backend enforces the same). */
export const PLANTING_TEXT_MAX = 40;

/** Time of day for the first watering reminder. */
export const FIRST_REMINDER_TIME = '08:00';

// ── Reminder choice ───────────────────────────────────────────────────────────

export type ReminderChoice = 'daily' | 'every2' | 'twiceWeek' | 'weekly' | 'off';
export const REMINDER_CHOICES: ReminderChoice[] = ['daily', 'every2', 'twiceWeek', 'weekly', 'off'];

const INTERVAL_DAYS: Record<ReminderChoice, number | null> = {
  daily: 1, every2: 2, twiceWeek: 3, weekly: 7, off: null,
};

/** Days between reminders for a choice; null means no reminder. */
export function reminderIntervalFor(choice: ReminderChoice): number | null {
  return INTERVAL_DAYS[choice];
}

// ── Add-a-planting form ───────────────────────────────────────────────────────

export interface ChosenCrop {
  type: PlantType;
  /** Typed name, only for OTHER. */
  cropName: string | null;
}

export interface PlantingForm {
  variety: string;
  count: number;
  /** YYYY-MM-DD, as used by <input type="date">. */
  date: string;
  startedFrom: StartedFrom | null;
  reminder: ReminderChoice;
}

export function defaultPlantingForm(today: Dayjs = dayjs()): PlantingForm {
  return { variety: '', count: 1, date: today.format('YYYY-MM-DD'), startedFrom: null, reminder: 'every2' };
}

/** "Tomatoes · Sungold", or just "Tomatoes" without a variety. */
export function displayName(cropLabel: string, variety?: string | null): string {
  const crop = cropLabel.trim();
  const v = variety?.trim();
  return v ? `${crop} · ${v}` : crop;
}

/**
 * Crop tiles for the picker: crops the user planted before (most recent
 * first), then the rest in catalogue order. OTHER is never included; the
 * picker always shows it last. `searchLabels` returns the translated labels a
 * crop can be found by.
 */
export function sortCropsForPicker(
  options: PlantTypeOption[],
  planted: Pick<Plant, 'type' | 'createdAt'>[],
  query: string,
  searchLabels: (type: PlantType) => string[],
): PlantType[] {
  const known = new Set(options.map(o => o.value));
  const latest = new Map<PlantType, number>();
  for (const p of planted) {
    if (p.type === 'OTHER' || !known.has(p.type)) continue;
    const at = p.createdAt ? dayjs(p.createdAt).valueOf() : 0;
    latest.set(p.type, Math.max(latest.get(p.type) ?? -1, at));
  }
  const recent = [...latest.entries()].sort((a, b) => b[1] - a[1]).map(([type]) => type);
  const rest = options.map(o => o.value).filter(type => !latest.has(type));
  const ordered = [...recent, ...rest];

  const q = query.trim().toLocaleLowerCase();
  if (!q) return ordered;
  return ordered.filter(type => searchLabels(type).some(label => label.toLocaleLowerCase().includes(q)));
}

// ── Home status card ──────────────────────────────────────────────────────────

export interface NextReminder {
  plantId: string;
  plantName: string;
  actionType: ReminderActionType;
  dueAt: Date;
}

export type HomeStep =
  | { kind: 'hidden' }
  | { kind: 'noPlantings' }
  | { kind: 'noReminders'; plant: Plant }
  | { kind: 'caughtUp'; next: NextReminder | null }
  | { kind: 'attention' };

export interface HomeStepInput {
  /** Active (not archived) plantings. */
  plants: Plant[];
  plantsLoading: boolean;
  plantsError: boolean;
  /** null while reminders have not loaded (or failed to load). */
  reminders: PlantReminder[] | null;
  /** Reminders due today or overdue. */
  dueCount: number;
}

/** Which status card Home shows. Never claims "all caught up" before both lists have loaded. */
export function homeNextStep(input: HomeStepInput): HomeStep {
  const { plants, reminders } = input;
  if (plants.length === 0) {
    return input.plantsLoading || input.plantsError ? { kind: 'hidden' } : { kind: 'noPlantings' };
  }
  if (reminders === null) return { kind: 'hidden' };

  const byId = new Map(plants.map(p => [p.id, p]));
  const active = reminders.filter(r => r.enabled && byId.has(r.plantId));
  if (active.length === 0) {
    const newest = [...plants].sort((a, b) => (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0))[0];
    return { kind: 'noReminders', plant: newest };
  }
  if (input.dueCount > 0) return { kind: 'attention' };

  const dueAt = (r: PlantReminder) =>
    r.snoozedUntil && r.snoozedUntil.getTime() > r.nextDueAt.getTime() ? r.snoozedUntil : r.nextDueAt;
  const soonest = [...active].sort((a, b) => dueAt(a).getTime() - dueAt(b).getTime())[0];
  return {
    kind: 'caughtUp',
    next: {
      plantId: soonest.plantId,
      plantName: byId.get(soonest.plantId)!.name,
      actionType: soonest.actionType,
      dueAt: dueAt(soonest),
    },
  };
}

// ── Date labels ───────────────────────────────────────────────────────────────

const LOCALES: Record<string, string> = { en: 'en-GB', da: 'da-DK' };
const localeFor = (lang: string) => LOCALES[lang] ?? lang;

/** "1 Apr", or "1 Apr 2025" for another year. */
export function formatPlantedDate(date: Date, lang: string, now: Dayjs = dayjs()): string {
  const d = dayjs(date);
  const opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' };
  if (d.year() !== now.year()) opts.year = 'numeric';
  return new Intl.DateTimeFormat(localeFor(lang), opts).format(d.toDate());
}

/** "Saturday" within the coming week, otherwise "10 Dec". */
export function formatReminderDay(date: Date, lang: string, now: Dayjs = dayjs()): string {
  const d = dayjs(date);
  const days = d.startOf('day').diff(now.startOf('day'), 'day');
  const opts: Intl.DateTimeFormatOptions = days >= 0 && days < 7
    ? { weekday: 'long' }
    : { day: 'numeric', month: 'short' };
  return new Intl.DateTimeFormat(localeFor(lang), opts).format(d.toDate());
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run (PowerShell): `cd frontend; npx ng test --watch=false`
Expected: PASS, including every `planting.spec.ts` test. If the Danish `formatPlantedDate` or `formatReminderDay` assertion fails because the test runner lacks full ICU data, report it. Do not weaken the English assertions.

- [ ] **Step 5: Checkpoint**

Tests pass. No commit.

---

### Task 4: Frontend — the `/plants/new` page

**Files:**
- Create: `frontend/src/app/features/plants/add-planting/crop-picker.component.ts`
- Create: `frontend/src/app/features/plants/add-planting/planting-details.component.ts`
- Create: `frontend/src/app/features/plants/add-planting/add-planting.page.ts`
- Modify: `frontend/src/app/app.routes.ts`

- [ ] **Step 1: Create the step 1 component**

Create `frontend/src/app/features/plants/add-planting/crop-picker.component.ts`:

```ts
import { Component, ElementRef, computed, inject, input, output, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { Plant, PLANT_TYPE_OPTIONS, PlantType } from '../../../core/services/plant.service';
import { PLANT_TYPE_STYLE } from '../../../core/constants/plant-styles';
import { ChosenCrop, PLANTING_TEXT_MAX, sortCropsForPicker } from '../../../core/utils/planting';

/** Step 1: search box, crop tiles, and "Other…" with a name field. */
@Component({
  selector: 'app-crop-picker',
  imports: [FormsModule, TranslocoDirective],
  template: `
    <div *transloco="let t">
      <label for="crop-search" class="sr-only">{{ t('addPlanting.searchPlaceholder') }}</label>
      <input id="crop-search" type="search" autocomplete="off"
             [placeholder]="t('addPlanting.searchPlaceholder')"
             [ngModel]="query()" (ngModelChange)="query.set($event)"
             class="w-full min-h-11 px-3.5 rounded-xl bg-white shadow-gw-sm text-[14px] text-gw-text outline-none focus:ring-2 focus:ring-gw-green" />

      <ul class="grid grid-cols-3 gap-2 mt-3">
        @for (type of crops(); track type) {
          <li>
            <button type="button" (click)="pick(type)"
                    class="w-full min-h-[76px] rounded-xl bg-white shadow-gw-sm flex flex-col items-center justify-center gap-1 px-1 text-[13px] text-gw-text hover:bg-gw-green-light/40 focus-visible:ring-2 focus-visible:ring-gw-green transition-colors">
              <span class="text-2xl leading-none" aria-hidden="true">{{ emoji(type) }}</span>
              <span class="text-center leading-tight">{{ t('plantTypes.' + type) }}</span>
            </button>
          </li>
        }
        <li>
          <button type="button" (click)="openOther()" [attr.aria-expanded]="otherOpen()" aria-controls="other-crop-form"
                  class="w-full min-h-[76px] rounded-xl bg-white border border-dashed border-gray-400 flex flex-col items-center justify-center gap-1 px-1 text-[13px] text-gw-text hover:bg-gw-green-light/40 focus-visible:ring-2 focus-visible:ring-gw-green transition-colors">
            <span class="text-2xl leading-none" aria-hidden="true">🌱</span>
            <span>{{ t('addPlanting.other') }}</span>
          </button>
        </li>
      </ul>

      @if (crops().length === 0) {
        <p class="text-[13px] text-gw-muted mt-3" role="status">{{ t('addPlanting.noMatches') }}</p>
      }

      @if (otherOpen()) {
        <form id="other-crop-form" class="mt-4 bg-white shadow-gw-sm rounded-xl p-4" (ngSubmit)="continueOther()">
          <label for="other-crop" class="block text-[13px] font-medium text-gw-text mb-1.5">{{ t('addPlanting.otherLabel') }}</label>
          <input #otherInput id="other-crop" name="otherCrop" type="text" autocomplete="off" [maxlength]="maxText"
                 aria-describedby="other-crop-hint"
                 [ngModel]="otherName()" (ngModelChange)="otherName.set($event)"
                 class="w-full min-h-11 px-3.5 rounded-xl border border-gray-400 text-[14px] text-gw-text outline-none focus:border-gw-green" />
          <p id="other-crop-hint" class="text-[12px] text-gw-muted mt-1.5">{{ t('addPlanting.otherHint') }}</p>
          <button type="submit" [disabled]="!otherName().trim()"
                  class="mt-3 w-full min-h-11 rounded-xl bg-gw-green-dark text-white text-[14px] font-medium disabled:opacity-40">
            {{ t('addPlanting.continue') }}
          </button>
        </form>
      }
    </div>
  `,
})
export class CropPickerComponent {
  private transloco = inject(TranslocoService);

  /** All the user's plantings, active and archived, to put recent crops first. */
  planted = input<Pick<Plant, 'type' | 'createdAt'>[]>([]);
  picked = output<ChosenCrop>();

  readonly maxText = PLANTING_TEXT_MAX;
  query = signal('');
  otherOpen = signal(false);
  otherName = signal('');
  private otherInput = viewChild<ElementRef<HTMLInputElement>>('otherInput');

  crops = computed(() =>
    sortCropsForPicker(PLANT_TYPE_OPTIONS, this.planted(), this.query(), type => [
      this.transloco.translate(`plantTypes.${type}`),
      this.transloco.translate(`cropPlural.${type}`),
    ]),
  );

  emoji(type: PlantType): string {
    return PLANT_TYPE_STYLE[type]?.emoji ?? '🌱';
  }

  pick(type: PlantType) {
    this.picked.emit({ type, cropName: null });
  }

  /** Show the name field; a search that found nothing becomes the starting name. */
  openOther() {
    this.otherOpen.set(true);
    if (!this.otherName().trim() && this.query().trim()) this.otherName.set(this.query().trim());
    setTimeout(() => this.otherInput()?.nativeElement.focus());
  }

  continueOther() {
    const name = this.otherName().trim();
    if (!name) return;
    this.picked.emit({ type: 'OTHER', cropName: name.slice(0, PLANTING_TEXT_MAX) });
  }
}
```

- [ ] **Step 2: Create the step 2 component**

Create `frontend/src/app/features/plants/add-planting/planting-details.component.ts`:

```ts
import { Component, input, model, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslocoDirective } from '@jsverse/transloco';
import { StartedFrom } from '../../../core/services/plant.service';
import { PLANTING_TEXT_MAX, PlantingForm, REMINDER_CHOICES, ReminderChoice } from '../../../core/utils/planting';

/** Step 2: variety, count, date, seed or seedling, first reminder, and the Add button. */
@Component({
  selector: 'app-planting-details',
  imports: [FormsModule, TranslocoDirective],
  template: `
    <form *transloco="let t" class="flex flex-col gap-5" (ngSubmit)="submit()">
      <div>
        <label for="variety" class="block text-[13px] font-medium text-gw-text mb-1.5">{{ t('addPlanting.variety') }}</label>
        <input id="variety" name="variety" type="text" autocomplete="off" [maxlength]="maxText"
               [placeholder]="t('addPlanting.varietyPlaceholder')"
               [ngModel]="form().variety" (ngModelChange)="patch({ variety: $event })"
               class="w-full min-h-11 px-3.5 rounded-xl bg-white shadow-gw-sm text-[14px] text-gw-text outline-none focus:ring-2 focus:ring-gw-green" />
      </div>

      <div>
        <span id="count-label" class="block text-[13px] font-medium text-gw-text mb-1.5">{{ t('addPlanting.howMany') }}</span>
        <div class="flex items-center gap-3" role="group" aria-labelledby="count-label" aria-describedby="count-hint">
          <button type="button" (click)="changeCount(-1)" [disabled]="form().count <= 1" [attr.aria-label]="t('addPlanting.fewer')"
                  class="w-11 h-11 rounded-xl bg-white shadow-gw-sm text-gw-text text-lg flex items-center justify-center disabled:opacity-40">−</button>
          <span class="flex-1 text-center text-[16px] font-medium text-gw-text tabular-nums" aria-live="polite">{{ form().count }}</span>
          <button type="button" (click)="changeCount(1)" [attr.aria-label]="t('addPlanting.more')"
                  class="w-11 h-11 rounded-xl bg-white shadow-gw-sm text-gw-text text-lg flex items-center justify-center">+</button>
        </div>
        <p id="count-hint" class="text-[12px] text-gw-muted mt-1.5">{{ t('addPlanting.howManyHint') }}</p>
      </div>

      <div>
        <label for="planted-on" class="block text-[13px] font-medium text-gw-text mb-1.5">{{ t('addPlanting.plantedOn') }}</label>
        <input id="planted-on" name="plantedOn" type="date" required
               [ngModel]="form().date" (ngModelChange)="patch({ date: $event ?? '' })"
               class="w-full min-h-11 px-3.5 rounded-xl bg-white shadow-gw-sm text-[14px] text-gw-text outline-none focus:ring-2 focus:ring-gw-green" />
      </div>

      <div>
        <span id="started-label" class="block text-[13px] font-medium text-gw-text mb-1.5">{{ t('addPlanting.startedFrom') }}</span>
        <div class="flex gap-2" role="group" aria-labelledby="started-label">
          @for (option of startOptions; track option) {
            <button type="button" (click)="toggleStartedFrom(option)" [attr.aria-pressed]="form().startedFrom === option"
                    class="min-h-11 px-4 rounded-full border text-[14px] transition-colors"
                    [class.border-gw-green-dark]="form().startedFrom === option"
                    [class.bg-gw-green-light]="form().startedFrom === option"
                    [class.text-gw-green-dark]="form().startedFrom === option"
                    [class.border-gray-400]="form().startedFrom !== option"
                    [class.text-gw-text]="form().startedFrom !== option">
              {{ t('addPlanting.' + option) }}
            </button>
          }
        </div>
      </div>

      <div>
        <span id="remind-label" class="block text-[13px] font-medium text-gw-text mb-1.5">{{ t('addPlanting.remind') }}</span>
        <div class="flex flex-wrap gap-2" role="radiogroup" aria-labelledby="remind-label">
          @for (choice of reminderChoices; track choice) {
            <button type="button" role="radio" (click)="patch({ reminder: choice })" [attr.aria-checked]="form().reminder === choice"
                    class="min-h-11 px-4 rounded-full border text-[14px] transition-colors"
                    [class.border-gw-green-dark]="form().reminder === choice"
                    [class.bg-gw-green-light]="form().reminder === choice"
                    [class.text-gw-green-dark]="form().reminder === choice"
                    [class.border-gray-400]="form().reminder !== choice"
                    [class.text-gw-text]="form().reminder !== choice">
              {{ t('addPlanting.reminder.' + choice) }}
            </button>
          }
        </div>
        @if (form().reminder !== 'off') {
          <p class="text-[12px] text-gw-muted mt-1.5">{{ t('addPlanting.reminderHint') }}</p>
        }
      </div>

      <button type="submit" [disabled]="saving() || !form().date"
              class="w-full min-h-12 rounded-xl bg-gw-green-dark text-white text-[15px] font-medium disabled:opacity-40">
        {{ saving() ? t('addPlanting.adding') : t('addPlanting.add', { crop: buttonCrop() }) }}
      </button>
    </form>
  `,
})
export class PlantingDetailsComponent {
  form = model.required<PlantingForm>();
  /** Crop name for the button, e.g. "tomatoes". */
  buttonCrop = input.required<string>();
  saving = input(false);
  add = output<void>();

  readonly maxText = PLANTING_TEXT_MAX;
  readonly reminderChoices: ReminderChoice[] = REMINDER_CHOICES;
  readonly startOptions: StartedFrom[] = ['seed', 'seedling'];

  patch(change: Partial<PlantingForm>) {
    this.form.update(f => ({ ...f, ...change }));
  }

  changeCount(delta: number) {
    this.patch({ count: Math.max(1, this.form().count + delta) });
  }

  /** Tapping the selected chip clears it. */
  toggleStartedFrom(option: StartedFrom) {
    this.patch({ startedFrom: this.form().startedFrom === option ? null : option });
  }

  submit() {
    if (this.saving() || !this.form().date) return;
    this.add.emit();
  }
}
```

- [ ] **Step 3: Create the page**

Create `frontend/src/app/features/plants/add-planting/add-planting.page.ts`:

```ts
import { Component, ElementRef, computed, effect, inject, signal, viewChild } from '@angular/core';
import { Location } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { firstValueFrom } from 'rxjs';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import dayjs from 'dayjs';
import { Plant, PlantService } from '../../../core/services/plant.service';
import { ReminderService } from '../../../core/services/reminder.service';
import { PushService } from '../../../core/services/push.service';
import { ToastService } from '../../../core/services/toast.service';
import { PLANT_TYPE_STYLE } from '../../../core/constants/plant-styles';
import {
  ChosenCrop, FIRST_REMINDER_TIME, PlantingForm, defaultPlantingForm, displayName, formatReminderDay, reminderIntervalFor,
} from '../../../core/utils/planting';
import { CropPickerComponent } from './crop-picker.component';
import { PlantingDetailsComponent } from './planting-details.component';

/**
 * /plants/new: step 1 picks a crop, step 2 (?step=2) holds the details.
 * ?welcome=1 is used straight after sign-up.
 */
@Component({
  selector: 'app-add-planting-page',
  imports: [RouterLink, TranslocoDirective, CropPickerComponent, PlantingDetailsComponent],
  template: `
    <div class="max-w-lg mx-auto px-4 pt-5 pb-8" *transloco="let t">
      <div class="flex items-center gap-2 mb-3 min-h-11">
        @if (step() === 'details' || !welcome()) {
          <button type="button" (click)="back()" [attr.aria-label]="t('addPlanting.back')"
                  class="w-11 h-11 -ml-2 flex items-center justify-center rounded-xl text-gw-text hover:bg-gray-100">
            <span class="text-2xl leading-none" aria-hidden="true">‹</span>
          </button>
        }
        <p class="text-[12px] text-gw-muted">{{ t('addPlanting.stepOf', { n: step() === 'crop' ? 1 : 2 }) }}</p>
        @if (welcome() && step() === 'crop') {
          <a routerLink="/" class="ml-auto min-h-11 px-2 flex items-center text-[14px] font-medium text-gw-green-dark">
            {{ t('addPlanting.skip') }}
          </a>
        }
      </div>

      @if (step() === 'crop') {
        <h1 #heading tabindex="-1" class="font-h1 text-gw-text mb-4 outline-none">
          {{ welcome() ? t('addPlanting.welcomeTitle') : t('addPlanting.title') }}
        </h1>
        <app-crop-picker [planted]="planted()" (picked)="choose($event)" />
      } @else {
        <h1 #heading tabindex="-1" class="font-h1 text-gw-text mb-4 outline-none">
          <span aria-hidden="true">{{ emoji() }}</span> {{ cropPlural() }}
        </h1>
        <app-planting-details [(form)]="form" [buttonCrop]="buttonCrop()" [saving]="saving()" (add)="save()" />
      }
    </div>
  `,
})
export class AddPlantingPage {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private location = inject(Location);
  private plantService = inject(PlantService);
  private reminders = inject(ReminderService);
  private push = inject(PushService);
  private toast = inject(ToastService);
  private transloco = inject(TranslocoService);

  private params = toSignal(this.route.queryParamMap, { initialValue: this.route.snapshot.queryParamMap });
  private heading = viewChild<ElementRef<HTMLElement>>('heading');

  welcome = computed(() => this.params().get('welcome') === '1');
  crop = signal<ChosenCrop | null>(null);
  step = computed<'crop' | 'details'>(() => (this.params().get('step') === '2' && this.crop() ? 'details' : 'crop'));
  form = signal<PlantingForm>(defaultPlantingForm());
  saving = signal(false);

  planted = computed(() => [...this.plantService.plants(), ...this.plantService.archivedPlants()]);
  cropPlural = computed(() => {
    const c = this.crop();
    return c ? this.plantService.pluralLabel(c.type, c.cropName) : '';
  });
  emoji = computed(() => {
    const c = this.crop();
    return c ? PLANT_TYPE_STYLE[c.type]?.emoji ?? '🌱' : '';
  });
  /** "tomatoes" for listed crops; a typed name is used as typed. */
  buttonCrop = computed(() => {
    const c = this.crop();
    if (!c) return '';
    return c.type === 'OTHER' ? this.cropPlural() : this.cropPlural().toLocaleLowerCase(this.transloco.getActiveLang());
  });

  /** True when this page was reached from inside the app, so Back can go back. */
  private cameFromApp = ((this.location.getState() as { navigationId?: number } | null)?.navigationId ?? 1) > 1;

  constructor() {
    // Step 2 without a crop (e.g. after a refresh): show step 1 and drop ?step from the URL.
    if (this.route.snapshot.queryParamMap.get('step') === '2') {
      this.router.navigate([], { relativeTo: this.route, queryParams: { step: null }, queryParamsHandling: 'merge', replaceUrl: true });
    }
    // Move focus to the new heading when the step changes, so screen readers announce it.
    effect(() => {
      this.step();
      setTimeout(() => this.heading()?.nativeElement.focus());
    });
  }

  choose(crop: ChosenCrop) {
    this.crop.set(crop);
    this.router.navigate([], { relativeTo: this.route, queryParams: { step: 2 }, queryParamsHandling: 'merge' });
  }

  back() {
    if (this.step() === 'details') {
      this.location.back();
    } else if (this.cameFromApp) {
      this.location.back();
    } else {
      this.router.navigate(['/plants']);
    }
  }

  async save() {
    const crop = this.crop();
    const f = this.form();
    if (!crop || this.saving() || !f.date) return;
    this.saving.set(true);

    const interval = reminderIntervalFor(f.reminder);
    // Start the permission request now, inside the tap: browsers may ignore a
    // request made after the network calls below.
    const pushReady: Promise<boolean> =
      interval !== null && this.push.isSupported() && !this.push.enabled()
        ? this.push.subscribe()
        : Promise.resolve(this.push.enabled());

    const cropLabel = this.cropPlural();
    let plant: Plant;
    try {
      plant = await firstValueFrom(this.plantService.add({
        name: displayName(cropLabel, f.variety),
        type: crop.type,
        cropName: crop.cropName,
        variety: f.variety,
        startedFrom: f.startedFrom,
        plantedDate: dayjs(f.date).toDate(),
        count: f.count,
        care: null,
      }));
    } catch (err) {
      console.error('Failed to add planting:', err);
      this.saving.set(false);
      this.toast.error('common.saveFailed');
      return;
    }

    const params = { crop: cropLabel };
    if (interval === null) {
      this.toast.success('addPlanting.added', params);
    } else {
      try {
        const reminder = await firstValueFrom(this.reminders.set(plant.id, 'water', interval, true, FIRST_REMINDER_TIME));
        if (await pushReady) {
          const lang = this.transloco.getActiveLang();
          const when = `${formatReminderDay(reminder.nextDueAt, lang)} ${dayjs(reminder.nextDueAt).format('HH:mm')}`;
          this.toast.success('addPlanting.addedNext', { ...params, when });
        } else {
          this.toast.success('addPlanting.addedInApp', params);
        }
      } catch (err) {
        console.error('Failed to set the first reminder:', err);
        this.toast.error('addPlanting.reminderFailed', params);
      }
    }
    this.router.navigate(['/plants', plant.id], { replaceUrl: true });
  }
}
```

- [ ] **Step 4: Register the route**

In `frontend/src/app/app.routes.ts`, inside the shell's `children`, add this entry **before** the `plants/:id` entry (otherwise `new` is read as an id):

```ts
      {
        path: 'plants/new',
        loadComponent: () => import('./features/plants/add-planting/add-planting.page').then(m => m.AddPlantingPage),
      },
```

- [ ] **Step 5: Checkpoint**

Run: `cd frontend && npm run build`
Expected: build succeeds with no new errors.

Manual check with the dev servers running (`http://localhost:4200/plants/new`, signed in):
- Tap Tomato. The URL becomes `/plants/new?step=2` and the heading reads "🍅 Tomatoes".
- The browser back button returns to step 1.
- Tap Tomato again, then Add tomatoes. You land on the new planting's page and a toast appears.
- Reload `/plants/new?step=2`. Step 1 shows and the URL loses `step`.

No commit.

---

### Task 5: Frontend — Plants page uses the new flow

**Files:**
- Modify: `frontend/src/app/features/plants/plants.component.ts`

- [ ] **Step 1: Remove the add sheet**

In `plants.component.ts`:
- Delete the whole `<!-- Add plant modal -->` block, from `@if (showForm()) {` to its closing `}`, just before `<!-- Quick log sheet`.
- In the class, delete the `// Add form` signals (`showForm`, `formName`, `formType`, `formDate`, `formCount`, `formCare`, `saving`), `typeGroups`, `canSubmit`, `addPlant()` and `cancelForm()`.
- Remove these imports: `PlantCareFieldsComponent, emptyCare` (and `PlantCareFieldsComponent` from `imports: [...]`), and `dayjs`.
- Add `RouterLink` to the `@angular/router` import (`import { Router, RouterLink } from '@angular/router';`) and to `imports: [...]`.
- Add `import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';` (replacing the existing TranslocoDirective-only import) and `import { formatPlantedDate } from '../../core/utils/planting';`.

- [ ] **Step 2: Point the add buttons at `/plants/new`**

Replace the header button:

```html
          <button (click)="showForm.set(true)"
                  [disabled]="showForm()"
                  class="text-[13px] bg-white shadow-gw-sm text-gray-700 px-4 py-2 rounded-xl hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors">
            {{ t('plants.addPlantButton') }}
          </button>
```

with:

```html
          <a routerLink="/plants/new"
             class="text-[13px] bg-white shadow-gw-sm text-gray-700 px-4 py-2 rounded-xl hover:bg-gray-50 transition-colors">
            {{ t('plants.addPlantingButton') }}
          </a>
```

Replace the bottom "Add another" button block:

```html
        <button (click)="showForm.set(true)"
                [disabled]="showForm()"
                class="w-full mt-3 py-4 text-[13px] text-gray-400 hover:text-gray-600 border-t border-dashed border-gray-200 transition-colors disabled:opacity-40 disabled:cursor-not-allowed">
          {{ t('plants.addAnotherPlant') }}
        </button>
```

with:

```html
        <a routerLink="/plants/new"
           class="block w-full mt-3 py-4 text-center text-[13px] text-gray-500 hover:text-gray-700 border-t border-dashed border-gray-200 transition-colors">
          {{ t('plants.addAnotherPlanting') }}
        </a>
```

Replace the empty state:

```html
      } @else if (!plantsLoading() && plants().length === 0) {
        <app-empty-state emoji="🌱" [title]="t('plants.noPlantsYet')"
                         [subtitle]="t('plants.noPlantsSubtitle')" />
      }
```

with:

```html
      } @else if (!plantsLoading() && plants().length === 0) {
        <app-empty-state emoji="🌱" [title]="t('plants.noPlantsYet')"
                         [subtitle]="t('plants.noPlantsSubtitle')" />
        <div class="flex justify-center -mt-8">
          <a routerLink="/plants/new"
             class="min-h-11 px-5 rounded-xl bg-gw-green-dark text-white text-[14px] font-medium flex items-center">
            {{ t('plants.addFirstPlanting') }}
          </a>
        </div>
      }
```

- [ ] **Step 3: New card details line**

Replace:

```html
                  {{ getTypeLabel(plant.type) }} · {{ plantService.getAgeLabel(plant) }} · ×{{ plant.count }}
```

with:

```html
                  {{ plant.count === 1 ? t('plants.plantCountOne') : t('plants.plantCount', { n: plant.count }) }}
                  · {{ t('plants.plantedOnDate', { date: plantedLabel(plant) }) }}
```

In the class add:

```ts
  private transloco = inject(TranslocoService);

  plantedLabel(plant: Plant): string {
    return formatPlantedDate(plant.plantedDate, this.transloco.getActiveLang());
  }
```

- [ ] **Step 4: Checkpoint**

Run: `cd frontend && npm run build`
Expected: build succeeds, with no unused-import errors.

Manual check on `/plants`:
- "+ Add planting" opens `/plants/new`.
- A card reads, for example, "6 plants · planted 1 Apr".
- With no plantings, the "Add your first planting" button is shown.

No commit.

---

### Task 6: Frontend — edit sheet can change the crop and variety

**Files:**
- Rewrite: `frontend/src/app/features/plants/plant-edit-modal.component.ts`

- [ ] **Step 1: Replace the component**

Replace the whole file with:

```ts
import { Component, input, output, effect, signal, computed, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslocoDirective } from '@jsverse/transloco';
import dayjs from 'dayjs';
import { ToastService } from '../../core/services/toast.service';
import { PlantService, Plant, PlantType, plantInputFrom } from '../../core/services/plant.service';
import { PLANTING_TEXT_MAX, displayName } from '../../core/utils/planting';

@Component({
  selector: 'app-plant-edit-modal',
  imports: [FormsModule, TranslocoDirective],
  template: `
    @if (plant()) {
      <div class="fixed inset-0 z-[60] bg-black/40 flex items-end sm:items-center justify-center"
           (click)="cancel()" *transloco="let t">
        <div class="w-full sm:max-w-md bg-white rounded-t-xl sm:rounded-xl shadow-gw-sm max-h-[90dvh] overflow-y-auto overscroll-contain"
             (click)="$event.stopPropagation()">
          <div class="flex justify-center pt-3 pb-1 sm:hidden">
            <div class="w-10 h-1 bg-gray-200 rounded-full"></div>
          </div>
          <div class="p-6">
            <h2 class="text-[14px] font-medium text-gray-800 mb-1">{{ t('plants.editPlant') }}</h2>
            <p class="text-[13px] text-gray-500 mb-5">{{ t('plants.editPlantSubtitle', { name: plant()!.name }) }}</p>
            <div class="flex flex-col gap-4">
              <div>
                <label for="edit-crop" class="block text-[12px] text-gray-500 mb-1.5">{{ t('plants.crop') }}</label>
                <select id="edit-crop" [ngModel]="type()" (ngModelChange)="setType($event)"
                        class="w-full shadow-gw-sm rounded-xl px-3.5 py-2.5 text-[13px] outline-none focus:border-gw-green transition-colors bg-white">
                  @for (group of typeGroups; track group.name) {
                    <optgroup [label]="t('plantTypeGroups.' + group.name)">
                      @for (opt of group.options; track opt.value) {
                        <option [value]="opt.value">{{ t('plantTypes.' + opt.value) }}</option>
                      }
                    </optgroup>
                  }
                  <option value="OTHER">{{ t('plantTypes.OTHER') }}</option>
                </select>
              </div>
              @if (type() === 'OTHER') {
                <div>
                  <label for="edit-crop-name" class="block text-[12px] text-gray-500 mb-1.5">{{ t('plants.cropName') }}</label>
                  <input id="edit-crop-name" type="text" [maxlength]="maxText" aria-describedby="edit-crop-name-hint"
                         [ngModel]="cropName()" (ngModelChange)="setCropName($event)"
                         class="w-full shadow-gw-sm rounded-xl px-3.5 py-2.5 text-[13px] outline-none focus:border-gw-green transition-colors" />
                  @if (!cropName().trim()) {
                    <p id="edit-crop-name-hint" class="text-[12px] text-gray-500 mt-1">{{ t('addPlanting.otherHint') }}</p>
                  }
                </div>
              }
              <div>
                <label for="edit-variety" class="block text-[12px] text-gray-500 mb-1.5">{{ t('plants.variety') }}</label>
                <input id="edit-variety" type="text" [maxlength]="maxText" [placeholder]="t('addPlanting.varietyPlaceholder')"
                       [ngModel]="variety()" (ngModelChange)="setVariety($event)"
                       class="w-full shadow-gw-sm rounded-xl px-3.5 py-2.5 text-[13px] outline-none focus:border-gw-green transition-colors" />
              </div>
              <div>
                <label for="edit-name" class="block text-[12px] text-gray-500 mb-1.5">{{ t('plants.plantName') }}</label>
                <input id="edit-name" type="text" [ngModel]="name()" (ngModelChange)="name.set($event)"
                       class="w-full shadow-gw-sm rounded-xl px-3.5 py-2.5 text-[13px] outline-none focus:border-gw-green transition-colors" />
              </div>
              <div>
                <label for="edit-date" class="block text-[12px] text-gray-500 mb-1.5">{{ t('plants.plantingDate') }}</label>
                <input id="edit-date" type="date" [ngModel]="date()" (ngModelChange)="date.set($event ?? '')"
                       class="w-full shadow-gw-sm rounded-xl px-3.5 py-2.5 text-[13px] outline-none focus:border-gw-green transition-colors" />
              </div>
              <div>
                <span class="block text-[12px] text-gray-500 mb-1.5">{{ t('plants.howMany') }}</span>
                <div class="flex items-center gap-3">
                  <button type="button" (click)="count.update(n => n > 1 ? n - 1 : 1)" [attr.aria-label]="t('addPlanting.fewer')"
                          class="w-10 h-10 rounded-xl shadow-gw-sm text-gray-600 text-lg hover:bg-gray-50 transition-colors flex items-center justify-center">−</button>
                  <span class="flex-1 text-center text-[15px] font-medium text-gray-800">{{ count() }}</span>
                  <button type="button" (click)="count.update(n => n + 1)" [attr.aria-label]="t('addPlanting.more')"
                          class="w-10 h-10 rounded-xl shadow-gw-sm text-gray-600 text-lg hover:bg-gray-50 transition-colors flex items-center justify-center">+</button>
                </div>
              </div>
              <div class="flex gap-2 pt-1 pb-4">
                <button (click)="save()" [disabled]="!canSave() || saving()"
                        class="flex-1 bg-gw-green text-white text-[13px] py-3 rounded-xl font-medium hover:bg-gw-green-dark disabled:opacity-40 disabled:cursor-not-allowed transition-colors">
                  {{ saving() ? t('plants.saving') : t('plants.saveChanges') }}
                </button>
                <button (click)="cancel()" class="px-4 text-[13px] text-gray-500 hover:text-gray-700 transition-colors">
                  {{ t('common.cancel') }}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    }
  `,
})
export class PlantEditModalComponent {
  private plantService = inject(PlantService);
  private toast = inject(ToastService);

  plant = input<Plant | null>(null);
  saved = output<void>();
  cancelled = output<void>();

  readonly maxText = PLANTING_TEXT_MAX;
  readonly typeGroups = this.plantService.typeGroups;

  name = signal('');
  type = signal<PlantType>('TOMATO');
  cropName = signal('');
  variety = signal('');
  date = signal('');
  count = signal(1);
  saving = signal(false);

  canSave = computed(() =>
    this.name().trim().length > 0 &&
    this.date().length > 0 &&
    (this.type() !== 'OTHER' || this.cropName().trim().length > 0),
  );

  constructor() {
    effect(() => {
      const p = this.plant();
      if (p) {
        this.name.set(p.name);
        this.type.set(p.type);
        this.cropName.set(p.cropName ?? '');
        this.variety.set(p.variety ?? '');
        this.date.set(dayjs(p.plantedDate).format('YYYY-MM-DD'));
        this.count.set(p.count);
        this.saving.set(false);
      }
    });
  }

  setType(type: PlantType) { this.type.set(type); this.regenerateName(); }
  setCropName(value: string) { this.cropName.set(value); this.regenerateName(); }
  setVariety(value: string) { this.variety.set(value); this.regenerateName(); }

  /**
   * The name follows the crop and variety, but only once one of them is
   * changed, so a name typed before pass 2 survives unrelated edits.
   */
  private regenerateName() {
    if (this.type() === 'OTHER' && !this.cropName().trim()) { this.name.set(''); return; }
    const label = this.plantService.pluralLabel(this.type(), this.cropName());
    this.name.set(displayName(label, this.variety()));
  }

  save() {
    const p = this.plant();
    if (!p || !this.canSave()) return;
    this.saving.set(true);
    this.plantService.update(p.id, {
      ...plantInputFrom(p),
      name: this.name(),
      type: this.type(),
      cropName: this.type() === 'OTHER' ? this.cropName() : null,
      variety: this.variety(),
      plantedDate: dayjs(this.date()).toDate(),
      count: this.count(),
    }).subscribe({
      next: () => { this.saving.set(false); this.saved.emit(); },
      error: err => { console.error('Failed to update plant:', err); this.saving.set(false); this.toast.error('common.saveFailed'); },
    });
  }

  cancel() {
    this.saving.set(false);
    this.cancelled.emit();
  }
}
```

- [ ] **Step 2: Checkpoint**

Run: `cd frontend && npm run build`
Expected: build succeeds.

Manual check:
- Edit a Tomato planting and switch the crop to Pepper. The name field becomes "Peppers", and after saving the card shows "Peppers".
- Change only the count on a planting with a typed name. The name is unchanged.

No commit.

---

### Task 7: Frontend — Home next-step card

**Files:**
- Modify: `frontend/src/app/features/home/home.component.ts`

- [ ] **Step 1: Remove onboarding and the local emoji table**

- Delete the import `import { OnboardingComponent, hasOnboarded } from '../onboarding/onboarding.component';`, remove `OnboardingComponent` from `imports: [...]`, delete the `@if (showOnboarding()) { <app-onboarding ... /> }` block at the top of the template, and delete the `showOnboarding` field and its comment.
- Delete the `PLANT_EMOJI` constant. Add `import { PLANT_TYPE_STYLE } from '../../core/constants/plant-styles';` and change `plantEmoji` to:

```ts
  plantEmoji(plant: Plant): string {
    return PLANT_TYPE_STYLE[plant.type]?.emoji ?? '🌱';
  }
```

- [ ] **Step 2: Track whether reminders have loaded**

Add `import { homeNextStep, formatReminderDay } from '../../core/utils/planting';`.

Replace `private dueReminders = signal<PlantReminder[]>([]);` with:

```ts
  /** null until the reminder list has loaded; stays null if loading fails. */
  private allReminders = signal<PlantReminder[] | null>(null);
```

In `dueRemindersToday`, change `return this.dueReminders().filter(r => {` to `return (this.allReminders() ?? []).filter(r => {`.

Add this method to the class:

```ts
  private loadReminders() {
    this.reminderService.list().subscribe({
      next: list => this.allReminders.set(list),
      error: err => console.error('Failed to load reminders:', err),
    });
  }
```

In both `reload()` and `ngOnInit()`, replace `this.reminderService.list().subscribe(list => this.dueReminders.set(list));` with `this.loadReminders();`.

- [ ] **Step 3: Compute the step**

Replace `statusGood = computed(() => this.dueCount() === 0);` with:

```ts
  /** Which status card to show; see homeNextStep. */
  step = computed(() => homeNextStep({
    plants: this.plants(),
    plantsLoading: this.plantsLoading(),
    plantsError: this.plantsError(),
    reminders: this.allReminders(),
    dueCount: this.dueCount(),
  }));

  statusGood = computed(() => this.step().kind === 'caughtUp');

  /** The planting the "Set a watering reminder" card points at. */
  reminderPlant = computed(() => {
    const s = this.step();
    return s.kind === 'noReminders' ? s.plant : null;
  });

  /** "Next: water Tomatoes on Saturday." for the caught-up card. */
  nextLabel = computed(() => {
    this.localeKey();
    const s = this.step();
    if (s.kind !== 'caughtUp' || !s.next) return '';
    const keys = { water: 'home.nextWater', fertilize: 'home.nextFertilize', note: 'home.nextNote' } as const;
    return this.transloco.translate(keys[s.next.actionType], {
      name: s.next.plantName,
      day: formatReminderDay(s.next.dueAt, this.transloco.getActiveLang()),
    });
  });
```

- [ ] **Step 4: Replace the status-card template**

Replace everything from `<!-- Greenhouse status — large success/attention card with optional illustration -->` up to (not including) `<!-- AI brief — superuser only -->` with:

```html
      <!-- Status: first planting / first reminder / caught up / needs attention -->
      @if (plantsError() && plants().length === 0) {
        <app-load-error (retry)="reload()" />
      } @else if (step().kind === 'noPlantings') {
        <div class="bg-white shadow-gw-sm rounded-2xl p-5 mb-5 flex items-start gap-4 border border-gw-green">
          <div class="w-10 h-10 rounded-full bg-gw-green-light flex items-center justify-center shrink-0">
            <app-icon name="plants" class="w-5 h-5 text-gw-green-dark" />
          </div>
          <div class="flex-1 min-w-0">
            <p class="font-h2 text-gw-green-dark">{{ t('home.firstPlantingTitle') }}</p>
            <p class="font-body text-gw-muted mt-1">{{ t('home.firstPlantingBody') }}</p>
            <a routerLink="/plants/new"
               class="inline-flex items-center min-h-11 mt-3 font-caption font-medium bg-gw-green-dark text-white px-4 rounded-xl hover:bg-gw-green transition-colors">
              {{ t('home.firstPlantingButton') }}
            </a>
          </div>
        </div>
      } @else if (reminderPlant(); as rp) {
        <div class="bg-white shadow-gw-sm rounded-2xl p-5 mb-5 flex items-start gap-4 border border-gw-green">
          <div class="w-10 h-10 rounded-full bg-gw-green-light flex items-center justify-center shrink-0 text-xl" aria-hidden="true">💧</div>
          <div class="flex-1 min-w-0">
            <p class="font-h2 text-gw-green-dark">{{ t('home.setReminderTitle') }}</p>
            <p class="font-body text-gw-muted mt-1">{{ t('home.setReminderBody', { name: rp.name }) }}</p>
            <a [routerLink]="['/plants', rp.id]"
               class="inline-flex items-center min-h-11 mt-3 font-caption font-medium bg-gw-green-dark text-white px-4 rounded-xl hover:bg-gw-green transition-colors">
              {{ t('home.setReminderButton') }}
            </a>
          </div>
        </div>
      } @else if (step().kind === 'caughtUp' || step().kind === 'attention') {
```

Then keep the existing card unchanged, from `<div class="mb-5 rounded-2xl p-5 flex items-center gap-4 shadow-gw-sm"` down to its closing `</div>`, with one change. Replace:

```html
            @if (statusGood()) {
              <p class="font-body mt-1 text-gw-green-dark">{{ t('home.allCaughtUpBody') }}</p>
```

with:

```html
            @if (statusGood()) {
              <p class="font-body mt-1 text-gw-green-dark">{{ nextLabel() || t('home.allCaughtUpBody') }}</p>
```

Close the new `@else if` with `}` right after the card's closing `</div>`. Remove the old trailing `} @else if (plantsError()) { ... } @else if (!plantsLoading()) { ... }` branches; the new chain replaces them.

- [ ] **Step 5: Point the strip's "+ Add" tile at the new flow**

In the plants strip, change the last tile's `<a routerLink="/plants"` to `<a routerLink="/plants/new"`.

- [ ] **Step 6: Checkpoint**

Run: `cd frontend && npm run build`
Expected: build succeeds.

Manual check:
- With no plantings, Home shows "Add your first planting".
- With a planting and no reminder, Home shows "Set a watering reminder" with that planting's name.
- With a reminder set and nothing due, Home shows "You're all caught up" and "Next: water … on …".
- While loading, no status card flashes.

No commit.

---

### Task 8: Frontend — sign-up goes to the add flow; onboarding removed

**Files:**
- Delete: `frontend/src/app/features/onboarding/onboarding.component.ts`
- Modify: `frontend/src/app/core/services/auth.service.ts`
- Modify: `frontend/src/app/core/constants/storage-keys.ts`
- Modify: `frontend/src/app/features/auth/register.component.ts:156-199`
- Modify: `frontend/src/app/features/auth/login.component.ts:173-186`
- Modify: `frontend/scripts/find-unused-i18n.mjs`
- Modify: `frontend/public/i18n/en.json`, `frontend/public/i18n/da.json`
- Modify: `CLAUDE.md`

- [ ] **Step 1: Delete the onboarding component**

Delete `frontend/src/app/features/onboarding/onboarding.component.ts` and the then-empty `features/onboarding` folder.

- [ ] **Step 2: Auth service**

In `auth.service.ts`:
- Delete the `resetOnboarding()` method with its doc comment.
- In `register()`, delete the two comment lines and `this.resetOnboarding();` after `authMutation`.
- In `deleteAccount()`, delete `this.resetOnboarding();` and shorten the comment above it to `// Wipe local state (same as logout) and go back to login.`
- Change `loginWithGoogle` to return whether the account is new. The signature becomes `async loginWithGoogle(credential: string): Promise<{ isNewUser: boolean }> {`. Replace its last two lines (the comment and `if (isNewUser) this.resetOnboarding();`) with `return { isNewUser: !!isNewUser };`.

- [ ] **Step 3: Storage key and docs**

In `storage-keys.ts`, delete the line `ONBOARDED: 'growwatch-onboarded',`.

In `CLAUDE.md`, remove `` `growwatch-onboarded` `` from the `localStorage` keys list. The sentence ends with `` `growwatch-show-debug`. ``

- [ ] **Step 4: Redirect new accounts**

In `register.component.ts`, `submit()`: replace `this.router.navigate(['/']);` after `await this.auth.register(email, this.password);` with:

```ts
      // A brand-new account has no plantings: start with the add flow.
      this.router.navigate(['/plants/new'], { queryParams: { welcome: 1 } });
```

In both `register.component.ts` and `login.component.ts`, in `handleGoogleCredential`, replace:

```ts
      await this.auth.loginWithGoogle(credential);
      this.router.navigate(['/']);
```

with:

```ts
      const { isNewUser } = await this.auth.loginWithGoogle(credential);
      if (isNewUser) this.router.navigate(['/plants/new'], { queryParams: { welcome: 1 } });
      else this.router.navigate(['/']);
```

- [ ] **Step 5: Remove the onboarding translations**

Delete the `"onboarding": { ... }` object from both `en.json` and `da.json`. In `find-unused-i18n.mjs`, remove `'onboarding.'` from `DYNAMIC_PREFIXES`.

- [ ] **Step 6: Checkpoint**

Run: `grep -rn "onboard" frontend/src`
Expected: no matches.

Run: `cd frontend && npm run build`
Expected: build succeeds. No commit.

---

### Task 9: Translations clean-up and full verification

**Files:**
- Modify: `frontend/public/i18n/en.json`, `frontend/public/i18n/da.json`

- [ ] **Step 1: Find unused keys**

Run: `cd frontend && node scripts/find-unused-i18n.mjs`
Expected: 0 only-in-en and 0 only-in-da. The unused list should be the keys the removed add sheet, edit sheet and Home card used:
- `plants.addPlant`
- `plants.addPlantSubtitle`
- `plants.addPlantButton`
- `plants.addAnotherPlant`
- `plants.countHint`
- `plants.adding`
- `plants.addToGreenhouse`
- `plants.addPlantGeneric`
- `plants.plantType`
- `plants.selectType`
- `plants.namePlaceholder`
- `plants.plantTypeCannotBeChanged`
- `home.addYourFirstPlant`
- `home.addYourFirstPlantBody`
- `home.addAPlant`

Check the script's actual output against this list. If it reports a key not listed here, find out why before deleting it with `grep -rn "<key>" frontend/src`.

- [ ] **Step 2: Delete the unused keys from both files**

Remove every key the script reported from both `en.json` and `da.json`.

Run: `cd frontend && node scripts/find-unused-i18n.mjs`
Expected: `0 unused`, `0 only in en`, `0 only in da`.

- [ ] **Step 3: Full test and build run**

Run: `cd backend && npm test && npm run build`
Expected: all tests pass and the build exits 0.

Run (PowerShell): `cd frontend; npx ng test --watch=false`
Expected: all tests pass.

Run: `cd frontend && npm run build`
Expected: build succeeds. Only the known budget and calendar warnings appear.

- [ ] **Step 4: Phone-size check (controller, with the dev servers running)**

Use puppeteer-core with Chrome at 360×740, `isMobile: true`, as in the pass 1 phone check. Register a throwaway account `ux-pass2-<timestamp>@example.com` through the UI, and delete it through `deleteMyAccount` at the end. Record each result:
1. After registering, the URL is `/plants/new?welcome=1`, the heading is "Welcome! What are you growing?", and "Skip for now" is visible.
2. Tap Tomato. The URL gains `step=2` and the heading reads "🍅 Tomatoes". Tap "Add tomatoes". The app lands on `/plants/<id>` and shows a toast. The `plantReminders` query for that planting returns `intervalDays: 2`, `notifyTime: "08:00"`.
3. Open `/plants/new` again, tap "Other…", type "Carrot", tap Continue, then Add. The `plants` query shows `name: "Carrot"`, `code: "OTH-01"`.
4. On a fresh throwaway account, tap "Skip for now". Home shows "Add your first planting".
5. On both steps, `document.documentElement.scrollWidth <= innerWidth`. With the variety field focused, it is visible inside the viewport.
6. Switch the language to Danish: the step headings, chips and Home cards are in Danish.
7. Edit the Tomato planting's crop to Pepper. The card title becomes "Peppers".

Save screenshots to the scratchpad `shots/` folder. Report any failure with its screenshot before calling the pass done.

- [ ] **Step 5: Checkpoint**

Everything above passes. Update the audit report (`docs/superpowers/specs/2026-11-26-ux-audit-report.md`): after the pass 1 note, add the line "Findings 5, 11, 12, 13, 16, 17 and 18 were addressed by pass 2 ([design](2026-11-26-ux-pass-2-add-planting-design.md))." No commit.
