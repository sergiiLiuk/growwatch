# Plant Journal Refactor Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

> **NO COMMITS.** The owner reviews and commits all changes. Where a normal plan would say "Commit", this plan says **Checkpoint**: run the listed verification and stop if it fails. Never run `git commit`, `git push`, or `git stash`.

**Goal:** Remove all live-sensor functionality, add a History page for archived plants, make AI features superuser-only, harden the backend, and split the 1,327-line `resolvers.ts` into domain modules.

**Architecture:** Backend keeps Express + Apollo Server 3 (HTTP only; the WebSocket server goes away). GraphQL is assembled from per-domain modules under `backend/src/modules/*` via `makeExecutableSchema({ typeDefs: [...], resolvers: [...] })`, which merges same-named `Query`/`Mutation` types. Frontend stays Angular 21 standalone + signals; Apollo uses the HTTP link only. A new backend test harness (Vitest + in-memory MongoDB) runs GraphQL operations directly against the executable schema.

**Tech Stack:** Node 25, TypeScript 5, Express 4, apollo-server-express 3, Mongoose 9, Vitest, mongodb-memory-server; Angular 21, Apollo Client 4, Transloco, dayjs, Tailwind v4.

**Spec:** [docs/superpowers/specs/2026-11-24-plant-journal-refactor-design.md](../specs/2026-11-24-plant-journal-refactor-design.md)

**Branch:** `refactor/plant-journal` (already created and checked out).

---

## File map

### Backend — created
| File | Responsibility |
|---|---|
| `backend/vitest.config.ts` | Test runner config |
| `backend/test/setup.ts` | In-memory MongoDB lifecycle, per-test cleanup |
| `backend/test/helpers.ts` | `exec()` GraphQL helper, `createUser()` |
| `backend/test/*.test.ts` | Integration tests per domain |
| `backend/src/plantTypes.ts` | `PLANT_TYPES` list + `PlantType` type (replaces `lightUtils`) |
| `backend/src/graphql/schema.ts` | `buildSchema()` — single place that assembles the executable schema |
| `backend/src/graphql/context.ts` | `Ctx`, `requireUser`, `requireSuperuser` |
| `backend/src/graphql/dates.ts` | `dateAsString`, `toIso` |
| `backend/src/modules/{auth,account,plants,reminders,settings,admin,ai}/{typeDefs,resolvers}.ts` | One GraphQL domain each |
| `backend/src/modules/reminders/schedule.ts` | `computeNextDueAt` (shared by plants + reminders) |
| `backend/src/security/rateLimit.ts` | In-memory fixed-window limiter |
| `backend/src/security/cors.ts` | Allowed-origins list |
| `backend/src/migrations/plantJournal.ts` | Idempotent data migration (testable core) |
| `backend/scripts/migrate-plant-journal.ts` | CLI wrapper for the migration |
| `backend/scripts/create-superuser.ts` | Bootstrap a superuser on a fresh DB |

### Backend — deleted
`src/shellyCloud.ts`, `src/shellyCloudPoller.ts`, `src/crypto.ts`, `src/sensorStore.ts`, `src/lightUtils.ts`, `src/pubsub.ts`, `src/types.ts`, `src/resolvers.ts`, `src/schema.ts` (the last two after the module split).

### Frontend — created
| File | Responsibility |
|---|---|
| `src/app/core/utils/history.ts` | Pure grouping of archived plants by year → month |
| `src/app/core/utils/history.spec.ts` | Unit tests for the grouping |
| `src/app/features/history/history.component.ts` | `/history` page |
| `scripts/find-unused-i18n.mjs` | Lists translation keys not referenced in code |

### Frontend — deleted
`core/services/sensor.service.ts`, `core/services/shelly.service.ts`, `core/services/tier.service.ts`, `core/guards/tier.guard.ts`, `features/temperature/`, `features/humidity/`, `features/alerts/`, `features/digest/`, `features/upgrade/`, `features/settings/shelly-connect.component.ts`, `features/settings/shelly-setup.component.ts`, `shared/components/atoms/sensor-card.component.ts`, `shared/components/atoms/sparkline.component.ts`, `shared/pipes/sensor-format.pipe.ts`.

---

## Phase A — Safety net

### Task 1: Baseline and production backup

**Files:** none

- [ ] **Step 1: Confirm branch and clean state**

Run (repo root): `git status --short && git branch --show-current`
Expected: branch `refactor/plant-journal`. Untracked `docs/superpowers/specs/2026-11-24-plant-journal-refactor-design.md`, this plan, `frontend/.agents/`, `frontend/skills-lock.json` are expected; nothing else.

- [ ] **Step 2: Baseline builds**

Run: `cd backend && npm run build` → Expected: exits 0.
Run: `cd frontend && npx ng build --configuration development` → Expected: exits 0.
If either fails, stop and report — the baseline must be green before refactoring.

- [ ] **Step 3: Production backup (owner action)**

This needs the Railway MongoDB URI, which only the owner has. Ask the owner to run, from any machine with MongoDB Database Tools:
```
mongodump --uri "<railway-mongo-uri>" --out ./backup-2026-11-24
```
Do not proceed to Task 21 (rollout) until the owner confirms the backup exists. Tasks 2–20 can proceed meanwhile.

- [ ] **Step 4: Checkpoint** — both builds green.

---

### Task 2: Backend test harness + characterization tests

**Files:**
- Create: `backend/vitest.config.ts`, `backend/test/setup.ts`, `backend/test/helpers.ts`, `backend/test/plants.test.ts`, `backend/src/graphql/schema.ts`
- Modify: `backend/package.json`

- [ ] **Step 1: Install dev dependencies**

Run: `cd backend && npm i -D vitest mongodb-memory-server`
Expected: both added to `devDependencies`. The first test run downloads a MongoDB binary (~100 MB) into `~/.cache/mongodb-binaries`; that is normal.

- [ ] **Step 2: Add test script**

In `backend/package.json` `scripts`, add:
```json
"test": "vitest run"
```

- [ ] **Step 3: Create `backend/vitest.config.ts`**

```ts
import { defineConfig } from 'vitest/config';

export default defineConfig({
    test: {
        environment: 'node',
        include: ['test/**/*.test.ts'],
        setupFiles: ['./test/setup.ts'],
        testTimeout: 30_000,
        hookTimeout: 120_000,
        fileParallelism: false,
    },
});
```

- [ ] **Step 4: Create `backend/test/setup.ts`**

```ts
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { afterAll, afterEach, beforeAll } from 'vitest';

let mongod: MongoMemoryServer;

beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri());
});

afterEach(async () => {
    const collections = await mongoose.connection.db!.collections();
    await Promise.all(collections.map(c => c.deleteMany({})));
});

afterAll(async () => {
    await mongoose.disconnect();
    await mongod.stop();
});
```

- [ ] **Step 5: Create `backend/src/graphql/schema.ts`**

This is the only place tests and `index.ts` get the schema from, so the module split in Task 8 changes nothing for callers.
```ts
import { makeExecutableSchema } from '@graphql-tools/schema';
import { typeDefs } from '../schema';
import { resolvers } from '../resolvers';

export function buildSchema() {
    return makeExecutableSchema({ typeDefs, resolvers });
}
```

- [ ] **Step 6: Create `backend/test/helpers.ts`**

```ts
import { graphql, ExecutionResult } from 'graphql';
import { buildSchema } from '../src/graphql/schema';
import { User } from '../src/models';

const schema = buildSchema();

export interface TestUser { userId: string; email: string; role: string }

export async function exec(
    source: string,
    variables: Record<string, unknown> = {},
    user: TestUser | null = null,
    ip = '127.0.0.1',
): Promise<ExecutionResult<any>> {
    return graphql({ schema, source, variableValues: variables, contextValue: { user, ip } });
}

export async function createUser(email: string, role: 'user' | 'superuser' = 'user'): Promise<TestUser> {
    const u = await User.create({ email, passwordHash: 'x', role, subscriptionTier: 'free', emailVerified: true });
    return { userId: u._id.toString(), email, role };
}

export function firstError(res: ExecutionResult<any>): string | undefined {
    return res.errors?.[0]?.message;
}
```

- [ ] **Step 7: Write characterization tests `backend/test/plants.test.ts`**

These pin current behaviour so later tasks can't silently break it.
```ts
import { describe, expect, it } from 'vitest';
import { createUser, exec, firstError } from './helpers';
import { PlantAction } from '../src/models';

const ADD = `mutation($name: String!) {
  addPlant(name: $name, type: TOMATO, plantedDate: "2026-04-01T00:00:00.000Z", count: 2) { id name code archived }
}`;
const LIST = `query { plants(includeArchived: true) { id name archived } }`;

describe('plants', () => {
    it('creates a plant with a per-type code and lists it for its owner', async () => {
        const a = await createUser('a@test.dk');
        const res = await exec(ADD, { name: 'Sungold' }, a);
        expect(res.errors).toBeUndefined();
        expect(res.data.addPlant.code).toBe('TOM-01');
        const list = await exec(LIST, {}, a);
        expect(list.data.plants.map((p: any) => p.name)).toEqual(['Sungold']);
    });

    it('scopes plants per user', async () => {
        const a = await createUser('a@test.dk');
        const b = await createUser('b@test.dk');
        const added = await exec(ADD, { name: 'Sungold' }, a);
        const id = added.data.addPlant.id;

        const listB = await exec(LIST, {}, b);
        expect(listB.data.plants).toEqual([]);

        const upd = await exec(
            `mutation($id: String!) { updatePlant(id: $id, name: "x", type: TOMATO, plantedDate: "2026-04-01", count: 1) { id } }`,
            { id }, b,
        );
        expect(firstError(upd)).toBe('Plant not found');

        const rm = await exec(`mutation($id: String!) { removePlant(id: $id) }`, { id }, b);
        expect(rm.data.removePlant).toBe(false);
    });

    it('rejects anonymous mutations', async () => {
        const res = await exec(ADD, { name: 'x' }, null);
        expect(firstError(res)).toBe('Unauthorized');
    });

    it('archives and restores a plant', async () => {
        const a = await createUser('a@test.dk');
        const id = (await exec(ADD, { name: 'Sungold' }, a)).data.addPlant.id;
        const arch = await exec(`mutation($id: String!) { setPlantArchived(id: $id, archived: true) { archived } }`, { id }, a);
        expect(arch.data.setPlantArchived.archived).toBe(true);
        const active = await exec(`query { plants { id } }`, {}, a);
        expect(active.data.plants).toEqual([]);
        const restore = await exec(`mutation($id: String!) { setPlantArchived(id: $id, archived: false) { archived } }`, { id }, a);
        expect(restore.data.setPlantArchived.archived).toBe(false);
    });

    it('removing a plant deletes its action log', async () => {
        const a = await createUser('a@test.dk');
        const id = (await exec(ADD, { name: 'Sungold' }, a)).data.addPlant.id;
        await exec(`mutation($id: String!) { logPlantAction(plantId: $id, type: water) { id } }`, { id }, a);
        expect(await PlantAction.countDocuments({ plantId: id })).toBe(1);
        await exec(`mutation($id: String!) { removePlant(id: $id) }`, { id }, a);
        expect(await PlantAction.countDocuments({ plantId: id })).toBe(0);
    });
});
```

- [ ] **Step 8: Run tests**

Run: `cd backend && npm test`
Expected: 5 tests PASS. (If the in-memory server fails to download, check network/proxy; do not skip.)

- [ ] **Step 9: Checkpoint** — `npm test` green, `npm run build` green.

---

## Phase B — Backend removal

### Task 3: Plant type list without light ranges

**Files:**
- Create: `backend/src/plantTypes.ts`
- Modify: `backend/src/models.ts:1-4`

- [ ] **Step 1: Create `backend/src/plantTypes.ts`**

```ts
export const PLANT_TYPES = [
    'TOMATO', 'PEPPER', 'CUCUMBER', 'ZUCCHINI', 'EGGPLANT',
    'LETTUCE', 'SPINACH', 'KALE', 'ARUGULA', 'RADISH',
    'BASIL', 'MINT', 'PARSLEY', 'CILANTRO', 'CHIVE', 'OREGANO', 'THYME', 'ROSEMARY',
    'STRAWBERRY', 'GRAPES', 'MELON', 'WATERMELON',
] as const;

export type PlantType = typeof PLANT_TYPES[number];
```

- [ ] **Step 2: Point models at it**

In `backend/src/models.ts` replace lines 1–4:
```ts
import mongoose, { Schema, Document, Model } from 'mongoose';
import { PLANT_LIGHT_RANGES, PlantType } from './lightUtils';

const PLANT_TYPE_VALUES = Object.keys(PLANT_LIGHT_RANGES) as PlantType[];
```
with:
```ts
import mongoose, { Schema, Document, Model } from 'mongoose';
import { PLANT_TYPES, PlantType } from './plantTypes';
```
and in the plant schema change `enum: PLANT_TYPE_VALUES` to `enum: PLANT_TYPES as unknown as string[]`.

- [ ] **Step 3: Point resolvers at it**

In `backend/src/resolvers.ts` line 10 change
`import { getLightStatus, PlantType } from './lightUtils';`
to
```ts
import { getLightStatus } from './lightUtils';
import { PlantType } from './plantTypes';
```
(`getLightStatus` is removed in Task 4.)

- [ ] **Step 4: Verify**

Run: `cd backend && npm run build && npm test` → both green.

- [ ] **Step 5: Checkpoint.**

---

### Task 4: Remove sensors, Shelly, hourly aggregation and subscriptions

**Files:**
- Delete: `backend/src/shellyCloud.ts`, `backend/src/shellyCloudPoller.ts`, `backend/src/crypto.ts`, `backend/src/sensorStore.ts`, `backend/src/lightUtils.ts`, `backend/src/pubsub.ts`, `backend/src/types.ts`
- Modify: `backend/src/resolvers.ts`, `backend/src/schema.ts`, `backend/src/models.ts`, `backend/src/index.ts`, `backend/src/services/smartTip.ts`, `backend/scripts/clear-db.ts`, `backend/package.json`, `backend/.env.example`

- [ ] **Step 1: Write the failing test `backend/test/schema-removals.test.ts`**

