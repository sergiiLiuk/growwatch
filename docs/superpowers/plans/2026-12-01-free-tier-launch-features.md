# Sub-project 3: Free-Tier Launch Features — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Evening-before frost/heat push, "Pro is coming" waitlist, Admin launch funnel, email check, per-feature plan gate and an updated privacy page.

**Architecture:** Backend gets small, separately tested units — `plans.ts` (feature gate), `lastActive.ts`, a `waitlist` module, `services/weatherPush.ts` (hooked into the existing reminder `tick()`), `modules/admin/funnel.ts` and a `sendTestEmail` mutation. Frontend gets `AuthService.features`, a `pro-card` component in Settings, a funnel card and test-email button on Admin, and new privacy text.

**Tech Stack:** Express + Apollo + Mongoose, Vitest + mongodb-memory-server; Angular 21 standalone + signals, Tailwind v4 (3C-2 kit), Transloco, Vitest.

**Spec:** [docs/superpowers/specs/2026-12-01-free-tier-launch-features-design.md](../specs/2026-12-01-free-tier-launch-features-design.md) — normative; read it.

---

## Ground rules

- **Never `git commit`** or any git write. Each task ends with a **Checkpoint**.
- Backend: `cd backend; npm test`, `npm run build`. Tests use `test/helpers.ts` (`exec(query, vars, user)`, `createUser(email, role)`, `firstError`). Push sending is mocked with `vi.mock('../src/services/pushSender', …)` as in `test/scheduler.test.ts`.
- Frontend: run tests from **PowerShell** only: `cd c:\Users\Sergii\Desktop\growwatch\frontend; npx ng test --watch=false`; `npx ng build`; `node scripts/find-unused-i18n.mjs` (0/0/0); `node scripts/check-ui.mjs` (0).
- UI uses the 3C-2 kit (`shared/components/{field,switch,icon-button,page-header}`, `gwCheckbox`, `btn-*`, rem tokens). No `[class.x:y]` Tailwind variant bindings.
- Every new key in both `en.json` and `da.json`. Natural Danish.
- Use dayjs on the frontend. Don't touch real databases.

---

### Task 1: Plan gate (backend)

**Files:** Create `backend/src/plans.ts`, `backend/test/plans.test.ts`. Modify `backend/src/graphql/context.ts`, `backend/src/modules/ai/resolvers.ts`, `backend/src/services/smartTipScheduler.ts`, `backend/src/modules/auth/{typeDefs,resolvers}.ts`, the `/auth/google` handler in `backend/src/index.ts`.

- [ ] **Step 1: Failing tests** `plans.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { featuresFor, hasFeature, ALL_FEATURES } from '../src/plans';
import { createUser, exec, firstError } from './helpers';
import { User } from '../src/models';

describe('plans', () => {
    it('gives superusers and pro every feature, free and plus none', () => {
        expect(featuresFor({ role: 'superuser', subscriptionTier: 'free' })).toEqual(ALL_FEATURES);
        expect(featuresFor({ role: 'user', subscriptionTier: 'pro' })).toEqual(ALL_FEATURES);
        expect(featuresFor({ role: 'user', subscriptionTier: 'free' })).toEqual([]);
        expect(featuresFor({ role: 'user', subscriptionTier: 'plus' })).toEqual([]);
        expect(hasFeature({ role: 'user', subscriptionTier: 'pro' }, 'ai')).toBe(true);
        expect(hasFeature({ role: 'demo', subscriptionTier: 'free' }, 'ai')).toBe(false);
    });

    it('gates the AI resolvers by feature', async () => {
        const free = await createUser('free@test.dk');
        const pro = await createUser('pro@test.dk');
        await User.updateOne({ _id: pro.userId }, { subscriptionTier: 'pro' });
        const q = `query { dailyBriefing { overview } }`; // adapt to a real AI query in modules/ai/typeDefs.ts
        expect(firstError(await exec(q, {}, free))).toBe('auth.featureNotIncluded');
        expect(firstError(await exec(q, {}, pro))).not.toBe('auth.featureNotIncluded');
    });

    it('returns features on me', async () => {
        const u = await createUser('me@test.dk', 'superuser');
        const res = await exec(`query { me { features } }`, {}, u);
        expect(res.data.me.features).toEqual(['ai', 'seasonComparison', 'photos', 'seasonReport']);
    });
});
```

  Check `modules/ai/typeDefs.ts` for the real query names/args and adapt `q` (keep the assertions). If the pro call fails later for another reason (no API key → stub provider), that's fine — it must just not be `auth.featureNotIncluded`.

- [ ] **Step 2: Run** `npx vitest run test/plans.test.ts` — FAIL.

- [ ] **Step 3: Implement** `plans.ts`:

