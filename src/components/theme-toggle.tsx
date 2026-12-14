"use client";

import { useCallback, useRef, useSyncExternalStore } from "react";
import { Moon, Sun } from "lucide-react";
import {
  readResolvedTheme,
  subscribeToTheme,
  transitionTheme,
  type ResolvedTheme,
} from "@/lib/theme-transition";
import { cn } from "@/lib/utils";

/**
 * Light/Dark theme switch with calm vertical icon glide and View Transitions tonal dissolve.
 */
export function ThemeToggle({
  compact = false,
  className,
  studioDefaultDark,
}: {
  compact?: boolean;
  className?: string;
  studioDefaultDark?: boolean;
}) {
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const studioListenerRef = useRef<(() => void) | null>(null);

  const subscribe = useCallback((callback: () => void) => {
    studioListenerRef.current = callback;
    const unsubscribe = subscribeToTheme(callback);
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

  const theme = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  function handleToggle() {
    const isStudio =
      studioDefaultDark ?? Boolean(buttonRef.current?.closest(".studio-theme"));
    const next: ResolvedTheme =
      readResolvedTheme(isStudio) === "dark" ? "light" : "dark";
    transitionTheme(next);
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
      <span
        className="relative h-4 w-4 shrink-0 overflow-hidden"
        aria-hidden="true"
      >
        <Sun
          data-theme-icon="true"
          className={cn(
            "absolute inset-0 h-4 w-4 transition-[transform,opacity] duration-[250ms] ease-out motion-reduce:transition-none",
            isDark
              ? "translate-y-0 opacity-100"
              : "-translate-y-2 opacity-0"
          )}
        />
        <Moon
          data-theme-icon="true"
          className={cn(
            "absolute inset-0 h-4 w-4 transition-[transform,opacity] duration-[250ms] ease-out motion-reduce:transition-none",
            isDark
              ? "translate-y-2 opacity-0"
              : "translate-y-0 opacity-100"
          )}
        />
      </span>
      {!compact && <span className="hidden sm:inline">{label}</span>}
    </button>
  );
}