```ts
import { describe, expect, it } from 'vitest';
import { printSchema } from 'graphql';
import { buildSchema } from '../src/graphql/schema';

describe('schema after sensor removal', () => {
    const sdl = printSchema(buildSchema());
    it.each([
        'SensorData', 'HourlySensorData', 'LightStatusInfo', 'LightStatusEnum',
        'ShellyDevice', 'ShellyAccountInfo', 'type Subscription',
        'sensorData', 'latestSensorData', 'hourlyData', 'hourlyDataRange',
        'myShellyDevices', 'shellyAccount', 'connectShellyAccount',
        'disconnectShellyAccount', 'renameShellyDevice', 'removeShellyDevice',
    ])('does not contain %s', (name) => {
        expect(sdl).not.toContain(name);
    });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `cd backend && npx vitest run test/schema-removals.test.ts`
Expected: FAIL (17 failures).

- [ ] **Step 3: Delete the sensor/Shelly files**

Run (repo root):
```
rm backend/src/shellyCloud.ts backend/src/shellyCloudPoller.ts backend/src/crypto.ts backend/src/sensorStore.ts backend/src/lightUtils.ts backend/src/pubsub.ts backend/src/types.ts
```
(Plain `rm`, not `git rm` — leave the git index untouched for the owner.)

- [ ] **Step 4: Edit `backend/src/schema.ts`**

Delete these blocks entirely:
- `enum LightStatusEnum { … }` (lines 4–8)
- `type LightStatusInfo { … }` (35–40)
- `type SensorData { … }` (42–52)
- `type HourlySensorData { … }` (54–72)
- `type ShellyDevice { … }` (147–154)
- `type ShellyAccountInfo { … }` (156–159)
- In `type Query`: `sensorData`, `latestSensorData`, `hourlyData`, `hourlyDataRange`, `myShellyDevices`, `shellyAccount`
- In `type Mutation`: `connectShellyAccount`, `disconnectShellyAccount`, `renameShellyDevice`, `removeShellyDevice`
- `type Subscription { sensorDataUpdated: SensorData! }` (331–333)

- [ ] **Step 5: Edit `backend/src/resolvers.ts`**

1. Replace the import block (lines 1–13) with:
```ts
import * as crypto from 'crypto';
import { HourlySensorData, Plant, User, UserSettings, PlantAction, PlantActionType, DailyBriefing, PlantReminder, PushSubscription, ReminderActionType, PasswordResetToken, EmailVerificationToken, SmartTip, AiUsage } from './models';
import type { EmailLocale } from './services/emailSender';
import { SmartTipService, StubLlmProvider, LlmProvider } from './services/smartTip';
import { PlantType } from './plantTypes';
import { signToken, verifyPassword, hashPassword, JwtPayload } from './auth';
import { sendPasswordResetEmail, sendEmailVerificationEmail } from './services/emailSender';
```
(`HourlySensorData` stays imported until Step 7 removes the model; it is deleted from this import in Step 7.)
2. Delete lines 15–177: `lastSavedHour`, `superuserId`/`setSuperuserId`, `HourlyAccumulator`, `hourAccum`, `avg`, `accumReadingCount`, `primaryPlantType`, `refreshPrimaryPlant`, `upsertCurrentHour`, `saveHourlyData`, `handleSensorData`, `initPlantCache`, `startHourlyAggregation`.
3. Delete `mapHourlyDoc` (179–198), the Shelly helper `shellyToGraphQL` with its comment header (391–402), and the unused `currentCycle` (453–463).
4. Delete every `await refreshPrimaryPlant();` line (in `addPlant`, `updatePlant`, `archivePlantWithSummary`, `setPlantMonitored`, `setPlantArchived`, `removePlant`).
5. In `Query`, delete `sensorData`, `latestSensorData`, `hourlyData`, `hourlyDataRange`, `myShellyDevices`, `shellyAccount`.
6. In `Mutation`, delete `connectShellyAccount`, `disconnectShellyAccount`, `renameShellyDevice`, `removeShellyDevice`.
7. Delete the `SensorData`, `HourlySensorData` and `Subscription` resolver objects at the end of the file (1305–1326).
8. In `cascadeDeleteUser`, delete `ShellyDevice.deleteMany({ userId }),` and `ShellyAccount.deleteMany({ userId }),`.
9. In `adminDeleteUser`, change the comment `plants, actions, reminders, sensor history, tokens,` to `plants, actions, reminders, tokens,`.

- [ ] **Step 6: Edit `backend/src/models.ts`**

Delete the `HourlySensorData` section (the `// ── HourlySensorData` header through the `export const HourlySensorData = …;` statement) and the two Shelly sections at the end of the file (`// ── Shelly H&T Gen3 device` through the end of the file).

- [ ] **Step 7: Remove `HourlySensorData` from resolvers**

In `backend/src/resolvers.ts`:
- remove `HourlySensorData, ` from the models import;
- in `cascadeDeleteUser` delete `HourlySensorData.deleteMany({ userId }),`;
- in `exportUserData` replace the body with:
```ts
    const [user, settings, plants, plantActions, reminders, dailyBriefings, smartTips] = await Promise.all([
        User.findById(userId).select('-passwordHash -__v').lean(),
        UserSettings.findOne({ userId }).select('-__v').lean(),
        Plant.find({ userId }).select('-__v').lean(),
        PlantAction.find({ userId }).select('-__v').lean(),
        PlantReminder.find({ userId }).select('-__v').lean(),
        DailyBriefing.find({ userId }).select('-__v').lean(),
        SmartTip.find({ userId }).select('-__v').lean(),
    ]);
    return {
        exportedAt: new Date().toISOString(),
        format: 'growwatch-export-v2',
        user,
        settings,
        plants,
        plantActions,
        reminders,
        dailyBriefings,
        smartTips,
    };
```

- [ ] **Step 8: Edit `backend/src/services/smartTip.ts` (sensor input only — prompt rework is Task 6)**

- In `BriefingContext` delete the line `sensors: { … } | null;`.
- In `STUB_OVERVIEW` replace the whole function with:
```ts
const STUB_OVERVIEW = (ctx: BriefingContext): string => {
    if (ctx.locale === 'da') {
        const w = ctx.weather.current ? `${ctx.weather.current.conditionLabel}, ${ctx.weather.current.temperature}°C ude` : 'ingen vejrdata';
        return ctx.cycle === 'morning'
            ? `God morgen! ${w}. Plan dagens pasning derefter.`
            : `Aften-status: ${w}. Tjek planterne inden natten.`;
    }
    const w = ctx.weather.current ? `${ctx.weather.current.conditionLabel}, ${ctx.weather.current.temperature}°C outside` : 'no weather data';
    return ctx.cycle === 'morning'
        ? `Good morning! ${w}. Plan today's care accordingly.`
        : `Evening check-in: ${w}. Look in on the plants before nightfall.`;
};
```
- In `buildContext` delete `const sensors = await this.latestSensors(userId);` and change the return to `return { cycle, locale, weather, plants: briefingPlants };`.
- Delete the `latestSensors` method.
- In `backend/src/services/claudeLlmProvider.ts` `buildUserMessage`, delete the three lines `'Sensors:', JSON.stringify(ctx.sensors, null, 2), '',`.

- [ ] **Step 9: Edit `backend/src/index.ts`**

1. Replace lines 1–16 (imports) with:
```ts
import express, { Express, Request, Response } from 'express';
import { ApolloServer } from 'apollo-server-express';
import { createServer } from 'http';
import { buildSchema } from './graphql/schema';
import { setLlmProvider } from './resolvers';
import { StubLlmProvider } from './services/smartTip';
import { ClaudeLlmProvider } from './services/claudeLlmProvider';
import { startSmartTipScheduler } from './services/smartTipScheduler';
import { configurePush } from './services/pushSender';
import { startReminderScheduler, maybeTickFromRequest } from './services/reminderScheduler';
import { connectDB } from './db';
import { User, Plant, UserSettings } from './models';
import { hashPassword, verifyToken, signToken } from './auth';
import { OAuth2Client } from 'google-auth-library';
```
In `startServer`, replace the two lines `const superuserId = await seedAndMigrate();` and `setSuperuserId(superuserId);` with `await seedAndMigrate();` (`setSuperuserId` was deleted in Step 5; `seedAndMigrate` itself goes in Task 11).
2. In `seedAndMigrate`, the `Promise.all` that migrates legacy records: delete the `HourlySensorData.updateMany(...)` entry and the `hourlyMigrated` log line; destructure only `[plantsMigrated]`. Delete the whole `try { … } catch { … }` block that drops the legacy `hour` index.
3. In `startServer`: delete `await initPlantCache();` and `startHourlyAggregation();`.
4. Replace the GraphQL section:
```ts
    const schema = makeExecutableSchema({ typeDefs, resolvers });

    const wsServer = new WebSocketServer({ server: httpServer, path: '/graphql' });
    useServer({ schema }, wsServer);
```
with:
```ts
    const schema = buildSchema();
```
5. Delete `startShellyCloudPoller();`.

- [ ] **Step 10: Fix `backend/scripts/clear-db.ts`** (already broken: it imports a `Device` model that no longer exists)

Change the import to `import { User, Plant } from '../src/models';`, the warning text to `'⚠️  This will DELETE all users and plants.'`, and the delete block to:
```ts
    const [users, plants] = await Promise.all([
        User.deleteMany({}),
        Plant.deleteMany({}),
    ]);
    console.log(`🧹 Cleared:`);
    console.log(`     ${users.deletedCount}  users`);
    console.log(`     ${plants.deletedCount}  plants`);
```
Delete any remaining lines that reference `hourly` or `devices` variables in that file.

- [ ] **Step 11: Remove unused dependencies**

Run: `cd backend && npm uninstall ws graphql-ws graphql-subscriptions uuid chart.js ng2-charts @types/ws @types/uuid`
Then confirm nothing imports them:
Run: `grep -rnE "from '(ws|graphql-ws|graphql-subscriptions|uuid|chart.js|ng2-charts)" src scripts`
Expected: no output.
Check `cors`: run `grep -rn "from 'cors'" src` — if no output, also `npm uninstall cors @types/cors`.

- [ ] **Step 12: Edit `backend/.env.example`**

Delete the last two lines (`# Shelly Cloud — …` and `SHELLY_ENC_KEY=…`).
In `backend/package.json` change `"description"` to `"GrowWatch GraphQL API"` and `keywords` to `["graphql", "express", "typescript"]`.

- [ ] **Step 13: Verify**

Run: `cd backend && npm run build && npm test`
Expected: build exits 0; all tests PASS including `schema-removals.test.ts`.
Run: `grep -rniE "shelly|sensorStore|hourlySensor|lightUtils|pubsub" src scripts`
Expected: no output.

- [ ] **Step 14: Checkpoint.**

---

### Task 5: Remove `dailyLightHours` and sensor-only settings fields

**Files:**
- Modify: `backend/src/schema.ts`, `backend/src/resolvers.ts`, `backend/src/models.ts`
- Test: `backend/test/settings.test.ts`

- [ ] **Step 1: Write the failing test `backend/test/settings.test.ts`**

```ts
import { describe, expect, it } from 'vitest';
import { printSchema } from 'graphql';
import { buildSchema } from '../src/graphql/schema';
import { createUser, exec } from './helpers';

describe('settings + plant fields after sensor removal', () => {
    const sdl = printSchema(buildSchema());

    it.each(['dailyLightHours', 'tempMin', 'tempMax', 'humidityMin', 'humidityMax', 'digestTime', 'digestEnabled'])(
        'schema no longer exposes %s', (field) => {
            expect(sdl).not.toContain(field);
        },
    );

    it('still saves weather thresholds', async () => {
        const a = await createUser('a@test.dk');
        const res = await exec(`mutation { updateUserSettings(frostThreshold: 1, alertsEnabled: false) { frostThreshold alertsEnabled } }`, {}, a);
        expect(res.errors).toBeUndefined();
        expect(res.data.updateUserSettings).toEqual({ frostThreshold: 1, alertsEnabled: false });
        const read = await exec(`query { myUserSettings { frostThreshold alertsEnabled } }`, {}, a);
        expect(read.data.myUserSettings).toEqual({ frostThreshold: 1, alertsEnabled: false });
    });
});
```

- [ ] **Step 2: Run to see it fail**

Run: `cd backend && npx vitest run test/settings.test.ts` → Expected: the 7 `schema no longer exposes` cases FAIL.

- [ ] **Step 3: Schema edits (`backend/src/schema.ts`)**

- `type Plant`: delete `dailyLightHours: Int!`.
- `addPlant` and `updatePlant`: delete the `dailyLightHours: Int, ` argument.
- `type UserSettings`: delete `tempMin`, `tempMax`, `humidityMin`, `humidityMax`, `digestTime`, `digestEnabled`.
- `updateUserSettings(...)`: delete the same six arguments.

- [ ] **Step 4: Resolver edits (`backend/src/resolvers.ts`)**

- `mapPlant`: delete `dailyLightHours: doc.dailyLightHours ?? 12,`.
- `addPlant`: change the args destructure to `{ name, type, plantedDate, count, care }` with type `{ name: string; type: PlantType; plantedDate: string; count: number; care?: PlantCareInput }`, and the create call to `Plant.create({ name, type, plantedDate: new Date(plantedDate), count, monitored: true, code, userId: ctx.user.userId, care: care as any })`.
- `updatePlant`: same destructure change; `const update: any = { name, type, plantedDate: new Date(plantedDate), count };`.
- Add a settings mapper above `type Ctx` and use it in both `myUserSettings` and `updateUserSettings` (replacing their two duplicated `return { … }` literals):
```ts
function mapSettings(settings: any) {
    return {
        name: settings?.name ?? null,
        frostThreshold: settings?.frostThreshold ?? null,
        heatThreshold: settings?.heatThreshold ?? null,
        windThreshold: settings?.windThreshold ?? null,
        alertsEnabled: settings?.alertsEnabled ?? null,
        locale: settings?.locale ?? null,
        smartTipsEnabled: settings?.smartTipsEnabled ?? null,
        morningTipTime: settings?.morningTipTime ?? null,
        eveningTipTime: settings?.eveningTipTime ?? null,
        timezone: settings?.timezone ?? null,
        location: settings?.location
            ? { lat: settings.location.lat, lng: settings.location.lng, city: settings.location.city ?? null }
            : null,
    };
}
```
`myUserSettings` body becomes:
```ts
            if (!ctx.user) throw new Error('Unauthorized');
            const settings = await UserSettings.findOne({ userId: ctx.user.userId }).lean();
            return mapSettings(settings);
```
- `updateUserSettings`: delete the six fields from the `args` type, delete their six `apply(...)` lines, and end with `return mapSettings(settings);`.

- [ ] **Step 5: Model edits (`backend/src/models.ts`)**

- `IPlant`: delete `dailyLightHours: number;`; `plantSchema`: delete `dailyLightHours: { type: Number, required: true, default: 12 },`.
- `IUserSettings` and `userSettingsSchema`: delete `tempMin`, `tempMax`, `humidityMin`, `humidityMax`, `digestTime`, `digestEnabled`.

- [ ] **Step 6: Verify**

Run: `cd backend && npm run build && npm test` → all green.

- [ ] **Step 7: Checkpoint.**

---

### Task 6: AI features — no sensors, richer context, superuser only

**Files:**
- Modify: `backend/src/services/smartTip.ts`, `backend/src/services/claudeLlmProvider.ts`, `backend/src/services/smartTipScheduler.ts`, `backend/src/resolvers.ts`
- Test: `backend/test/ai.test.ts`

- [ ] **Step 1: Write the failing test `backend/test/ai.test.ts`**

```ts
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createUser, exec, firstError } from './helpers';
import { setLlmProvider } from '../src/resolvers';
import type { BriefingContext, LlmProvider } from '../src/services/smartTip';
import { PlantReminder } from '../src/models';

class CapturingProvider implements LlmProvider {
    readonly source = 'test';
    last: BriefingContext | null = null;
    async generateBriefing(ctx: BriefingContext) {
        this.last = ctx;
        return { overview: 'ok', plantTips: Object.fromEntries(ctx.plants.map(p => [p.id, 'tip'])) };
    }
}

describe('AI features', () => {
    let provider: CapturingProvider;

    beforeEach(() => {
        vi.stubGlobal('fetch', vi.fn(async () => ({ json: async () => ({}) })));
        provider = new CapturingProvider();
        setLlmProvider(provider);
    });
    afterEach(() => vi.unstubAllGlobals());

    it('rejects regular users', async () => {
        const u = await createUser('u@test.dk');
        expect(firstError(await exec(`query { dailyBriefing { id } }`, {}, u))).toBe('Forbidden: superuser only');
        expect(firstError(await exec(`query { smartTip(plantId: "x") { id } }`, {}, u))).toBe('Forbidden: superuser only');
        expect(firstError(await exec(`mutation { regenerateBriefing { id } }`, {}, u))).toBe('Forbidden: superuser only');
    });

    it('builds a sensor-free context with care plan and due reminders for superusers', async () => {
        const s = await createUser('s@test.dk', 'superuser');
        const added = await exec(
            `mutation { addPlant(name: "Sungold", type: TOMATO, plantedDate: "2026-04-01", count: 1, care: { waterFrequency: "twice_week" }) { id } }`,
            {}, s,
        );
        const plantId = added.data.addPlant.id;
        await PlantReminder.create({ plantId, userId: s.userId, actionType: 'water', intervalDays: 3, nextDueAt: new Date(Date.now() - 3600_000), enabled: true });

        const res = await exec(`mutation { regenerateBriefing { overview } }`, {}, s);
        expect(res.errors).toBeUndefined();
        expect(res.data.regenerateBriefing.overview).toBe('ok');

        const ctx = provider.last!;
        expect(ctx).not.toHaveProperty('sensors');
        expect(ctx.plants[0].care).toEqual({ waterFrequency: 'twice_week' });
        expect(ctx.dueReminders).toEqual([{ plantId, plantName: 'Sungold', actionType: 'water', overdueDays: 0 }]);
    });
});
```

