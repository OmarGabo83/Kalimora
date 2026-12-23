/* Oxford Words PWA: service worker registration + install prompt.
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
      navigator.serviceWorker.register("sw.js?v=20261223-3")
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

  function isStandalone() {
    return window.matchMedia("(display-mode: standalone)").matches ||
      window.navigator.standalone === true;
  }
  function isIOS() {
    return /iphone|ipad|ipod/i.test(navigator.userAgent) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  }
  function showCards(show) {
    cards.forEach(function (card) { card.hidden = !show; });
  }
  function setHint(text) {
    hints.forEach(function (hint) { hint.textContent = text; });
  }

  if (isStandalone()) {
    showCards(false);
    return;
  }

  // Android / desktop Chrome & Edge: native install prompt.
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
      } else if (isIOS()) {
        setHint("على iPhone: دوس زر المشاركة ⬆️ في Safari، وبعدين اختار «إضافة إلى الشاشة الرئيسية» (Add to Home Screen).");
      } else {
        setHint("افتح قائمة المتصفح (⋮) واختار «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».");
      }
    });
  });

  // iOS Safari has no install prompt — show the card with manual steps.
  if (isIOS()) {
    setHint("ثبّت التطبيق على موبايلك: دوس زر المشاركة ⬆️ في Safari، وبعدين «إضافة إلى الشاشة الرئيسية». تقدمك يفضل محفوظ على جهازك.");
    showCards(true);
  }
})();