```ts
import { User } from './models';
import type { Ctx } from './graphql/context';
import { requireUser } from './graphql/context';

export type Feature = 'ai' | 'seasonComparison' | 'photos' | 'seasonReport';
export const ALL_FEATURES: Feature[] = ['ai', 'seasonComparison', 'photos', 'seasonReport'];

const PLAN_FEATURES: Record<string, Feature[]> = { free: [], plus: [], pro: ALL_FEATURES };

/** What a user's plan includes. Superusers get everything; the tier decides for everyone else. */
export function featuresFor(u: { role: string; subscriptionTier?: string | null }): Feature[] {
    if (u.role === 'superuser') return ALL_FEATURES;
    return PLAN_FEATURES[u.subscriptionTier ?? 'free'] ?? [];
}

export function hasFeature(u: { role: string; subscriptionTier?: string | null }, f: Feature): boolean {
    return featuresFor(u).includes(f);
}

/** Resolver guard: the signed-in user's plan must include `f` (tier is read from the DB, not the token). */
export async function requireFeature(ctx: Ctx, f: Feature) {
    const user = requireUser(ctx);
    const doc = await User.findById(user.userId).select('role subscriptionTier').lean();
    if (!doc || !hasFeature(doc as any, f)) throw new Error('auth.featureNotIncluded');
    return user;
}
```

  Replace `requireSuperuser(ctx)` in `modules/ai/resolvers.ts` with `await requireFeature(ctx, 'ai')`. In `smartTipScheduler.ts` replace the `role: 'superuser'` filter with: load `role subscriptionTier` for the candidate ids and keep those where `hasFeature(u, 'ai')`; update the comment. Add `features: [String!]!` to `AuthPayload`; fill it with `featuresFor(user)` in login, register, me and the `/auth/google` JSON response. Leave admin/account superuser checks untouched.

- [ ] **Step 4: Run** — PASS. `npm test`, `npm run build`.
- [ ] **Step 5: Checkpoint.**

---

### Task 2: Last activity (backend)

**Files:** Create `backend/src/lastActive.ts`, `backend/test/lastActive.test.ts`. Modify `backend/src/models.ts` (`IUser.lastActiveAt?: Date`, schema field), `backend/src/index.ts` (context), `backend/src/modules/auth/resolvers.ts` (login/register) and `/auth/google`, `backend/src/modules/admin/{typeDefs,resolvers}.ts` (`lastActiveAt: String` on the admin user type).

- [ ] **Step 1: Failing test:**

```ts
import { describe, expect, it } from 'vitest';
import { touchLastActive } from '../src/lastActive';
import { createUser } from './helpers';
import { User } from '../src/models';

describe('touchLastActive', () => {
    it('writes at most once per 24 h', async () => {
        const u = await createUser('a@test.dk');
        const t0 = new Date('2026-12-01T10:00:00Z');
        await touchLastActive(u.userId, t0);
        await touchLastActive(u.userId, new Date('2026-12-01T20:00:00Z'));
        expect((await User.findById(u.userId).lean())!.lastActiveAt!.toISOString()).toBe(t0.toISOString());
        const t1 = new Date('2026-12-02T10:00:01Z');
        await touchLastActive(u.userId, t1);
        expect((await User.findById(u.userId).lean())!.lastActiveAt!.toISOString()).toBe(t1.toISOString());
    });
});
```

- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement** `lastActive.ts`:

```ts
import { User } from './models';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Record that the user used the app; one write per user per day at most (atomic filter). */
export async function touchLastActive(userId: string, now: Date = new Date()): Promise<void> {
    await User.updateOne(
        { _id: userId, $or: [{ lastActiveAt: { $exists: false } }, { lastActiveAt: null }, { lastActiveAt: { $lte: new Date(now.getTime() - DAY_MS) } }] },
        { $set: { lastActiveAt: now } },
    );
}
```

  Call it fire-and-forget (`.catch(err => console.error(...))`) in the GraphQL context after a token verifies, and awaited after successful login/register/Google sign-in. Expose `lastActiveAt` on the admin user list.
- [ ] **Step 4: Run** — PASS; `npm test`, build.
- [ ] **Step 5: Checkpoint.**

---

### Task 3: Waitlist (backend)

**Files:** Modify `backend/src/models.ts` (`WaitlistEntry`). Create `backend/src/modules/waitlist/{typeDefs,resolvers}.ts`; register the module wherever `graphql/schema.ts` assembles modules. Modify `modules/account/resolvers.ts` (cascade + export). Test `backend/test/waitlist.test.ts`.

- [ ] **Step 1: Model:**

```ts
export type ProFeatureKey = 'ai' | 'seasons' | 'photos' | 'report';
export interface IWaitlistEntry extends Document {
    userId: string; joinedAt: Date; consentAt: Date; topFeature: ProFeatureKey | null; locale?: string;
}
const waitlistEntrySchema = new Schema<IWaitlistEntry>({
    userId: { type: String, required: true, unique: true },
    joinedAt: { type: Date, required: true },
    consentAt: { type: Date, required: true },
    topFeature: { type: String, enum: ['ai', 'seasons', 'photos', 'report', null], default: null },
    locale: { type: String },
});
export const WaitlistEntry = mongoose.model<IWaitlistEntry>('WaitlistEntry', waitlistEntrySchema);
```

