# Kalimora 📚

A free vocabulary memorisation app for Arabic speakers, built around the
**Oxford 5000** word list (A1–C1) and the **Oxford Phrase List**, plus curated
collocations, phrasal verbs, idioms, and word families.

**Live demo:** https://omargabo83.github.io/Kalimora/

**Repository:** https://github.com/OmarGabo83/Kalimora

## Features

- **Recall before reveal** — see the word, try to remember the meaning, then check.
- **Spaced repetition** — reviews come back after 1, 3, 7, 14, 30, 60, then 120 days,
  scheduled from the start of your local day.
- **Production practice** — type the word from its Arabic meaning, fill the blank in
  the example, or listen and write (dictation), plus slow repeat-aloud pronunciation.
- **Pronunciation** — hear the word and the example sentence (browser speech synthesis).
- **Arabic meaning + example** on every card.
- **Your own words** — add anything you meet that isn't in the library (single or bulk
  paste); your words come first in today's session.
- **Placement test** — a quick 25-word check suggests your starting level and skips
  words you already know.
- **Tracker** — daily streak (with one automatic freeze per month), XP, accuracy,
  activity heatmap, per-level progress, achievements, and your hardest words.
- **Honest counters** — repeating a forgotten card inside a session never inflates
  your daily goal, XP, or accuracy.
- **Dark theme by default** (🌙), with a light-theme toggle in Settings,
  saved per device.
- **Guest mode or Google sign-in** — no account needed to start. Signing in
  with Google (once Firebase is configured, see below) saves your progress to
  your account so it follows you across devices.
- Arabic RTL interface, mobile-first.

## Install it as an app (PWA)

Kalimora is a Progressive Web App — free to install, works offline after the
first visit, and your progress stays saved on your own device.

- **Android (Chrome):** open the [live demo](https://omargabo83.github.io/Kalimora/)
  and tap **تثبيت التطبيق** (Install) in the app, or use the browser menu ⋮ →
  "Install app" / "Add to Home screen".
- **iPhone (Safari):** open the live demo, tap the **Share** button ⬆️, then
  **Add to Home Screen**.
- **Desktop (Chrome/Edge):** click the install icon in the address bar.

Installed or not, everything works the same. As a guest your data never
leaves your device; signed in with Google, your progress also syncs to your
account so the installed app and the browser stay in step.

## Privacy

As a **guest**, everything — progress, streak, settings, and your custom words —
is saved **only in your own browser's localStorage** on your device. Nothing is
uploaded anywhere. Use Settings → Export to back up or move your progress.

If you **sign in with Google** (available once the owner configures Firebase),
a copy of your progress, settings, and custom words is stored in Firestore
under your own user document (`users/{uid}`), locked by security rules so only
you can read or write it. Signing out keeps the local copy on your device.

## Google sign-in + counting users (owner setup, free)

Sign-in is powered by **Firebase** (Authentication + Firestore) on the free
**Spark plan** — no credit card, no server to run. Until the owner pastes a
real config into `firebase-config.js`, the app runs in guest mode exactly as
before and the login screen says sign-in is not activated yet.

### One-time setup (~10 minutes)

1. Go to the [Firebase console](https://console.firebase.google.com), click
   **Add project**, name it (e.g. `kalimora`), and keep the free
   **Spark** plan. Google Analytics is optional here (see step 7).
2. In the project home, click the **Web** icon (`</>`) to register a web app
   (nickname e.g. `kalimora-web`). Firebase shows a `firebaseConfig`
   object — keep it open.
3. Open **`firebase-config.js`** in this repo and paste those values over the
   `YOUR_...` placeholders (`apiKey`, `authDomain`, `projectId`,
   `storageBucket`, `messagingSenderId`, `appId`). These values are **not
   secrets** — a Firebase web config is public by design; the security rules
   in step 5 are what protect the data.
4. In the Firebase console: **Build → Authentication → Get started →
   Sign-in method → Google → Enable** (pick a support email, save). Then
   **Authentication → Settings → Authorized domains → Add domain** and add
   exactly: `omargabo83.github.io`
   (without this, Google sign-in on the live site fails with
   `auth/unauthorized-domain`; `localhost` is already allowed for testing).
5. **Build → Firestore Database → Create database** → choose a region →
   **Start in production mode**. Then open the **Rules** tab, replace
   everything with the rules below, and **Publish**. This locks every user to
   their own document — nobody can read or write anyone else's progress:

   ```
   rules_version = '2';
   service cloud.firestore {
     match /databases/{database}/documents {
       match /users/{userId} {
         allow read, write: if request.auth != null && request.auth.uid == userId;
       }
     }
   }
   ```

6. Commit and push `firebase-config.js`. Sign-in activates on the next visit
   (the service worker fetches the config network-first). Test it: open the
   live demo → **تسجيل الدخول** → **تسجيل الدخول باستخدام Google**.
7. *(Optional, visitor counting)* Create a **Google Analytics 4** property,
   copy its Measurement ID (`G-XXXXXXXXXX`) into `measurementId` in
   `firebase-config.js`, and push. Leave it empty to keep analytics off.

### How to see how many users you have

- **Registered users (signed in with Google):** Firebase console →
  **Authentication → Users** — the full list with sign-up dates. This is the
  exact count of accounts.
- **Active / returning users:** Firebase console → **Firestore Database →
  `users` collection** — one document per user with `createdAt` (first
  sign-in), `lastSeenAt` (latest visit while signed in), and their synced
  progress. The number of documents = number of signed-in users.
- **All visitors (including guests who never sign in):** only visible if you
  set the GA4 `measurementId` (step 7) — then Google Analytics → Reports →
  **Realtime** for who is on the site now, and **Acquisition / Engagement**
  for daily/weekly active users. Guests who block analytics won't be counted;
  treat it as a close estimate, not an exact census.

### Free-plan limits (Spark) — plenty for this app

- Authentication: Google sign-in is free with generous monthly active-user
  limits (far beyond a hobby app's scale).
- Firestore free tier: 1 GiB stored, ~50k document reads and ~20k writes per
  day. This app writes one small document per user, debounced a few seconds
  after studying — thousands of daily learners fit comfortably.
- If you ever outgrow it, Firebase asks before charging; nothing breaks
  silently, and guest mode keeps working regardless.

## Run locally

No build step and no backend. Just serve the folder with any static server:

```bash
python3 -m http.server 8000
# then open http://localhost:8000
```

(Opening `index.html` directly from disk also works in most browsers.)

## Data & honesty notes

- Words: Oxford 5000 list, A1–C1. Phrases: Oxford Phrase List.
- The small **C2** section is a supplement *beyond* Oxford and is labelled as such
  in the app — it is not part of the official Oxford 5000.
- Collocations, phrasal verbs, idioms, and word families are curated lists of the
  most common items; their CEFR levels are estimates.
- Arabic meanings give the most common everyday sense of each item.

## Tech

Plain HTML, CSS, and JavaScript. No frameworks. Optional Firebase
(Auth + Firestore, loaded from Google's CDN only when configured) for Google
sign-in and cross-device sync, and optional GA4 if the owner sets a
measurement ID. Guest mode uses no backend and no tracking.

## Disclaimer

This is an independent learning project. It is not affiliated with or endorsed
by Oxford University Press or Oxford Learner's Dictionaries. "Oxford 5000" and
"Oxford Phrase List" refer to the publicly published word lists used as the
vocabulary source.
