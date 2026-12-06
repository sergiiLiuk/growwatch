# Final test checklist (before merge)

Your own click-through of the new version, run locally. Takes about 30–40 minutes.
Push notifications can't be tested locally; they are checked on your phone after the deploy (section 9).

## 0. Start the app

1. Terminal 1: `cd backend` then `npm run dev`. Wait for "Server running on port 4000".
2. Terminal 2: `cd frontend` then `npm start`. Open http://localhost:4200.
3. Use a **new test account** (e.g. `yourname+final@gmail.com`), not your own superuser, for sections 1–7. Delete it at the end (section 8).
4. Locally, emails are not sent: the verify and reset links are printed in Terminal 1. Copy them from there.

Mark each line ✅ or write what went wrong.

## 1. Signed out

- [ ] The first visit goes to Register; after you have signed in once on this browser, it goes to Login.
- [ ] Register, Login, Forgot password, Privacy and Terms all open and read well.
- [ ] The Privacy page names Railway EU West, Sentry, backups for 30 days and the waitlist, and mentions greenhouses and beds, harvest amounts and the evening greenhouse-job push.
- [ ] Register says every crop is free; there is no limit on how many crops you can add.

- [ ] Login and Register have an "English · Dansk" switch; the choice stays after a reload and after signing up.

## 2. Sign-up and first plant

- [ ] Register with the consent box ticked; you land on Home.
- [ ] Home guides you to add your first plant.
- [ ] Open the verify link from Terminal 1; the "verify your email" notice disappears.
- [ ] The Welcome card says every crop is free.
- [ ] Add a plant: crop, variety, seed or seedling, count, planting date. It appears on Home and in Plants.
- [ ] New crops: add one of the Nordic crops (e.g. Chili, Physalis, Pak choi, Fig). It has its own emoji, and the variety field suggests varieties.
- [ ] Add a plant with crop "Other" and a name of your own (e.g. Okra); it shows up later under "Other crops" on Admin (section 7).

## 3. Daily use

- [ ] Open the plant. Log Water. Add a note. Both show in the care log.
- [ ] Add a reminder (action, every N days, time). It appears on Home and in Calendar on the right day.
- [ ] Home: a due reminder shows under Needs attention with a green action button ("💧 Water"). Tap it: the row reads "Watered · Undo"; Undo brings it back.
- [ ] Home: with nothing due, "All caught up" names the next task. ✕ hides it; it stays hidden after a reload and comes back once that task is due.
- [ ] In Calendar, the selected day's rows read "Water · 08:00" (to do), red "Overdue" (an earlier day) or green "✓ Watered 09:28" (done). Tap the action button on a due row, then Undo.
- [ ] Edit the plant (name, count). Changes stick after a page reload.
- [ ] Plants: sort menu, filter chips and select mode all work; the ⋮ menu works with the keyboard (Tab, arrows, Escape).

## 4. Greenhouses and beds

- [ ] Plants → Beds (Manage greenhouses and beds): with no beds, the page explains what beds are for.
- [ ] Add two beds; they go into "My greenhouse". Add a second greenhouse with a bed of its own.
- [ ] Rename a bed, move it up and down, and delete an empty one.
- [ ] Plants shows a card per bed, plus "Not placed yet" for plantings without a bed.
- [ ] Open a plant → ⋮ → Move to bed: pick a bed, Move. The plant page shows 📍 with the bed name. Move it back to "Not placed".
- [ ] Plants → select mode → select two plantings → Move to bed: both move.
- [ ] Add planting: with beds, a "Where?" field lists them (grouped by greenhouse when there are two); the new planting lands in that bed.
- [ ] Delete a bed that still has plantings: they become "Not placed", nothing is lost.

## 5. Harvest and History

- [ ] Plant page → Harvest: enter an amount, pick Pieces or kg, and save (pieces take whole numbers only). Log a second harvest without an amount.
- [ ] The plant page shows "Harvested so far" with the total; editing an amount from the care log changes the total.
- [ ] Quick log on Plants can log a harvest too (amount added afterwards from the plant page).
- [ ] Archive the plant with a harvest summary (stars, grow again, notes); the summary shows the harvest total.
- [ ] It disappears from Plants and appears in History under this year and month, with its harvest total.

## 6. Weather and greenhouse jobs