- [ ] **Step 2: Failing tests** `waitlist.test.ts`: (a) `joinWaitlist(topFeature: photos)` returns `{ joinedAt, topFeature: photos }`, `myWaitlist` returns it; (b) a second `joinWaitlist(topFeature: ai)` keeps `joinedAt`, changes `topFeature`; (c) `joinWaitlist` with no argument stores `topFeature: null`; (d) `leaveWaitlist` → true and `myWaitlist` → null; (e) user B's `myWaitlist` is null while A is joined; (f) `deleteMyAccount` (check its args in `modules/account/typeDefs.ts`; helper users have `passwordHash: 'x'` — if it needs a real password, call `cascadeDeleteUser(userId)` directly) removes the entry; (g) `exportMyData` JSON contains `waitlist` with `topFeature`; (h) unauthenticated `joinWaitlist` → `Unauthorized`.

- [ ] **Step 3: Run** — FAIL. **Step 4: Implement:**

```graphql
enum ProFeature { ai seasons photos report }
type WaitlistEntry { joinedAt: String! topFeature: ProFeature }
extend type Query { myWaitlist: WaitlistEntry }
extend type Mutation {
  joinWaitlist(topFeature: ProFeature): WaitlistEntry!
  leaveWaitlist: Boolean!
}
```

  (Use whatever extend/merge pattern the other modules use.) `joinWaitlist` upserts by `userId`: `$set: { topFeature: topFeature ?? null, consentAt: now, locale: settings?.locale }`, `$setOnInsert: { joinedAt: now }`. Map dates with `toISOString()`. Add `WaitlistEntry.deleteMany({ userId })` to `cascadeDeleteUser` and `waitlist: await WaitlistEntry.findOne({ userId }).select('-__v -_id -userId').lean()` to `exportUserData`.

- [ ] **Step 5: Run** — PASS; `npm test`, build. **Step 6: Checkpoint.**

---

### Task 4: Evening-before weather push (backend)

**Files:** Create `backend/src/weatherDefaults.ts`, `backend/src/services/weatherPush.ts`, `backend/test/weatherPush.test.ts`. Modify `backend/src/services/pushCopy.ts` (+ `test/pushCopy.test.ts`), `backend/src/services/reminderScheduler.ts` (call from `tick()`), `backend/src/models.ts` (`UserSettings.lastWeatherPushOn?: string`), and add a pointer comment next to `DEFAULT_FROST_THRESHOLD` in `frontend/src/app/core/services/user-settings.service.ts`.

- [ ] **Step 1: `weatherDefaults.ts`:**

```ts
// Same values as frontend/src/app/core/services/user-settings.service.ts (DEFAULT_*_THRESHOLD). Keep in step.
export const DEFAULT_FROST_THRESHOLD = 2;
export const DEFAULT_HEAT_THRESHOLD = 32;
export const LEGACY_FALLBACK = { lat: 55.68, lng: 12.57 };
```

- [ ] **Step 2: Failing copy test** (append to `pushCopy.test.ts`):

```ts
import { weatherPushCopy } from '../src/services/pushCopy';
it('writes the weather push in both languages', () => {
    expect(weatherPushCopy('frost', 0.6, 'en')).toEqual({ title: '❄️ Frost tonight: down to 1°C', body: 'Cover or bring in cold-sensitive plants. Tap for the forecast.' });
    expect(weatherPushCopy('heat', 31.4, 'en')).toEqual({ title: '🔥 Hot tomorrow: up to 31°C', body: 'Water early and give young plants shade. Tap for the forecast.' });
    expect(weatherPushCopy('frost', -2.4, 'da')).toEqual({ title: '❄️ Frost i nat: ned til -2°C', body: 'Dæk kuldefølsomme planter til, eller tag dem ind. Tryk for prognosen.' });
    expect(weatherPushCopy('heat', 33, 'da')).toEqual({ title: '🔥 Varmt i morgen: op til 33°C', body: 'Vand tidligt, og giv unge planter skygge. Tryk for prognosen.' });
});
```

  Implement in `pushCopy.ts`:

```ts
export function weatherPushCopy(kind: 'frost' | 'heat', value: number, locale: PushLocale): { title: string; body: string } {
    const n = Math.round(value);
    const copy = {
        en: {
            frost: { title: `❄️ Frost tonight: down to ${n}°C`, body: 'Cover or bring in cold-sensitive plants. Tap for the forecast.' },
            heat: { title: `🔥 Hot tomorrow: up to ${n}°C`, body: 'Water early and give young plants shade. Tap for the forecast.' },
        },
        da: {
            frost: { title: `❄️ Frost i nat: ned til ${n}°C`, body: 'Dæk kuldefølsomme planter til, eller tag dem ind. Tryk for prognosen.' },
            heat: { title: `🔥 Varmt i morgen: op til ${n}°C`, body: 'Vand tidligt, og giv unge planter skygge. Tryk for prognosen.' },
        },
    } as const;
    return copy[locale][kind];
}
```

  (`Math.round(-2.4)` is `-2`; `Math.round(0.6)` is `1`.)

