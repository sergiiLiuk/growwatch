# Google Play (TWA)

GrowWatch goes to Google Play as a Trusted Web Activity: a thin Android shell that opens www.growwatch.app in Chrome, full screen. Same code, same Web Push reminders, same Google sign-in. Updates to the website reach the app at once; the shell only needs a new release when its own settings change. The Capacitor project in `frontend/android` is **not** used for this (it has no native push).

Why TWA and when to move to Capacitor + Firebase: see the chat decision of 2026-12-06 (move only for an iPhone App Store listing, native-only features, or unreliable Web Push on Android).

## Already in the repo

- `frontend/public/manifest.webmanifest`: `id`, `any` and `maskable` icons (192 and 512), `categories`, portrait.
- `frontend/public/icons/icon-maskable-{192,512}.png`: full-bleed icon with the leaf inside the safe zone.
- `frontend/public/.well-known/assetlinks.json`: the Digital Asset Links file. **Has two placeholders** (package id, signing fingerprint) that you fill in (step 4). Until then Chrome shows an address bar in the app.

## Decide first (permanent)

- **Package id.** It can never change after the first upload. Suggested: `app.growwatch` (reverse of growwatch.app). Avoid reusing `com.growwatch.app` (the Capacitor id) unless you want to.
- **Developer account.** Play Console, one-time fee, identity verification. A new *personal* account must run a **closed test with at least 12 testers for 14 days** before it can apply for production. Start this first; it sets the schedule.

## Steps

1. **Play Console account** (above). Create the app: name GrowWatch, default language English, app (not game), free.
2. **Build the shell.** No Android tools are needed: open https://www.pwabuilder.com, enter `https://www.growwatch.app`, choose Android, enter your package id, and download. It contains the signed release `.aab` and a signing key. **Keep the key file and its password in your password manager, never in the repo.** (Alternative: Bubblewrap CLI, needs Java and the Android SDK.)
3. **Upload** the `.aab` to Closed testing and let Play App Signing manage the key (the default for new apps).
4. **Fill `assetlinks.json`.** Play Console -> your app -> Test and release -> App signing -> copy the **SHA-256 certificate fingerprint** of the *app signing key* (also add the *upload key* fingerprint PWABuilder gives you, as a second entry in the array). Put the package id and fingerprint into `frontend/public/.well-known/assetlinks.json`, deploy, and check `https://www.growwatch.app/.well-known/assetlinks.json` loads as JSON.
5. **Verify on a phone:** install from the closed-test link; the app opens with **no address bar**. If a bar shows, the fingerprint or package id in assetlinks.json is wrong.
6. **Store listing** (English and Danish): short description (80 characters), full description, 512x512 icon (use `icon-maskable-512.png`), a 1024x500 feature graphic, and at least 2 phone screenshots (take them from a real phone, 9:16).
7. **App content forms:**
   - Privacy policy URL: `https://www.growwatch.app/privacy`.
   - Data safety: collects email, name, approximate and precise location (optional, weather), app activity (usage counts), diagnostics (Sentry), user content (plants, notes, feedback). Encrypted in transit; users can request deletion (Settings -> Danger zone, and say so on a web page: `https://www.growwatch.app/privacy`).
   - Account deletion: the in-app path above is enough; Play also asks for a web link, use the privacy page.
   - Content rating questionnaire (answers: no violence, no user-to-user content, no ads). Target audience: 13 and over (matches the Terms). Ads: none.
8. **Closed test:** add at least 12 tester emails (a Google Group is easiest), keep it live 14 days, then apply for production access in the Console.
9. **Production release.** Review usually takes a few days.

## Before you start

- Test Web Push on a real Android phone (installed PWA): reminders must arrive and open the plant.
- Set up Sentry and UptimeRobot (docs/operations.md section 2), and replace the `super` login with a real email.
- Confirm mail to support@growwatch.dk arrives; Play needs a working contact address on the listing.

## Later

- Pro (when visible): digital purchases on Play must use Google Play Billing; TWA supports it through the Digital Goods API.
- iPhone App Store needs the Capacitor iOS project and a native push setup. Decide after the usage numbers.