- [ ] Settings: search a town (e.g. Odense) and save it.
- [ ] Home: the weather card sits right under the greeting. Today's frost, heat or wind warnings appear as red (severe) or amber rows inside the card, with "Updated …" at the bottom. Tapping the card opens Forecast.
- [ ] To see warnings on a mild day, set the frost threshold high in Settings → Thresholds (e.g. 10 °C), then reset it.
- [ ] Settings → turn weather warnings off: the warning rows disappear. Turn them back on.
- [ ] Forecast shows the next days.
- [ ] Home → Greenhouse today: jobs from the forecast (e.g. "Close the vents before evening", "Open the vents or door this morning"). Tap Done: "Done · Undo"; Undo brings it back. A job is not repeated when a weather warning already says the same (e.g. frost).

## 6b. Sow & plant

- [ ] Calendar → **Sow & plant**: the first visit asks "Where do you grow?". Pick one; the line at the top shows it and the last frost date ("around 10 May" without a location, your own estimate with one).
- [ ] **Sow now / Coming up / Plant out** match the season (e.g. chili in January–February). Each open row has a Sow or Plant button; it opens Add planting with the crop and seed or seedling filled in.
- [ ] Change → set your own last frost date: the dates move. "Use the estimate" goes back.
- [ ] Switch to outdoor beds only: planting-out dates move about 3 weeks later.
- [ ] Year view: bars for sow indoors, sow in beds, plant out and harvest, with a red line for today; tap a crop to see its dates and tip. "Your crops" shows only crops you grow.
- [ ] Home shows "Sow this week" only while something can be sown; See all opens Sow & plant.
- [ ] Welcome (new account) has "What can I sow now?".

## 7. Settings

- [ ] Every tab opens; the text is readable at your phone's larger text size (browser zoom 130%).
- [ ] Pro card: Notify me → tick consent → pick a feature → Join → "You're on the waitlist" → Leave.
- [ ] Switch to Dansk: Home, Plants, Calendar and Settings are all in Danish (no English left, no raw keys like `settings.title`). Switch back.
- [ ] Download my data gives a JSON file with your plants, actions (including harvest amounts), reminders, greenhouses, beds and waitlist.
- [ ] Forgot password (sign out first): request a reset, open the link from Terminal 1, set a new password, sign in with it.

## 8. Admin and brief (your own superuser account)

- [ ] Admin shows Launch funnel at the top, "Most wanted in Pro", "Other crops" (the crop you typed in section 2), Usage and the users list with Last active.
- [ ] Home shows the morning brief before 12:00 and the evening brief later; a brief from an earlier part of the day does not show. It only mentions things that are true (plants, due tasks, weather).
- [ ] Your test account (signed in as itself) cannot open Admin.

## 9. Clean up

- [ ] Sign in as the test account → Settings → Danger zone → Delete account. Login with it then fails.
- [ ] Stop both terminals (Ctrl+C).

## 10. After the deploy (on your phone, at growwatch.app)

Do this after the PR is merged, the backup has run once and the migration is done.

- [ ] `https://<backend>/health` shows `"db":"up"` and a region starting with `europe-west4`.
- [ ] Sign in (email and Google), add a plant, set a reminder for a few minutes from now; the push notification arrives and opens the plant.
- [ ] Home (with a plant) shows "Get the app on your phone": Install on Android, the Share → Add to Home Screen steps on iPhone. After installing, it opens like an app and the card is gone. "Not now" keeps it closed; Settings → Install app still offers it (or explains the browser menu) until installed.
- [ ] "Forgot password" for a real account sends an email that arrives in your inbox.
- [ ] Evening push (18:00–21:00, notifications and weather warnings on): with frost or heat tomorrow it warns about that; otherwise it may send tomorrow's top greenhouse job. At most one push per evening.
- [ ] Your existing plants survived the migration.

## 11. Plant problems (check on staging first)

- [ ] Plant page → "Report a problem": tick a symptom, pick a likely problem, read the advice, "This looks right". It appears under Problems as open, with a toast.
- [ ] Search by name works, and "Something else" lets you type your own name.
- [ ] Add a note, Mark resolved, Reopen, Delete all work.
- [ ] Home shows "Check on" about 3 days after (to test sooner, change `followUpAt` in the database). "Still there" hides it for 3 days; "It's gone" resolves it.
- [ ] Archive the plant: History shows the problems line; the plant page shows them read-only.
- [ ] Danish: every advice text reads naturally; the "Check local rules and the label" line shows on each advice screen.
- [ ] Admin → Plant problems lists counts. Export (Settings → Account) contains `plantIssues`; deleting the account removes them.
