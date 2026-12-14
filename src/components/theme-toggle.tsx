"use client";

import {
  useCallback,
  useRef,
  useSyncExternalStore,
  type MouseEvent,
} from "react";
import { flushSync } from "react-dom";
import { Moon, Sun } from "lucide-react";
import { cn } from "@/lib/utils";

const STORAGE_KEY = "prolog-theme";
const THEME_EVENT = "prolog-theme-change";
const RADIAL_TRANSITION_CLASS = "theme-radial-transition";
const FALLBACK_TRANSITION_CLASS = "theme-color-fallback";
const RADIAL_DURATION_MS = 380;
const FALLBACK_DURATION_MS = 260;

type ResolvedTheme = "light" | "dark";

interface ViewTransitionLike {
  ready: Promise<void>;
  finished: Promise<void>;
}

type DocumentWithViewTransition = Document & {
  startViewTransition?: (update: () => void) => ViewTransitionLike;
};

function readResolvedTheme(studioDefaultDark = false): ResolvedTheme {
  if (typeof window === "undefined") return studioDefaultDark ? "dark" : "light";
  const attr = document.documentElement.dataset.theme;
  if (attr === "light" || attr === "dark") return attr;
  if (studioDefaultDark) return "dark";
  return window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

function subscribe(callback: () => void): () => void {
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

function applyTheme(next: ResolvedTheme) {
  document.documentElement.dataset.theme = next;
  try {
    window.localStorage.setItem(STORAGE_KEY, next);
  } catch {
    // Ignore storage failures in restricted browsing modes
  }
  window.dispatchEvent(new Event(THEME_EVENT));
}

export function ThemeToggle({
  compact = false,
  className,
  studioDefaultDark,
}: {
  compact?: boolean;
  className?: string;
  studioDefaultDark?: boolean;
}) {
  const transitionIdRef = useRef(0);
  const fallbackTimerRef = useRef<number | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const studioListenerRef = useRef<(() => void) | null>(null);

  const subscribeToTheme = useCallback((callback: () => void) => {
    studioListenerRef.current = callback;
    const unsubscribe = subscribe(callback);
    return () => {
      studioListenerRef.current = null;
      unsubscribe();
    };
  }, []);

  const setButtonRef = useCallback((node: HTMLButtonElement | null) => {
    buttonRef.current = node;
    studioListenerRef.current?.();
  }, []);

  const getSnapshot = useCallback(() => {
    const defaultDark =
      studioDefaultDark ?? Boolean(buttonRef.current?.closest(".studio-theme"));
    return readResolvedTheme(defaultDark);
  }, [studioDefaultDark]);

  const getServerSnapshot = useCallback(
    (): ResolvedTheme => (studioDefaultDark ? "dark" : "light"),
    [studioDefaultDark]
  );

  const theme = useSyncExternalStore(
    subscribeToTheme,
    getSnapshot,
    getServerSnapshot
  );

  function handleToggle(event: MouseEvent<HTMLButtonElement>) {
    const isStudio =
      studioDefaultDark ?? Boolean(event.currentTarget.closest(".studio-theme"));
    const currentTheme = readResolvedTheme(isStudio);
    const next: ResolvedTheme = currentTheme === "dark" ? "light" : "dark";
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
      const rect = event.currentTarget.getBoundingClientRect();
      const x = rect.left + rect.width / 2;
      const y = rect.top + rect.height / 2;
      const endRadius = Math.hypot(
        Math.max(x, window.innerWidth - x),
        Math.max(y, window.innerHeight - y)
      );

      const currentId = ++transitionIdRef.current;
      root.classList.remove(FALLBACK_TRANSITION_CLASS);
      root.classList.add(RADIAL_TRANSITION_CLASS);

      try {
        const transition = doc.startViewTransition(() => {
          flushSync(() => {
            applyTheme(next);
          });
        });

        transition.ready
          .then(() => {
            if (transitionIdRef.current !== currentId) return;
            root.animate(
              {
                clipPath: [
                  `circle(0px at ${x}px ${y}px)`,
                  `circle(${endRadius}px at ${x}px ${y}px)`,
                ],
              },
              {
                duration: RADIAL_DURATION_MS,
                easing: "cubic-bezier(0.2, 0, 0, 1)",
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
            if (transitionIdRef.current === currentId) {
              root.classList.remove(RADIAL_TRANSITION_CLASS);
            }
          });
      } catch {
        root.classList.remove(RADIAL_TRANSITION_CLASS);
        applyTheme(next);
      }
      return;
    }

    if (fallbackTimerRef.current !== null) {
      window.clearTimeout(fallbackTimerRef.current);
    }
    root.classList.add(FALLBACK_TRANSITION_CLASS);
    applyTheme(next);
    fallbackTimerRef.current = window.setTimeout(() => {
      root.classList.remove(FALLBACK_TRANSITION_CLASS);
      fallbackTimerRef.current = null;
    }, FALLBACK_DURATION_MS);
  }

  const isDark = theme === "dark";
  const label = isDark ? "Mode terang" : "Mode gelap";

  return (
    <button
      ref={setButtonRef}
      type="button"
      onClick={handleToggle}
      aria-label={isDark ? "Ubah ke mode terang" : "Ubah ke mode gelap"}
      title={label}
      className={cn(
        "inline-flex items-center justify-center gap-2 rounded-[var(--radius-button)] border border-border bg-background text-foreground hover:bg-muted min-h-[40px] min-w-[40px] px-3 text-xs font-medium transition-colors duration-150 cursor-pointer",
        className
      )}
    >
      <span className="relative h-4 w-4 shrink-0" aria-hidden="true">
        <Sun
          className={cn(
            "absolute inset-0 h-4 w-4 transition-all duration-200 ease-out motion-reduce:transition-none",
            isDark
              ? "rotate-0 scale-100 opacity-100"
              : "-rotate-45 scale-75 opacity-0"
          )}
        />
        <Moon
          className={cn(
            "absolute inset-0 h-4 w-4 transition-all duration-200 ease-out motion-reduce:transition-none",
            isDark
              ? "rotate-45 scale-75 opacity-0"
              : "rotate-0 scale-100 opacity-100"
          )}
        />
      </span>
      {!compact && <span className="hidden lg:inline">{label}</span>}
    </button>
  );
}
