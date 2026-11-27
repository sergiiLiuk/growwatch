# Plant Model and "Add Plant" Review

**Date:** 2026-11-26
**Method:** desk research (how hobby growers keep records, how comparable garden apps model plants) compared against GrowWatch's data model and add-plant flow. **No growers were consulted.** Every recommendation here is a hypothesis to check in the user test.

## Summary

GrowWatch's model is close to what growers use, but it is worded and ordered as if each entry were one plant. Growers and the garden apps built for them think in **plantings**: a crop (and usually a variety), how many, when, and where. GrowWatch already stores most of that. The biggest gains come from changing what an entry *means* and what the form *asks first*, not from rebuilding the data.

Three changes matter most:

1. **Call an entry a planting, not a plant.** "6 tomato plants" is then natural, and the count question disappears.
2. **Ask for the crop first, and only the crop.** Variety, date, count and location become optional details with sensible defaults.
3. **Turn the care plan into the reminder.** Today they are two things that look like one.

## How growers keep records

From gardening forums, extension-service guides and gardeners' descriptions of their own systems:

- **What they record per entry:** variety, planting date and location are the common core. Many add bloom and harvest times, how seeds started, and whether the variety was a standout or a failure that year, with the reason. [UVM Extension](https://uvm.edu/extension/news/gardening-journal-simple-tool-pays-off), [Piedmont Master Gardeners](https://piedmontmastergardeners.org/article/how-to-create-a-garden-journal/), [Food52](https://food52.com/blog/26192-garden-record-keeping)
- **How they group:** often by bed or area. Examples include one page per numbered bed going back years, and a large bed split into coded zones in a spreadsheet. [MetaFilter](https://ask.metafilter.com/361921/Gardeners-how-do-you-organize), [Permies](https://permies.com/t/40/147565/track-plants)
- **What makes a system last:** consistency matters more than format. People who succeed record things promptly, in whatever tool. [UC ANR](https://ucanr.edu/node/105358)

**Implication:** the variety-level "grow it again?" judgement is the record growers value most. GrowWatch's harvest summary (taste, yield, grow next season) already captures it. That is a strength to keep.

## How comparable apps model it

| App | Unit of record | Notable |
|---|---|---|
| [Seedtime](https://seedtime.us/pages/features-calendar) | Planting of a variety, with sowing, transplant and harvest dates | 9,000-variety catalogue with days to maturity; successions added in a click |
| [VeggieLog](https://apps.apple.com/us/app/-/id6756234672) | Planting of a variety | Yields over time to see which varieties perform best |
| [Garden Pro Planner / Garden.gg](https://apps.apple.com/app/id6760033020) | Planting in a bed | Counts follow bed layout; weight-based harvest log; variety comparison |
| [Croppa](https://apps.apple.com/us/app/id6743822052), [CropKeeper](https://apps.apple.com/app/id6756579159) | Planting with variety and quantity | Status from seedling to harvest; harvest weights and photos |
| [Planta](https://ixd.prattsi.org/2025/09/design-critique-planta-ios-app/) (houseplants) | Individual plant | Guided add flow; reminders are its strongest feature but criticised as vague |

All descriptions come from store listings and vendor pages, except the Planta critique, so treat feature claims as marketing.

**Implications:**

- Every edible-garden app uses a **planting** (crop or variety plus quantity) as the unit. Only the houseplant app uses an individual plant. GrowWatch sits between the two, and its wording follows the houseplant model.
- The market is crowded: at least eight new garden-planner apps appeared in 2025–26. Several put variety comparison or succession planning in a paid tier, as GrowWatch's Pro plans to. This weakens the "unfair advantage" box of the business canvas further, and makes the free tier's simplicity the main thing to compete on.

## GrowWatch today

| Field | Required | Observations |
|---|---|---|
| Name | Yes | Free text. In practice it holds the variety ("Sungold"). Required, but the app could default it to the crop name. |
| Type | Yes | Closed list of 22 crops. No "Other", no carrots, potatoes, beans, peas, onions or flowers. Cannot be changed later. |
| Planted date | Yes | Starts empty. No distinction between sowing seed and planting out a seedling. |
| Count | Yes (default 1) | Meaning unclear: is this six entries or one entry of six? Hint text refers to a removed feature ("plant voice"). |
| Care plan | No | Water amount and frequency, fertilizer kind and frequency. Stored as reference only; creates no reminder. |
| Location | — | Not stored. |
| Variety | — | Not a separate field; folded into Name. |
| Harvest amount | — | The Harvest action records only a timestamp. |
| Harvest summary | At archive | Taste, yield, grow-again. Matches what growers value. |
| Season progress | Derived | Weeks since planting divided by a fixed length per crop. Shows "Week 19, Mature" for a 7-month tomato in November. |

## Recommendations

### Must (before or alongside the user test)

**R1. An entry is a planting.**
Keep the data model; change the words. Entry title becomes "Sungold tomatoes" or "Tomatoes"; the count question becomes "How many plants?" with the hint "Plants of the same kind, planted together". The Plants list shows "Tomato · Sungold · 6 plants". Remove the "plant voice" hint.

**R2. Crop first, everything else optional.**
The add flow becomes:
1. **What are you growing?** A searchable grid of crops with emoji, the user's recent crops first, and "Other" at the end. One tap.
2. **Details (all prefilled, all optional):** variety (free text, e.g. "Sungold"), how many (stepper, default 1), planted on (default today), started from seed or seedling.
3. **Add.** Then offer the watering reminder (see R3).

Name stops being a field; the display name is the variety, else the crop. One tap plus "Add" creates a valid planting.

**R3. The care plan becomes the reminder.**
Replace the "How often" chips that store nothing with one question: "Remind me to water" with every day, every 2 days, twice a week, weekly, or off. Choosing a frequency creates the reminder. Drop "How much water" (a little, medium, a lot), which no part of the app uses. Fertilizer gets the same treatment on the plant page, not in the add flow.

**R4. "Other" crop with free text.**
Needed for carrots, beans, potatoes, onions, flowers. Requires a backend change (type `OTHER` plus a crop-name field) and a generic emoji and season length.

### Should (after the test confirms the direction)

**R5. Optional location.**
A free-text "Where?" (Greenhouse, Bed 2, Balcony) with the user's earlier answers as suggestions. Lets the Plants list group by place, which is how many growers think. No garden map: that is a different, much larger product.

**R6. Seed or seedling, and better progress.**
Knowing whether the user sowed seed or planted out a seedling makes the "Week N" progress less wrong. Stop showing "Mature" once a crop passes its expected length; show "Ready to harvest" until it is archived, then nothing.

**R7. Optional harvest amount.**
When logging Harvest, offer an optional amount (grams, kilos or count). It feeds the planned Pro season comparison, and several competitors log it.

### Open questions for the user test

These cannot be settled by desk research:

1. **Entry granularity.** Do growers want one entry per variety, per bed, or per sowing? Watch what they type when asked to "add the plants you have right now".
2. **Perennials.** Rosemary, mint, thyme, strawberries and grapes live for years. Archiving them "at the end of the season" makes no sense. Do testers grow perennials, and what do they expect to happen in winter?
3. **Succession sowing.** Do testers sow the same crop several times a season (lettuce, radish)? If so, should that be one entry or several?
4. **Reminders.** Do they want reminders at all, or only weather warnings? Watering needs change with weather, which fixed intervals ignore.
5. **Harvest records.** Would they weigh or count a harvest, or is the end-of-season rating enough?

## Effect on the plan

- **Pass 1** (running) is unaffected.
- **Pass 2** (activation path) should be rebuilt around R1–R3: the shorter "what are you growing?" flow replaces the current add sheet rather than fixing it.
- R4 adds one backend change to pass 2.
- R5–R7 wait for the user test.
- The test kit should include the five open questions above.
