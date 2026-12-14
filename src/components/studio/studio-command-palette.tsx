"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  CalendarRange,
  ClipboardCheck,
  Compass,
  CornerDownLeft,
  FileSpreadsheet,
  History,
  Link2,
  RefreshCw,
  Search,
  Settings,
  Shield,
  SunMoon,
  type LucideIcon,
} from "lucide-react";
import {
  filterStudioCommands,
  type StudioCommand,
  type StudioCommandGroup,
} from "@/lib/studio/commands";
import { cn } from "@/lib/utils";

export interface StudioCommandPaletteProps {
  open: boolean;
  onClose: () => void;
  onTriggerSync?: () => void;
  onToggleTheme?: () => void;
}

const COMMAND_ICONS: Record<string, LucideIcon> = {
  "nav-drafts-today": ClipboardCheck,
  "nav-drafts-all": History,
  "nav-summary-weekly": CalendarRange,
  "nav-reports": FileSpreadsheet,
  "nav-settings-profile": Settings,
  "nav-settings-integrations": Link2,
  "nav-onboarding": Compass,
  "nav-privacy": Shield,
  "action-sync": RefreshCw,
  "action-toggle-theme": SunMoon,
};

const GROUP_ORDER: readonly StudioCommandGroup[] = ["NAVIGASI", "AKSI CEPAT"];

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  '[tabindex]:not([tabindex="-1"])',
].join(", ");

function getFocusableElements(container: HTMLElement | null): HTMLElement[] {
  if (!container) return [];
  return Array.from(
    container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
  ).filter(
    (el) =>
      !el.hasAttribute("disabled") && el.getAttribute("aria-hidden") !== "true"
  );
}