- [ ] **Step 3: Failing service tests** `weatherPush.test.ts` — mock `../src/services/pushSender` and inject the forecast fetcher:

```ts
import { beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('../src/services/pushSender', () => ({ sendPushToUser: vi.fn(async () => ({ sent: 1, pruned: 0 })) }));
import { sendPushToUser } from '../src/services/pushSender';
import { weatherPushTick, type ForecastFetcher } from '../src/services/weatherPush';
import { createUser } from './helpers';
import { PushSubscription, UserSettings } from '../src/models';

const send = vi.mocked(sendPushToUser);
// 17:30Z = 18:30 in Copenhagen (CET, December)
const EVENING = new Date('2026-12-01T17:30:00Z');
const fetcher = (min: number, max: number): ForecastFetcher => vi.fn(async () => ({ tomorrowMin: min, tomorrowMax: max }));

async function subscriber(email: string, settings: Record<string, unknown> = {}) {
    const u = await createUser(email);
    await PushSubscription.create({ userId: u.userId, endpoint: `https://push.example/${email}`, keys: { p256dh: 'k', auth: 'a' } });
    await UserSettings.create({ userId: u.userId, timezone: 'Europe/Copenhagen', location: { lat: 56.15, lng: 10.21, city: 'Aarhus' }, ...settings });
    return u;
}
const stamp = async (userId: string) => (await UserSettings.findOne({ userId }).lean())?.lastWeatherPushOn;

describe('weatherPushTick', () => {
    beforeEach(() => send.mockClear());

    it('sends a frost push in the evening window and stamps the day', async () => {
        const u = await subscriber('a@test.dk');
        await weatherPushTick(EVENING, fetcher(1, 6));
        expect(send).toHaveBeenCalledTimes(1);
        expect(send.mock.calls[0][1]).toMatchObject({ title: '❄️ Frost i nat: ned til 1°C', url: '/forecast', tag: 'weather-2026-12-01' });
        expect(await stamp(u.userId)).toBe('2026-12-01');
    });

    it('uses English when the locale is en, and heat when hot', async () => {
        await subscriber('a@test.dk', { locale: 'en' });
        await weatherPushTick(EVENING, fetcher(15, 33));
        expect(send.mock.calls[0][1].title).toBe('🔥 Hot tomorrow: up to 33°C');
    });

    it('prefers frost when both apply and respects user thresholds', async () => {
        await subscriber('a@test.dk', { frostThreshold: 4, heatThreshold: 20 });
        await weatherPushTick(EVENING, fetcher(3, 25));
        expect(send.mock.calls[0][1].title).toContain('Frost');
    });

    it('stamps without sending when nothing crosses a threshold', async () => {
        const u = await subscriber('a@test.dk');
        await weatherPushTick(EVENING, fetcher(5, 20));
        expect(send).not.toHaveBeenCalled();
        expect(await stamp(u.userId)).toBe('2026-12-01');
    });

    it('sends once per local day', async () => {
        await subscriber('a@test.dk');
        await weatherPushTick(EVENING, fetcher(0, 5));
        await weatherPushTick(new Date('2026-12-01T19:00:00Z'), fetcher(0, 5));
        expect(send).toHaveBeenCalledTimes(1);
    });

    it('skips outside 18:00–21:00 local', async () => {
        await subscriber('a@test.dk');
        await weatherPushTick(new Date('2026-12-01T16:30:00Z'), fetcher(0, 5)); // 17:30 local
        await weatherPushTick(new Date('2026-12-01T20:30:00Z'), fetcher(0, 5)); // 21:30 local
        expect(send).not.toHaveBeenCalled();
    });

    it('skips users with warnings off, no location, the legacy fallback, or no subscription', async () => {
        await subscriber('off@test.dk', { alertsEnabled: false });
        await subscriber('noloc@test.dk', { location: null });
        await subscriber('legacy@test.dk', { location: { lat: 55.68, lng: 12.57 } });
        const nosub = await createUser('nosub@test.dk');
        await UserSettings.create({ userId: nosub.userId, timezone: 'Europe/Copenhagen', location: { lat: 56.15, lng: 10.21 } });
        await weatherPushTick(EVENING, fetcher(0, 5));
        expect(send).not.toHaveBeenCalled();
    });

    it('leaves the day unstamped when the forecast fails', async () => {
        const u = await subscriber('a@test.dk');
        await weatherPushTick(EVENING, vi.fn(async () => null));
        expect(send).not.toHaveBeenCalled();
        expect(await stamp(u.userId)).toBeUndefined();
    });

    it('fetches once per rounded location', async () => {
        await subscriber('a@test.dk');
        await subscriber('b@test.dk', { location: { lat: 56.151, lng: 10.209 } });
        const f = fetcher(0, 5);
        await weatherPushTick(EVENING, f);
        expect(f).toHaveBeenCalledTimes(1);
        expect(send).toHaveBeenCalledTimes(2);
    });
});
```

  Check `PushSubscription`'s schema for its required fields and adjust `subscriber()`.

- [ ] **Step 4: Implement** `services/weatherPush.ts`:

```ts
import { PushSubscription, UserSettings } from '../models';
import { sendPushToUser } from './pushSender';
import { pushLocale, weatherPushCopy } from './pushCopy';
import { resolveTimeZone, wallClock } from '../modules/reminders/schedule';
import { DEFAULT_FROST_THRESHOLD, DEFAULT_HEAT_THRESHOLD, LEGACY_FALLBACK } from '../weatherDefaults';

