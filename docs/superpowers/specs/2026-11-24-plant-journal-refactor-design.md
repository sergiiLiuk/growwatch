# Plant Journal Refactor — Design

**Date:** 2026-11-24
**Branch:** `refactor/plant-journal`
**Status:** Approved in grilling session, pending spec review

## Goal

Turn GrowWatch from a live-sensor greenhouse monitor into a plant journal: users add plants, track care, archive them after harvest, and browse their history. Remove all live/sensor functionality, harden the backend for production, and split the monolithic resolvers file. The visual redesign is a **separate, later project**; this refactor keeps UI changes minimal.

Production has a single real user (the owner), so data changes need no user communication — only a backup.

## Decisions

| # | Decision |
|---|----------|
| 1 | No explicit "season" concept. The archive date's year acts as the season. |
| 2 | Plants are archived individually (existing flow, with harvest summary) or in bulk (new, without summary). |
| 3 | New **History** page: archived plants grouped by **year → month of `archivedAt`**. |
| 4 | Comparison between years is **out of scope**. |
| 5 | Remove **all** sensor logic: Shelly, sensor store, hourly aggregation, light utils, WebSocket subscription, sensor UI. |
| 6 | Weather (Open-Meteo) stays and becomes available to everyone. |
| 7 | AI features (smart tips, daily briefing) stay in code, reworked to not use sensors, and are **visible to superusers only**. |
| 8 | Tier gating removed from the UI; `subscriptionTier` field stays in the DB for a future AI tier. |
| 9 | Alerts and Digest pages are removed; weather warnings move onto Home next to due reminders. |
| 10 | Navigation: minimal changes only (drop removed pages, add History). |
| 11 | Scope includes security fixes, basic tests, and splitting `resolvers.ts` into domain modules. |
| 12 | History supports open, restore, and permanent delete (with confirmation). No bulk delete. |

## 1. Removal of live data

### Backend — delete
- `shellyCloud.ts`, `shellyCloudPoller.ts`, `crypto.ts` (only Shelly uses it), `sensorStore.ts`, `lightUtils.ts`, `pubsub.ts`
- Models: `HourlySensorData`, `ShellyDevice`, `ShellyAccount`
- In `resolvers.ts`: `hourAccum`, `upsertCurrentHour`, `saveHourlyData`, `handleSensorData`, `startHourlyAggregation`, `primaryPlantType` / `refreshPrimaryPlant` / `initPlantCache`, all Shelly resolvers, `SensorData` / `HourlySensorData` field resolvers, the `Subscription` type
- Schema: `SensorData`, `HourlySensorData`, `LightStatusInfo`, `LightStatusEnum`, `ShellyDevice`, `ShellyAccountInfo`, queries `sensorData`, `latestSensorData`, `hourlyData`, `hourlyDataRange`, `myShellyDevices`, `shellyAccount`, the Shelly mutations, `Subscription`. (`setSubscriptionTier` and the admin tier arguments stay in the API; only the UI for them is removed.)
- `index.ts`: WebSocket server + `graphql-ws` wiring, Shelly poller start, hourly aggregation start
- `UserSettings` fields: `tempMin`, `tempMax`, `humidityMin`, `humidityMax`, `digestTime`, `digestEnabled`
- `Plant.dailyLightHours` (used only for light thresholds). **`monitored` stays** — it is the active/paused plant status.
- Dependencies no longer needed: `ws`, `graphql-ws`, `graphql-subscriptions` (verify each is unused before removing)
- `cascadeDeleteUser` / `exportUserData`: drop sensor and Shelly collections

