# Sub-project 3: Free-Tier Launch Features — Design

**Date:** 2026-12-01
**Status:** Approved by the owner (2026-12-01)
**Part of:** [Business Model and MVP](2026-11-26-business-model-mvp-design.md), build order item 3. Builds on the plant-journal refactor and UX passes 1–3C-2 (branch `refactor/plant-journal`, last commit a4b8f5a).

## Goal

Ship the free-tier features the MVP plan requires before launch: a frost/heat push the evening before, a "Pro is coming" card with a waitlist, the four funnel numbers on Admin, a working-email check, a privacy page that describes all of this, and a per-feature plan gate so phase 2 can open Pro without hunting for superuser checks.

## Decisions

| # | Decision |
|---|---|
| 1 | Scope: the Must-haves (weather push, Pro card and waitlist, Admin funnel, privacy update, email check) plus the plan gate. Inactive-account deletion is stated as policy only; `lastActiveAt` is recorded from now so the job can be built later. |
| 2 | The weather push goes out once per local day between 18:00 and 21:00 in the user's timezone. No new setting. Frost and heat only; wind stays in-app. |
| 3 | The waitlist stores no email address; the account email is used later. One entry per user. |
| 4 | Funnel counts only role `user`; the period starts at `FUNNEL_START` (env) or the first counted account. Too-new accounts are reported as pending, never as failures. |
| 5 | Superusers have every feature; tier `pro` has every feature; `free` and `plus` have none. Admin permissions stay on the superuser role. |

## Out of scope

The inactive-account deletion job and its warning email; payments, pricing, Pro features for normal users; landing page, Play listing (sub-project 5); backups and monitoring (sub-project 4); the Railway region text (owner).

## 1. Evening-before weather push

**Service:** new `backend/src/services/weatherPush.ts`, exporting `weatherPushTick(now = new Date())`, called from the existing reminder `tick()` (so it runs on the hourly interval, request-driven ticks and `GET /api/cron/tick`). Guarded against overlapping runs like `tick()`.

**Eligible user** (all of):
- at least one `PushSubscription`;
- `UserSettings.alertsEnabled !== false`;
- `UserSettings.location` set with numeric lat/lng and not the legacy fallback (55.68, 12.57);
- local time in the user's zone (`resolveTimeZone(settings.timezone)`) is in [18:00, 21:00);
- `UserSettings.lastWeatherPushOn` ≠ today's local date (`YYYY-MM-DD`).

**Forecast:** Open-Meteo daily `temperature_2m_min,temperature_2m_max` with `forecast_days=2&timezone=auto`; index 1 is tomorrow. One request per location rounded to 2 decimals per tick (cache in a `Map` for the tick). A failed or malformed response skips those users for this tick without stamping.

**Rule:** thresholds are the user's `frostThreshold`/`heatThreshold`, defaulting to `DEFAULT_FROST_THRESHOLD = 2` and `DEFAULT_HEAT_THRESHOLD = 32` (new constants in `backend/src/weatherDefaults.ts`, the same values as `frontend/src/app/core/services/user-settings.service.ts`; a comment in both files points at the other).
- frost when `tomorrow.min <= frost`; heat when `tomorrow.max >= heat`;
- frost wins when both apply; neither → stamp the day (checked, nothing to send) so the user is not rechecked until tomorrow.

**Push:** `pushCopy` gains `weatherPushCopy(kind: 'frost' | 'heat', value: number, locale)`:
- en frost: title "❄️ Frost tonight: down to {n}°C", body "Cover or bring in cold-sensitive plants. Tap for the forecast."
- en heat: "🔥 Hot tomorrow: up to {n}°C", "Water early and give young plants shade. Tap for the forecast."
- da frost: "❄️ Frost i nat: ned til {n}°C", "Dæk kuldefølsomme planter til, eller tag dem ind. Tryk for prognosen."
- da heat: "🔥 Varmt i morgen: op til {n}°C", "Vand tidligt, og giv unge planter skygge. Tryk for prognosen."
- `{n}` is the rounded value. `tag: 'weather-<YYYY-MM-DD>'`, `url: '/forecast'`.
- Locale via `pushLocale(settings.locale)`.

**Stamping:** after a send attempt (success or push error, error logged) set `lastWeatherPushOn` to today's local date.

**Model:** `UserSettings.lastWeatherPushOn?: string`.

## 2. "Pro is coming" card and waitlist

**Model:** new `WaitlistEntry` collection: `userId` (unique index), `joinedAt`, `consentAt`, `topFeature: 'ai' | 'seasons' | 'photos' | 'report' | null`, `locale`.

**GraphQL** (new module `backend/src/modules/waitlist/`):
- `enum ProFeature { ai seasons photos report }`
- `type WaitlistEntry { joinedAt: String! topFeature: ProFeature }`
- `myWaitlist: WaitlistEntry` (null when not joined)
- `joinWaitlist(topFeature: ProFeature): WaitlistEntry!` — upsert; first call sets `joinedAt` and `consentAt`, later calls update `topFeature` (and `consentAt` to now) and keep `joinedAt`.
- `leaveWaitlist: Boolean!` — deletes the entry.
- All require a signed-in user and act only on that user.
- `cascadeDeleteUser` deletes the entry; `exportMyData` includes `waitlist`.

**Settings card** (Preferences tab, last section; new `features/settings/pro-card.component.ts`):
- Users without the `ai` feature:
  - title `pro.title` "GrowWatch Pro is coming"; line `pro.lead` "Everything in GrowWatch stays free. Pro adds:"; four items `pro.feature.ai|seasons|photos|report` with a one-line description each (`pro.featureBody.*`).
  - Not joined: `btn-primary` **Notify me** reveals an inline form: native checkbox (`gwCheckbox`) "Email me when Pro is available. I can leave the list at any time." (`pro.consent`); optional radio group "Which matters most to you?" (`pro.question`) with the four features; **Join the waitlist** (`btn-primary`, disabled until consent).
  - Joined: "✓ You're on the waitlist" (`pro.joined`) and `btn-text` **Leave** → `leaveWaitlist`, toast `pro.left`.
  - Errors → `common.saveFailed` toast.