function StudioCommandPalettePanel({
  onClose,
  onTriggerSync,
  onToggleTheme,
}: Omit<StudioCommandPaletteProps, "open">) {
  const router = useRouter();
  const dialogRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const onCloseRef = useRef(onClose);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  const groupedSections = useMemo(() => {
    const filtered = filterStudioCommands(query);
    const sections: Array<{
      group: StudioCommandGroup;
      items: Array<{ command: StudioCommand; flatIndex: number }>;
    }> = [];
    let flatIndex = 0;

    for (const group of GROUP_ORDER) {
      const groupItems = filtered.filter((cmd) => cmd.group === group);
      if (groupItems.length === 0) continue;
      sections.push({
        group,
        items: groupItems.map((command) => ({
          command,
          flatIndex: flatIndex++,
        })),
      });
    }

    return sections;
  }, [query]);

  const orderedCommands = useMemo(
    () =>
      groupedSections.flatMap((section) =>
        section.items.map((entry) => entry.command)
      ),
    [groupedSections]
  );

  const safeActiveIndex =
    orderedCommands.length > 0
      ? Math.min(activeIndex, orderedCommands.length - 1)
      : -1;

  useEffect(() => {
    const previousFocus =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;

    inputRef.current?.focus();

    function handleWindowKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onCloseRef.current();
        return;
      }

      if (
        event.key === "Tab" &&
        dialogRef.current &&
        !dialogRef.current.contains(document.activeElement)
      ) {
        const focusables = getFocusableElements(dialogRef.current);
        if (focusables.length > 0) {
          event.preventDefault();
          const target = event.shiftKey
            ? focusables[focusables.length - 1]
            : focusables[0];
          target.focus();
        }
      }
    }

    window.addEventListener("keydown", handleWindowKeyDown);
    return () => {
      window.removeEventListener("keydown", handleWindowKeyDown);
      previousFocus?.focus();
    };
  }, []);

  useEffect(() => {
    if (safeActiveIndex >= 0) {
      itemRefs.current[safeActiveIndex]?.scrollIntoView({ block: "nearest" });
    }
  }, [safeActiveIndex]);

  function executeCommand(command: StudioCommand) {
    onCloseRef.current();
    if (command.href) {
      router.push(command.href);
      return;
    }
    if (command.action === "sync") {
      onTriggerSync?.();
      return;
    }
    if (command.action === "toggle-theme") {
      onToggleTheme?.();
    }
  }

  function isFocusOnCommandRow(): boolean {
    const active = document.activeElement;
    return itemRefs.current
      .slice(0, orderedCommands.length)
      .some((node) => node === active);
  }

  function handleDialogKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      onCloseRef.current();
      return;
    }

    if (event.key === "Tab") {
      const focusables = getFocusableElements(dialogRef.current);
      if (focusables.length === 0) {
        event.preventDefault();
        return;
      }
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement;

      if (event.shiftKey) {
        if (active === first || !dialogRef.current?.contains(active)) {
          event.preventDefault();
          last.focus();
        }
      } else if (active === last || !dialogRef.current?.contains(active)) {
        event.preventDefault();
        first.focus();
      }
      return;
    }

    if (orderedCommands.length === 0) return;

    if (event.key === "ArrowDown") {
      event.preventDefault();
      const nextIndex = (safeActiveIndex + 1) % orderedCommands.length;
      setActiveIndex(nextIndex);
      if (isFocusOnCommandRow()) {
        itemRefs.current[nextIndex]?.focus();
      }
      return;
    }

    if (event.key === "ArrowUp") {
      event.preventDefault();
      const nextIndex =
        (safeActiveIndex - 1 + orderedCommands.length) % orderedCommands.length;
      setActiveIndex(nextIndex);
      if (isFocusOnCommandRow()) {
        itemRefs.current[nextIndex]?.focus();
      }
      return;
    }

    if (event.key === "Enter" && document.activeElement === inputRef.current) {
      const selected = orderedCommands[safeActiveIndex];
      if (selected) {
        event.preventDefault();
        executeCommand(selected);
      }
    }
  }

  return (
    <div className="fixed inset-0 z-50">
      <div
        aria-hidden="true"
        onClick={() => onCloseRef.current()}
        className="fixed inset-0 bg-black/60 backdrop-blur-xs"
      />

      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Cari workspace"
        onKeyDown={handleDialogKeyDown}
        className="fixed top-[14vh] left-1/2 z-50 w-[calc(100%-2rem)] max-w-xl -translate-x-1/2 overflow-hidden rounded-xl border border-border bg-surface-subtle shadow-2xl"
      >
        <div className="flex items-center gap-2 border-b border-border px-3 py-1.5">
          <div className="flex min-w-0 flex-1 items-center gap-3 rounded-lg px-2 py-2 focus-within:ring-2 focus-within:ring-ring">
            <Search
              className="h-4 w-4 shrink-0 text-text-secondary"
              aria-hidden="true"
            />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setActiveIndex(0);
              }}
              aria-label="Cari halaman atau aksi cepat"
              placeholder="Cari halaman, laporan, sync, atau tema..."
              className="min-w-0 flex-1 bg-transparent text-sm text-foreground placeholder:text-text-secondary focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={() => onCloseRef.current()}
            aria-label="Tutup dialog pencarian"
            className="group inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <kbd className="inline-flex h-7 items-center rounded border border-border bg-card px-2 font-mono text-[10px] text-text-secondary transition-colors group-hover:bg-surface-hover group-hover:text-foreground">
              Esc
            </kbd>
          </button>
        </div>

        <div className="max-h-[52vh] overflow-y-auto p-2">
          {groupedSections.length === 0 ? (
            <div className="px-4 py-8 text-center text-sm text-muted-foreground">
              Tidak ada perintah yang cocok dengan &ldquo;{query.trim()}&rdquo;.
            </div>
          ) : (
            <div className="space-y-3">
              {groupedSections.map((section) => (
                <section key={section.group} aria-label={section.group}>
                  <div className="px-3 py-1 font-mono text-[10px] font-medium uppercase tracking-widest text-text-secondary">
                    {section.group}
                  </div>
                  <div className="space-y-0.5">
                    {section.items.map(({ command, flatIndex }) => {
                      const Icon = COMMAND_ICONS[command.id] ?? Compass;
                      const isActive = flatIndex === safeActiveIndex;

                      return (
                        <button
                          type="button"
                          key={command.id}
                          ref={(node) => {
                            itemRefs.current[flatIndex] = node;
                          }}
                          data-active={isActive ? "true" : "false"}
                          onFocus={() => setActiveIndex(flatIndex)}
                          onMouseEnter={() => setActiveIndex(flatIndex)}
                          onClick={() => executeCommand(command)}
                          className={cn(
                            "flex min-h-[44px] w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                            isActive
                              ? "bg-surface-active text-foreground"
                              : "text-muted-foreground hover:bg-surface-hover hover:text-foreground"
                          )}
                        >
                          <div className="flex min-w-0 items-center gap-3">
                            <Icon
                              className={cn(
                                "h-4 w-4 shrink-0",
                                isActive
                                  ? "text-foreground"
                                  : "text-text-secondary"
                              )}
                              aria-hidden="true"
                            />
                            <div className="min-w-0">
                              <div className="truncate text-sm font-medium text-foreground">
                                {command.label}
                              </div>
                              <div className="truncate text-xs text-muted-foreground">
                                {command.description}
                              </div>
                            </div>
                          </div>

                          <div className="flex shrink-0 items-center gap-2">
                            {command.href ? (
                              <span
                                className={cn(
                                  "hidden font-mono text-[11px] sm:inline",
                                  isActive
                                    ? "text-muted-foreground"
                                    : "text-text-secondary"
                                )}
                              >
                                {command.href}
                              </span>
                            ) : null}
                            {isActive ? (
                              <CornerDownLeft
                                className="h-3.5 w-3.5 text-muted-foreground"
                                aria-hidden="true"
                              />
                            ) : null}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-card px-4 py-2 text-[11px] text-text-secondary">
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1.5">
              <kbd className="rounded border border-border bg-surface-subtle px-1.5 py-0.5 font-mono text-[10px] text-foreground">
                ↑ ↓
              </kbd>
              <span>Navigasi</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <kbd className="rounded border border-border bg-surface-subtle px-1.5 py-0.5 font-mono text-[10px] text-foreground">
                ↵
              </kbd>
              <span>Buka</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <kbd className="rounded border border-border bg-surface-subtle px-1.5 py-0.5 font-mono text-[10px] text-foreground">
                Esc
              </kbd>
              <span>Tutup</span>
            </span>
          </div>
          <span className="font-mono text-[10px] text-text-secondary">
            {orderedCommands.length} perintah
          </span>
        </div>
      </div>
    </div>
  );
}

/**
 * Searchable workspace command dialog with keyboard navigation and real route/action execution.
 */
export function StudioCommandPalette({
  open,
  onClose,
  onTriggerSync,
  onToggleTheme,
}: StudioCommandPaletteProps) {
  if (!open) {
    return null;
  }

  return (
    <StudioCommandPalettePanel
      onClose={onClose}
      onTriggerSync={onTriggerSync}
      onToggleTheme={onToggleTheme}
    />
  );
}
