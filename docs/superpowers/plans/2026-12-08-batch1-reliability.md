# Batch 1: Reminder reliability — plan

Branch `feat/reliability` → staging → owner check → master. Source: the first-release analysis (doc "GrowWatch feature and UX analysis for the first release", 8 Dec 2026) and the 7 Dec finding that reminders silently went out only once an hour.

**Goal:** know when reminders stop or fail, and never mark a reminder as sent when it was not.

## 1. Delivery outcome per reminder (backend)

- `sendPushToUser` returns `{ sent, pruned, failed, subscriptions }`.
- Scheduler, per due reminder:
  - `sent > 0` → notified, stamp `lastNotifiedAt` (as today).
  - `subscriptions === 0` → **undelivered** (user has no device for push): stamp, so it is not retried every minute; Home still shows it as due.
  - otherwise (every send failed) → **failed**: do not stamp, so the next tick retries; give up and stamp once the reminder is more than 6 hours overdue (the push TTL).
- Daily counters in a new `SchedulerStat` collection (`day` UTC, `notified`, `sent`, `undelivered`, `failed`), `$inc` only when something happened. Last tick time kept in memory.

## 2. Heartbeat (backend)

- Optional env `REMINDER_HEARTBEAT_URL` (a Healthchecks.io ping URL). After a successful reminder pass, ping it at most every 5 minutes; when the pass throws, ping `<url>/fail`. Timeout 5 s, errors ignored.
- Owner sets up a Healthchecks check "GrowWatch reminders": period 5 min, grace 10 min, email alert; puts the URL on Railway production only.

## 3. Admin "Reminders" card

- Query `adminReminderHealth` (superuser): `lastTickAt`, `pushConfigured`, `heartbeatConfigured`, `devices` (push subscriptions), `usersWithPush`, `days` (last 7 days of counters).
- Card on Admin, first after the funnel: a status line (green "Checking every minute" when the last check is under 3 min old, amber when late, red over 15 min or when push is not configured), today's Sent / No device / Failed, and a 7-day table. Built from the existing card pattern and tokens; en/da/nb texts (nb = English copy, as for Admin).

## 4. Docs

- `docs/operations.md`: heartbeat setup; `.env.example` and `CLAUDE.md`: the new variable.
- Sentry and UptimeRobot: already described in operations.md section 2 (steps 7–8); the owner does those accounts.

## Tests

- Scheduler: undelivered stamps and counts; failed does not stamp and is retried; failed more than 6 h overdue is stamped; counters increase.
- Heartbeat: pings the URL after a pass, `/fail` on error, at most once per 5 min, nothing when unset.
- Admin query: superuser only; returns the counters.
- `schema-fields` lists the new query.

## Staging check (owner)

Admin → Reminders card shows a recent check time and push "not configured" (staging has no VAPID keys, as intended). Production check after merge: set a reminder 3 minutes ahead, swipe the app away, see it arrive and "Sent 1" on the card.
