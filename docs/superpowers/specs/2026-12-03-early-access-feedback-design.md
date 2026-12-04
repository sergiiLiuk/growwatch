# Early-Access Feedback — Design

**Date:** 2026-12-03
**Status:** Agreed in brainstorming, pending owner review of this document
**Builds on:** [Business model and MVP](2026-11-26-business-model-mvp-design.md) (free-tier launch, go/no-go after three months)

## Goal

In the first months after launch, get signed-in users to **actively report problems and ideas**, with enough technical context to act on them, and make sure the owner sees each report quickly. The feature presents GrowWatch as being in **early access** and can be switched off later without code changes.

## Decisions

| # | Decision |
|---|----------|
| 1 | Only **signed-in** users can send feedback. Reports are tied to the account. No anonymous form on the sign-in screens. |
| 2 | The always-visible entry point is a thin **early-access strip** at the top of every page inside the shell (phone and tablet); on desktop it is an item in the sidebar. |
| 3 | The strip can be closed with ✕; it **comes back after 14 days**. The hidden-until date is stored per user in the database. |
| 4 | The owner gets **one email per report** (Resend), immediately. |
| 5 | A **one-time card on Home** asks for feedback **7 days after sign-up**, only if the user has logged at least one care action. Either answer hides it for good. |
| 6 | Built in-house as a `feedback` backend module (same shape as `waitlist`), not a third-party widget. |
| 7 | Replying from Admin is **out of scope**; the owner replies from their own mail via a `mailto:` link. |
| 8 | Screenshots are out of scope. |

## 1. What users see

### 1.1 Early-access strip

Shown at the top of every page inside the shell while early access is on and the user has not hidden it:

> 🌱 **Early access** · Found a problem or have an idea? **Send feedback**  ✕

- "Send feedback" opens the feedback form (1.2).
- ✕ sets `feedbackStripHiddenUntil = now + 14 days` (server time) and hides the strip on all devices.
- Desktop (`lg` and up): no strip; the sidebar gets a "💬 Send feedback" item with a small "Early access" label, under the main navigation. It opens the same form.
- The strip is part of the page flow (not overlaying content), height at most 2.75rem, `gw-*` tokens, passes `check-ui`.

### 1.2 Feedback form (dialog)

Opened from: the strip, the desktop sidebar item, **Settings › Help & app › Send feedback** (always present, also after early access ends), the Home card (1.4), and the **Report** link on error messages (1.3).

Fields:

- **Type**: Problem / Idea / Other (radio, Problem pre-selected).
- **What happened?**: textarea, required, 5–2000 characters after trimming. Counter appears from 1800.
- **Include technical details**: checkbox, ticked by default. Below it, a fold-out "What's included" lists the exact values that will be sent (see 3.2).
- Actions in a `gw-actions` row: **Send** (primary), **Cancel**.

After a successful send: the dialog closes and a success toast says "Thanks! We read every message." On failure the dialog stays open with the text kept and an inline error; a rate-limit error says "You've sent several reports in a short time. Please try again in a little while."

### 1.3 "Report" on error messages

Error toasts (`ToastService.error`) can carry a **report context**: a short action name and detail (for example `logCare` / `water · network error`). Such toasts show a **Report** button. It opens the form with Problem selected, the message empty, and the context added to the technical details (`failedAction`). Toasts without context are unchanged. Existing call sites that matter most get a context in this sub-project: logging care (plant page, Home, calendar), saving a planting, saving reminders, saving settings, and load failures of plants and reminders.

### 1.4 One-time card on Home

Shown when all of these hold:

- early access is on,
- the account was created at least 7 days ago,
- the user has logged at least one care action (any type),
- `feedbackAskedAt` is not set.

> **GrowWatch is new.** Is anything not working, or missing? **[Tell us]** **[All good]**

"Tell us" opens the form and sets `feedbackAskedAt`; "All good" sets it and hides the card. It sits below the tasks and above the weather card. It never appears together with the "set your first planting / first reminder" cards (those come first).

### 1.5 Welcome screen

While early access is on, the Welcome screen (first planting) gets one line under its intro: "GrowWatch is brand new. If something's broken or confusing, tap Send feedback."

### 1.6 Switch

`environment.earlyAccess` (build time, from the Vercel env var `EARLY_ACCESS`, default `true`; written by `scripts/set-env.js` like `BACKEND_URL`). Off hides the strip, the desktop sidebar label, the Home card and the Welcome line. The Settings row and the Report links stay.

## 2. What the owner sees

### 2.1 Email per report

Sent through the existing email sender (Resend) to `FEEDBACK_EMAIL` (new backend env var; falls back to no email when unset). Subject: `[GrowWatch feedback] Problem from user@example.com`. Body: type, message, technical details, sent time, and a link to `${FRONTEND_URL}/admin#feedback`. Plain text plus a simple HTML version, English only (owner-facing).

Sending happens after the report is saved. A send failure is logged (and reported to Sentry when configured) and never fails the mutation. Without `RESEND_API_KEY` the existing stub logs the email to the console.

### 2.2 Admin › Feedback

A new section on the Admin page (superusers only):

