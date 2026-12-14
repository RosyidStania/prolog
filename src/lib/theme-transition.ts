export type ResolvedTheme = "light" | "dark";

export const THEME_STORAGE_KEY = "prolog-theme";
export const THEME_EVENT = "prolog-theme-change";

const GRADUAL_TRANSITION_CLASS = "theme-gradual-transition";
const TRANSITION_CLEANUP_MS = 760;

let transitionTimer: number | null = null;
let transitionRafId: number | null = null;

/**
 * Reads the active resolved theme from `<html data-theme>` or fallback default.
 */
export function readResolvedTheme(studioDefaultDark = false): ResolvedTheme {
  if (typeof window === "undefined") {
    return studioDefaultDark ? "dark" : "light";
  }
  const attr = document.documentElement.dataset.theme;
  if (attr === "light" || attr === "dark") return attr;
  if (studioDefaultDark) return "dark";
  return window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

/**
 * Subscribes to explicit theme toggles, cross-tab storage, and OS scheme updates.
 */
export function subscribeToTheme(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const media = window.matchMedia("(prefers-color-scheme: dark)");
  window.addEventListener(THEME_EVENT, callback);
  window.addEventListener("storage", callback);
  media.addEventListener("change", callback);
  return () => {
    window.removeEventListener(THEME_EVENT, callback);
    window.removeEventListener("storage", callback);
    media.removeEventListener("change", callback);
  };
}

/**
 * Persists and broadcasts the resolved theme immediately.
 */
export function applyTheme(next: ResolvedTheme) {
  document.documentElement.dataset.theme = next;
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, next);
  } catch {
    // Ignore storage failures in restricted browsing modes
  }
  window.dispatchEvent(new Event(THEME_EVENT));
}

/**
 * Gradually transitions surface, shell, card, border, and text colors
 * per DOM element in staged waves (~565ms total) without jarring screen flashes.
 */
export function transitionTheme(next: ResolvedTheme) {
  if (typeof window === "undefined") return;
  const root = document.documentElement;
  const reducedMotion = window.matchMedia(
    "(prefers-reduced-motion: reduce)"
  ).matches;

  if (reducedMotion) {
    applyTheme(next);
    return;
  }

  if (transitionRafId !== null) {
    window.cancelAnimationFrame(transitionRafId);
    transitionRafId = null;
  }
  if (transitionTimer !== null) {
    window.clearTimeout(transitionTimer);
    transitionTimer = null;
  }

  root.classList.add(GRADUAL_TRANSITION_CLASS);

  // Commit the transition rules on frame 1 before mutating data-theme on frame 2
  // so every element smoothly interpolates from its previous color.
  transitionRafId = window.requestAnimationFrame(() => {
    transitionRafId = window.requestAnimationFrame(() => {
      transitionRafId = null;
      applyTheme(next);
      transitionTimer = window.setTimeout(() => {
        root.classList.remove(GRADUAL_TRANSITION_CLASS);
        transitionTimer = null;
      }, TRANSITION_CLEANUP_MS);
    });
  });
}
