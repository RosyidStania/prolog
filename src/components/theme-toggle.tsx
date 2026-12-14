"use client";

import { useSyncExternalStore } from "react";
import { Moon, Sun } from "lucide-react";
import { cn } from "@/lib/utils";

const STORAGE_KEY = "prolog-theme";
const THEME_EVENT = "prolog-theme-change";

type ResolvedTheme = "light" | "dark";

function readResolvedTheme(): ResolvedTheme {
  if (typeof window === "undefined") return "light";
  const attr = document.documentElement.dataset.theme;
  if (attr === "light" || attr === "dark") return attr;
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

export function ThemeToggle({
  compact = false,
  className,
}: {
  compact?: boolean;
  className?: string;
}) {
  const theme = useSyncExternalStore(
    subscribe,
    readResolvedTheme,
    () => "light"
  );

  function handleToggle() {
    const next: ResolvedTheme = theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Ignore storage failures in restricted browsing modes
    }
    window.dispatchEvent(new Event(THEME_EVENT));
  }

  const isDark = theme === "dark";
  const label = isDark ? "Mode terang" : "Mode gelap";

  return (
    <button
      type="button"
      onClick={handleToggle}
      aria-label={isDark ? "Ubah ke mode terang" : "Ubah ke mode gelap"}
      title={label}
      className={cn(
        "inline-flex items-center justify-center gap-2 rounded-[var(--radius-button)] border border-border bg-background text-foreground hover:bg-muted min-h-[40px] min-w-[40px] px-3 text-xs font-medium transition-colors duration-150 cursor-pointer",
        className
      )}
    >
      {isDark ? (
        <Sun className="h-4 w-4 shrink-0" aria-hidden="true" />
      ) : (
        <Moon className="h-4 w-4 shrink-0" aria-hidden="true" />
      )}
      {!compact && <span className="hidden lg:inline">{label}</span>}
    </button>
  );
}
