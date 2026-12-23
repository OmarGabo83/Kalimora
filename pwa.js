/* Kalimora PWA: service worker registration + install prompt.
   Progress stays in localStorage on each visitor's device, installed or not. */
(function () {
  "use strict";

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", function () {
      // Versioned registration + explicit update check, so a stale
      // service worker/cache is replaced on this visit, not within 24h.
      var hadController = !!navigator.serviceWorker.controller;
      var reloading = false;
      navigator.serviceWorker.addEventListener("controllerchange", function () {
        if (!hadController || reloading) return;
        reloading = true;
        window.location.reload();
      });
      navigator.serviceWorker.register("sw.js?v=20261223-8")
        .then(function (reg) { return reg.update(); })
        .catch(function () {
          /* Offline support is a bonus; the app works without it. */
        });
    });
  }

  var deferredPrompt = null;
  var cards = document.querySelectorAll(".install-card");
  var buttons = document.querySelectorAll(".btn-install");
  var hints = document.querySelectorAll(".install-hint");
  var ua = navigator.userAgent || "";

  function isStandalone() {
    return window.matchMedia("(display-mode: standalone)").matches ||
      window.navigator.standalone === true;
  }
  function isIOS() {
    return /iphone|ipad|ipod/i.test(ua) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  }
  function isAndroid() { return /android/i.test(ua); }
  function isInAppBrowser() {
    if (/FBAN|FBAV|FB_IAB|FBIOS|Instagram|Line\/|Twitter|TikTok|musical_ly|Snapchat|WhatsApp|Messenger/i.test(ua)) return true;
    if (/;\s*wv\)/i.test(ua)) return true; // Android generic WebView
    // iOS in-app WebViews: WebKit engine but no Safari token.
    if (/iphone|ipad|ipod/i.test(ua) && /AppleWebKit/i.test(ua) && !/Safari\//i.test(ua)) return true;
    return false;
  }
  var APP_URL = "https://omargabo83.github.io/Kalimora/";
  function copyAppLink(statusEl) {
    function done() { if (statusEl) statusEl.textContent = "اتنسخ اللينك ✓ الصقه في Chrome أو Safari."; }
    function fallback() {
      var ta = document.createElement("textarea");
      ta.value = APP_URL; ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.appendChild(ta); ta.select();
      try { document.execCommand("copy"); done(); }
      catch (e) { if (statusEl) statusEl.textContent = "انسخ اللينك ده يدويًا: " + APP_URL; }
      ta.remove();
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(APP_URL).then(done).catch(fallback);
    } else fallback();
  }
  // Shared with auth.js: Google blocks OAuth inside in-app WebViews.
  window.KALIMORA_INAPP = { isInAppBrowser: isInAppBrowser, copyAppLink: copyAppLink, appUrl: APP_URL };
  function setupInAppBanner() {
    var banner = document.getElementById("inapp-banner");
    if (!banner || !isInAppBrowser() || isStandalone()) return;
    var steps = document.getElementById("inapp-steps");
    var chromeBtn = document.getElementById("inapp-open-chrome");
    var status = document.getElementById("inapp-status");
    if (isAndroid()) {
      steps.textContent = "دوس «افتح في Chrome» تحت، أو دوس ⋮ فوق واختار «فتح في المتصفح».";
      chromeBtn.href = "intent://omargabo83.github.io/Kalimora/#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=" +
        encodeURIComponent(APP_URL) + ";end";
      chromeBtn.hidden = false;
    } else if (isIOS()) {
      steps.textContent = "دوس ⋯ فوق واختار «فتح في Safari» أو «فتح في المتصفح»، أو انسخ اللينك والصقه في Safari.";
    } else {
      steps.textContent = "انسخ اللينك وافتحه في متصفحك العادي (Chrome أو Safari).";
    }
    document.getElementById("inapp-copy").addEventListener("click", function () { copyAppLink(status); });
    // Dismiss hides for this page view only (no storage), so it
    // reappears on the next in-app load.
    document.getElementById("inapp-close").addEventListener("click", function () { banner.hidden = true; });
    banner.hidden = false;
  }
  setupInAppBanner();
  function showCards(show) {
    cards.forEach(function (card) { card.hidden = !show; });
  }
  function setHint(text) {
    hints.forEach(function (hint) { hint.textContent = text; });
  }
  function manualHint() {
    if (isInAppBrowser()) {
      return "إنت فاتح التطبيق من جوّه تطبيق تاني (زي فيسبوك أو إنستجرام)، والتثبيت مش بيشتغل من هنا. دوس ⋮ أو زر المشاركة واختار «فتح في المتصفح» (Chrome على أندرويد أو Safari على آيفون)، وبعدين ثبّته من هناك.";
    }
    if (isIOS()) {
      return "على iPhone: دوس زر المشاركة ⬆️ في Safari، وبعدين اختار «إضافة إلى الشاشة الرئيسية» (Add to Home Screen). تقدمك يفضل محفوظ على جهازك.";
    }
    if (isAndroid()) {
      return "على أندرويد: دوس قائمة Chrome (⋮) فوق، واختار «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية». هيشتغل بعدها حتى من غير نت، وتقدمك يفضل محفوظ.";
    }
    return "على الكمبيوتر: دوس أيقونة التثبيت في شريط العنوان في Chrome، أو افتح قائمة المتصفح (⋮) واختار «تثبيت Kalimora». هيشتغل بعدها حتى من غير نت.";
  }

  if (isStandalone()) {
    showCards(false);
    return;
  }

  // Always show the install card (home + settings) unless already
  // installed/standalone. beforeinstallprompt may never fire (in-app
  // browsers, dismissed prompt, criteria pending), so visibility must
  // not depend on it — the hint explains the manual route instead.
  setHint("ثبّت التطبيق على موبايلك عشان توصله بضغطة واحدة، ويشتغل حتى من غير نت. " + manualHint());
  showCards(true);

  // Android / desktop Chrome & Edge: native install prompt when available.
  window.addEventListener("beforeinstallprompt", function (event) {
    event.preventDefault();
    deferredPrompt = event;
    setHint("ثبّت التطبيق على موبايلك عشان توصله بضغطة واحدة، ويشتغل حتى من غير نت. تقدمك يفضل محفوظ على جهازك.");
    showCards(true);
  });

  window.addEventListener("appinstalled", function () {
    deferredPrompt = null;
    showCards(false);
  });

  buttons.forEach(function (button) {
    button.addEventListener("click", function () {
      if (deferredPrompt) {
        deferredPrompt.prompt();
        deferredPrompt.userChoice.then(function (choice) {
          if (choice.outcome === "accepted") showCards(false);
          deferredPrompt = null;
        });
      } else {
        setHint(manualHint());
      }
    });
  });
})();