- [ ] **Step 2: Run to see it fail**

Run: `cd backend && npx vitest run test/ai.test.ts` → Expected: FAIL (regular users currently get "Smart tips require a Plus subscription" or data; context lacks `care`/`dueReminders`).

- [ ] **Step 3: Extend the context types in `backend/src/services/smartTip.ts`**

Change the import line to:
```ts
import { SmartTip, PlantAction, Plant, DailyBriefing, BriefingCycle, UserSettings, AiUsage, PlantReminder } from '../models';
```
Replace `BriefingPlant` and `BriefingContext` with:
```ts
export interface BriefingPlant {
    id: string;
    name: string;
    type: string;
    ageWeeks: number;
    care: Record<string, string | number> | null;
    recentActions: { type: string; daysAgo: number; note?: string }[];
}

export interface BriefingReminder {
    plantId: string;
    plantName: string;
    actionType: string;
    overdueDays: number;
}

export interface BriefingContext {
    cycle: BriefingCycle;
    locale: 'en' | 'da';
    weather: { current: CurrentWeatherSnapshot | null; forecast3d: DailyForecastSnapshot[] };
    plants: BriefingPlant[];
    dueReminders: BriefingReminder[];
}
```

- [ ] **Step 4: Build the new context fields**

In `buildContext`, inside the plant loop, before `briefingPlants.push(...)` add:
```ts
            const careEntries = Object.entries((p as any).care ?? {})
                .filter(([, v]) => v !== null && v !== undefined && v !== '');
            const care = careEntries.length > 0 ? Object.fromEntries(careEntries) as Record<string, string | number> : null;
```
and add `care,` to the pushed object (after `ageWeeks,`).
After the loop, replace the `return` with:
```ts
        const DAY_MS = 24 * 60 * 60 * 1000;
        const names = new Map(briefingPlants.map(p => [p.id, p.name]));
        const reminders = await PlantReminder.find({ userId, enabled: true, nextDueAt: { $lte: new Date(now + DAY_MS) } }).lean();
        const dueReminders: BriefingReminder[] = reminders
            .filter(r => names.has(r.plantId))
            .map(r => ({
                plantId: r.plantId,
                plantName: names.get(r.plantId)!,
                actionType: r.actionType,
                overdueDays: Math.max(0, Math.floor((now - new Date(r.nextDueAt).getTime()) / DAY_MS)),
            }));

        return { cycle, locale, weather, plants: briefingPlants, dueReminders };
```

- [ ] **Step 5: Update the Claude prompt (`backend/src/services/claudeLlmProvider.ts`)**

Replace `SYSTEM_PROMPTS` with:
```ts
const SYSTEM_PROMPTS = {
    en: `You are a friendly, concise garden-care assistant for a hobby grower.
You will be given the current cycle (morning or evening), the local weather and 3-day forecast, the grower's active plants with their age, care plan and recent care actions, and any care reminders that are due.
Return ONLY valid JSON matching this exact shape:
{ "overview": "1-2 sentence garden-wide tip", "plantTips": { "<plantId>": "1-2 sentence plant-specific tip" } }
Tips should be specific, actionable, and reference the provided data when relevant. Mention due reminders when they matter.
Never invent plants. Only include plantTips entries for the plant IDs you were given.
No prose outside the JSON, no markdown fences.`,
    da: `Du er en venlig, kortfattet have-assistent for en hobbygartner.
Du modtager den aktuelle cyklus (morgen eller aften), lokalt vejr og 3-dages prognose, gartnerens aktive planter med alder, plejeplan og seneste pasningshandlinger, samt eventuelle plejepåmindelser, der er forfaldne.
Returnér KUN gyldig JSON i præcis denne form:
{ "overview": "1-2 sætninger om haven generelt", "plantTips": { "<plantId>": "1-2 sætninger specifikt for planten" } }
Råd skal være konkrete og handlingsorienterede og referere til de givne data, når det er relevant. Nævn forfaldne påmindelser, når de er vigtige.
Opfind aldrig planter. Inkluder kun plantTips-poster for de plante-ID'er, du har fået.
Ingen prosa uden for JSON, ingen markdown-fences.`,
};
```
In `buildUserMessage`, after the `'Plants:', JSON.stringify(ctx.plants, null, 2),` lines add:
```ts
        '',
        'Due reminders:',
        JSON.stringify(ctx.dueReminders, null, 2),
```

- [ ] **Step 6: Superuser-only resolvers (`backend/src/resolvers.ts`)**

Add next to `type Ctx`:
```ts
function requireSuperuser(ctx: Ctx): JwtPayload {
    if (!ctx.user) throw new Error('Unauthorized');
    if (ctx.user.role !== 'superuser') throw new Error('Forbidden: superuser only');
    return ctx.user;
}
```
- `smartTip`: replace the body with:
```ts
            const user = requireSuperuser(ctx);
            const doc = await SmartTip.findOne({ plantId, userId: user.userId }).lean();
            return doc ? mapSmartTip(doc) : null;
```
- `dailyBriefing`: replace `if (!ctx.user) throw new Error('Unauthorized');` with `const user = requireSuperuser(ctx);` and use `user.userId`.
- `regenerateBriefing`: replace the first five lines (auth + tier check) with `const user = requireSuperuser(ctx);`, and replace every `ctx.user.userId` in that resolver with `user.userId`.

- [ ] **Step 7: Scheduler runs for superusers only (`backend/src/services/smartTipScheduler.ts`)**

Replace the block from `// Restrict to paid tiers` through `const paidIds = …;` with:
```ts
    // AI features are superuser-only until the AI tier exists.
    const { User } = await import('../models');
    const userIds = candidates.map(c => c.userId);
    const allowed = await User.find({ _id: { $in: userIds }, role: 'superuser' }).select('_id').lean();
    const allowedIds = new Set(allowed.map((u: any) => u._id.toString()));
```
and change `if (!paidIds.has(s.userId)) continue;` to `if (!allowedIds.has(s.userId)) continue;`.

- [ ] **Step 8: Verify**

Run: `cd backend && npm run build && npm test` → all green.

- [ ] **Step 9: Checkpoint.**

---

## Phase C — Backend structure and new behaviour

### Task 7: Shared GraphQL helpers

**Files:**
- Create: `backend/src/graphql/context.ts`, `backend/src/graphql/dates.ts`, `backend/src/modules/reminders/schedule.ts`

- [ ] **Step 1: Create `backend/src/graphql/context.ts`**

```ts
import type { JwtPayload } from '../auth';

export interface Ctx {
    user: JwtPayload | null;
    ip?: string;
}

export function requireUser(ctx: Ctx): JwtPayload {
    if (!ctx.user) throw new Error('Unauthorized');
    return ctx.user;
}

export function requireSuperuser(ctx: Ctx): JwtPayload {
    const user = requireUser(ctx);
    if (user.role !== 'superuser') throw new Error('Forbidden: superuser only');
    return user;
}
```

- [ ] **Step 2: Create `backend/src/graphql/dates.ts`**

Move `dateAsString` verbatim from `resolvers.ts` (with its comment) and add `toIso`:
```ts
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
```

- [ ] **Step 3: Create `backend/src/modules/reminders/schedule.ts`**

Move `computeNextDueAt` verbatim from `resolvers.ts` (lines with the doc comment and function), prefixed with `export`.

- [ ] **Step 4: Verify** — `cd backend && npm run build` exits 0 (nothing imports the new files yet).

- [ ] **Step 5: Checkpoint.**

---

### Task 8: Split `resolvers.ts` and `schema.ts` into domain modules

This is a mechanical move. Resolver bodies are moved **verbatim** except for three systematic substitutions: `if (!ctx.user) throw new Error('Unauthorized');` → `const user = requireUser(ctx);` followed by `ctx.user.` → `user.`; superuser checks → `requireSuperuser(ctx)`; and imports. The characterization tests are the safety net; they must stay green.

**Files:**
- Create: `backend/src/modules/{auth,account,plants,reminders,settings,admin,ai}/typeDefs.ts` and `resolvers.ts`, `backend/test/schema-fields.test.ts`
- Modify: `backend/src/graphql/schema.ts`, `backend/src/index.ts`, `backend/src/services/smartTipScheduler.ts`, `backend/test/ai.test.ts`
- Delete: `backend/src/resolvers.ts`, `backend/src/schema.ts`

- [ ] **Step 0: Pin the API surface before moving anything — `backend/test/schema-fields.test.ts`**

```ts
import { describe, expect, it } from 'vitest';
import { buildSchema } from '../src/graphql/schema';

const QUERY_FIELDS = [
    'allUsers', 'dailyBriefing', 'exportMyData', 'me', 'myUserSettings', 'plantActions',
    'plantEvents', 'plantReminders', 'plants', 'smartTip', 'vapidPublicKey',
];
const MUTATION_FIELDS = [
    'addPlant', 'adminCreateUser', 'adminDeleteUser', 'adminUpdateUser', 'archivePlantWithSummary',
    'deleteMyAccount', 'disableAllReminders', 'logPlantAction', 'login', 'regenerateBriefing',
    'register', 'removePlant', 'removePlantAction', 'removePlantReminder', 'requestEmailVerification',
    'requestPasswordReset', 'resendVerificationEmail', 'resetPassword', 'setPlantArchived',
    'setPlantMonitored', 'setPlantReminder', 'setSubscriptionTier', 'snoozeReminder',
    'subscribeToPush', 'unsubscribeFromPush', 'updatePlant', 'updateUserSettings', 'verifyEmail',
];

describe('API surface', () => {
    const schema = buildSchema();
    it('exposes exactly the expected queries', () => {
        expect(Object.keys(schema.getQueryType()!.getFields()).sort()).toEqual([...QUERY_FIELDS].sort());
    });
    it('exposes exactly the expected mutations', () => {
        expect(Object.keys(schema.getMutationType()!.getFields()).sort()).toEqual([...MUTATION_FIELDS].sort());
    });
    it('has no subscriptions', () => {
        expect(schema.getSubscriptionType()).toBeFalsy();
    });
});
```
Run: `cd backend && npx vitest run test/schema-fields.test.ts` → Expected: PASS **before** the split (11 queries, 28 mutations). If it fails here, the list is wrong — fix the list to match the current schema, not the other way round. Task 9 adds `archivePlants` to `MUTATION_FIELDS`.

- [ ] **Step 1: Distribute the SDL**

Each `typeDefs.ts` has the shape:
```ts
import { gql } from 'graphql-tag';

export const typeDefs = gql`
  # types, enums, inputs owned by this module
  type Query { ... }
  type Mutation { ... }
`;
```
`makeExecutableSchema` merges same-named `Query`/`Mutation` across modules. Move each definition from `schema.ts` to exactly one module:

| Module | Types / enums / inputs | Query fields | Mutation fields |
|---|---|---|---|
| `auth` | `AuthPayload` | `me` | `login`, `register`, `requestPasswordReset`, `resetPassword`, `requestEmailVerification`, `resendVerificationEmail`, `verifyEmail` |
| `account` | — | `exportMyData` | `deleteMyAccount` |
| `plants` | `PlantType`, `PlantCare`, `PlantCareInput`, `HarvestSummary`, `HarvestSummaryInput`, `Plant`, `PlantActionType`, `PlantAction`, `PlantEventStatus`, `PlantEvent` | `plants`, `plantActions`, `plantEvents` | `addPlant`, `updatePlant`, `removePlant`, `setPlantMonitored`, `setPlantArchived`, `archivePlantWithSummary`, `logPlantAction`, `removePlantAction` |
| `reminders` | `ReminderActionType`, `PlantReminder`, `PushSubscriptionInput` | `plantReminders`, `vapidPublicKey` | `setPlantReminder`, `disableAllReminders`, `removePlantReminder`, `snoozeReminder`, `subscribeToPush`, `unsubscribeFromPush` |
| `settings` | `UserLocation`, `UserLocationInput`, `UserSettings` | `myUserSettings` | `updateUserSettings` |
| `admin` | `User` | `allUsers` | `setSubscriptionTier`, `adminCreateUser`, `adminUpdateUser`, `adminDeleteUser` |
| `ai` | `SmartTip`, `DailyBriefing` | `smartTip`, `dailyBriefing` | `regenerateBriefing` |

`account` has a `Query` and a `Mutation` with one field each — that is fine.

- [ ] **Step 2: Distribute the resolvers**

Each `resolvers.ts` exports `export const resolvers = { Query: { … }, Mutation: { … } };` (omit an empty `Query` or `Mutation` key). Move helpers with their only consumer:

| Module | Helpers moved into it | Notes |
|---|---|---|
| `auth` | `issueVerificationEmail` | imports `crypto`, `signToken/verifyPassword/hashPassword`, email sender |
| `account` | `cascadeDeleteUser` (exported), `exportUserData` (exported) | `deleteMyAccount` uses `cascadeDeleteUser` |
| `plants` | `mapPlant`, `PlantCareInput`, `HarvestSummaryInput`, `generatePlantCode`, `mapPlantAction` | imports `dateAsString`, `toIso` from `graphql/dates`; `computeNextDueAt` from `../reminders/schedule`; `PlantType` from `../../plantTypes` |
| `reminders` | `mapReminder` | imports `computeNextDueAt` from `./schedule` |
| `settings` | `mapSettings` | |
| `admin` | — | imports `cascadeDeleteUser` from `../account/resolvers` |
| `ai` | `smartTipService`, `setLlmProvider` (exported), `getSmartTipService` (exported), `mapSmartTip`, `mapBriefing` | imports `requireSuperuser` |

Use `requireUser` / `requireSuperuser` from `../../graphql/context` and type resolver context params as `ctx: Ctx`. In `mapPlantAction`, `mapSmartTip`, `mapBriefing` you may replace the inline `x instanceof Date ? x.toISOString() : String(...)` with `toIso(x)` — behaviour is identical.

- [ ] **Step 3: Assemble the schema (`backend/src/graphql/schema.ts`)**

Replace the file with:
```ts
import { makeExecutableSchema } from '@graphql-tools/schema';
import * as auth from '../modules/auth/typeDefs';
import * as authR from '../modules/auth/resolvers';
import * as account from '../modules/account/typeDefs';
import * as accountR from '../modules/account/resolvers';
import * as plants from '../modules/plants/typeDefs';
import * as plantsR from '../modules/plants/resolvers';
import * as reminders from '../modules/reminders/typeDefs';
import * as remindersR from '../modules/reminders/resolvers';
import * as settings from '../modules/settings/typeDefs';
import * as settingsR from '../modules/settings/resolvers';
import * as admin from '../modules/admin/typeDefs';
import * as adminR from '../modules/admin/resolvers';
import * as ai from '../modules/ai/typeDefs';
import * as aiR from '../modules/ai/resolvers';

export function buildSchema() {
    return makeExecutableSchema({
        typeDefs: [auth.typeDefs, account.typeDefs, plants.typeDefs, reminders.typeDefs, settings.typeDefs, admin.typeDefs, ai.typeDefs],
        resolvers: [authR.resolvers, accountR.resolvers, plantsR.resolvers, remindersR.resolvers, settingsR.resolvers, adminR.resolvers, aiR.resolvers],
    });
}
```

- [ ] **Step 4: Repoint importers**

- `backend/src/index.ts`: `import { setLlmProvider } from './resolvers';` → `import { setLlmProvider } from './modules/ai/resolvers';`
- `backend/src/services/smartTipScheduler.ts`: `import { getSmartTipService } from '../resolvers';` → `import { getSmartTipService } from '../modules/ai/resolvers';`
- `backend/test/ai.test.ts`: `from '../src/resolvers'` → `from '../src/modules/ai/resolvers'`