- Filter: **New** (default) / **Done** / **All**.
- Each report: type badge, message (full text, line breaks kept), sender email as a `mailto:` link, date and time, technical details in a fold-out.
- **Mark done** / **Mark new** per report.
- Newest first; loads 50 at a time with "Load more".
- The Admin item in the navigation shows a small count badge with the number of New reports (hidden at 0), fetched with the Admin page data and on app start for superusers.

## 3. Data and API

### 3.1 Collections

New `Feedback` collection:

| Field | Type | Notes |
|---|---|---|
| userId | string, indexed | the sender |
| email | string | sender's email at the time of sending |
| type | `'problem' \| 'idea' \| 'other'` | |
| message | string | trimmed, 5–2000 chars |
| context | object, optional | see 3.2; absent when the user unticked technical details |
| status | `'new' \| 'done'` | default `new`, indexed with createdAt |
| createdAt | Date | |
| doneAt | Date, optional | set when marked done, cleared when marked new |

`UserSettings` gains `feedbackStripHiddenUntil?: Date` and `feedbackAskedAt?: Date`, exposed through the existing settings query and set through two small mutations (3.3), not through `updateUserSettings`, so they do not trigger the "Saved" toast.

### 3.2 Technical details (`context`)

Collected on the device, only these keys, each a string capped at 200 characters (the server re-validates and drops unknown keys):

- `appVersion` (from `environment.appVersion`)
- `page` (router URL without query string)
- `userAgent`
- `viewport` (e.g. `412×915`)
- `language` (active app language)
- `failedAction` (only from a Report link)

Nothing else is sent: no page content, form values or screenshots.

### 3.3 GraphQL

```graphql
input FeedbackContextInput { appVersion: String, page: String, userAgent: String, viewport: String, language: String, failedAction: String }
type FeedbackContext { appVersion: String, page: String, userAgent: String, viewport: String, language: String, failedAction: String }

type Feedback { id: ID!, email: String!, type: String!, message: String!, context: FeedbackContext, status: String!, createdAt: String!, doneAt: String }

extend type Mutation {
  sendFeedback(type: String!, message: String!, context: FeedbackContextInput): Boolean!
  hideFeedbackStrip: String!          # returns the new hidden-until ISO date
  markFeedbackAsked: Boolean!
  setFeedbackStatus(id: ID!, status: String!): Feedback!   # superuser
}

extend type Query {
  feedback(status: String, offset: Int, limit: Int): [Feedback!]!   # superuser
  feedbackNewCount: Int!                                            # superuser
}
```

Errors use the existing translation-key convention (`feedback.tooShort`, `feedback.tooLong`, `feedback.rateLimited`, `feedback.invalidType`).

## 4. Rules and safety

- `sendFeedback`, `hideFeedbackStrip` and `markFeedbackAsked` require a signed-in user; admin queries and `setFeedbackStatus` require a superuser.
- **Rate limit:** at most 5 reports per user per rolling hour, counted from the `Feedback` collection (survives restarts and works across instances). The 6th returns `feedback.rateLimited`.
- Message length and type validated on the server; context keys whitelisted and capped.
- The email body escapes user text in the HTML version.

## 5. Privacy

- Account deletion removes the user's `Feedback` documents (added to the existing delete list).
- "Export my data" includes the user's feedback (type, message, context, status, dates).
- The privacy policy (en and da) gets a short paragraph: what a feedback report contains, that it is used only to fix problems and improve the app, that it is kept until the account is deleted.

## 6. Components (frontend)

- `FeedbackService` (root): `open(context?)`, `isOpen` signal, `send(...)`, `hideStrip()`, `markAsked()`; builds the technical details.
- `FeedbackDialogComponent`: the form, hosted once in the shell so it can open from anywhere.
- `EarlyAccessStripComponent`: the strip, placed in the shell above the routed page on phone and tablet.
- Shell sidebar item (desktop) and Admin count badge.
- `ToastService.error(key, params?, report?)` gains the optional report context; `ToastListComponent` renders the Report button.
- `FeedbackAskCardComponent` on Home.
- Admin page: Feedback section.
- Settings › Help & app: "Send feedback" row (opens the dialog).

All text in `en.json` and `da.json` with identical keys; `find-unused-i18n.mjs` and `check-ui.mjs` must report 0.

## 7. Testing

Backend (vitest):

- `sendFeedback` saves a report with trimmed message and whitelisted context; rejects signed-out, too short, too long, bad type.
- The 6th report within an hour is refused; one older than an hour does not count.
- The owner email is sent with the report contents; an email failure still returns `true` and keeps the report.
- `feedback` and `setFeedbackStatus` are refused for non-superusers; status changes set and clear `doneAt`.
- Account deletion removes feedback; data export includes it.
- `hideFeedbackStrip` sets a date 14 days ahead; `markFeedbackAsked` sets the date once.

Frontend (vitest):

- The strip shows only with early access on and not hidden; ✕ calls `hideStrip` and hides it.
- The form sends type, trimmed message and the context; unticking technical details sends no context; Send is disabled under 5 characters.
- A toast with a report context shows Report, which opens the form with Problem and `failedAction`.
- The Home card follows the 7-day / one-action / not-asked rule; both buttons call `markAsked`.
- Admin list filters New / Done and toggles status.

## 8. Out of scope

Anonymous or signed-out feedback, screenshots and attachments, replying from Admin, a public roadmap or voting board, in-app chat, automatic crash reports (Sentry stays a separate decision).