### Frontend — delete
- Services: `sensor.service.ts`, `shelly.service.ts`, `tier.service.ts`
- Features: `temperature/`, `humidity/`, `alerts/`, `digest/`, `upgrade/`, `settings/shelly-connect.component.ts`, `settings/shelly-setup.component.ts`
- `tier.guard.ts` and all `tierGuard(...)` route usages
- Atoms/pipes: `sensor-card.component.ts`, `sensor-format.pipe.ts`, `sparkline.component.ts` (if no remaining user)
- Home: mood ring, Key Metrics, stale-data indicator, any sensor subscription
- Settings: temperature/humidity range, Shelly section, digest settings, tier display
- Admin: tier column/selector
- Apollo client: WS link and split link → HTTP link only
- Plant forms/detail: `dailyLightHours` inputs and display
- `PLANT_LIGHT_RANGES` and other light-threshold helpers
- Translation keys for everything above, removed from **both** `en.json` and `da.json`

### Kept
- Weather: `weatherFetch.ts`, `weather.service.ts`, `weather-risk.ts`, forecast page, `forecast-strip`, frost/heat/wind thresholds, `alertsEnabled` (now governs weather warnings on Home)
- Plants, actions, reminders, Web Push, calendar, auth, admin, data export, account deletion

## 2. AI features — superuser only

- `smartTip`, `dailyBriefing`, `regenerateBriefing` resolvers require `role === 'superuser'`; other callers get `null` / an authorization error.
- `smartTipScheduler` selects superusers instead of `subscriptionTier ∈ {plus, pro}`.
- `SmartTipService.buildContext` drops the `sensors` input; prompts use weather, plant age, care plan, recent actions, and due reminders. `StubLlmProvider` and `ClaudeLlmProvider` prompt text updated accordingly.
- Frontend renders tip/briefing UI and the related settings (`smartTipsEnabled`, `morningTipTime`, `eveningTipTime`) only for superusers, via a new `isSuperuser` computed on `AuthService` (`user()?.role === 'superuser'`, the same check `superuserGuard` uses).

## 3. Home "Today"

Home becomes the single "what do I do today" view, using only existing building blocks:
- Forecast strip (existing component; links to `/forecast`)
- Weather warnings (frost/heat/wind) computed with `weather-risk.ts`, respecting `alertsEnabled` and user thresholds — logic moved from `alerts.component.ts`
- Due reminders attention card (existing)
- Active plants list (existing)
- Daily briefing card — superuser only

Layout follows the current Home style; no visual redesign.

## 4. History

### Data model
- New top-level `Plant.archivedAt: Date | null`.
- Set to `now` by `setPlantArchived(id, true)`, `archivePlantWithSummary`, and the new bulk mutation. Cleared to `null` on restore (`setPlantArchived(id, false)`).
- `harvestSummary.archivedAt` stays for backward compatibility but `Plant.archivedAt` is the source of truth.
- Exposed on GraphQL `Plant` as `archivedAt: String`.

### API
- `archivePlants(ids: [String!]!): Int!` — archives the caller's plants among `ids` (no summary), returns count. Ids not owned by the caller are ignored.
- `removePlant` additionally cascades `PlantReminder` and `SmartTip` for the plant (today it only deletes `PlantAction`).
- History reads via the existing `plants(includeArchived: true)` query, filtered to `archived === true` client-side. No new query; a single user's plant list is small.

### UI
- Route `/history` (inside shell), nav entry added in the existing style on desktop sidebar and mobile bottom nav.
- Page lists archived plants grouped by year (descending), then month (descending), using dayjs on `archivedAt`. Each row: name, type, code, planted date, archived date, harvest ratings if present.
- Row opens the existing plant detail page (already renders archived plants and harvest summaries).
- Actions per plant: **Restore** and **Delete permanently** (custom confirmation modal per UI conventions, no native `confirm()`).
- Empty state via existing `empty-state` atom.
- Plants page gets a **Select** mode: checkboxes on active plants + "Archive selected" action calling `archivePlants`. Individual archive with harvest summary is unchanged.
- Grouping logic lives in a pure util (`core/utils/history.ts`) so it can be unit tested.

## 5. Backend structure — module split

`resolvers.ts` (1,327 lines) and `schema.ts` split by domain:

