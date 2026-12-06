# Plant problems (diseases and pests) — design

Date: 2026-12-06. Status: approved by the owner in conversation; built on branch `feat/plant-problems` and tested on staging first.

## Goal

A grower who notices something wrong on a plant can find out what it probably is, what to do, record it, and see over the season whether it got better. Simple first version; AI advice and photos come later.

## Decisions (owner)

| # | Decision |
|---|---|
| 1 | Version 1: log a problem on a plant and get advice. |
| 2 | Advice comes from a built-in list of about 18 common greenhouse problems, English and Danish. AI answers come later. |
| 3 | The grower picks by what they see (symptoms) or by searching the name. |
| 4 | Tracking: a problem is open or resolved, with short notes, and a follow-up question on Home after about 3 days. |
| 5 | Reporting: the grower's season summary shows each planting's problems and whether they were resolved; Admin shows which problems are logged most. |
| 6 | Treatment advice is non-chemical only. No product names or doses. Every advice screen says to check local rules and the label before using any product. |
| 7 | Out of scope: photos, AI advice, logging which treatment worked beyond free-text notes, push notifications. |

## What the grower sees

1. **Plant page → "Problem" tile** next to Water, Fertilize and Note.
2. **Pick**: tick symptoms (yellow leaves, white powder, sticky leaves, holes, dark spots, wilting, curled leaves, webbing, tiny insects, grey mould, rotting fruit, seedlings collapsing, no fruit, mottled leaves), or type a name in the search box. Candidates are listed with the best match first.
3. **Advice** for the chosen problem: what it looks like, what to do. Button "This looks right" logs it as open; "Something else" logs a problem with a name the grower types.
4. **Plant page → "Problems"** section: open problems first (add a note, Resolved), resolved ones below.
5. **Home → "Check on"**: for an open problem with no news for 3 days, "Is the powdery mildew on Tomatoes better?" with Resolved / Still there (asks again in 3 days).
6. **Season summary / History**: each planting lists its problems with status and dates.

## Data

- Collection `PlantIssue`: `userId`, `plantId`, `key` (catalog key, or `other`), `customName`, `symptoms[]`, `status` (`open` | `resolved`), `startedAt`, `resolvedAt`, `followUpAt`, `notes[] { at, text }` (up to 20, 500 characters each).
- The catalog (problems, symptoms, advice texts) lives in the frontend: keys and symptom matching in code, texts in the translation files. The backend only checks that `key` has the shape of a catalog key.
- Deleting a plant or account deletes its problems; the data export includes them.

## API

- Query `plantIssues(plantId)` (all of the user's when omitted).
- Mutations `reportPlantIssue`, `addPlantIssueNote`, `setPlantIssueStatus`, `postponePlantIssueFollowUp`, `removePlantIssue`.
- Query `adminPlantIssueStats` (superuser): per key, how many logged and how many resolved.

## Privacy

Problems and notes are the grower's own data, stored with their account, included in the export, deleted with the account. One line in the privacy text.

## Testing

Backend: report, notes limits, status, follow-up, ownership, cascade on plant and account delete, stats. Frontend: symptom ranking, search, follow-up rule, the flow, Home section, Admin card. Staging first; the checklist gets a section.

## Update 2026-12-06: no diagnosis

Symptom ticking, the ranking and the "what it looks like" texts were removed. The grower picks a problem by name (or searches, or types "Something else"), sees three general non-chemical tips and logs it. Tracking (open/resolved, notes, 3-day Home follow-up), the History line and the Admin count are unchanged. The `symptoms` field stays in the database model for old records and is no longer written.
