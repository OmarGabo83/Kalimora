# Oxford Words 📚

A free vocabulary memorisation app for Arabic speakers, built around the
**Oxford 5000** word list (A1–C1) and the **Oxford Phrase List**, plus curated
collocations, phrasal verbs, idioms, and word families.

**Live demo:** https://omargabo83.github.io/Oxford-Words/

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
- Arabic RTL interface, mobile-first, no account needed.

## Install it as an app (PWA)

Oxford Words is a Progressive Web App — free to install, works offline after the
first visit, and your progress stays saved on your own device.

- **Android (Chrome):** open the [live demo](https://omargabo83.github.io/Oxford-Words/)
  and tap **تثبيت التطبيق** (Install) in the app, or use the browser menu ⋮ →
  "Install app" / "Add to Home screen".
- **iPhone (Safari):** open the live demo, tap the **Share** button ⬆️, then
  **Add to Home Screen**.
- **Desktop (Chrome/Edge):** click the install icon in the address bar.

Installed or not, everything works the same and your data never leaves your device.

## Privacy

Everything — progress, streak, settings, and your custom words — is saved **only in
your own browser's localStorage** on your device. Nothing is uploaded anywhere, and
no one can see your data. Use Settings → Export to back up or move your progress.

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

Plain HTML, CSS, and JavaScript. No frameworks, no tracking, no backend.

## Disclaimer

This is an independent learning project. It is not affiliated with or endorsed
by Oxford University Press or Oxford Learner's Dictionaries. "Oxford 5000" and
"Oxford Phrase List" refer to the publicly published word lists used as the
vocabulary source.
