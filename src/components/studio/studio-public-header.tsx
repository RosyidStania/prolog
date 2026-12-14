import Link from "next/link";
import type { ReactNode } from "react";
import { PrologLogo } from "@/components/prolog-logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { cn } from "@/lib/utils";

export interface StudioPublicHeaderProps {
  homeHref?: string;
  backHref?: string;
  backLabel?: string;
  rightActions?: ReactNode;
  maxWidthClass?: string;
}

/**
 * Shared 56px Geiger Studio topbar for non-AppShell routes
 * (auth, onboarding, privacy, and dev tokens).
 */
export function StudioPublicHeader({
  homeHref = "/",
  backHref,
  backLabel,
  rightActions,
  maxWidthClass = "max-w-5xl",
}: StudioPublicHeaderProps) {
  return (
    <header className="sticky top-0 z-40 h-14 border-b border-[var(--topbar-border)] bg-[var(--topbar-bg)] backdrop-blur-sm">
      <div
        className={cn(
          "mx-auto flex h-full w-full items-center justify-between gap-3 px-4 sm:px-8",
          maxWidthClass
        )}
      >
        <Link
          href={homeHref}
          className="inline-flex min-h-[44px] items-center gap-2.5 rounded-md px-1 text-foreground transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <PrologLogo className="h-5 w-auto" />
          <span className="border-l border-border pl-2.5 text-sm font-semibold tracking-tight">
            Prolog
          </span>
        </Link>

        <div className="flex items-center gap-2">
          <ThemeToggle
            compact
            studioDefaultDark
            className="min-h-[44px] min-w-[44px] rounded-md border-border bg-card text-foreground hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
          {backHref && backLabel ? (
            <Link
              href={backHref}
              className="inline-flex min-h-[44px] items-center justify-center rounded-md border border-border bg-card px-3.5 text-xs sm:text-sm font-medium text-foreground transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {backLabel}
            </Link>
          ) : null}
          {rightActions}
        </div>
      </div>
    </header>
  );
}
