/* ============================================================
   Oxford Words — Firebase configuration (Google sign-in + sync)
   ============================================================

   HOW TO ACTIVATE (free, ~10 minutes — full steps in README.md):
   1. Go to https://console.firebase.google.com and create a project
      (free "Spark" plan is enough; no credit card needed).
   2. In the project, add a Web app (</> icon) and copy the
      firebaseConfig values it shows you.
   3. Paste those values below, replacing every "YOUR_..." placeholder.
   4. In Firebase console: Authentication → Sign-in method →
      enable Google. Then Authentication → Settings → Authorized
      domains → add:  omargabo83.github.io
   5. Firestore Database → Create database (production mode), then
      paste the security rules from README.md into Firestore → Rules.
   6. Commit/push this file. Sign-in activates automatically.

   UNTIL THEN: while the placeholders below are unchanged, the app
   runs exactly as before — guest mode, progress on each device,
   no Firebase code is even loaded. Nothing breaks.

   NOTE: these values are NOT secrets. A Firebase web config is meant
   to be public in client code; your data is protected by the
   Firestore security rules (each user can only touch their own doc).

   measurementId is OPTIONAL: paste a Google Analytics 4 measurement
   ID ("G-XXXXXXXXXX") to count visitors in Analytics. Leave it
   empty ("") to keep analytics off.
   ============================================================ */

window.OW_FIREBASE_CONFIG = {
  apiKey: "AIzaSyBmTOEgaLtJTGP_UNWVmsA9B_CIrO36WRQ",
  authDomain: "oxford-words-778ce.firebaseapp.com",
  projectId: "oxford-words-778ce",
  storageBucket: "oxford-words-778ce.firebasestorage.app",
  messagingSenderId: "239633165272",
  appId: "1:239633165272:web:f98f159e3383e9b3db20ad",
  measurementId: "G-VPVWT8C08C"
};