export type ForecastFetcher = (lat: number, lng: number) => Promise<{ tomorrowMin: number; tomorrowMax: number } | null>;

const WINDOW_START = 18;
const WINDOW_END = 21;
let running = false;

/** Open-Meteo daily min/max for tomorrow (index 1) in the location's own timezone. */
export const openMeteoTomorrow: ForecastFetcher = async (lat, lng) => {
    try {
        const res = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}` +
            `&daily=temperature_2m_min,temperature_2m_max&forecast_days=2&timezone=auto`);
        const d: any = await res.json();
        const min = d?.daily?.temperature_2m_min?.[1];
        const max = d?.daily?.temperature_2m_max?.[1];
        return typeof min === 'number' && typeof max === 'number' ? { tomorrowMin: min, tomorrowMax: max } : null;
    } catch {
        return null;
    }
};

const pad = (n: number) => String(n).padStart(2, '0');

/**
 * Evening-before frost/heat push: once per local day, between 18:00 and 21:00
 * in the user's zone, for users with a push subscription, weather warnings on
 * and a real saved location. Days with nothing to warn about are stamped too,
 * so each user is checked once per evening.
 */
export async function weatherPushTick(now: Date = new Date(), fetchForecast: ForecastFetcher = openMeteoTomorrow): Promise<void> {
    if (running) return;
    running = true;
    try {
        const subscribed = await PushSubscription.distinct('userId');
        if (subscribed.length === 0) return;
        const settings = await UserSettings.find({ userId: { $in: subscribed }, alertsEnabled: { $ne: false }, location: { $ne: null } }).lean();
        const cache = new Map<string, Promise<{ tomorrowMin: number; tomorrowMax: number } | null>>();

        for (const s of settings) {
            const loc: any = s.location;
            if (typeof loc?.lat !== 'number' || typeof loc?.lng !== 'number') continue;
            if (loc.lat === LEGACY_FALLBACK.lat && loc.lng === LEGACY_FALLBACK.lng) continue;
            const local = wallClock(now, resolveTimeZone(s.timezone));
            if (local.hour < WINDOW_START || local.hour >= WINDOW_END) continue;
            const today = `${local.year}-${pad(local.month)}-${pad(local.day)}`;
            if (s.lastWeatherPushOn === today) continue;

            const key = `${loc.lat.toFixed(2)},${loc.lng.toFixed(2)}`;
            if (!cache.has(key)) cache.set(key, fetchForecast(Number(loc.lat.toFixed(2)), Number(loc.lng.toFixed(2))));
            const forecast = await cache.get(key)!;
            if (!forecast) continue; // retry next tick

            const frost = forecast.tomorrowMin <= (s.frostThreshold ?? DEFAULT_FROST_THRESHOLD);
            const heat = forecast.tomorrowMax >= (s.heatThreshold ?? DEFAULT_HEAT_THRESHOLD);
            if (frost || heat) {
                const copy = frost
                    ? weatherPushCopy('frost', forecast.tomorrowMin, pushLocale(s.locale))
                    : weatherPushCopy('heat', forecast.tomorrowMax, pushLocale(s.locale));
                try {
                    await sendPushToUser(s.userId, { ...copy, tag: `weather-${today}`, url: '/forecast', data: { kind: frost ? 'frost' : 'heat' } });
                } catch (err) {
                    console.error('weather push failed:', err);
                }
            }
            await UserSettings.updateOne({ _id: (s as any)._id }, { $set: { lastWeatherPushOn: today } });
        }
    } finally {
        running = false;
    }
}
```

  Check `sendPushToUser`'s payload type and adapt the call. In `reminderScheduler.ts` `tick()`, after the reminder work (inside the try, before `finally`), call `await weatherPushTick().catch(err => console.error('weather push tick error:', err));` — note `tick()` returns early when no reminders are due; restructure so the weather tick always runs (e.g. move the reminder body into a helper and call both).

- [ ] **Step 5: Run** `npx vitest run test/weatherPush.test.ts test/pushCopy.test.ts test/scheduler.test.ts` — PASS; `npm test`, build.
- [ ] **Step 6: Checkpoint.**

---

### Task 5: Funnel and test email (backend)

**Files:** Create `backend/src/modules/admin/funnel.ts`, `backend/test/funnel.test.ts`, `backend/test/testEmail.test.ts`. Modify `backend/src/modules/admin/{typeDefs,resolvers}.ts`, `backend/src/services/emailSender.ts` (`sendTestEmail(to, locale)` returning `'sent' | 'stub'`).

- [ ] **Step 1: Failing funnel tests** (fixed `now`; insert documents directly with chosen `createdAt`; `computeFunnel(now, start?)` is the pure-ish entry point):

```ts
import { describe, expect, it } from 'vitest';
import { computeFunnel } from '../src/modules/admin/funnel';
import { Plant, PlantAction, User, WaitlistEntry } from '../src/models';

const NOW = new Date('2026-12-01T12:00:00Z');
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000);
const after = (d: Date, n: number) => new Date(d.getTime() + n * 86_400_000);

async function user(email: string, created: Date, role = 'user') {
    const u = await User.collection.insertOne({ email, passwordHash: 'x', role, subscriptionTier: 'free', emailVerified: true, createdAt: created, updatedAt: created });
    return u.insertedId.toString();
}
const plant = (userId: string, at: Date) => Plant.collection.insertOne({ userId, name: 'P', type: 'TOMATO', plantedDate: at, count: 1, createdAt: at, updatedAt: at });
const action = (userId: string, at: Date) => PlantAction.collection.insertOne({ userId, plantId: 'p', type: 'water', createdAt: at, updatedAt: at });

describe('computeFunnel', () => {
    it('counts sign-ups, activation, retention and pro interest with maturity windows', async () => {
        // A: 40 days old, activated (plant+action day 1), retained (action day 22), on waitlist
        const a = await user('a@t.dk', daysAgo(40));
        await plant(a, after(daysAgo(40), 1)); await action(a, after(daysAgo(40), 1)); await action(a, after(daysAgo(40), 22));
        await WaitlistEntry.create({ userId: a, joinedAt: NOW, consentAt: NOW, topFeature: 'photos' });
        // B: 40 days old, plant but no action within 7 days -> not activated
        const b = await user('b@t.dk', daysAgo(40));
        await plant(b, after(daysAgo(40), 2)); await action(b, after(daysAgo(40), 9));
        // C: 10 days old, activated, retention pending
        const c = await user('c@t.dk', daysAgo(10));
        await plant(c, after(daysAgo(10), 0.1)); await action(c, after(daysAgo(10), 0.2));
        // D: 3 days old -> activation pending
        await user('d@t.dk', daysAgo(3));
        // excluded roles
        await user('s@t.dk', daysAgo(40), 'superuser'); await user('demo@t.dk', daysAgo(40), 'demo');

        const f = await computeFunnel(NOW);
        expect(f.signups).toBe(4);
        expect(f.activation).toEqual({ count: 2, of: 3, pending: 1, target: 0.4 });
        expect(f.retention).toEqual({ count: 1, of: 1, pending: 1, target: 0.25 });
        expect(f.proInterest).toEqual({ count: 1, of: 1, pending: 0, target: 0.2 });
        expect(f.topFeatures).toEqual([{ feature: 'photos', count: 1 }]);
    });

    it('starts at FUNNEL_START when given', async () => {
        await user('old@t.dk', daysAgo(60));
        await user('new@t.dk', daysAgo(5));
        const f = await computeFunnel(NOW, daysAgo(30));
        expect(f.signups).toBe(1);
        expect(f.start).toBe(daysAgo(30).toISOString());
    });

    it('handles no users', async () => {
        const f = await computeFunnel(NOW);
        expect(f.signups).toBe(0);
        expect(f.activation.of).toBe(0);
    });
});
```

  Note the funnel counts users whose `retention` window is `[createdAt+21d, createdAt+28d)`: A's action at day 22 qualifies. `pending` for retention = activated users younger than 28 days (C). `proInterest.pending` is always 0.

- [ ] **Step 2: Run** — FAIL. **Step 3: Implement** `funnel.ts` exporting `computeFunnel(now: Date, start?: Date)` per the spec (load counted users with one query; batch-load their plants and actions with `{ userId: { $in } }` and filter in memory — fine at launch scale; document that). Resolver `adminFunnel` (superuser-only) calls it with `process.env.FUNNEL_START ? new Date(process.env.FUNNEL_START) : undefined`; when no start is given, `start` = earliest counted `createdAt` (or `now` if none). GraphQL types per spec (`Funnel`, `Stage`, `FeatureCount { feature: String count: Int! }` with `feature` null for "no answer").

- [ ] **Step 4: Test email** — failing test `testEmail.test.ts`: with `RESEND_API_KEY` unset, superuser `sendTestEmail` → `'stub'`; a normal user → `Forbidden: superuser only`. Implement `sendTestEmail(to, locale)` in `emailSender.ts` (short subject/body en/da: "GrowWatch test email" / "If you can read this, email delivery works." — da: "GrowWatch test-e-mail" / "Kan du læse dette, virker e-mailen.") using the existing send-or-stub path; return `'stub'` when no client, `'sent'` on success, rethrow provider errors. Mutation `sendTestEmail: String!` looks up the caller's email and locale.

- [ ] **Step 5: Docs** — add `FUNNEL_START` (ISO date; start of the launch funnel, defaults to the first counted account) to `backend/.env.example` and to the env list in `CLAUDE.md`.
- [ ] **Step 6: Run** — PASS; `npm test`, build. **Step 7: Checkpoint.**

---

### Task 6: Frontend features and AI gating

**Files:** Modify `frontend/src/app/core/services/auth.service.ts` (+ spec), `frontend/src/app/core/constants/storage-keys.ts`, `CLAUDE.md` (localStorage keys list), `features/home/home.component.ts`, `features/plants/plant-detail.component.ts`, `features/settings/settings.component.ts`, i18n (`auth.featureNotIncluded`: en "Your plan doesn't include this feature." / da "Din plan omfatter ikke denne funktion.").

- [ ] `AuthService`: add `features` to the login/register/me selection sets and to the Google JSON handling; keep a `features = signal<string[]>(…)` seeded from localStorage `growwatch-features` (JSON array) and refreshed from every server response; `hasFeature = (f: string) => this.features().includes(f)` (expose as a method that reads the signal so templates stay reactive). Clear the key on logout.
- [ ] Unit test (`auth.service.spec.ts`): after a login response with `features: ['ai']`, `hasFeature('ai')` is true and the key is stored; after logout, false.
- [ ] Replace the AI-gating `isSuperuser()` uses: Home briefing (template + fetch), plant page smart tip, the two Settings smart-tip checks. Keep `shell.component.ts`'s Admin item on `isSuperuser()`.
- [ ] Tests, build, i18n, check-ui. **Checkpoint.**

---

### Task 7: Pro card (frontend)

**Files:** Create `frontend/src/app/core/services/waitlist.service.ts`, `frontend/src/app/features/settings/pro-card.component.ts` (+ spec). Modify `settings.component.ts` (render `<app-pro-card />` as the last section of the Preferences panel), i18n.

- [ ] `WaitlistService`: `my(): Observable<{ joinedAt: string; topFeature: ProFeature | null } | null>`, `join(topFeature: ProFeature | null)`, `leave()` via the GraphQL client (follow `reminder.service.ts` patterns).
- [ ] `ProCardComponent` per spec §2: states `enabled` (`auth.hasFeature('ai')`), `joined`, `form` and `idle`; consent `gwCheckbox` in a `<label class="flex items-start gap-3 min-h-11">`; radio group (`role="radiogroup"`, native radios with `gwCheckbox`-like styling or chip buttons with `role="radio"`) for the optional feature; Join `btn-primary` `[disabled]="!consent() || busy()"`; Leave `btn-text` → toast `pro.left`; errors → `common.saveFailed`.
- [ ] Keys (en / da):
  - `pro.title` "GrowWatch Pro is coming" / "GrowWatch Pro er på vej"
  - `pro.lead` "Everything in GrowWatch stays free. Pro adds:" / "Alt i GrowWatch forbliver gratis. Pro tilføjer:"
  - `pro.feature.ai` "AI advice" / "AI-råd"; `pro.featureBody.ai` "Tips for your own plants, every morning and evening." / "Råd til dine egne planter, hver morgen og aften."
  - `pro.feature.seasons` "Season comparison" / "Sammenlign sæsoner"; `pro.featureBody.seasons` "See how this year compares with last year." / "Se, hvordan i år klarer sig i forhold til sidste år."
  - `pro.feature.photos` "Photo journal" / "Fotodagbog"; `pro.featureBody.photos` "Follow each planting's growth in pictures." / "Følg hver plantnings vækst i billeder."
  - `pro.feature.report` "Season report" / "Sæsonrapport"; `pro.featureBody.report` "A summary of your season to keep or share." / "Et overblik over din sæson, som du kan gemme eller dele."
  - `pro.notifyMe` "Notify me" / "Giv mig besked"
  - `pro.consent` "Email me when Pro is available. I can leave the list at any time." / "Send mig en e-mail, når Pro er klar. Jeg kan forlade listen når som helst."
  - `pro.question` "Which matters most to you?" / "Hvad betyder mest for dig?"
  - `pro.join` "Join the waitlist" / "Skriv mig på ventelisten"
  - `pro.joined` "You're on the waitlist" / "Du er på ventelisten"
  - `pro.leave` "Leave" / "Forlad"; `pro.left` "You left the waitlist" / "Du har forladt ventelisten"
  - `pro.enabled` "Pro features are on for your account." / "Pro-funktioner er slået til for din konto."
- [ ] Spec: Join disabled until consent; joined state shows Leave; `enabled` state when `hasFeature('ai')`.
- [ ] Tests, build, i18n, check-ui. **Checkpoint.**

---

### Task 8: Admin funnel card and test email (frontend)

**Files:** Modify `frontend/src/app/core/services/admin.service.ts`, `features/admin/admin.component.ts`; create `features/admin/funnel-card.component.ts` (+ spec); i18n.

- [ ] `AdminService.funnel()` and `sendTestEmail()`; users list query adds `lastActiveAt`.
- [ ] `FunnelCardComponent` (`@Input`/`input()` the funnel): rows Sign-ups (count, target 100, ✓ when ≥ 100), Activation, Retention, Interest in Pro (`count / of`, rate `Math.round(count/of*100)%` or "—" when `of = 0`, target %, ✓ when met, "{n} still too new" when `pending > 0`), then "Most wanted in Pro" with feature labels from `pro.feature.*` and `admin.funnel.noAnswer` for null. Header "Launch funnel · since {date}" (dayjs `D MMM YYYY`).
- [ ] Admin page: the card at the top; a **Send test email** `btn-secondary` with an inline `role="status"` result: `admin.testEmail.sent` "Test email sent to {{ email }}. Check your inbox and spam folder." / "Test-e-mail sendt til {{ email }}. Tjek din indbakke og spam."; `admin.testEmail.stub` "Email isn't configured (RESEND_API_KEY missing). Links are only logged on the server." / "E-mail er ikke sat op (RESEND_API_KEY mangler). Links bliver kun logget på serveren."; errors show `admin.testEmail.failed` "Sending failed: {{ message }}" / "Afsendelse mislykkedes: {{ message }}". Users table gains a "Last active" column (`admin.lastActive` "Last active" / "Sidst aktiv"; "—" when null).
- [ ] Other keys: `admin.funnel.title` "Launch funnel" / "Lanceringstragt"; `admin.funnel.since` "since {{ date }}" / "siden {{ date }}"; `admin.funnel.signups` "Sign-ups" / "Tilmeldinger"; `.activation` "Activation" / "Aktivering"; `.retention` "Retention (week 4)" / "Fastholdelse (uge 4)"; `.proInterest` "Interest in Pro" / "Interesse for Pro"; `.target` "target {{ n }}" / "mål {{ n }}"; `.pending` "{{ n }} still too new" / "{{ n }} er stadig for nye"; `.pendingOne` "1 still too new" / "1 er stadig for ny"; `.mostWanted` "Most wanted in Pro" / "Mest ønsket i Pro"; `.noAnswer` "No answer" / "Intet svar"; `admin.testEmail.button` "Send test email" / "Send test-e-mail".
- [ ] Spec: rates, "—" for `of = 0`, pending line.
- [ ] Tests, build, i18n, check-ui. **Checkpoint.**

---

### Task 9: Privacy text

**Files:** `frontend/public/i18n/en.json` and `da.json` (`privacy.body`, `privacy.lastUpdated`).

- [ ] Edit the existing body text (keep its structure and numbering; keep the Railway placeholder):
  - §1 add: "• Waitlist (if you join): the date you joined, the date you gave consent, and your optional answer to which Pro feature matters most." and "• The date you last used the app."
  - §2 add to Consent: "waitlist (you join and leave it in Settings), weather push (you turn on notifications and weather warnings)".
  - New line in §3 or a short §: "Weather warnings: your saved location and timezone are used to check tomorrow's forecast with Open-Meteo and, if notifications and weather warnings are on, send a frost or heat push around 18:00."
  - §4 add: "• Waitlist entry: until you leave the list, until Pro launches and we have emailed you, or until you delete your account." and "• Accounts not used for two years are deleted after a warning email."
  - Add: "Statistics shown to the operator (sign-ups, activation, retention, waitlist interest) are computed from the data above. There is no third-party tracking."
  - Same content in Danish, natural wording.
  - `privacy.lastUpdated` → "1 December 2026" / "1. december 2026" (match the existing format).
- [ ] i18n 0/0/0; build. **Checkpoint.**

---

### Task 10: Verification and phone check

- [ ] Backend `npm test`, `npm run build`; frontend tests (PowerShell), build, i18n 0/0/0, check-ui 0.
- [ ] Restart the backend dev server (`ts-node` has no watch): stop the process on port 4000, `cd backend; npm run dev` in the background.
- [ ] Phone check (headless Chrome via puppeteer-core in the scratchpad, 360×740; throwaway accounts saved to a file immediately, deleted with `deleteMyAccount` in a `finally`; never mint tokens):
  1. Settings → Pro card: Join disabled until consent; join with "Photo journal"; joined state; Leave → toast; en and da.
  2. A temporary superuser: create with `npx ts-node scripts/create-superuser.ts` against the **local** dev database (read the script for its arguments), sign in, check the Admin funnel card renders (counts may be small) and Send test email shows the stub message locally; delete that account afterwards (`deleteMyAccount`, or the script's counterpart if deleting a superuser via the API is blocked — report what you did).
  3. Privacy page shows the new sections in en and da.
  4. check-ui-style measurements on Settings and Admin at 360px: no overflow, targets ≥ 44, inputs named.
- [ ] Update `docs/superpowers/specs/2026-11-26-business-model-mvp-design.md`? No — record progress in the final report only.
- [ ] **Checkpoint** with results.