```
backend/src/modules/
  auth/        typeDefs.ts resolvers.ts   (login, register, reset, verify, me, deleteMyAccount)
  plants/      typeDefs.ts resolvers.ts   (plants, archive, history, actions, events)
  reminders/   typeDefs.ts resolvers.ts   (reminders, push subscribe)
  settings/    typeDefs.ts resolvers.ts   (UserSettings)
  admin/       typeDefs.ts resolvers.ts   (allUsers, admin* mutations)
  ai/          typeDefs.ts resolvers.ts   (smartTip, dailyBriefing)
  account/     typeDefs.ts resolvers.ts   (exportMyData, cascadeDeleteUser)
backend/src/graphql/
  context.ts   (Ctx type, requireUser, requireSuperuser helpers)
  schema.ts    (merges module typeDefs + resolvers into one executable schema)
```

Each module owns its mappers (`mapPlant`, `mapReminder`, …). Shared base types (`Query`, `Mutation` roots) use `extend type`. GraphQL operation names and shapes stay identical except for the removals and additions listed above, so the frontend needs no changes beyond those.

## 6. Security and production hardening

- **No superuser auto-seed.** Remove creation of `super` / `test1234!` from boot. Add `backend/scripts/create-superuser.ts` (email + password from CLI args/env) for fresh databases. The existing production superuser is untouched.
- **JWT secret required in production.** Boot fails if `NODE_ENV=production` and `JWT_SECRET` is unset; dev fallback kept for local.
- **CORS allowlist** from `CORS_ORIGINS` env (comma-separated); default to localhost origins in dev. Native app origins (`capacitor://localhost`, `https://localhost`) included in the default list.
- **Rate limiting** on `login`, `register`, `requestPasswordReset`, `resendVerificationEmail`, and `/auth/google`: in-memory limiter keyed by client IP (e.g. 10 attempts / 15 min). Requires the Vercel proxy (`frontend/api/graphql.js`) to forward `x-forwarded-for`, and Express `trust proxy` configured.
- **Startup migrations removed from `index.ts`.** All existing one-shot migrations have already run on the only database; delete them. New one-off work goes in `backend/scripts/migrate-plant-journal.ts`, run manually:
  1. backfill `Plant.archivedAt` for archived plants (`harvestSummary.archivedAt` → else `updatedAt`)
  2. `$unset` `dailyLightHours`, removed `UserSettings` fields
  3. drop `hourlysensordatas`, `shellydevices`, `shellyaccounts` collections
  Script is idempotent and prints what it changed; supports `--dry-run`.

## 7. Testing

- **Backend:** add Vitest + `mongodb-memory-server`. Integration tests against the executable schema for:
  - plant CRUD scoped per user (user B cannot read/modify user A's plants)
  - archive / bulk archive set `archivedAt`; restore clears it; `archivePlants` ignores foreign ids
  - `removePlant` cascades actions, reminders, tips
  - AI resolvers reject non-superusers
  - rate limiter blocks after threshold
  - migration script on a seeded fixture (idempotent second run changes nothing)
- **Frontend:** unit tests for `core/utils/history.ts` grouping; existing `app.spec.ts` passes; `npm run build` succeeds.
- **Manual smoke** before merge: login, add/edit plant, log action, set reminder, archive single + bulk, History restore/delete, forecast, settings save, admin (as superuser), both locales.

## 8. Rollout

1. `mongodump` of production MongoDB (Railway) before deploy.
2. Merge and deploy (Vercel + Railway).
3. Run `migrate-plant-journal.ts --dry-run`, then for real, against production.
4. Set `CORS_ORIGINS`; confirm `JWT_SECRET` is set on Railway.
5. Remove `SHELLY_ENC_KEY` from Railway env.
6. Update `CLAUDE.md` to describe the new architecture (part of the PR).

## Out of scope

- Visual/UX redesign (next project)
- Comparison between years
- AI tier, chat assistant, photo diagnosis, billing
- Real email via Resend (blocked on DNS)
- Error tracking / monitoring, backup automation
- Frontend component splitting (`plant-detail`, `settings`, `home`)
