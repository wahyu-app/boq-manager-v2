(function initializePwa() {
  if (!window.isSecureContext || !navigator.serviceWorker) return;
  navigator.serviceWorker.register("./sw.js", { scope: "./" }).catch((error) => {
    console.warn("PWA service worker registration failed:", error);
  });
})();
