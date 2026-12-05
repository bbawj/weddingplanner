// PWA bits: service worker registration (production only) and the iPhone "Add to Home Screen" hint.
import { h } from "./dom";

export function registerServiceWorker(): void {
  if (import.meta.env.PROD && "serviceWorker" in navigator) {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch((e) => console.error("service worker", e));
  }
}

const isIos = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const isStandalone = matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
/** iPhone/iPad Safari, not yet opened from the Home Screen. */
export const inIosBrowser = isIos && !isStandalone;

const DISMISSED = "weddingplanner:install-hint-dismissed";

/** Dismissible banner for iPhone Safari; null elsewhere or once dismissed. */
export function installHint(): HTMLElement | null {
  if (!inIosBrowser || localStorage.getItem(DISMISSED)) return null;
  const banner = h(
    "div",
    { class: "install-hint" },
    h(
      "span",
      {},
      "Install this planner: tap Share, then ",
      h("strong", {}, "Add to Home Screen"),
      ". Open it from the Home Screen from then on (it works offline there), and link your 24 words inside it: Safari and the Home Screen app keep separate data.",
    ),
    h("button", { title: "Dismiss", onClick: () => (localStorage.setItem(DISMISSED, "1"), banner.remove()) }, "×"),
  );
  return banner;
}
