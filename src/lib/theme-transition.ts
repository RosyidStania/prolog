import { flushSync } from "react-dom";

export type ResolvedTheme = "light" | "dark";

export const THEME_STORAGE_KEY = "prolog-theme";
export const THEME_EVENT = "prolog-theme-change";

const STUDIO_TRANSITION_CLASS = "theme-studio-transition";
const FALLBACK_TRANSITION_CLASS = "theme-color-fallback";
const DISSOLVE_DURATION_MS = 240;

interface ViewTransitionLike {
  ready: Promise<void>;
  finished: Promise<void>;
}

type DocumentWithViewTransition = Document & {
  startViewTransition?: (update: () => void) => ViewTransitionLike;
};

let activeTransitionId = 0;
let fallbackTimer: number | null = null;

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
 * Transitions between Light and Dark modes using a calm 240ms tonal dissolve
 * via the View Transitions API (with CSS color transition fallback).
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

  const doc = document as DocumentWithViewTransition;
  if (typeof doc.startViewTransition === "function") {
    const currentId = ++activeTransitionId;
    root.classList.remove(FALLBACK_TRANSITION_CLASS);
    root.classList.add(STUDIO_TRANSITION_CLASS);

    try {
      const transition = doc.startViewTransition(() => {
        flushSync(() => {
          applyTheme(next);
        });
      });

      transition.ready
        .then(() => {
          if (activeTransitionId !== currentId) return;
          root.animate(
            { opacity: [0, 1] },
            {
              duration: DISSOLVE_DURATION_MS,
              easing: "cubic-bezier(0.22, 1, 0.36, 1)",
              pseudoElement: "::view-transition-new(root)",
            }
          );
        })
        .catch(() => {
          // Ignore aborted view transitions on rapid toggles
        });

      transition.finished
        .catch(() => {
          // Ignore aborted view transitions
        })
        .finally(() => {
          if (activeTransitionId === currentId) {
            root.classList.remove(STUDIO_TRANSITION_CLASS);
          }
        });
    } catch {
      root.classList.remove(STUDIO_TRANSITION_CLASS);
      applyTheme(next);
    }
    return;
  }

  if (fallbackTimer !== null) {
    window.clearTimeout(fallbackTimer);
  }
  root.classList.add(FALLBACK_TRANSITION_CLASS);
  applyTheme(next);
  fallbackTimer = window.setTimeout(() => {
    root.classList.remove(FALLBACK_TRANSITION_CLASS);
    fallbackTimer = null;
  }, DISSOLVE_DURATION_MS + 20);
}
