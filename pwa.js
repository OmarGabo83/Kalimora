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
      navigator.serviceWorker.register("sw.js?v=20261223-10")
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
  var apkLinks = document.querySelectorAll(".btn-apk");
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
  function showCards(show) {
    cards.forEach(function (card) { card.hidden = !show; });
  }
  function setHint(text) {
    hints.forEach(function (hint) { hint.textContent = text; });
  }
  function manualHint() {
    if (isInAppBrowser() && isAndroid()) {
      return "إنت فاتح التطبيق من جوّه تطبيق تاني (زي فيسبوك أو إنستجرام)، فالتثبيت المباشر مش بيشتغل من هنا. حمّل نسخة الأندرويد من زرار «تحميل نسخة أندرويد APK» اللي تحت وثبّتها على موبايلك، أو افتح اللينك في Chrome وثبّته من هناك.";
    }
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

  if (isIOS()) apkLinks.forEach(function (link) { link.hidden = true; });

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