- [ ] **Step 5: Delete the monoliths**

Run (repo root): `rm backend/src/resolvers.ts backend/src/schema.ts`

- [ ] **Step 6: Verify nothing was lost**

Run: `cd backend && npm run build && npm test` → all green, including `schema-fields.test.ts` (proves no query or mutation was lost or duplicated in the move).
Run: `grep -rn "from '\.\./resolvers'\|from './resolvers'\|from './schema'" backend/src` → no output.

- [ ] **Step 7: Checkpoint.**

---

### Task 9: History backend — `archivedAt`, bulk archive, full cascade

**Files:**
- Modify: `backend/src/models.ts`, `backend/src/modules/plants/typeDefs.ts`, `backend/src/modules/plants/resolvers.ts`
- Test: `backend/test/history.test.ts`

- [ ] **Step 1: Write the failing test `backend/test/history.test.ts`**

```ts
import { describe, expect, it } from 'vitest';
import { createUser, exec } from './helpers';
import { PlantReminder, SmartTip } from '../src/models';

const ADD = `mutation($name: String!) { addPlant(name: $name, type: LETTUCE, plantedDate: "2026-04-01", count: 1) { id } }`;
const add = async (user: any, name: string) => (await exec(ADD, { name }, user)).data.addPlant.id as string;
const LIST = `query { plants(includeArchived: true) { id archived archivedAt } }`;

describe('history backend', () => {
    it('setPlantArchived sets archivedAt and restore clears it', async () => {
        const a = await createUser('a@test.dk');
        const id = await add(a, 'L1');
        const before = Date.now();
        const arch = await exec(`mutation($id: String!) { setPlantArchived(id: $id, archived: true) { archivedAt } }`, { id }, a);
        expect(new Date(arch.data.setPlantArchived.archivedAt).getTime()).toBeGreaterThanOrEqual(before - 1000);
        const restored = await exec(`mutation($id: String!) { setPlantArchived(id: $id, archived: false) { archivedAt } }`, { id }, a);
        expect(restored.data.setPlantArchived.archivedAt).toBeNull();
    });

    it('archivePlantWithSummary sets archivedAt', async () => {
        const a = await createUser('a@test.dk');
        const id = await add(a, 'L1');
        const res = await exec(
            `mutation($id: String!) { archivePlantWithSummary(id: $id, summary: { taste: 4, fertility: 3, recommendation: "yes" }) { archivedAt harvestSummary { taste } } }`,
            { id }, a,
        );
        expect(res.errors).toBeUndefined();
        expect(res.data.archivePlantWithSummary.archivedAt).toEqual(expect.any(String));
    });

    it('archivePlants archives only the caller\'s active plants and returns the count', async () => {
        const a = await createUser('a@test.dk');
        const b = await createUser('b@test.dk');
        const a1 = await add(a, 'L1');
        const a2 = await add(a, 'L2');
        const b1 = await add(b, 'B1');
        const res = await exec(`mutation($ids: [String!]!) { archivePlants(ids: $ids) }`, { ids: [a1, a2, b1, 'not-an-id'] }, a);
        expect(res.errors).toBeUndefined();
        expect(res.data.archivePlants).toBe(2);
        const mine = (await exec(LIST, {}, a)).data.plants;
        expect(mine.every((p: any) => p.archived && p.archivedAt)).toBe(true);
        const theirs = (await exec(LIST, {}, b)).data.plants;
        expect(theirs[0].archived).toBe(false);
        const again = await exec(`mutation($ids: [String!]!) { archivePlants(ids: $ids) }`, { ids: [a1] }, a);
        expect(again.data.archivePlants).toBe(0);
    });

    it('removePlant also deletes reminders and smart tips', async () => {
        const a = await createUser('a@test.dk');
        const id = await add(a, 'L1');
        await PlantReminder.create({ plantId: id, userId: a.userId, actionType: 'water', intervalDays: 2, nextDueAt: new Date(), enabled: true });
        await SmartTip.create({ plantId: id, userId: a.userId, text: 't', source: 'stub', generatedAt: new Date() });
        await exec(`mutation($id: String!) { removePlant(id: $id) }`, { id }, a);
        expect(await PlantReminder.countDocuments({ plantId: id })).toBe(0);
        expect(await SmartTip.countDocuments({ plantId: id })).toBe(0);
    });
});
```
(If `SmartTip.create` fails validation because of a required field this test doesn't set, read `smartTipSchema` in `models.ts` and add that field to the test's create call — don't change the schema.)

- [ ] **Step 2: Run to see it fail**

Run: `cd backend && npx vitest run test/history.test.ts` → Expected: FAIL (`archivedAt` / `archivePlants` unknown).

- [ ] **Step 3: Model**

In `backend/src/models.ts`: `IPlant` add `archivedAt?: Date | null;`; `plantSchema` add `archivedAt: { type: Date, default: null },` after `archived`.

- [ ] **Step 4: SDL (`modules/plants/typeDefs.ts`)**

In `type Plant` add `archivedAt: String` after `archived: Boolean!`. In `type Mutation` add:
```graphql
    archivePlants(ids: [String!]!): Int!
```

- [ ] **Step 5: Resolvers (`modules/plants/resolvers.ts`)**

- Add `import mongoose from 'mongoose';` and add `PlantReminder, SmartTip` to the models import.
- `mapPlant`: after `archived: doc.archived ?? false,` add `archivedAt: doc.archivedAt ? dateAsString(doc.archivedAt) : null,`.
- `archivePlantWithSummary`: create `const now = new Date();` before the update, add `archivedAt: now,` beside `archived: true,`, and use `archivedAt: now` inside `harvestSummary`.
- `setPlantArchived`: change the update `{ archived }` to `{ archived, archivedAt: archived ? new Date() : null }`.
- `removePlant`: replace the cascade line with:
```ts
            await Promise.all([
                PlantAction.deleteMany({ plantId: id, userId: user.userId }),
                PlantReminder.deleteMany({ plantId: id, userId: user.userId }),
                SmartTip.deleteMany({ plantId: id, userId: user.userId }),
            ]);
```
and fix the comment above it to `// Cascade: remove the plant's action log, reminders and cached tip`.
- Add to `Mutation`:
```ts
        archivePlants: async (_: any, { ids }: { ids: string[] }, ctx: Ctx) => {
            const user = requireUser(ctx);
            const validIds = ids.filter(id => mongoose.isValidObjectId(id));
            if (validIds.length === 0) return 0;
            const result = await Plant.updateMany(
                { _id: { $in: validIds }, userId: user.userId, archived: { $ne: true } },
                { $set: { archived: true, archivedAt: new Date() } },
            );
            return result.modifiedCount;
        },
```

- [ ] **Step 6: Update the API-surface test**

In `backend/test/schema-fields.test.ts` add `'archivePlants'` to `MUTATION_FIELDS`.

- [ ] **Step 7: Verify**

Run: `cd backend && npm run build && npm test` → all green.

- [ ] **Step 8: Checkpoint.**

---

### Task 10: Rate limiting, CORS allowlist, required JWT secret

**Files:**
- Create: `backend/src/security/rateLimit.ts`, `backend/src/security/cors.ts`
- Modify: `backend/src/auth.ts`, `backend/src/modules/auth/resolvers.ts`, `backend/src/index.ts`, `backend/test/setup.ts`, `frontend/api/graphql.js`, `frontend/api/auth/google.js`, `frontend/public/i18n/en.json`, `frontend/public/i18n/da.json`
- Test: `backend/test/security.test.ts`

- [ ] **Step 1: Write the failing tests `backend/test/security.test.ts`**

```ts
import { describe, expect, it } from 'vitest';
import { RateLimiter } from '../src/security/rateLimit';
import { allowedOrigins } from '../src/security/cors';
import { resolveJwtSecret } from '../src/auth';
import { exec, firstError } from './helpers';

describe('RateLimiter', () => {
    it('allows max hits per window then blocks until the window resets', () => {
        let t = 0;
        const rl = new RateLimiter(2, 1000, () => t);
        expect(rl.hit('k')).toBe(true);
        expect(rl.hit('k')).toBe(true);
        expect(rl.hit('k')).toBe(false);
        expect(rl.hit('other')).toBe(true);
        t = 1000;
        expect(rl.hit('k')).toBe(true);
    });
});

describe('login rate limit', () => {
    it('returns auth.tooManyAttempts after 10 attempts from one IP', async () => {
        const q = `mutation { login(email: "nobody@test.dk", password: "x") { token } }`;
        for (let i = 0; i < 10; i++) {
            expect(firstError(await exec(q, {}, null, '1.2.3.4'))).toBe('auth.userNotFound');
        }
        expect(firstError(await exec(q, {}, null, '1.2.3.4'))).toBe('auth.tooManyAttempts');
        expect(firstError(await exec(q, {}, null, '5.6.7.8'))).toBe('auth.userNotFound');
    });
});

describe('allowedOrigins', () => {
    it('merges CORS_ORIGINS with native/dev defaults', () => {
        const list = allowedOrigins({ CORS_ORIGINS: 'https://growwatch.dk, https://www.growwatch.dk' } as any);
        expect(list).toEqual(expect.arrayContaining([
            'https://growwatch.dk', 'https://www.growwatch.dk',
            'http://localhost:4200', 'capacitor://localhost', 'https://localhost',
        ]));
    });
});

describe('resolveJwtSecret', () => {
    it('throws in production without JWT_SECRET', () => {
        expect(() => resolveJwtSecret({ NODE_ENV: 'production' } as any)).toThrow('JWT_SECRET must be set in production');
    });
    it('uses the env value when set', () => {
        expect(resolveJwtSecret({ NODE_ENV: 'production', JWT_SECRET: 's3cret' } as any)).toBe('s3cret');
    });
    it('falls back to a dev secret outside production', () => {
        expect(resolveJwtSecret({} as any)).toBe('growwatch-dev-secret-change-in-prod');
    });
});
```

- [ ] **Step 2: Run to see it fail**

Run: `cd backend && npx vitest run test/security.test.ts` → Expected: FAIL (modules missing).

- [ ] **Step 3: Create `backend/src/security/rateLimit.ts`**

```ts
interface Bucket { count: number; resetAt: number }

/** Fixed-window in-memory limiter. Single-instance only (Railway runs one). */
export class RateLimiter {
    private buckets = new Map<string, Bucket>();

    constructor(private max: number, private windowMs: number, private now: () => number = Date.now) {}

    /** Records a hit; returns false when the key is over its limit for the current window. */
    hit(key: string): boolean {
        const t = this.now();
        const bucket = this.buckets.get(key);
        if (!bucket || bucket.resetAt <= t) {
            this.buckets.set(key, { count: 1, resetAt: t + this.windowMs });
            this.sweep(t);
            return true;
        }
        bucket.count++;
        return bucket.count <= this.max;
    }

    reset(): void {
        this.buckets.clear();
    }

    private sweep(t: number): void {
        if (this.buckets.size < 10_000) return;
        for (const [key, b] of this.buckets) if (b.resetAt <= t) this.buckets.delete(key);
    }
}

export const authLimiter = new RateLimiter(10, 15 * 60 * 1000);

export function enforceAuthLimit(scope: string, ip: string | undefined): void {
    if (!authLimiter.hit(`${scope}:${ip ?? 'unknown'}`)) throw new Error('auth.tooManyAttempts');
}
```

- [ ] **Step 4: Create `backend/src/security/cors.ts`**

```ts
// Native shells (Capacitor) and local dev always need access.
const DEFAULT_ORIGINS = ['http://localhost:4200', 'http://localhost', 'https://localhost', 'capacitor://localhost'];

export function allowedOrigins(env: NodeJS.ProcessEnv = process.env): string[] {
    const fromEnv = (env.CORS_ORIGINS ?? '').split(',').map(s => s.trim()).filter(Boolean);
    return [...new Set([...fromEnv, ...DEFAULT_ORIGINS])];
}
```

- [ ] **Step 5: JWT secret (`backend/src/auth.ts`)**

Replace line 4 with:
```ts
export function resolveJwtSecret(env: NodeJS.ProcessEnv = process.env): string {
    if (env.JWT_SECRET) return env.JWT_SECRET;
    if (env.NODE_ENV === 'production') throw new Error('JWT_SECRET must be set in production');
    return 'growwatch-dev-secret-change-in-prod';
}

const JWT_SECRET = resolveJwtSecret();
```

- [ ] **Step 6: Apply the limiter in `modules/auth/resolvers.ts`**

Add `import { enforceAuthLimit } from '../../security/rateLimit';` and make the first line of each of these resolvers (they take `ctx` as third param — add `ctx: Ctx` where missing):
- `login`: `enforceAuthLimit('login', ctx.ip);`
- `register`: `enforceAuthLimit('register', ctx.ip);`
- `requestPasswordReset`: `enforceAuthLimit('reset', ctx.ip);`
- `resendVerificationEmail`: `enforceAuthLimit('verify', ctx.ip);`

- [ ] **Step 7: Reset the limiter between tests (`backend/test/setup.ts`)**

Add `import { authLimiter } from '../src/security/rateLimit';` and inside `afterEach` add `authLimiter.reset();` as the first line.

- [ ] **Step 8: Wire into `backend/src/index.ts`**

- Add imports:
```ts
import { authLimiter } from './security/rateLimit';
import { allowedOrigins } from './security/cors';
```
- Right after `const app: Express = express();` add:
```ts
    // Behind Railway's proxy (and Vercel's for /api/*): take the client IP from X-Forwarded-For.
    app.set('trust proxy', true);
```
- At the top of the `/auth/google` handler's `try {` add:
```ts
            if (!authLimiter.hit(`google:${req.ip}`)) {
                res.status(429).json({ error: 'Too many attempts' });
                return;
            }
```
- Apollo context: change both `return { user: null };` to `return { user: null, ip: req.ip };` and `return { user };` to `return { user, ip: req.ip };`.
- `applyMiddleware` cors: change `cors: { origin: true, credentials: true }` to `cors: { origin: allowedOrigins(), credentials: true }`.

- [ ] **Step 9: Forward the client IP through Vercel**

In `frontend/api/graphql.js` headers object, add after the authorization spread:
```js
        ...(req.headers['x-forwarded-for'] && { 'x-forwarded-for': req.headers['x-forwarded-for'] }),
```
In `frontend/api/auth/google.js` change `headers: { 'content-type': 'application/json' },` to:
```js
      headers: {
        'content-type': 'application/json',
        ...(req.headers['x-forwarded-for'] && { 'x-forwarded-for': req.headers['x-forwarded-for'] }),
      },
```

- [ ] **Step 10: Translations**

In `frontend/public/i18n/en.json` under `"auth"` add `"tooManyAttempts": "Too many attempts. Please wait 15 minutes and try again."`.
In `frontend/public/i18n/da.json` under `"auth"` add `"tooManyAttempts": "For mange forsøg. Vent 15 minutter, og prøv igen."`.

- [ ] **Step 11: Env example**

Append to `backend/.env.example`:
```
# Required in production (boot fails without it). Long random string.
# JWT_SECRET=

# Comma-separated browser origins allowed to call the API directly.
# Native app and localhost origins are always allowed.
# CORS_ORIGINS=https://growwatch.dk,https://www.growwatch.dk
```

- [ ] **Step 12: Verify**

Run: `cd backend && npm run build && npm test` → all green.

- [ ] **Step 13: Checkpoint.**

---

### Task 11: Remove boot migrations and superuser auto-seed; add scripts

**Files:**
- Create: `backend/src/migrations/plantJournal.ts`, `backend/scripts/migrate-plant-journal.ts`, `backend/scripts/create-superuser.ts`
- Modify: `backend/src/index.ts`
- Test: `backend/test/migration.test.ts`

- [ ] **Step 1: Write the failing test `backend/test/migration.test.ts`**

```ts
import { describe, expect, it } from 'vitest';
import mongoose from 'mongoose';
import { migratePlantJournal } from '../src/migrations/plantJournal';
import { Plant, UserSettings } from '../src/models';

async function seed() {
    const plants = Plant.collection;
    const summaryAt = new Date('2026-07-10T10:00:00Z');
    const updatedAt = new Date('2026-08-01T10:00:00Z');
    const existingAt = new Date('2026-06-01T10:00:00Z');
    await plants.insertMany([
        { name: 'withSummary', archived: true, harvestSummary: { archivedAt: summaryAt }, updatedAt, dailyLightHours: 12 },
        { name: 'plainArchived', archived: true, updatedAt, dailyLightHours: 14 },
        { name: 'alreadyDated', archived: true, archivedAt: existingAt, updatedAt },
        { name: 'active', archived: false, updatedAt, dailyLightHours: 12 },
    ]);
    await UserSettings.collection.insertOne({ userId: 'u1', tempMin: 10, digestEnabled: true, frostThreshold: 2 });
    await mongoose.connection.db!.collection('hourlysensordatas').insertOne({ x: 1 });
    return { summaryAt, updatedAt, existingAt };
}

describe('migratePlantJournal', () => {
    it('dry run reports without changing anything', async () => {
        await seed();
        const report = await migratePlantJournal({ dryRun: true });
        expect(report).toEqual({ archivedAtBackfilled: 2, plantFieldsUnset: 3, settingsFieldsUnset: 1, droppedCollections: ['hourlysensordatas'] });
        expect(await Plant.collection.countDocuments({ dailyLightHours: { $exists: true } })).toBe(3);
    });

    it('backfills archivedAt, unsets removed fields, drops sensor collections, and is idempotent', async () => {
        const { summaryAt, updatedAt, existingAt } = await seed();
        await migratePlantJournal({ dryRun: false });

        const byName = async (name: string) => Plant.collection.findOne({ name });
        expect((await byName('withSummary'))!.archivedAt).toEqual(summaryAt);
        expect((await byName('plainArchived'))!.archivedAt).toEqual(updatedAt);
        expect((await byName('alreadyDated'))!.archivedAt).toEqual(existingAt);
        expect((await byName('active'))!.archivedAt).toBeUndefined();
        expect(await Plant.collection.countDocuments({ dailyLightHours: { $exists: true } })).toBe(0);

        const s = await UserSettings.collection.findOne({ userId: 'u1' });
        expect(s).not.toHaveProperty('tempMin');
        expect(s).not.toHaveProperty('digestEnabled');
        expect(s!.frostThreshold).toBe(2);

        const names = (await mongoose.connection.db!.listCollections().toArray()).map(c => c.name);
        expect(names).not.toContain('hourlysensordatas');

        const second = await migratePlantJournal({ dryRun: false });
        expect(second).toEqual({ archivedAtBackfilled: 0, plantFieldsUnset: 0, settingsFieldsUnset: 0, droppedCollections: [] });
    });
});
```

- [ ] **Step 2: Run to see it fail**

Run: `cd backend && npx vitest run test/migration.test.ts` → Expected: FAIL (module missing).

- [ ] **Step 3: Create `backend/src/migrations/plantJournal.ts`**

```ts
import mongoose from 'mongoose';
import { Plant, UserSettings } from '../models';

export interface MigrationReport {
    archivedAtBackfilled: number;
    plantFieldsUnset: number;
    settingsFieldsUnset: number;
    droppedCollections: string[];
}

const SENSOR_COLLECTIONS = ['hourlysensordatas', 'shellydevices', 'shellyaccounts', 'devices'];
const REMOVED_SETTINGS_FIELDS = ['tempMin', 'tempMax', 'humidityMin', 'humidityMax', 'digestTime', 'digestEnabled'];

export async function migratePlantJournal(opts: { dryRun: boolean }): Promise<MigrationReport> {
    const db = mongoose.connection.db!;
    const plants = Plant.collection;
    const settings = UserSettings.collection;

    const undated = await plants
        .find({ archived: true, $or: [{ archivedAt: { $exists: false } }, { archivedAt: null }] })
        .project({ harvestSummary: 1, updatedAt: 1 })
        .toArray();
    if (!opts.dryRun) {
        for (const p of undated) {
            const at = p.harvestSummary?.archivedAt ?? p.updatedAt ?? new Date();
            await plants.updateOne({ _id: p._id }, { $set: { archivedAt: at } });
        }
    }

    const plantFilter = { dailyLightHours: { $exists: true } };
    const plantFieldsUnset = opts.dryRun
        ? await plants.countDocuments(plantFilter)
        : (await plants.updateMany(plantFilter, { $unset: { dailyLightHours: '' } })).modifiedCount;

    const settingsFilter = { $or: REMOVED_SETTINGS_FIELDS.map(f => ({ [f]: { $exists: true } })) };
    const settingsUnset = Object.fromEntries(REMOVED_SETTINGS_FIELDS.map(f => [f, '']));
    const settingsFieldsUnset = opts.dryRun
        ? await settings.countDocuments(settingsFilter)
        : (await settings.updateMany(settingsFilter, { $unset: settingsUnset })).modifiedCount;

    const existing = (await db.listCollections({}, { nameOnly: true }).toArray()).map(c => c.name);
    const droppedCollections = SENSOR_COLLECTIONS.filter(n => existing.includes(n));
    if (!opts.dryRun) {
        for (const name of droppedCollections) await db.dropCollection(name);
    }

    return { archivedAtBackfilled: undated.length, plantFieldsUnset, settingsFieldsUnset, droppedCollections };
}
```
Note: after a real run the second run must report `archivedAtBackfilled: 0`; the test enforces it.

- [ ] **Step 4: Run the migration test**

Run: `cd backend && npx vitest run test/migration.test.ts` → Expected: PASS.

- [ ] **Step 5: Create `backend/scripts/migrate-plant-journal.ts`**

```ts
/**
 * One-off data migration for the plant-journal refactor. Idempotent.
 *
 * Usage:
 *   cd backend
 *   npx ts-node scripts/migrate-plant-journal.ts --dry-run
 *   npx ts-node scripts/migrate-plant-journal.ts
 *
 * Targets MONGODB_URI. For production, set it first:
 *   $env:MONGODB_URI="<railway-mongo-uri>"
 */
import mongoose from 'mongoose';
import { connectDB } from '../src/db';
import { migratePlantJournal } from '../src/migrations/plantJournal';

async function main() {
    const dryRun = process.argv.includes('--dry-run');
    const uri = process.env.MONGODB_URI || '<default local>';
    console.log(`🗄️  Target: ${uri.replace(/\/\/[^:]+:[^@]+@/, '//<creds-hidden>@')}`);
    console.log(dryRun ? '🔍 Dry run — no changes will be written' : '✍️  Applying changes');
    await connectDB();
    const report = await migratePlantJournal({ dryRun });
    console.log(`   archivedAt backfilled:      ${report.archivedAtBackfilled}`);
    console.log(`   plants with dailyLightHours: ${report.plantFieldsUnset}`);
    console.log(`   settings with removed fields: ${report.settingsFieldsUnset}`);
    console.log(`   collections to drop:        ${report.droppedCollections.join(', ') || '—'}`);
    await mongoose.disconnect();
}

main().catch(err => {
    console.error(err);
    process.exit(1);
});
```

- [ ] **Step 6: Create `backend/scripts/create-superuser.ts`**

```ts
/**
 * Create a superuser on a fresh database, or promote an existing account.
 * When the email already exists, its password is NOT changed.
 *
 * Usage:
 *   cd backend
 *   npx ts-node scripts/create-superuser.ts you@example.com "long-password"
 */
import mongoose from 'mongoose';
import { connectDB } from '../src/db';
import { User } from '../src/models';
import { hashPassword } from '../src/auth';

async function main() {
    const [emailArg, password] = process.argv.slice(2);
    if (!emailArg || !password || password.length < 8) {
        console.error('Usage: npx ts-node scripts/create-superuser.ts <email> <password>   (password ≥ 8 chars)');
        process.exit(1);
    }
    const email = emailArg.trim().toLowerCase();
    await connectDB();
    const existing = await User.findOne({ email });
    if (existing) {
        existing.role = 'superuser';
        existing.subscriptionTier = 'pro';
        existing.emailVerified = true;
        await existing.save();
        console.log(`⬆️  Promoted existing user ${email} to superuser (password unchanged)`);
    } else {
        await User.create({ email, passwordHash: await hashPassword(password), role: 'superuser', subscriptionTier: 'pro', emailVerified: true });
        console.log(`✅ Created superuser ${email}`);
    }
    await mongoose.disconnect();
}

main().catch(err => {
    console.error(err);
    process.exit(1);
});
```
(`subscriptionTier: 'pro'` matches the existing admin rule "superusers are always Pro".)

- [ ] **Step 7: Strip boot migrations from `backend/src/index.ts`**

- Delete the entire `seedAndMigrate` function and its call in `startServer`.
- Remove now-unused imports: `User, Plant, UserSettings` from `./models` (keep `User` — it is used by `/auth/google`), and `hashPassword` from `./auth`. The models import becomes `import { User } from './models';` and the auth import `import { verifyToken, signToken } from './auth';`.

- [ ] **Step 8: Verify**

Run: `cd backend && npm run build && npm test` → all green.
Run: `grep -n "test1234\|seedAndMigrate\|updateMany" backend/src/index.ts` → no output.

- [ ] **Step 9: Checkpoint.**

---

## Phase D — Frontend

> The frontend does **not** compile from Task 12 until Task 16 Step 8 (deleted services, `dailyLightHours`, and the not-yet-created History page are still referenced). Verify the build only where a step says so.

### Task 12: Delete sensor, Shelly, tier, alerts, digest and upgrade code

**Files:**
- Delete: see "Frontend — deleted" in the file map
- Modify: `frontend/src/app/app.routes.ts`, `frontend/src/app/core/services/graphql-client.service.ts`, `frontend/src/app/app.config.ts`, `frontend/src/environments/environment.ts`, `frontend/src/environments/environment.prod.ts`, `frontend/scripts/set-env.js`, `frontend/package.json`, `frontend/src/app/shared/components/shell/shell.component.ts`, `frontend/src/app/shared/components/atoms/icon.component.ts`

- [ ] **Step 1: Delete files**

Run (repo root):
```
rm -r frontend/src/app/core/services/sensor.service.ts frontend/src/app/core/services/shelly.service.ts frontend/src/app/core/services/tier.service.ts frontend/src/app/core/guards/tier.guard.ts frontend/src/app/features/temperature frontend/src/app/features/humidity frontend/src/app/features/alerts frontend/src/app/features/digest frontend/src/app/features/upgrade frontend/src/app/features/settings/shelly-connect.component.ts frontend/src/app/features/settings/shelly-setup.component.ts frontend/src/app/shared/components/atoms/sensor-card.component.ts frontend/src/app/shared/components/atoms/sparkline.component.ts frontend/src/app/shared/pipes/sensor-format.pipe.ts
```
Then: `grep -rln "sparkline\|SensorFormatPipe\|sensor-format" frontend/src/app` → Expected: no output. If anything matches, stop and report it.

- [ ] **Step 2: Routes (`frontend/src/app/app.routes.ts`)**

- Delete `import { tierGuard } from './core/guards/tier.guard';`.
- Delete the route objects for `temperature`, `humidity`, `upgrade`, `digest`, `alerts`, `settings/shelly-setup`.
- `forecast`: delete its `canActivate: [tierGuard('plus')],` line.
- Add after the `calendar` route:
```ts
      {
        path: 'history',
        loadComponent: () => import('./features/history/history.component').then(m => m.HistoryComponent),
      },
```

- [ ] **Step 3: HTTP-only Apollo client (`core/services/graphql-client.service.ts`)**

Replace the file with:
```ts
import { Injectable } from '@angular/core';
import { HttpLink } from 'apollo-angular/http';
import { ApolloClient, InMemoryCache } from '@apollo/client/core';
import { environment } from '../../../environments/environment';

@Injectable({ providedIn: 'root' })
export class GraphQLClientService {
  readonly client: ApolloClient;

  constructor(httpLink: HttpLink) {
    this.client = new ApolloClient({
      link: httpLink.create({ uri: environment.backendHttpUrl }),
      cache: new InMemoryCache(),
    });
  }
}
```

- [ ] **Step 4: Environments**

- `src/environments/environment.ts`: delete the `backendWsUrl: …,` line.
- `src/environments/environment.prod.ts`: delete the `backendWsUrl: …,` line.
- `scripts/set-env.js`: replace the file with:
```js
const fs = require('fs');
const path = require('path');

const googleClientId = process.env.GOOGLE_CLIENT_ID || '';

// HTTP goes through the Vercel API function (/api/graphql), which proxies to Railway.
const content = `// Generated by scripts/set-env.js at build time — do not edit manually
export const environment = {
  production: true,
  backendHttpUrl: '/api/graphql',
  googleClientId: '${googleClientId}'
};
`;

const dest = path.join(__dirname, '../src/environments/environment.prod.ts');
fs.writeFileSync(dest, content, 'utf8');
console.log('✅ environment.prod.ts generated');
```

- [ ] **Step 5: Charts are no longer used**

In `src/app/app.config.ts` delete `import { provideCharts, withDefaultRegisterables } from 'ng2-charts';` and the `provideCharts(withDefaultRegisterables()),` provider.
Run: `cd frontend && grep -rn "chart.js\|ng2-charts\|graphql-ws\|GraphQLWsLink" src` → Expected: no output.
Run: `cd frontend && npm uninstall chart.js ng2-charts graphql-ws`

- [ ] **Step 6: Archive icon (`shared/components/atoms/icon.component.ts`)**

In the `IconName` union's `// Nav` line add `| 'archive'`. In the template, after the `@case ('alerts') { … }` block add:
```html
        @case ('archive') {
          <rect x="2" y="3" width="20" height="5" rx="1"/>
          <path d="M4 8v11a2 2 0 002 2h12a2 2 0 002-2V8"/>
          <line x1="10" y1="12" x2="14" y2="12"/>
        }
```

- [ ] **Step 7: Navigation (`shared/components/shell/shell.component.ts`)**

Replace `navItems` with:
```ts
  navItems = [
    { path: '/',         label: 'Home',     icon: 'home'     as const },
    { path: '/plants',   label: 'Plants',   icon: 'plants'   as const },
    { path: '/calendar', label: 'Calendar', icon: 'calendar' as const },
    { path: '/history',  label: 'History',  icon: 'archive'  as const },
  ];
```
and change the comment `// Mobile bottom nav: insert Admin between Alerts and Settings for superusers` to `// Mobile bottom nav: insert Admin before Settings for superusers`.

- [ ] **Step 8: No build yet** — continue to Task 13.

---

### Task 13: AuthService role helpers, settings service, settings page, admin, plant detail

**Files:**
- Modify: `frontend/src/app/core/services/auth.service.ts`, `frontend/src/app/core/services/user-settings.service.ts`, `frontend/src/app/features/settings/settings.component.ts`, `frontend/src/app/features/admin/admin.component.ts`, `frontend/src/app/features/plants/plant-detail.component.ts`

- [ ] **Step 1: Role helpers (`core/services/auth.service.ts`)**

Directly after `readonly isAuthenticated = computed(() => this._user() !== null);` add:
```ts
  readonly isSuperuser = computed(() => this._user()?.role === 'superuser');
  readonly isDemo = computed(() => this._user()?.role === 'demo');
```

- [ ] **Step 2: Settings service (`core/services/user-settings.service.ts`)**

Remove every member, signal, computed, setter, query field, mutation variable/argument/selection and `loadFromBackend`/`persist` assignment for: `tempMin`, `tempMax`, `humidityMin`, `humidityMax`, `digestTime`, `digestEnabled`. Concretely delete:
- constants `DEFAULT_TEMP_MIN`, `DEFAULT_TEMP_MAX`, `DEFAULT_HUMIDITY_MIN`, `DEFAULT_HUMIDITY_MAX`, `DEFAULT_DIGEST_TIME`, `DEFAULT_DIGEST_ENABLED`;
- signals `tempMin`, `tempMax`, `humidityMin`, `humidityMax`, `digestTime`, `digestEnabled`;
- computeds `effectiveTempMin`, `effectiveTempMax`, `effectiveHumidityMin`, `effectiveHumidityMax`, `effectiveDigestTime`, `effectiveDigestEnabled`;
- the matching `.set(null)` lines in the logout branch of the constructor effect;
- the six fields in both inline result types, in the `MyUserSettings` query selection, in the mutation variable list, argument list and selection, and the six `this.x.set(s.x)` lines in both `loadFromBackend` and `persist`;
- setters `setTempMin`, `setTempMax`, `setHumidityMin`, `setHumidityMax`, `setDigestTime`, `setDigestEnabled`;
- methods `resetTempRange`, `resetHumidityRange`, `isTempOutOfRange`;
- the six fields from the `persist(args: { … })` parameter type.

Replace the doc comment at the top of the class with:
```ts
/**
 * Per-user preferences persisted in a dedicated UserSettings collection.
 * Loaded on app initializer; mutations write through to the backend.
 * `null` for any field = "use default".
 */
```
After editing, the GraphQL selection in both operations must read exactly:
```
              name frostThreshold heatThreshold windThreshold
              alertsEnabled locale
              smartTipsEnabled morningTipTime eveningTipTime timezone
              location { lat lng city }
```
and the mutation header:
```
          mutation UpdateUserSettings(
            $name: String,
            $frostThreshold: Float, $heatThreshold: Float, $windThreshold: Float,
            $alertsEnabled: Boolean,
            $locale: String,
            $smartTipsEnabled: Boolean, $morningTipTime: String, $eveningTipTime: String,
            $timezone: String,
            $location: UserLocationInput
          ) {
            updateUserSettings(
              name: $name,
              frostThreshold: $frostThreshold, heatThreshold: $heatThreshold, windThreshold: $windThreshold,
              alertsEnabled: $alertsEnabled,
              locale: $locale,
              smartTipsEnabled: $smartTipsEnabled, morningTipTime: $morningTipTime, eveningTipTime: $eveningTipTime,
              timezone: $timezone,
              location: $location
            ) {
```
Run: `grep -nE "tempM|humidityM|digest" frontend/src/app/core/services/user-settings.service.ts` → Expected: no output.

- [ ] **Step 3: Settings page template (`features/settings/settings.component.ts`)**

Delete these template blocks (identified by their HTML comments / content):
1. In `<!-- Notifications -->`: the first row `<div class="flex items-center gap-3 p-4 border-b border-gray-100">` containing `settings.dailyDigest` (through its closing `</div>` after the toggle button).
2. The whole `<!-- Digest time -->` block (`<div class="mb-5">…</div>`).
3. The whole `<!-- Subscription — hidden for demo accounts -->` `@if (tier.canSeeSubscription()) { … }` block.
4. The whole `<!-- Temperature range -->` `@if (tier.canSeeSensors()) { … }` block.
5. The whole `<!-- Humidity range -->` `@if (tier.canSeeSensors()) { … }` block.
6. The whole `<!-- Shelly setup — Pro only … -->` `@if (tier.canSeeSensors()) { … }` block.
7. In `<!-- About -->`: the third row containing `settings.dataInterval`; also remove `border-b border-gray-100` from the class of the `settings.version` row so it is the last row.

Then:
- `<!-- Weather warnings -->`: remove the wrapping `@if (tier.canSeeWeatherWarnings()) {` line and its matching closing `}` (keep the content).
- `<!-- Smart tips -->`: change `@if (tier.canSeeAi()) {` to `@if (auth.isSuperuser()) {`.
- Both `@if (!tier.isDemo()) {` → `@if (!auth.isDemo()) {`.

- [ ] **Step 4: Settings page class**

- Imports: delete `import { TierService } …`; change `import { Router, RouterLink } from '@angular/router';` → delete the line; component `imports` becomes `[FormsModule, IconComponent, TranslocoDirective]`.
- Delete `private router = inject(Router);` and `tier = inject(TierService);`.
- `private auth = inject(AuthService);` → `auth = inject(AuthService);`
- Delete `tempOptions`, `humidityOptions`, `onTempMinChange`, `onTempMaxChange`, `onDigestTimeChange`, `resetTempRange`, `onHumidityMinChange`, `onHumidityMaxChange`, `resetHumidityRange`, `openShellySetup`.

- [ ] **Step 5: Admin (`features/admin/admin.component.ts`)**

- Header row and user rows: change both `grid-cols-[1.5fr_0.6fr_0.8fr_0.5fr_0.9fr_0.7fr]` to `grid-cols-[1.5fr_0.6fr_0.5fr_0.9fr_0.7fr]`.
- Delete the header cell `<div>{{ t('admin.tier') }}</div>`.
- Delete the user-row tier cell: the `<div>` that starts with `<span class="sm:hidden text-[11px] text-gray-400">{{ t('admin.tier') }}: </span>` through its closing `</div>` (it contains the superuser/demo spans and the `<select>`).
- In the create/edit form delete the `<label class="block">` containing `t('admin.tier')` and its `<select>` and hint spans.
- Delete the `onTierChange` method.
- In the save method change `this.adminService.updateUser(f.id, { email: f.email.trim(), role: f.role, tier: f.tier })` to `this.adminService.updateUser(f.id, { email: f.email.trim(), role: f.role })`. Keep `tier` in the form state (create still sends it; role rules set it).

- [ ] **Step 6: Plant detail (`features/plants/plant-detail.component.ts`)**

- Delete the `<!-- Locked smart-tip teaser … -->` comment and its `@if (!tier.canSeeAi() && tier.canSeeSubscription()) { … }` block.
- Change `@if (tier.canSeeAi() && (smartTip() || smartTipLoading())) {` to `@if (auth.isSuperuser() && (smartTip() || smartTipLoading())) {`.
- Class: delete `import { TierService } …` and `tier = inject(TierService);`; add `import { AuthService } from '../../core/services/auth.service';` (skip if already imported) and the field `auth = inject(AuthService);`.
- `ngOnInit`: `if (this.tier.canSeeAi())` → `if (this.auth.isSuperuser())`.
- If `RouterLink` is now unused in the template (`grep -n "routerLink" features/plants/plant-detail.component.ts`), remove it from `imports`.

- [ ] **Step 7: No build yet** — continue to Task 14.

---

### Task 14: Home becomes "Today"

**Files:**
- Modify: `frontend/src/app/features/home/home.component.ts`

- [ ] **Step 1: Template removals**

Delete:
1. The header bell `<a routerLink="/alerts" …>…</a>` (the `<app-icon name="alerts">` link).
2. The `<!-- Plus upsell strip … -->` `@if (tier.isFree() …) { … }` block.
3. The `<!-- Sensors — Pro only -->` `@if (tier.canSeeSensors()) { … }` block.
4. The `<!-- Recent activity -->` `<div class="mb-5">…</div>` block.

Change `<!-- AI brief — for Plus/Pro -->` and `@if (tier.canSeeAi() && briefing(); as b) {` to `<!-- AI brief — superuser only -->` and `@if (auth.isSuperuser() && briefing(); as b) {`.
Change the comment `<!-- Weather card — tap to open 3-day forecast (Plus only) -->` to `<!-- Weather card — tap to open the forecast -->`.

- [ ] **Step 2: Weather warnings block**

Insert directly after the `@if (weatherAgoLabel()) { … } @else { … }` block:
```html
      <!-- Weather warnings for today -->
      @if (weatherWarnings().length > 0) {
        <div class="mb-5 flex flex-col gap-2">
          @for (w of weatherWarnings(); track w.id) {
            <a routerLink="/forecast"
               class="rounded-2xl p-4 flex gap-3 shadow-gw-sm hover:shadow-gw-md transition-shadow"
               [class.bg-gw-red-light]="w.severe"
               [class.bg-gw-amber-light]="!w.severe">
              <span class="text-xl leading-none shrink-0">⚠️</span>
              <div class="flex-1 min-w-0">
                <div class="font-h2" [class.text-gw-red-dark]="w.severe" [class.text-gw-amber-dark]="!w.severe">{{ w.title }}</div>
                <p class="font-body mt-0.5" [class.text-gw-red-dark]="w.severe" [class.text-gw-amber-dark]="!w.severe">{{ w.message }}</p>
              </div>
            </a>
          }
        </div>
      }
```

- [ ] **Step 3: Plant chip status**

In the plants strip, replace
```html
              <span class="inline-flex items-center gap-1.5 text-[11px]" [class]="plantStatusClass(plant)">
                <span class="w-1.5 h-1.5 rounded-full" [class]="plantStatusDotClass(plant)"></span>{{ plantStatus(plant) }}
              </span>
```
with
```html
              <span class="inline-flex items-center gap-1.5 text-[11px]"
                    [class.text-gw-green-dark]="plant.monitored" [class.text-gw-muted]="!plant.monitored">
                <span class="w-1.5 h-1.5 rounded-full" [class.bg-gw-green]="plant.monitored" [class.bg-gw-subtle]="!plant.monitored"></span>
                {{ plant.monitored ? t('plants.monitored') : t('plants.paused') }}
              </span>
```

- [ ] **Step 4: Imports and fields**

- Replace the import block (lines 1–20) with:
```ts
import { Component, OnInit, OnDestroy, signal, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { OnboardingComponent, hasOnboarded } from '../onboarding/onboarding.component';
import { PullToRefreshDirective } from '../../shared/directives/pull-to-refresh.directive';
import { PlantService, Plant } from '../../core/services/plant.service';
import { getSeasonInfo } from '../../core/utils/season';
import { calculateStreak } from '../../core/utils/streak';
import { WeatherService } from '../../core/services/weather.service';
import { UserSettingsService } from '../../core/services/user-settings.service';
import { PlantActionService, DailyBriefing } from '../../core/services/plant-action.service';
import { ReminderService, PlantReminder, ReminderActionType } from '../../core/services/reminder.service';
import { analyzeForecast } from '../../core/utils/weather-risk';
import dayjs from 'dayjs';
import { AuthService } from '../../core/services/auth.service';
import { daysAgo } from '../../core/utils/time';
import { IconComponent } from '../../shared/components/atoms/icon.component';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
```
- Delete the `ActivityEvent` interface.
- Component `imports`: `[RouterLink, OnboardingComponent, IconComponent, PullToRefreshDirective, TranslocoDirective]`.
- Delete fields: `private sensorService`, `tier`, `private sub?: Subscription;`, `latestData`, `hourlyData`, `monitoredPlants`.
- `private auth = inject(AuthService);` → `auth = inject(AuthService);`
- Delete members: `phaseCountdown`, the whole `// ── Mood` section (`SILENT_THRESHOLD_MS`, `mood`, `formatAge`, `moodBg`, `moodIconColor`), the whole `// ── Sensor values` section (`tempValue` … `sensorIsStale`), `// ── Sparklines` (`chronological`, `tempSpark`, `humidSpark`), `// ── Range labels` (`tempRange`, `humidRange`), `// ── Activity feed` (`activityFeed`, `fmtHour`), and `plantStatus`, `plantStatusClass`, `plantStatusDotClass`.
- Replace `weatherTarget` with:
```ts
  /** The weather card always opens the forecast page. */
  weatherTarget = computed(() => '/forecast');
```
- Add after `weather = this.weatherService.weather;`:
```ts
  /** Today's frost/heat/wind warnings from the forecast, respecting the user's thresholds and toggle. */
  weatherWarnings = computed(() => {
    this.localeKey();
    if (!this.userSettings.effectiveAlertsEnabled()) return [];
    const forecast = this.weatherService.forecast();
    if (!forecast || forecast.length === 0) return [];
    const today = analyzeForecast(forecast, {
      frost: this.userSettings.effectiveFrostThreshold(),
      heat: this.userSettings.effectiveHeatThreshold(),
      wind: this.userSettings.effectiveWindThreshold(),
    })[0];
    if (!today) return [];
    const t = (key: string, params?: Record<string, any>) => this.transloco.translate(key, params);
    return today.messages.map(m => ({
      id: `${today.date}-${m.type}`,
      severe: m.severity === 'severe',
      title: t(`forecast.alert.${m.type}Title`),
      message: t(m.bodyKey, m.bodyParams) + ' ' + t(m.actionKey),
    }));
  });
```

- [ ] **Step 5: Lifecycle**

Replace `reload()` with:
```ts
  /** Re-fetch plants, streak, weather and reminders. Wired to pull-to-refresh. */
  reload() {
    this.plantService.reload();
    this.plantActions.listAll(200).subscribe(list => this.streakDays.set(calculateStreak(list.map(a => a.createdAt))));
    this.fetchWeatherAndMarkTime();
    this.weatherService.fetchForecast();
    this.reminderService.list().subscribe(list => this.dueReminders.set(list));
  }
```
Replace `ngOnInit()` with:
```ts
  ngOnInit() {
    this.transloco.langChanges$.subscribe(l => this.localeKey.set(l));
    this.fetchWeatherAndMarkTime();
    this.weatherService.fetchForecast();
    if (this.auth.isSuperuser()) this.plantActions.getDailyBriefing().subscribe(b => this.briefing.set(b));
    this.plantActions.listAll(200).subscribe(list => this.streakDays.set(calculateStreak(list.map(a => a.createdAt))));
    this.reminderService.list().subscribe(list => this.dueReminders.set(list));
    this.weatherTimer = setInterval(() => {
      this.fetchWeatherAndMarkTime();
      this.weatherService.fetchForecast();
    }, 30 * 60 * 1000);
    // Tick once a minute so the "updated N min ago" + greeting recompute over time
    this.nowTimer = setInterval(() => this.now.set(Date.now()), 60_000);
  }
```
In `ngOnDestroy` delete `this.sub?.unsubscribe();`.
`private reminderService = inject(ReminderService);` is declared after it is used in `reload()`; move that line up next to the other `inject` fields.

- [ ] **Step 6: Build the frontend**

Run: `cd frontend && npx ng build --configuration development`
Expected: fails **only** on `plant.service` / plant-edit / plant-care `dailyLightHours` references and the missing `history.component` (fixed in Tasks 15–16). Any other error: fix it here (it will be a leftover reference to a deleted service/member from Tasks 12–14).

- [ ] **Step 7: Checkpoint** — errors limited to the two expected categories.

---

### Task 15: Frontend plant model — drop light hours, add `archivedAt`, bulk archive

**Files:**
- Modify: `frontend/src/app/core/services/plant.service.ts`, `frontend/src/app/features/plants/plants.component.ts:429`, `frontend/src/app/features/plants/plant-edit-modal.component.ts:87,107,117`, `frontend/src/app/features/plants/plant-care-modal.component.ts:65`

- [ ] **Step 1: `plant.service.ts`**

- `Plant` interface: delete `dailyLightHours: number;`; add `archivedAt: Date | null;` after `archived: boolean;`.
- `PLANT_FIELDS`: first line becomes `const PLANT_FIELDS = \`id name type plantedDate count monitored archived archivedAt code`.
- `ADD_PLANT` / `UPDATE_PLANT`: delete `$dailyLightHours: Int, ` from the variable lists and `dailyLightHours: $dailyLightHours, ` from the arguments.
- `RawPlant`: replace `dailyLightHours: number;` with `archivedAt: string | null;`.
- `mapPlants`: replace `dailyLightHours: p.dailyLightHours ?? 12,` with:
```ts
        archivedAt: p.archivedAt && dayjs(p.archivedAt).isValid() ? dayjs(p.archivedAt).toDate() : null,
```
- `add(...)`: signature `add(name: string, type: PlantType, plantedDate: Date, count: number, care: PlantCare | null = null)`; variables drop `dailyLightHours`.
- `update(...)`: signature `update(id: string, name: string, type: PlantType, plantedDate: Date, count: number, care: PlantCare | null = null)`; variables drop `dailyLightHours`.
- Add the mutation constant after `REMOVE_PLANT`:
```ts
const ARCHIVE_PLANTS = gql`
  mutation ArchivePlants($ids: [String!]!) {
    archivePlants(ids: $ids)
  }
`;
```
- Add the method after `setArchived`:
```ts
  /** Archive several active plants at once (no harvest summary). Reloads to pick up archivedAt. */
  archiveMany(ids: string[]): Observable<number> {
    return defer(() =>
      this.client.mutate<{ archivePlants: number }>({
        mutation: ARCHIVE_PLANTS,
        variables: { ids },
      }).then(result => {
        this.loadPlants();
        return result.data?.archivePlants ?? 0;
      })
    );
  }
```

- [ ] **Step 2: Callers**

- `plants.component.ts` `addPlant()`: `this.plantService.add(this.formName(), type, dayjs(this.formDate()).toDate(), this.formCount(), this.formCare())`.
- `plant-edit-modal.component.ts`: delete `dailyLightHours = signal(12);` and `this.dailyLightHours.set(p.dailyLightHours ?? 12);`; the update call becomes `this.plantService.update(p.id, this.name(), p.type, dayjs(this.date()).toDate(), this.count(), p.care ?? null)`.
- `plant-care-modal.component.ts`: `this.plantService.update(p.id, p.name, p.type, p.plantedDate, p.count, this.care())`.

- [ ] **Step 3: Verify**

Run: `grep -rn "dailyLightHours" frontend/src` → Expected: no output.

- [ ] **Step 4: Checkpoint.**

---

### Task 16: History grouping util (TDD) and History page

**Files:**
- Create: `frontend/src/app/core/utils/history.ts`, `frontend/src/app/core/utils/history.spec.ts`, `frontend/src/app/features/history/history.component.ts`
- Modify: `frontend/src/app/features/plants/plants.component.ts`, `frontend/public/i18n/en.json`, `frontend/public/i18n/da.json`

- [ ] **Step 1: Write the failing test `core/utils/history.spec.ts`**

```ts
import { describe, expect, it } from 'vitest';
import { groupArchivedPlants, archiveDate } from './history';
import type { Plant } from '../services/plant.service';

function plant(id: string, archivedAt: string | null, extra: Partial<Plant> = {}): Plant {
  return {
    id, name: id, type: 'TOMATO', plantedDate: new Date('2026-03-01'), count: 1,
    monitored: true, archived: true, archivedAt: archivedAt ? new Date(archivedAt) : null,
    code: null, care: null, harvestSummary: null, ...extra,
  };
}

describe('groupArchivedPlants', () => {
  it('groups by year desc, then month desc, newest plant first', () => {
    const groups = groupArchivedPlants([
      plant('a', '2025-09-10T10:00:00'),
      plant('b', '2026-07-01T10:00:00'),
      plant('c', '2026-07-20T10:00:00'),
      plant('d', '2026-06-05T10:00:00'),
    ]);
    expect(groups.map(g => g.year)).toEqual([2026, 2025]);
    expect(groups[0].count).toBe(3);
    expect(groups[0].months.map(m => m.month)).toEqual([6, 5]);
    expect(groups[0].months[0].plants.map(p => p.id)).toEqual(['c', 'b']);
    expect(groups[1].months[0].plants.map(p => p.id)).toEqual(['a']);
  });

  it('ignores active plants', () => {
    expect(groupArchivedPlants([plant('x', null, { archived: false })])).toEqual([]);
  });

  it('falls back to the harvest summary date, then the planted date', () => {
    const fromSummary = plant('s', null, {
      harvestSummary: { taste: 4, fertility: 4, recommendation: 'yes', notes: null, archivedAt: '2026-08-15T00:00:00.000Z' },
    });
    const fromPlanted = plant('p', null, { plantedDate: new Date('2024-05-01') });
    expect(archiveDate(fromSummary).toISOString()).toBe('2026-08-15T00:00:00.000Z');
    expect(archiveDate(fromPlanted).getFullYear()).toBe(2024);
  });
});
```

- [ ] **Step 2: Run to see it fail**

Run: `cd frontend && npx ng test --watch=false`
Expected: `history.spec.ts` fails (module not found). (The build may also still fail on the missing history component — that is fixed in Step 5.)

- [ ] **Step 3: Implement `core/utils/history.ts`**

```ts
import dayjs from 'dayjs';
import type { Plant } from '../services/plant.service';

export interface HistoryMonth {
  /** 0-based month, as returned by dayjs().month() */
  month: number;
  plants: Plant[];
}

export interface HistoryYear {
  year: number;
  count: number;
  months: HistoryMonth[];
}

/** When the plant was archived. Older rows may lack archivedAt; fall back sensibly. */
export function archiveDate(p: Plant): Date {
  if (p.archivedAt) return p.archivedAt;
  const fromSummary = p.harvestSummary?.archivedAt ? dayjs(p.harvestSummary.archivedAt) : null;
  if (fromSummary?.isValid()) return fromSummary.toDate();
  return p.plantedDate;
}

export function groupArchivedPlants(plants: Plant[]): HistoryYear[] {
  const archived = plants
    .filter(p => p.archived)
    .sort((a, b) => archiveDate(b).getTime() - archiveDate(a).getTime());

  const years: HistoryYear[] = [];
  for (const p of archived) {
    const d = dayjs(archiveDate(p));
    let year = years.find(y => y.year === d.year());
    if (!year) {
      year = { year: d.year(), count: 0, months: [] };
      years.push(year);
    }
    let month = year.months.find(m => m.month === d.month());
    if (!month) {
      month = { month: d.month(), plants: [] };
      year.months.push(month);
    }
    month.plants.push(p);
    year.count++;
  }
  return years;
}
```

- [ ] **Step 4: Run the test**

Run: `cd frontend && npx ng test --watch=false --include src/app/core/utils/history.spec.ts`
Expected: 3 tests PASS. (If `--include` is not supported by this builder version, run without it; the other failure is the missing component until Step 5.)

- [ ] **Step 5: Create `features/history/history.component.ts`**

```ts
import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import dayjs from 'dayjs';
import { PlantService, Plant, PlantType } from '../../core/services/plant.service';
import { PLANT_TYPE_STYLE } from '../../core/constants/plant-styles';
import { groupArchivedPlants, archiveDate } from '../../core/utils/history';
import { EmptyStateComponent } from '../../shared/components/atoms/empty-state.component';
import { IconComponent } from '../../shared/components/atoms/icon.component';
import { PullToRefreshDirective } from '../../shared/directives/pull-to-refresh.directive';

@Component({
  selector: 'app-history',
  imports: [RouterLink, EmptyStateComponent, IconComponent, PullToRefreshDirective, TranslocoDirective],
  template: `
    <div class="max-w-lg mx-auto px-4 pb-6" gwPullToRefresh (gwPullRefresh)="plantService.reload()" *transloco="let t">

      <div class="sticky top-0 z-30 -mx-4 px-4 pt-5 pb-3 mb-3 bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/70">
        <h1 class="text-[18px] font-medium text-gray-800">{{ t('history.title') }}</h1>
        <p class="text-[11px] text-gray-400 mt-0.5">{{ t('history.subtitle', { n: total() }) }}</p>
      </div>

      @if (!plantService.plantsLoading() && groups().length === 0) {
        <app-empty-state emoji="🗂️" [title]="t('history.emptyTitle')" [subtitle]="t('history.emptySubtitle')" />
      }

      @for (year of groups(); track year.year) {
        <section class="mb-6">
          <h2 class="flex items-baseline gap-2 mb-3">
            <span class="text-[16px] font-semibold text-gray-800">{{ year.year }}</span>
            <span class="text-[11px] text-gray-400">{{ t('history.plantCount', { n: year.count }) }}</span>
          </h2>
          @for (month of year.months; track month.month) {
            <div class="text-[11px] text-gray-400 mb-2 font-medium uppercase tracking-wide">{{ monthLabel(year.year, month.month) }}</div>
            <div class="flex flex-col gap-2 mb-4">
              @for (plant of month.plants; track plant.id) {
                <div class="bg-white shadow-gw-sm rounded-xl p-3 flex items-center gap-3">
                  <a [routerLink]="['/plants', plant.id]" class="flex items-center gap-3 flex-1 min-w-0">
                    <div class="w-10 h-10 rounded-full flex items-center justify-center shrink-0 text-lg" [class]="style(plant.type).bg">
                      {{ style(plant.type).emoji }}
                    </div>
                    <div class="flex-1 min-w-0">
                      <div class="text-[14px] font-medium text-gray-900 truncate">
                        {{ plant.name }}
                        @if (plant.code) { <span class="text-[11px] font-mono text-gray-400 ml-1">{{ plant.code }}</span> }
                      </div>
                      <div class="text-[11px] text-gray-400 mt-0.5">
                        {{ plantService.getTypeLabel(plant.type) }} · {{ t('history.planted') }} {{ fmt(plant.plantedDate) }} · {{ t('history.archived') }} {{ fmt(archivedOn(plant)) }}
                      </div>
                      @if (plant.harvestSummary; as h) {
                        <div class="text-[11px] text-gw-green-dark mt-0.5">
                          {{ t('history.taste') }} {{ stars(h.taste) }} · {{ t('history.yield') }} {{ stars(h.fertility) }}
                        </div>
                      }
                    </div>
                  </a>
                  <button (click)="restore(plant)" [disabled]="busyId() === plant.id"
                          class="text-[12px] font-medium text-gw-green-dark border-[0.5px] border-gw-green-light px-3 py-1.5 rounded-md hover:bg-gw-green-light/40 transition-colors disabled:opacity-40 shrink-0">
                    {{ t('history.restore') }}
                  </button>
                  <button (click)="confirmDelete.set(plant)" [attr.aria-label]="t('history.delete')"
                          class="w-8 h-8 flex items-center justify-center text-gray-300 hover:text-gw-red rounded-lg hover:bg-gw-red-light transition-colors shrink-0">
                    <app-icon name="trash-simple" class="w-[14px] h-[14px]" />
                  </button>
                </div>
              }
            </div>
          }
        </section>
      }
    </div>

    @if (confirmDelete(); as p) {
      <div class="fixed inset-0 z-[60] bg-black/40 flex items-center justify-center px-4" (click)="cancelDelete()" *transloco="let t">
        <div class="w-full max-w-sm bg-white rounded-xl shadow-gw-sm p-6 text-center" (click)="$event.stopPropagation()">
          <div class="w-14 h-14 bg-gw-red-light rounded-full flex items-center justify-center mx-auto mb-4">
            <app-icon name="trash-simple" class="w-[22px] h-[22px] text-gw-red" />
          </div>
          <h2 class="text-[16px] font-medium text-gray-900 mb-2">{{ t('history.deleteTitle', { name: p.name }) }}</h2>
          <p class="text-[13px] text-gray-500 mb-6 leading-relaxed">{{ t('history.deleteBody') }}</p>
          <div class="flex gap-3">
            <button (click)="cancelDelete()"
                    class="flex-1 py-3 text-[13px] text-gray-700 bg-white shadow-gw-sm rounded-xl hover:bg-gray-50 transition-colors">
              {{ t('common.cancel') }}
            </button>
            <button (click)="doDelete(p)" [disabled]="busyId() === p.id"
                    class="flex-1 py-3 text-[13px] text-white bg-gw-red rounded-xl hover:bg-gw-red-dark disabled:opacity-40 transition-colors font-medium">
              {{ t('history.deleteConfirm') }}
            </button>
          </div>
        </div>
      </div>
    }
  `,
})
export class HistoryComponent {
  plantService = inject(PlantService);
  private transloco = inject(TranslocoService);

  groups = computed(() => groupArchivedPlants(this.plantService.archivedPlants()));
  total = computed(() => this.plantService.archivedPlants().length);

  busyId = signal<string | null>(null);
  confirmDelete = signal<Plant | null>(null);

  style(type: PlantType) {
    return PLANT_TYPE_STYLE[type] ?? { emoji: '🌿', bg: 'bg-green-50' };
  }

  archivedOn(p: Plant): Date {
    return archiveDate(p);
  }

  fmt(d: Date): string {
    return dayjs(d).format('D MMM YYYY');
  }

  monthLabel(year: number, month: number): string {
    return new Intl.DateTimeFormat(this.transloco.getActiveLang(), { month: 'long' })
      .format(new Date(year, month, 1));
  }

  stars(n: number): string {
    return '★'.repeat(n) + '☆'.repeat(Math.max(0, 5 - n));
  }

  restore(p: Plant) {
    this.busyId.set(p.id);
    this.plantService.setArchived(p.id, false).subscribe({
      next: () => this.busyId.set(null),
      error: err => { console.error('Failed to restore plant:', err); this.busyId.set(null); },
    });
  }

  cancelDelete() {
    if (this.busyId()) return;
    this.confirmDelete.set(null);
  }

  doDelete(p: Plant) {
    this.busyId.set(p.id);
    this.plantService.remove(p.id).subscribe({
      next: () => { this.busyId.set(null); this.confirmDelete.set(null); },
      error: err => { console.error('Failed to delete plant:', err); this.busyId.set(null); },
    });
  }
}
```
`archivedPlants` already exists on `PlantService` (filters `archived` from the full list) — no service change needed.

- [ ] **Step 6: Remove the old archived section from the Plants page**

In `features/plants/plants.component.ts` delete the `<!-- Archived plants -->` block (`@if (archivedPlants().length > 0) { … }`), the fields `archivedPlants` and `showArchived`, and the method `getEmoji` (only that block used it — confirm with `grep -n "getEmoji" features/plants/plants.component.ts` → no output after the edit).

- [ ] **Step 7: Translations**

Add a top-level `"history"` object to `frontend/public/i18n/en.json`:
```json
  "history": {
    "title": "History",
    "subtitle": "{{n}} archived plants",
    "plantCount": "{{n}} plants",
    "emptyTitle": "Nothing archived yet",
    "emptySubtitle": "When a plant is done, archive it from its page or select several on the Plants page. It will show up here.",
    "planted": "Planted",
    "archived": "archived",
    "taste": "Taste",
    "yield": "Yield",
    "restore": "Restore",
    "delete": "Delete permanently",
    "deleteTitle": "Delete {{name}} permanently?",
    "deleteBody": "This removes the plant, its care log and reminders. This can't be undone.",
    "deleteConfirm": "Delete"
  },
```
and to `da.json`:
```json
  "history": {
    "title": "Historik",
    "subtitle": "{{n}} arkiverede planter",
    "plantCount": "{{n}} planter",
    "emptyTitle": "Intet arkiveret endnu",
    "emptySubtitle": "Når en plante er færdig, så arkivér den fra dens side, eller vælg flere på Planter-siden. Den vises så her.",
    "planted": "Plantet",
    "archived": "arkiveret",
    "taste": "Smag",
    "yield": "Udbytte",
    "restore": "Gendan",
    "delete": "Slet permanent",
    "deleteTitle": "Slet {{name}} permanent?",
    "deleteBody": "Dette fjerner planten, dens plejelog og påmindelser. Det kan ikke fortrydes.",
    "deleteConfirm": "Slet"
  },
```
Also in both files under `"nav"` replace the `"digest"` and `"alerts"` entries with `"history": "History"` (en) / `"history": "Historik"` (da).

- [ ] **Step 8: Build and test**

Run: `cd frontend && npx ng build --configuration development` → Expected: exits 0.
Run: `cd frontend && npx ng test --watch=false` → Expected: `app.spec.ts` and `history.spec.ts` PASS.

- [ ] **Step 9: Checkpoint.**

---

### Task 17: Bulk archive on the Plants page

**Files:**
- Modify: `frontend/src/app/features/plants/plants.component.ts`, `frontend/public/i18n/en.json`, `frontend/public/i18n/da.json`

- [ ] **Step 1: State and actions (class)**

Add to `PlantsComponent`:
```ts
  // Multi-select archive
  selectMode = signal(false);
  selectedIds = signal<Set<string>>(new Set());
  confirmArchiveOpen = signal(false);
  archiving = signal(false);

  toggleSelectMode() {
    this.selectMode.update(v => !v);
    this.selectedIds.set(new Set());
  }

  toggleSelected(id: string) {
    this.selectedIds.update(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  archiveSelected() {
    const ids = [...this.selectedIds()];
    if (ids.length === 0) return;
    this.archiving.set(true);
    this.plantService.archiveMany(ids).subscribe({
      next: () => {
        this.archiving.set(false);
        this.confirmArchiveOpen.set(false);
        this.selectMode.set(false);
        this.selectedIds.set(new Set());
      },
      error: err => { console.error('Failed to archive plants:', err); this.archiving.set(false); },
    });
  }
```
Change `navigateTo(id: string)` to:
```ts
  navigateTo(id: string) {
    if (this.selectMode()) { this.toggleSelected(id); return; }
    this.router.navigate(['/plants', id]);
  }
```

- [ ] **Step 2: Header button**

In the header `<div class="flex items-center gap-2">`, insert as the first child:
```html
          @if (plants().length > 0) {
            <button (click)="toggleSelectMode()"
                    class="text-[13px] bg-white shadow-gw-sm text-gray-700 px-4 py-2 rounded-xl hover:bg-gray-50 transition-colors">
              {{ selectMode() ? t('common.cancel') : t('plants.select') }}
            </button>
          }
```

- [ ] **Step 3: Checkbox on each card**

Inside the card `<div class="bg-white shadow-gw-sm rounded-xl p-4 flex items-center gap-3 …" (click)="navigateTo(plant.id)">`, insert as the first child:
```html
              @if (selectMode()) {
                <span class="w-5 h-5 rounded-md border flex items-center justify-center shrink-0"
                      [class.bg-gw-green]="selectedIds().has(plant.id)"
                      [class.border-gw-green]="selectedIds().has(plant.id)"
                      [class.border-gray-300]="!selectedIds().has(plant.id)">
                  @if (selectedIds().has(plant.id)) { <app-icon name="check" class="w-3.5 h-3.5 text-white" /> }
                </span>
              }
```
and wrap the existing right-hand `<div class="flex items-center gap-2 shrink-0">…</div>` (badge + menu button) in `@if (!selectMode()) { … }`.

- [ ] **Step 4: Action bar + confirmation modal**

Immediately before `<!-- Add plant modal -->` insert:
```html
    @if (selectMode()) {
      <div class="fixed inset-x-0 bottom-20 lg:bottom-6 z-[55] flex justify-center px-4" *transloco="let t">
        <button (click)="confirmArchiveOpen.set(true)" [disabled]="selectedIds().size === 0"
                class="bg-gw-green text-white text-[13px] font-medium px-6 py-3 rounded-xl shadow-gw-md hover:bg-gw-green-dark disabled:opacity-40 disabled:cursor-not-allowed transition-colors">
          {{ t('plants.archiveSelected', { n: selectedIds().size }) }}
        </button>
      </div>
    }

    @if (confirmArchiveOpen()) {
      <div class="fixed inset-0 z-[60] bg-black/40 flex items-center justify-center px-4"
           (click)="confirmArchiveOpen.set(false)" *transloco="let t">
        <div class="w-full max-w-sm bg-white rounded-xl shadow-gw-sm p-6 text-center" (click)="$event.stopPropagation()">
          <div class="w-14 h-14 bg-gw-green-light rounded-full flex items-center justify-center mx-auto mb-4">
            <app-icon name="archive" class="w-[22px] h-[22px] text-gw-green-dark" />
          </div>
          <h2 class="text-[16px] font-medium text-gray-900 mb-2">{{ t('plants.archiveConfirmTitle', { n: selectedIds().size }) }}</h2>
          <p class="text-[13px] text-gray-500 mb-6 leading-relaxed">{{ t('plants.archiveConfirmBody') }}</p>
          <div class="flex gap-3">
            <button (click)="confirmArchiveOpen.set(false)"
                    class="flex-1 py-3 text-[13px] text-gray-700 bg-white shadow-gw-sm rounded-xl hover:bg-gray-50 transition-colors">
              {{ t('common.cancel') }}
            </button>
            <button (click)="archiveSelected()" [disabled]="archiving()"
                    class="flex-1 py-3 text-[13px] text-white bg-gw-green rounded-xl hover:bg-gw-green-dark disabled:opacity-40 transition-colors font-medium">
              {{ archiving() ? t('plants.archiving') : t('plants.archiveConfirm') }}
            </button>
          </div>
        </div>
      </div>
    }
```

- [ ] **Step 5: Translations**

Under `"plants"` in `en.json` add:
```json
    "select": "Select",
    "archiveSelected": "Archive {{n}}",
    "archiveConfirmTitle": "Archive {{n}} plants?",
    "archiveConfirmBody": "They move to History with their full care log. You can restore them anytime.",
    "archiveConfirm": "Archive",
    "archiving": "Archiving…",
```
Under `"plants"` in `da.json` add:
```json
    "select": "Vælg",
    "archiveSelected": "Arkivér {{n}}",
    "archiveConfirmTitle": "Arkivér {{n}} planter?",
    "archiveConfirmBody": "De flyttes til Historik med hele deres plejelog. Du kan gendanne dem når som helst.",
    "archiveConfirm": "Arkivér",
    "archiving": "Arkiverer…",
```

- [ ] **Step 6: Verify**

Run: `cd frontend && npx ng build --configuration development && npx ng test --watch=false` → both green.

- [ ] **Step 7: Checkpoint.**

---

### Task 18: Translation cleanup (en + da)

**Files:**
- Create: `frontend/scripts/find-unused-i18n.mjs`
- Modify: `frontend/public/i18n/en.json`, `frontend/public/i18n/da.json`

- [ ] **Step 1: Create `frontend/scripts/find-unused-i18n.mjs`**

```js
// Lists translation keys in en.json that no source file references, and keys
// present in only one of en.json / da.json. Dynamic keys built from a prefix
// (e.g. t('plantTypes.' + type)) are covered by DYNAMIC_PREFIXES.
// Usage: node scripts/find-unused-i18n.mjs
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const en = JSON.parse(readFileSync(join(root, 'public/i18n/en.json'), 'utf8'));
const da = JSON.parse(readFileSync(join(root, 'public/i18n/da.json'), 'utf8'));

const flatten = (obj, prefix = '') =>
  Object.entries(obj).flatMap(([k, v]) =>
    v && typeof v === 'object' && !Array.isArray(v) ? flatten(v, `${prefix}${k}.`) : [`${prefix}${k}`]);

const DYNAMIC_PREFIXES = [
  'plantTypes.', 'plantTypeGroups.', 'settings.tab.', 'plants.sortBy.', 'forecast.alert.',
  'home.greeting.', 'home.seasonalTips.', 'legal.', 'privacy.', 'terms.', 'plantCare.', 'harvest.',
  'calendar.', 'season.', 'reminders.', 'plantDetail.', 'quickLog.', 'onboarding.', 'share.',
];

const sources = [];
const walk = dir => {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(ts|html)$/.test(name) && !name.endsWith('.spec.ts')) sources.push(readFileSync(p, 'utf8'));
  }
};
walk(join(root, 'src'));
const code = sources.join('\n');

const enKeys = flatten(en);
const daKeys = new Set(flatten(da));
const unused = enKeys.filter(k => !code.includes(`'${k}'`) && !code.includes(`"${k}"`) && !code.includes(`\`${k}\``)
  && !DYNAMIC_PREFIXES.some(p => k.startsWith(p)));
