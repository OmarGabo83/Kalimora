"use strict";
/* Kalimora — Google sign-in + cloud sync (optional layer).
 *
 * Guest mode is the default and always works: progress in localStorage.
 * If firebase-config.js still has placeholder values, NO Firebase code is
 * loaded at all and the login screen honestly says sign-in is not set up yet.
 * Once Omar pastes his free Firebase web config there, this file loads the
 * Firebase modular SDK from Google's CDN and enables:
 *   - "تسجيل الدخول باستخدام Google" (popup first on every device;
 *     redirect only if the popup is blocked — redirect across the
 *     github.io <-> firebaseapp.com boundary loses auth state under
 *     third-party storage partitioning, which is exactly the bug Omar hit)
 *   - progress/settings/custom-words sync to Firestore users/{uid}
 *   - a users/{uid} record (createdAt/lastSeenAt) so Omar can count users
 *     in the Firebase console (Authentication / Firestore / Analytics)
 *   - optional GA4 visitor counting if measurementId is set in the config
 */
(function () {
  const cfg = window.OW_FIREBASE_CONFIG || {};
  const isPlaceholder = (v) => !v || String(v).includes("YOUR_");
  const configured = !isPlaceholder(cfg.apiKey) && !isPlaceholder(cfg.projectId) && !isPlaceholder(cfg.appId);

  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  // Google blocks OAuth in in-app WebViews (Facebook/Instagram...):
  // auth/disallowed-useragent. Detect and guide instead of failing.
  function isInAppBrowser() {
    if (window.KALIMORA_INAPP) return window.KALIMORA_INAPP.isInAppBrowser();
    const ua = navigator.userAgent || "";
    return /FBAN|FBAV|FB_IAB|FBIOS|Instagram|Line\/|Twitter|TikTok|musical_ly|Snapchat|WhatsApp|Messenger/i.test(ua) ||
      /;\s*wv\)/i.test(ua) ||
      (/iphone|ipad|ipod/i.test(ua) && /AppleWebKit/i.test(ua) && !/Safari\//i.test(ua));
  }
  const INAPP_MSG = "تسجيل الدخول بـ Google مش بيشتغل من داخل فيسبوك/إنستجرام. افتح اللينك في Chrome أو Safari الأول (دوس ⋮ أو ⋯ واختار «فتح في المتصفح»)، أو كمّل كضيف دلوقتي وتقدمك محفوظ على جهازك.";
  function showInAppGuidance() {
    const msg = $("#login-msg");
    msg.dataset.keep = "1";
    msg.textContent = INAPP_MSG;
    const banner = document.getElementById("inapp-banner");
    if (banner) { banner.hidden = false; banner.scrollIntoView({ behavior: "smooth", block: "start" }); }
    renderAccount();
  }

  let user = null;          // Firebase user when signed in
  let fb = null;            // loaded Firebase modules + instances
  let applyingCloud = false;
  let syncing = false;      // login sync in flight: suppress debounced pushes
  let pushTimer = null;
  let syncNote = "";        // Arabic status line shown under the account

  /* ---------- optional Google Analytics 4 (visitor counting) ---------- */
  if (cfg.measurementId && /^G-[A-Z0-9]+$/i.test(cfg.measurementId)) {
    const s = document.createElement("script");
    s.async = true;
    s.src = "https://www.googletagmanager.com/gtag/js?id=" + encodeURIComponent(cfg.measurementId);
    document.head.appendChild(s);
    window.dataLayer = window.dataLayer || [];
    window.gtag = function () { window.dataLayer.push(arguments); };
    window.gtag("js", new Date());
    window.gtag("config", cfg.measurementId);
  }

  /* ---------- login screen navigation ---------- */
  function showLogin() {
    document.querySelectorAll(".view").forEach((v) => (v.hidden = true));
    $("#view-login").hidden = false;
    document.querySelectorAll(".bottomnav button").forEach((b) => b.classList.remove("active"));
    window.scrollTo(0, 0);
    renderAccount();
  }
  $("#btn-account").addEventListener("click", () => {
    if (user) { document.querySelector('[data-view="settings"]').click(); }
    else showLogin();
  });
  $("#btn-guest").addEventListener("click", () => window.OW_APP.showHome());
  document.addEventListener("click", (e) => {
    const el = e.target.closest("[data-action]");
    if (!el) return;
    if (el.dataset.action === "open-login") showLogin();
    if (el.dataset.action === "sign-out") signOutUser();
  });

  /* ---------- account UI (topbar, home card, settings card, login) ---------- */
  function accountHTML() {
    if (user) {
      const name = user.displayName || "متعلم Kalimora";
      const photo = user.photoURL
        ? `<img src="${esc(user.photoURL)}" alt="" referrerpolicy="no-referrer">`
        : `<div class="login-logo" style="width:48px;height:48px;font-size:1.4rem;margin:0;border-radius:50%">${esc(name.charAt(0))}</div>`;
      return `<div class="account-row">${photo}
        <div class="who"><strong>${esc(name)}</strong><span dir="ltr">${esc(user.email || "")}</span></div>
        <button class="btn btn-ghost btn-small" data-action="sign-out">تسجيل الخروج</button>
      </div>
      <p class="sync-status ${syncNote.startsWith("✓") ? "ok" : ""}">${esc(syncNote || "تقدمك بيتحفظ على حسابك وبيوصلك على أي جهاز.")}</p>`;
    }
    if (!configured) {
      return `<p class="hint">بتستخدم التطبيق كضيف، وتقدمك محفوظ على جهازك.
        تسجيل الدخول بجوجل هيتفعل بعد إعداد Firebase (خطواته في README المشروع).</p>
        <button class="btn btn-ghost" data-action="open-login">صفحة تسجيل الدخول</button>`;
    }
    return `<p class="hint">بتستخدم التطبيق كضيف، وتقدمك محفوظ على جهازك بس.
      سجّل دخولك بجوجل عشان تقدمك يتحفظ على حسابك ويوصلك على أي جهاز.</p>
      <button class="btn btn-primary" data-action="open-login">تسجيل الدخول باستخدام Google</button>`;
  }
  function renderAccount() {
    const html = accountHTML();
    $("#home-account-body").innerHTML = html;
    $("#settings-account-body").innerHTML = html;
    const btn = $("#btn-account");
    if (user) {
      const first = (user.displayName || "").split(" ")[0] || "حسابي";
      btn.innerHTML = (user.photoURL
        ? `<img src="${esc(user.photoURL)}" alt="" referrerpolicy="no-referrer">` : "") + esc(first);
    } else {
      btn.textContent = "تسجيل الدخول";
    }
    const googleBtn = $("#btn-google-login");
    const msg = $("#login-msg");
    if (!configured) {
      googleBtn.disabled = true;
      msg.textContent = "تسجيل الدخول بجوجل لسه مش متفعل في النسخة دي — هيشتغل أول ما صاحب التطبيق يخلص إعداد Firebase المجاني. لحد وقتها، المتابعة كضيف شغالة بالكامل وتقدمك محفوظ على جهازك.";
    } else if (user) {
      googleBtn.disabled = true;
      msg.textContent = "انت مسجل دخولك أصلًا ✓ تقدمك بيتحفظ على حسابك.";
    } else {
      googleBtn.disabled = false;
      if (msg.dataset.keep !== "1") msg.textContent = "";
    }
  }

  /* ---------- cloud sync ---------- */
  function snapshot(state) {
    return {
      progress: state.progress || {},
      custom: state.custom || [],
      settings: state.settings || {},
      activity: state.activity || {},
      xp: state.xp || 0,
      freezeUsed: state.freezeUsed || {},
      achievements: state.achievements || {},
    };
  }
  function isEmptyState(state) {
    if (!state) return true;
    return !Object.keys(state.progress || {}).length &&
      !(state.custom || []).length && !(state.xp > 0);
  }
  function profileOf(u) {
    return {
      displayName: u.displayName || "",
      email: u.email || "",
      photoURL: u.photoURL || "",
      provider: "google.com",
    };
  }
  async function pushCloud() {
    if (!user || !fb || applyingCloud) return;
    const state = window.OW_APP.getState();
    try {
      await fb.setDoc(fb.doc(fb.db, "users", user.uid), {
        profile: profileOf(user),
        provider: "google.com",
        lastSeenAt: fb.serverTimestamp(),
        updatedAt: state.updatedAt || Date.now(),
        state: snapshot(state),
      }, { merge: true });
      syncNote = "✓ تقدمك محفوظ على حسابك";
    } catch (err) {
      console.warn("Kalimora sync failed:", err);
      syncNote = "المزامنة مش شغالة دلوقتي — تقدمك محفوظ على جهازك وهنحاول تاني.";
    }
    renderAccount();
  }
  // app.js calls this on every local save; debounce so we don't spam Firestore.
  window.OW_AUTH = {
    onLocalSave() {
      if (!user || applyingCloud || syncing) return;
      clearTimeout(pushTimer);
      pushTimer = setTimeout(pushCloud, 2500);
    },
  };

  async function syncOnLogin(u) {
    syncing = true;
    try { await syncOnLoginInner(u); } finally { syncing = false; }
  }
  async function syncOnLoginInner(u) {
    const ref = fb.doc(fb.db, "users", u.uid);
    // Progress on this browser belongs to a DIFFERENT account: never let
    // this account inherit or upload it. Start from this account's cloud.
    const owner = window.OW_APP.getOwner();
    if (owner && owner !== u.uid) {
      window.OW_APP.resetLocal();
    }
    window.OW_APP.setOwner(u.uid);
    const local = window.OW_APP.getState();
    try {
      const snap = await fb.getDoc(ref);
      if (!snap.exists()) {
        // First login ever: upload whatever this device already has.
        await fb.setDoc(ref, {
          profile: profileOf(u),
          provider: "google.com",
          createdAt: fb.serverTimestamp(),
          lastSeenAt: fb.serverTimestamp(),
          updatedAt: local.updatedAt || Date.now(),
          state: snapshot(local),
        });
        syncNote = "✓ تقدمك محفوظ على حسابك";
      } else {
        const data = snap.data() || {};
        const cloudState = data.state;
        const cloudUpdated = data.updatedAt || 0;
        const localUpdated = local.updatedAt || 0;
        // Newest wins — but an empty side never wipes a side that has data.
        const takeCloud = cloudState && !isEmptyState(cloudState) &&
          (isEmptyState(local) || cloudUpdated > localUpdated);
        if (takeCloud) {
          applyingCloud = true;
          window.OW_APP.setState(Object.assign({}, cloudState, {
            updatedAt: cloudUpdated,
            session: local.session || null,
          }));
          applyingCloud = false;
          await fb.setDoc(ref, {
            profile: profileOf(u), provider: "google.com",
            lastSeenAt: fb.serverTimestamp(),
          }, { merge: true });
          syncNote = "✓ جبنا تقدمك من حسابك";
        } else {
          await fb.setDoc(ref, {
            profile: profileOf(u),
            provider: "google.com",
            ...(data.createdAt ? {} : { createdAt: fb.serverTimestamp() }),
            lastSeenAt: fb.serverTimestamp(),
            updatedAt: localUpdated || Date.now(),
            state: snapshot(local),
          }, { merge: true });
          syncNote = "✓ تقدمك محفوظ على حسابك";
        }
      }
    } catch (err) {
      console.warn("Kalimora sync failed:", err);
      syncNote = "المزامنة مش شغالة دلوقتي — تقدمك محفوظ على جهازك وهنحاول تاني.";
    }
    renderAccount();
  }

  /* ---------- Firebase loading + sign-in ---------- */
  async function loadFirebase() {
    if (fb) return fb;
    const V = "10.14.1";
    const base = "https://www.gstatic.com/firebasejs/" + V + "/";
    const [appMod, authMod, fsMod] = await Promise.all([
      import(base + "firebase-app.js"),
      import(base + "firebase-auth.js"),
      import(base + "firebase-firestore.js"),
    ]);
    const app = appMod.initializeApp(cfg);
    const auth = authMod.getAuth(app);
    // Persist the session in this origin's local storage explicitly, so a
    // signed-in user stays signed in across reloads on github.io.
    try { await authMod.setPersistence(auth, authMod.browserLocalPersistence); }
    catch (err) { console.warn("Kalimora: could not set auth persistence.", err); }
    fb = {
      auth,
      db: fsMod.getFirestore(app),
      GoogleAuthProvider: authMod.GoogleAuthProvider,
      signInWithPopup: authMod.signInWithPopup,
      signInWithRedirect: authMod.signInWithRedirect,
      getRedirectResult: authMod.getRedirectResult,
      onAuthStateChanged: authMod.onAuthStateChanged,
      signOut: authMod.signOut,
      doc: fsMod.doc, getDoc: fsMod.getDoc, setDoc: fsMod.setDoc,
      serverTimestamp: fsMod.serverTimestamp,
    };
    return fb;
  }

  function loginError(err) {
    const msg = $("#login-msg");
    msg.dataset.keep = "1";
    const code = (err && err.code) || "";
    if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") {
      msg.textContent = "قفلت نافذة تسجيل الدخول قبل ما تكمل. جرب تاني أو كمّل كضيف.";
    } else if (code === "auth/disallowed-useragent") {
      msg.textContent = INAPP_MSG;
      const banner = document.getElementById("inapp-banner");
      if (banner) banner.hidden = false;
    } else if (code === "auth/unauthorized-domain") {
      msg.textContent = "الدومين ده لسه مش مضاف في إعدادات Firebase (Authorized domains). كمّل كضيف دلوقتي.";
    } else if (code === "auth/network-request-failed") {
      msg.textContent = "النت قطع أثناء تسجيل الدخول. اتأكد من الاتصال وجرب تاني، أو كمّل كضيف.";
    } else if (code === "auth/web-storage-unsupported" || code === "auth/operation-not-supported-in-this-environment") {
      msg.textContent = "المتصفح ده مانع حفظ جلسة الدخول. افتح التطبيق في Chrome أو Safari العادي وجرب تاني، أو كمّل كضيف.";
    } else if (code === "auth/internal-error") {
      msg.textContent = "حصل خطأ داخلي في خدمة تسجيل الدخول. جرب تاني بعد شوية، أو كمّل كضيف وتقدمك محفوظ على جهازك.";
    } else {
      console.warn("Kalimora sign-in failed:", err);
      msg.textContent = "حصلت مشكلة في تسجيل الدخول. جرب تاني، أو كمّل كضيف وتقدمك محفوظ على جهازك.";
    }
    renderAccount();
  }

  // Reflect a signed-in user in every UI slot IMMEDIATELY, then sync in the
  // background. (Before, the UI only updated after sync finished — and on
  // mobile the redirect flow never delivered a user at all.)
  let welcomedUid = null;
  function applySignedIn(u, fromLoginAction) {
    if (!u) return;
    user = u;
    delete $("#login-msg").dataset.keep;
    renderAccount();
    syncOnLogin(u); // background; renderAccount again when done
    if (fromLoginAction && welcomedUid !== u.uid) {
      welcomedUid = u.uid;
      window.OW_APP.toast("أهلًا بيك 👋 تقدمك دلوقتي محفوظ على حسابك.");
      window.OW_APP.showHome();
    }
  }

  async function signIn() {
    if (!configured || user) return;
    if (isInAppBrowser()) { showInAppGuidance(); return; }
    const btn = $("#btn-google-login");
    btn.disabled = true;
    try {
      await loadFirebase();
      const provider = new fb.GoogleAuthProvider();
      // Popup FIRST on every device, including mobile and the installed
      // PWA. Redirect sign-in crosses github.io -> firebaseapp.com and
      // back; third-party storage partitioning drops the auth state on
      // that round trip, so Omar signed in and the app stayed signed out.
      try {
        const result = await fb.signInWithPopup(fb.auth, provider);
        if (result && result.user) applySignedIn(result.user, true);
      } catch (err) {
        if (err && err.code === "auth/popup-blocked") {
          // Last resort only: popup truly blocked by the browser.
          await fb.signInWithRedirect(fb.auth, provider);
          return;
        }
        throw err;
      }
    } catch (err) {
      loginError(err);
    } finally {
      if (!user) btn.disabled = false;
    }
  }
  $("#btn-google-login").addEventListener("click", signIn);

  async function signOutUser() {
    if (!fb || !user) return;
    // Privacy on shared devices: signing out clears progress from THIS
    // browser so the next account/person can never inherit it. The
    // account copy in the cloud is untouched and returns on sign-in.
    const ok = confirm("تسجيل الخروج هيمسح تقدمك من الجهاز ده عشان محدش غيرك يرثه، وتقدمك هيفضل محفوظ على حسابك ويرجع أول ما تسجل دخولك تاني. متأكد؟");
    if (!ok) return;
    clearTimeout(pushTimer);
    await pushCloud(); // final sync before wiping local
    try { await fb.signOut(fb.auth); } catch (err) { console.warn(err); }
    user = null; welcomedUid = null; syncNote = "";
    window.OW_APP.resetLocal();
    renderAccount();
    window.OW_APP.toast("سجلت خروجك ومسحنا تقدمك من الجهاز ده. تقدمك محفوظ على حسابك.");
    window.OW_APP.showHome();
  }

  /* ---------- init ---------- */
  renderAccount();
  if (configured) {
    loadFirebase()
      .then(async () => {
        // Listener first, so no auth state change is ever missed while we
        // check for a redirect result.
        fb.onAuthStateChanged(fb.auth, (u) => {
          if (u) {
            const onLoginScreen = !$("#view-login").hidden;
            applySignedIn(u, onLoginScreen);
          } else {
            user = null;
            welcomedUid = null;
            syncNote = "";
            renderAccount();
          }
        });
        try {
          const result = await fb.getRedirectResult(fb.auth);
          if (result && result.user) applySignedIn(result.user, true);
        } catch (err) { loginError(err); }
      })
      .catch((err) => {
        console.warn("Kalimora: Firebase failed to load, guest mode continues.", err);
        const msg = $("#login-msg");
        msg.dataset.keep = "1";
        msg.textContent = "مش قادرين نوصل لخدمة تسجيل الدخول دلوقتي. كمّل كضيف وتقدمك محفوظ على جهازك.";
        renderAccount();
      });
  }
})();
