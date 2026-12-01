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
- [ ] The Privacy page names Railway EU West, Sentry, backups for 30 days and the waitlist.

## 2. Sign-up and first plant

- [ ] Register with the consent box ticked; you land on Home.
- [ ] Home guides you to add your first plant.
- [ ] Open the verify link from Terminal 1; the "verify your email" notice disappears.
- [ ] Add a plant: crop, variety, seed or seedling, count, planting date. It appears on Home and in Plants.

## 3. Daily use

- [ ] Open the plant. Log Water. Add a note. Both show in the care log.
- [ ] Add a reminder (action, every N days, time). It appears on Home and in Calendar on the right day.
- [ ] In Calendar, mark a due reminder Done, then Undo.
- [ ] Edit the plant (name, count). Changes stick after a page reload.
- [ ] Plants: sort menu, filter chips and select mode all work; the ⋮ menu works with the keyboard (Tab, arrows, Escape).

## 4. Harvest and History

- [ ] Archive the plant with a harvest summary (stars, grow again, notes).
- [ ] It disappears from Plants and appears in History under this year and month.

## 5. Weather

- [ ] Settings: search a town (e.g. Odense) and save it.
- [ ] Forecast shows the next days; Home shows a warning if frost, heat or wind is coming.

## 6. Settings

- [ ] Every tab opens; the text is readable at your phone's larger text size (browser zoom 130%).
- [ ] Pro card: Notify me → tick consent → pick a feature → Join → "You're on the waitlist" → Leave.
- [ ] Switch to Dansk: Home, Plants, Calendar and Settings are all in Danish (no English left, no raw keys like `settings.title`). Switch back.
- [ ] Download my data gives a JSON file with your plant, actions, reminders and waitlist.
- [ ] Forgot password (sign out first): request a reset, open the link from Terminal 1, set a new password, sign in with it.

## 7. Admin (your own superuser account)

- [ ] Admin shows Launch funnel at the top, "Most wanted in Pro", Send test email and the users list with Last active.
- [ ] Send test email: locally it says email isn't configured (expected). In production it should arrive in your inbox.
- [ ] Your test account (signed in as itself) cannot open Admin.

## 8. Clean up

- [ ] Sign in as the test account → Settings → Danger zone → Delete account. Login with it then fails.
- [ ] Stop both terminals (Ctrl+C).

## 9. After the deploy (on your phone, at growwatch.app)

Do this after the PR is merged, the backup has run once and the migration is done.

- [ ] `https://<backend>/health` shows `"db":"up"` and a region starting with `europe-west4`.
- [ ] Sign in (email and Google), add a plant, set a reminder for a few minutes from now; the push notification arrives and opens the plant.
- [ ] Install to the home screen; it opens like an app.
- [ ] Admin → Send test email arrives in your inbox.
- [ ] Your existing plants survived the migration.