const onlyEn = enKeys.filter(k => !daKeys.has(k));
const onlyDa = [...daKeys].filter(k => !enKeys.includes(k));

console.log(`Unused in code (${unused.length}):`); unused.forEach(k => console.log('  ' + k));
console.log(`Only in en (${onlyEn.length}):`); onlyEn.forEach(k => console.log('  ' + k));
console.log(`Only in da (${onlyDa.length}):`); onlyDa.forEach(k => console.log('  ' + k));
```

- [ ] **Step 2: Run it**

Run: `cd frontend && node scripts/find-unused-i18n.mjs`
Expected: a list including the `shelly`, `digest`, `alerts`, `insights`, `mood`, `upgrade` namespaces and sensor-era `home.*` / `settings.*` keys.

- [ ] **Step 3: Delete the unused keys from both files**

- Delete whole namespaces from **both** `en.json` and `da.json`: `shelly`, `digest`, `alerts`, `insights`, `mood`, `upgrade` — but first confirm each is fully unused: `grep -rn "'<ns>\.\|\"<ns>\." src` must print nothing (e.g. `grep -rn "'upgrade\.\|\"upgrade\." src`).
- For every remaining key listed as unused, `grep -rn "<key>" src` once more (to catch keys built with template literals), then delete it from both files.
- Do **not** delete keys under `DYNAMIC_PREFIXES` even if they look unused; leave them for the redesign.

- [ ] **Step 4: Update wording that mentions sensors**

Change these values (en / da):
- `settings.subtitle`: `"Preferences and account"` / `"Præferencer og konto"`
- `settings.smartAlerts`: `"Weather warnings"` / `"Vejradvarsler"`
- `settings.smartAlertsDescription`: `"Show frost, heat and wind warnings on the home screen"` / `"Vis advarsler om frost, varme og vind på forsiden"`
- `auth.tagline`: `"Your garden journal, anywhere"` / `"Din havedagbog, overalt"`
Then search both files for remaining sensor wording: `grep -niE "sensor|greenhouse|drivhus|lux|esp32" public/i18n/*.json` and rewrite each hit for a plant journal (no sensors). Keep `en` and `da` in sync.

- [ ] **Step 5: Verify**

Run: `cd frontend && node scripts/find-unused-i18n.mjs`
Expected: `Unused in code (0)`, `Only in en (0)`, `Only in da (0)`.
Run: `cd frontend && npx ng build --configuration development && npx ng test --watch=false` → green.

- [ ] **Step 6: Checkpoint.**

---

## Phase E — Finish

### Task 19: Docs

**Files:**
- Modify: `CLAUDE.md`, `backend/README.md` (only sensor/ESP32/Shelly sections)

- [ ] **Step 1: Rewrite `CLAUDE.md`**

Replace its content with an accurate description of the new system:
- Project overview: plant journal (plants, care actions, reminders + Web Push, calendar, History of archived plants, Open-Meteo weather); no sensors; AI briefings/tips are superuser-only.
- Commands: backend `npm run dev | build | start | test`; frontend `npm start | build | test`; `node scripts/find-unused-i18n.mjs`.
- Backend structure: `src/index.ts` (Express + Apollo, `/auth/google`, `/api/cron/tick`, `/health`), `src/graphql/{schema,context,dates}.ts`, `src/modules/<domain>/{typeDefs,resolvers}.ts` (list the 7 domains), `src/security/{rateLimit,cors}.ts`, `src/services/*`, `src/models.ts`, `scripts/{create-superuser,migrate-plant-journal,clear-db,reattribute-plants}.ts`.
- Required env vars: `MONGODB_URI`, `JWT_SECRET` (required in production), `CORS_ORIGINS`, `ANTHROPIC_API_KEY`, `VAPID_*`, `RESEND_API_KEY`, `FRONTEND_URL`, `CRON_SECRET`, `GOOGLE_CLIENT_ID`.
- Frontend structure: routes list (`/login`, `/register`, `/forgot-password`, `/reset-password`, `/verify-email`, `/privacy`, `/terms`, and in the shell `/`, `/plants`, `/plants/:id`, `/calendar`, `/history`, `/forecast`, `/settings`, `/admin`), HTTP-only Apollo client, signals pattern, dayjs for dates, i18n rule (always update `en.json` and `da.json`).
- `localStorage` keys: copy the current list from `frontend/src/app/core/constants/storage-keys.ts` and drop `ALERTS` if no longer referenced (check with grep; remove the constant too if unused).

- [ ] **Step 2: `backend/README.md`**

Remove sections describing ESP32, sensors, Shelly, or WebSocket subscriptions; add one line pointing to `CLAUDE.md` for architecture.

- [ ] **Step 3: Checkpoint** — no build impact.

---

### Task 20: Full verification and manual smoke test

**Files:** none

- [ ] **Step 1: Automated**

Run: `cd backend && npm run build && npm test` → green.
Run: `cd frontend && npm run build && npx ng test --watch=false` → green (`npm run build` runs `set-env.js` then the production build).
Run (repo root): `grep -rniE "shelly|sensorData|hourlySensor|tierGuard|TierService|canSeeSensors|dailyLightHours|backendWsUrl" backend/src frontend/src frontend/scripts` → Expected: no output.

- [ ] **Step 2: Local smoke (needs a local or Atlas MongoDB via `backend/.env`)**

1. If the dev DB has no superuser: `cd backend && npx ts-node scripts/create-superuser.ts <email> <password>`.
2. `cd backend && npm run dev`; in another terminal `cd frontend && npm start`; open http://localhost:4200.
3. As the superuser: log in; add two plants; log a watering; set a reminder; check Home shows weather, due reminders, warnings (if any), and the AI brief card; open Settings → smart tips section visible.
4. Plants → Select → pick both → Archive 2 → confirm. Both disappear from Plants.
5. History → both appear under the current year/month; Restore one → back on Plants; Delete the other → confirm modal → gone; History empty state when none left.
6. Archive a single plant from its detail page with a harvest summary → appears in History with star ratings.
7. Forecast page opens from the Home weather card.
8. Register a normal user (or create via Admin) → log in → no AI brief, no smart tips settings, no upgrade links anywhere; Admin has no tier column.
9. Switch language to Danish → History, Plants select bar, Settings show Danish text with no raw keys.
10. Try 11 wrong logins quickly → 11th shows "Too many attempts…".

Report each step's result. Any failure: fix, re-run Step 1, repeat the failed smoke step.

- [ ] **Step 3: Checkpoint** — hand over to the owner for review and commit.

---

### Task 21: Production rollout (owner-run, after the owner commits and merges)

**Files:** none. Every step needs the owner's credentials; the executor only prepares and explains.

- [ ] **Step 1:** Confirm the Task 1 `mongodump` backup exists.
- [ ] **Step 2: Railway env.**
  - `JWT_SECRET`: if it is **not** set today, production has been signing tokens with the public fallback secret that is in git — set a new long random value (this logs everyone out; fine). If it is set, keep it.
  - `NODE_ENV=production` — only together with or after `JWT_SECRET`, otherwise boot fails by design.
  - `PROXY_SECRET`: a long random value (same value goes on Vercel in Step 3).
  - `CORS_ORIGINS=https://growwatch.dk,https://www.growwatch.dk` (add the vercel.app domain if it is used directly).
  - Delete `SHELLY_ENC_KEY`.
- [ ] **Step 3: Vercel env.** Set `PROXY_SECRET` to the same value as Railway. Without it, all logins share one rate-limit bucket (Vercel's egress IP) and the owner can be locked out. Vercel only picks up env changes on a new deploy.
- [ ] **Step 4:** Merge/deploy; wait until both Vercel and Railway deploys are Active on the merge commit (~2–3 min). Between the two going live the frontend and backend briefly disagree on fields — don't test until both are Active. In the Railway build log, confirm `npm run build` ran (start is now `node dist/index.js`).
- [ ] **Step 5:** From `backend/` in one PowerShell session with `$env:MONGODB_URI="<railway-mongo-uri>"` (check the target line the script prints):
  `npx ts-node scripts/migrate-plant-journal.ts --dry-run` → review counts (it may also list a legacy `devices` collection) → `npx ts-node scripts/migrate-plant-journal.ts` → re-run `--dry-run`, expect all zeros.
- [ ] **Step 6: Old default account.** The previously auto-seeded `super` / `test1234!` account probably still exists. After confirming your own account is a superuser, try logging in with it; if it works, delete it from Admin or change its password.
- [ ] **Step 7:** Smoke on production: login, Home, Plants (select → archive), History (restore/delete), Forecast, Settings, Admin.