- Users with the `ai` feature: `pro.enabled` "Pro features are on for your account."
- Built with the 3C-2 kit; `check-ui` 0.

## 3. Funnel, last activity, email check

**`lastActiveAt`:** new `User.lastActiveAt?: Date`. Set on password and Google sign-in, and in GraphQL context for authenticated requests when unset or older than 24 h (fire-and-forget `updateOne`). Shown in the Admin users list.

**Funnel** (`adminFunnel: Funnel!`, superuser-only, in `backend/src/modules/admin/funnel.ts`):
- Counted users: role `user`, `createdAt >= start` where `start = FUNNEL_START` (ISO date env var) or the earliest counted `createdAt`.
- `signups` = counted users. Target 100.
- `activation`: denominator = counted users with `createdAt <= now − 7 days`; numerator = those with a `Plant` created and a `PlantAction` created, both within `[createdAt, createdAt + 7 days)`. `pending` = counted users younger than 7 days. Target 0.40.
- `retention`: denominator = activated users with `createdAt <= now − 28 days`; numerator = those with ≥ 1 `PlantAction` in `[createdAt + 21 days, createdAt + 28 days)`. `pending` = activated users younger than 28 days. Target 0.25.
- `proInterest`: denominator = retained users; numerator = those with a `WaitlistEntry`. Target 0.20.
- `topFeatures`: count of all waitlist entries by `topFeature` (including null as "no answer").
- Type: `Funnel { start: String! signups: Int! activation: Stage! retention: Stage! proInterest: Stage! topFeatures: [FeatureCount!]! }`, `Stage { count: Int! of: Int! pending: Int! target: Float! }`.

**Admin card** "Launch funnel" at the top of Admin: four rows (stage, `count / of`, rate %, target %, ✓ when met, "N still too new" when `pending > 0`), then "Most wanted in Pro" counts. Rate shows "—" when `of = 0`.

**Email check:** `sendTestEmail: String!` (superuser-only) sends a short en/da message to the caller's address through `emailSender` and returns `'sent'`, `'stub'` (no `RESEND_API_KEY`) or throws the provider error. Admin button **Send test email** shows the outcome inline (`role="status"`).

## 4. Plan gate

- New `backend/src/plans.ts`: `type Feature = 'ai' | 'seasonComparison' | 'photos' | 'seasonReport'`; `PLAN_FEATURES: Record<SubscriptionTier, Feature[]>` (free [], plus [], pro all); `featuresFor(user)` (superuser → all); `hasFeature(user, feature)`; `requireFeature(ctx, feature)` throwing `'auth.featureNotIncluded'` (en/da keys added).
- Replace the superuser checks that gate AI (AI resolvers, the smart-tip scheduler's user selection) with `hasFeature(…, 'ai')`. Admin and account checks keep the role.
- Auth payloads and the current-user query expose `features: [String!]!`. Frontend `AuthService.features` signal (from the server; localStorage key `growwatch-features` as a startup hint, added to `storage-keys.ts` and CLAUDE.md) and `hasFeature(f)`; the AI UI (Home briefing, plant smart tip, Settings smart-tip section) uses `hasFeature('ai')`. The shell's Admin item stays on `isSuperuser()`.

## 5. Privacy page (en + da)

Update `privacy.body` and `privacy.lastUpdated`:
- Data we collect: waitlist entry (join date, consent date, optional favourite feature); the date you last used the app.
- Why: waitlist — consent (Art. 6(1)(a)); weather push — consent (you turn on notifications and weather warnings).
- Weather: your saved location and timezone are used to check tomorrow's forecast and, if notifications and weather warnings are on, send a frost or heat push around 18:00.
- How long: waitlist entry until you leave it, Pro launches and we have emailed you, or you delete your account; accounts unused for two years are deleted after a warning email.
- Statistics: the Admin numbers are computed from data already stored; no third-party tracking.
- The Railway region placeholder is left for the owner.

## 6. Testing

**Backend (Vitest, push sending mocked):**
- Weather push: frost, heat, both (frost wins), neither (stamped, nothing sent), outside 18–21, already sent today, `alertsEnabled` false, no location, legacy fallback location, no push subscription, Danish copy, forecast failure (not stamped), user thresholds vs defaults.
- Waitlist: join, update keeps `joinedAt`, leave, other users isolated, cascade delete, export includes it.
- Funnel: fixed dates covering excluded roles, 7- and 28-day maturity, activation needs both plant and action, retention window, pro interest, `FUNNEL_START`, empty denominators.
- `lastActiveAt` written at most once per 24 h; set on sign-in.
- `sendTestEmail`: stub mode, provider error, non-superuser rejected.
- `hasFeature` per tier and role; AI resolver allowed for superuser and pro, rejected for free with `auth.featureNotIncluded`.

**Frontend (Vitest):** Pro card states (not joined, form with Join disabled until consent, joined, enabled for `ai`); `AuthService.hasFeature`; funnel card renders rates, "—" and pending.

**Guards:** i18n 0 / 0 / 0; `check-ui` 0.

**Phone check** (360×740, throwaway accounts saved to a file and deleted afterwards): join and leave the waitlist from Settings (en and da); a temporary superuser (created with `scripts/create-superuser.ts`, deleted afterwards) sees the funnel card and the Send test email outcome; privacy page shows the new sections in both languages. The weather push decision is covered by backend tests with a fixed clock.
