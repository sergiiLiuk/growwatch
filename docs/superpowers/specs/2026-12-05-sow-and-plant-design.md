# Sow & plant calendar — design

Date: 2026-12-05. Status: draft for the owner's review.

## Goal

Answer "what can I sow or plant this week, here?" and let the grower act on it in one tap. It is the prelaunch feature: it helps a new user before they have any data, and it must be live by mid-January 2027, when indoor sowing of chili, pepper and early tomato starts in Denmark.

## Decisions

| # | Decision |
|---|---|
| 1 | Lives in the Calendar tab as a switch: `Care | Sow & plant`. No new navigation tab. |
| 2 | Every window is counted from the grower's **last frost date** (weeks before or after). |
| 3 | Last frost date: computed once per saved location from 20 years of Open-Meteo history (the date after which frost happens in fewer than 1 year in 5), cached, editable by the grower. No location: Danish default 10 May, labelled as such. |
| 4 | Growing setup, asked once on first visit ("Where do you grow?"): unheated greenhouse (default, also when skipped), heated / frost-free, outdoor beds only. Changeable from a line at the top of the view. Stored per user in the database. |
| 5 | Crop data: a table in the code for the 37 crops, drafted with sources by Claude and reviewed by the owner. |
| 6 | The Sow button opens Add planting with the crop, "from seed" and today's date filled in. |
| 7 | Free tier. It brings people in, so it is never behind Pro. |
| 8 | Out of scope now: "remind me when the window opens" pushes, succession sowing, seed inventory, moon calendar, southern hemisphere. |

## Where it shows

1. **Calendar → Sow & plant** (main view, below).
2. **Home card "Sow this week"**, only while at least one window is open: up to 3 crops with their Sow buttons, and "See all" to the view. Placed below the task section.
3. **Welcome and the empty Plants page**: a second link "What can I sow now?" beside "Add my first plant".

## The Sow & plant view

Top line: "Last frost in Vejle: around 10 May ⓘ · Unheated greenhouse · change". The ⓘ explains the calculation and lets the grower set their own date.

Sections, each a list of rows:

- **Sow now**: windows open this week. A row has the crop emoji and name, the step and the reason in words ("Sow indoors · 12–8 weeks before last frost"), a small bar of where the window is ("ends in 3 weeks"), and a filled **Sow** button.
- **Coming up**: windows opening in the next 4 weeks, with their start date ("sow indoors from 2 Mar").
- **Plant out**: transplant windows open now or within 4 weeks ("into the greenhouse from 20 Apr").
- **Year view**: one row per crop across Jan–Dec, three colours (sow indoors, plant out or direct sow, harvest) and a line for today. Tapping a row opens the crop's details: all windows as dates, the tip, the source.

Order inside each section: crops the grower has or had first, then the rest by window start. A filter "Your crops | All crops" above the year view.

Words: relative first ("starts this week", "ends in 3 weeks", "too late this year, next window Feb 2028"), dates second; Danish shows week numbers ("uge 6"). Every window is called "about" or "usually", never exact.

Empty states: outside all windows (e.g. November) the view says what comes next ("Next: chili from 15 Jan") and still shows the year view.

## Rules

- A crop has some of: `sowIndoors`, `sowUnderGlass` (direct in the greenhouse), `sowOutdoors`, `plantOut` windows, each as [start, end] in weeks relative to last frost, plus `harvestAfterDays` [min, max] from sowing or planting.
- Setup shifts the windows that depend on frost outside:
  - unheated greenhouse: `plantOut` and `sowUnderGlass` move earlier by 3 weeks;
  - heated / frost-free: earlier by 6 weeks, and `sowIndoors` may start earlier where the table allows;
  - outdoor only: no shift; `sowUnderGlass` rows hide.
- Crops without a seed step (fig, peach, strawberry plants) show only `plantOut` and harvest.
- `OTHER` crops have no data and do not appear.
- A window is "open" when today's date is inside it; "coming up" when it starts within 28 days.

## Data and API

- **Crop table** `backend/src/sowing.ts` (shared shape mirrored in the frontend): per crop the windows above, a tip (en, da) and a source name. Unit-tested for sane ranges (start ≤ end, harvest days > 0).
- **User settings**: `growingSetup` (`unheated` | `heated` | `outdoor`, null = not asked yet), `lastFrostOverride` (MM-DD or null), cached `lastFrostEstimate` with the location it was computed for.
- **Last frost service** (backend): fetch daily minimum temperatures for the past 20 years from the Open-Meteo archive for the saved coordinates; for each year take the last spring day with a minimum ≤ 0 °C; take the 80th percentile date. Recompute only when the location changes. On failure use the Danish default and say so.
- **Query** `mySowing`: returns the last frost date in use (and where it came from), the setup, and the crop windows as real dates for this year and next. The frontend does the grouping into Now / Coming up / Plant out, so it updates without a refetch as days pass.
- **Mutation** `setGrowingSetup(setup, lastFrostOverride)`.

## Privacy

No new personal data beyond a setup choice and an optional date; the location is already stored. Open-Meteo already receives the coordinates for weather. The privacy text gets one line about the frost-date estimate.

## Testing

- Backend: last-frost calculation on a fixed series (known answer), the 80% rule, fallback when Open-Meteo fails, setup shifts, the query for a user with and without a location.
- Frontend: grouping into Now / Coming up / Plant out around fixed dates (incl. year boundary), Sow button prefill, Home card shows only while a window is open, the one-time setup question, Danish week numbers.
- Checklist: a new section in `docs/final-test-checklist.md`.

## Build order

1. Crop table draft with sources → owner review. (Longest step.)
2. Backend: settings fields, last-frost service, `mySowing`, `setGrowingSetup`.
3. Frontend: Sow & plant view in Calendar, setup question, crop details.
4. Home card, Add planting prefill, Welcome / empty-Plants link.
5. Tests, staging, owner review, then master.

Estimate: about 1.5–2 weeks including the data review.
