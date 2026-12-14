"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  AlertCircle,
  Bell,
  CalendarRange,
  ChevronDown,
  ClipboardCheck,
  FileSpreadsheet,
  HelpCircle,
  Link2,
  LogOut,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  Search,
  Settings,
  Shield,
  Sun,
} from "lucide-react";
import { toast } from "sonner";
import { PrologLogo } from "@/components/prolog-logo";
import { StudioCommandPalette } from "@/components/studio/studio-command-palette";
import { ThemeToggle } from "@/components/theme-toggle";
import { cn } from "@/lib/utils";

interface ShellUserInfo {
  name: string;
  email: string;
}

interface ShellLinkedAccount {
  id: string;
  provider: "github" | "google";
  accountLabel: string;
  status: "connected" | "needs_relink" | "disconnected";
}

type TopbarPopover = "help" | "sync" | "account" | null;
type ResolvedTheme = "light" | "dark";

const THEME_STORAGE_KEY = "prolog-theme";
const THEME_EVENT = "prolog-theme-change";
const SIDEBAR_STORAGE_KEY = "prolog-sidebar-collapsed";
const SIDEBAR_EVENT = "prolog-sidebar-change";

const WORKSPACE_NAV_ITEMS = [
  {
    href: "/drafts/today",
    matchPrefix: "/drafts",
    label: "Draf Hari Ini",
    shortLabel: "Draf",
    icon: ClipboardCheck,
  },
  {
    href: "/summary/weekly",
    matchPrefix: "/summary",
    label: "Ringkasan Mingguan",
    shortLabel: "Mingguan",
    icon: CalendarRange,
  },
  {
    href: "/reports",
    matchPrefix: "/reports",
    label: "Logbook & Export",
    shortLabel: "Laporan",
    icon: FileSpreadsheet,
  },
] as const;

const SETTINGS_SUB_ITEMS = [
  { href: "/settings/internship", label: "Profil Magang" },
  { href: "/settings/internship?tab=integrations", label: "Integrasi & Repo" },
] as const;

const MOBILE_NAV_ITEMS = [
  {
    href: "/drafts/today",
    matchPrefix: "/drafts",
    label: "Draf",
    icon: ClipboardCheck,
  },
  {
    href: "/summary/weekly",
    matchPrefix: "/summary",
    label: "Mingguan",
    icon: CalendarRange,
  },
  {
    href: "/reports",
    matchPrefix: "/reports",
    label: "Laporan",
    icon: FileSpreadsheet,
  },
  {
    href: "/settings/internship",
    matchPrefix: "/settings",
    label: "Setelan",
    icon: Settings,
  },
] as const;

const KEYBOARD_SHORTCUTS = [
  { keys: ["↑", "↓"], label: "Pilih kartu" },
  { keys: ["A"], label: "Terima" },
  { keys: ["E"], label: "Edit" },
  { keys: ["X"], label: "Abaikan" },
  { keys: ["Ctrl K"], label: "Cari workspace" },
] as const;

function isNavActive(pathname: string, href: string, matchPrefix: string) {
  return (
    pathname === href ||
    pathname.startsWith(`${href}/`) ||
    pathname === matchPrefix ||
    pathname.startsWith(`${matchPrefix}/`)
  );
}

function readStudioTheme(): ResolvedTheme {
  if (typeof window === "undefined") return "dark";
  const attr = document.documentElement.dataset.theme;
  if (attr === "light" || attr === "dark") return attr;
  return "dark";
}

function subscribeStudioTheme(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(THEME_EVENT, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(THEME_EVENT, callback);
    window.removeEventListener("storage", callback);
  };
}

function applyStudioTheme(next: ResolvedTheme) {
  document.documentElement.dataset.theme = next;
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, next);
  } catch {
    // Ignore storage failures in restricted browsing modes
  }
  window.dispatchEvent(new Event(THEME_EVENT));
}

function readSidebarCollapsed(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

function subscribeSidebarCollapsed(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(SIDEBAR_EVENT, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(SIDEBAR_EVENT, callback);
    window.removeEventListener("storage", callback);
  };
}

function writeSidebarCollapsed(next: boolean) {
  try {
    window.localStorage.setItem(SIDEBAR_STORAGE_KEY, String(next));
  } catch {
    // Ignore storage failures in restricted browsing modes
  }
  window.dispatchEvent(new Event(SIDEBAR_EVENT));
}

/**
 * Geiger Studio workspace shell providing the sticky topbar, command palette,
 * collapsible desktop navigation rail, and mobile bottom navigation.
 */
export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [userInfo, setUserInfo] = useState<ShellUserInfo | null>(null);
  const [accounts, setAccounts] = useState<ShellLinkedAccount[]>([]);
  const [accountsLoaded, setAccountsLoaded] = useState(false);
  const [openPopover, setOpenPopover] = useState<TopbarPopover>(null);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [settingsExpanded, setSettingsExpanded] = useState(true);

  const topbarControlsRef = useRef<HTMLDivElement>(null);
  const helpButtonRef = useRef<HTMLButtonElement>(null);
  const syncButtonRef = useRef<HTMLButtonElement>(null);
  const accountButtonRef = useRef<HTMLButtonElement>(null);
  const commandPaletteOpenRef = useRef(commandPaletteOpen);

  useEffect(() => {
    commandPaletteOpenRef.current = commandPaletteOpen;
  }, [commandPaletteOpen]);

  const currentTheme = useSyncExternalStore(
    subscribeStudioTheme,
    readStudioTheme,
    (): ResolvedTheme => "dark"
  );

  const sidebarCollapsed = useSyncExternalStore(
    subscribeSidebarCollapsed,
    readSidebarCollapsed,
    () => false
  );

  useEffect(() => {
    let cancelled = false;

    async function loadShellStatus() {
      try {
        const [meRes, accRes] = await Promise.all([
          fetch("/api/auth/me", { cache: "no-store" }),
          fetch("/api/linked-accounts", { cache: "no-store" }),
        ]);

        if (cancelled) return;

        if (meRes.ok) {
          const meData = (await meRes.json().catch(() => ({}))) as {
            user?: { name?: string; email?: string };
          };
          if (!cancelled && meData.user?.email) {
            setUserInfo({
              name: meData.user.name || "Mahasiswa",
              email: meData.user.email,
            });
          }
        }

        if (accRes.ok) {
          const accData = (await accRes.json().catch(() => ({}))) as {
            accounts?: ShellLinkedAccount[];
          };
          if (!cancelled) {
            setAccounts(accData.accounts ?? []);
          }
        }
      } catch {
        // Ignore network errors on shell metadata
      } finally {
        if (!cancelled) {
          setAccountsLoaded(true);
        }
      }
    }

    void loadShellStatus();
    return () => {
      cancelled = true;
    };
  }, [pathname]);

  useEffect(() => {
    function handleGlobalKeyDown(event: KeyboardEvent) {
      if (
        (event.ctrlKey || event.metaKey) &&
        !event.altKey &&
        event.key.toLowerCase() === "k"
      ) {
        if (
          !commandPaletteOpenRef.current &&
          document.querySelector('[aria-modal="true"]')
        ) {
          return;
        }
        event.preventDefault();
        setOpenPopover(null);
        setCommandPaletteOpen((prev) => !prev);
      }
    }

    window.addEventListener("keydown", handleGlobalKeyDown);
    return () => {
      window.removeEventListener("keydown", handleGlobalKeyDown);
    };
  }, []);

  useEffect(() => {
    if (!openPopover) return;

    function handlePointerDown(event: PointerEvent) {
      const target = event.target;
      if (
        topbarControlsRef.current &&
        target instanceof Node &&
        !topbarControlsRef.current.contains(target)
      ) {
        setOpenPopover(null);
      }
    }

    function handleEscape(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      const previousPopover = openPopover;
      setOpenPopover(null);
      if (previousPopover === "help") {
        helpButtonRef.current?.focus();
      } else if (previousPopover === "sync") {
        syncButtonRef.current?.focus();
      } else if (previousPopover === "account") {
        accountButtonRef.current?.focus();
      }
    }

    document.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("keydown", handleEscape);
    };
  }, [openPopover]);

  const connectedCount = accounts.filter(
    (a) => a.status === "connected"
  ).length;
  const needsRelinkCount = accounts.filter(
    (a) => a.status === "needs_relink"
  ).length;
  const userInitial = (userInfo?.name?.trim()[0] ?? "M").toUpperCase();
  const settingsActive = isNavActive(
    pathname,
    "/settings/internship",
    "/settings"
  );

  const handleToggleTheme = useCallback(() => {
    const next: ResolvedTheme = readStudioTheme() === "dark" ? "light" : "dark";
    applyStudioTheme(next);
  }, []);

  const handleSyncNow = useCallback(async () => {
    if (syncing) return;
    setSyncing(true);
    try {
      const res = await fetch("/api/sync", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ sources: ["github", "calendar", "drive"] }),
      });

      if (res.status === 429) {
        const body = (await res.json().catch(() => ({}))) as {
          error?: string;
        };
        toast.message(
          body.error ??
            "Sinkronisasi baru saja dijalankan. Tunggu sebentar sebelum mencoba lagi."
        );
        return;
      }

      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as {
          error?: string;
        };
        toast.error(body.error ?? "Gagal memulai sinkronisasi.");
        return;
      }

      const body = (await res.json().catch(() => ({}))) as {
        message?: string;
        syncStates?: Array<{ status: string }>;
      };
      const isRunning = body.syncStates?.some((s) => s.status === "running");
      toast.message(
        isRunning
          ? "Sinkronisasi dimulai di latar belakang."
          : (body.message ?? "Tidak ada akun terhubung yang perlu disinkronkan.")
      );
      router.refresh();
    } catch {
      toast.error("Tidak dapat menghubungi layanan sinkronisasi.");
    } finally {
      setSyncing(false);
    }
  }, [router, syncing]);

  async function handleLogout() {
    try {
      const res = await fetch("/api/auth/logout", { method: "POST" });
      if (!res.ok) {
        toast.error("Gagal keluar dari akun. Coba lagi.");
        return;
      }
      setOpenPopover(null);
      router.push("/login");
      router.refresh();
    } catch {
      toast.error("Gagal keluar dari akun. Coba lagi.");
    }
  }

  function togglePopover(target: Exclude<TopbarPopover, null>) {
    setCommandPaletteOpen(false);
    setOpenPopover((prev) => (prev === target ? null : target));
  }

  function openCommandPalette() {
    setOpenPopover(null);
    setCommandPaletteOpen(true);
  }

  const syncAriaLabel =
    accountsLoaded && needsRelinkCount > 0
      ? `Status integrasi: ${needsRelinkCount} akun perlu taut ulang`
      : connectedCount > 0
        ? `Status integrasi: ${connectedCount} akun terhubung`
        : "Status integrasi dan sinkronisasi";

  return (
    <div className="studio-theme min-h-screen flex flex-col bg-background text-foreground">
      {/* Sticky 56px Topbar */}
      <header className="sticky top-0 z-40 h-14 border-b border-[var(--topbar-border)] bg-[var(--topbar-bg)] backdrop-blur-sm px-3 sm:px-4 flex items-center justify-between gap-2 sm:gap-3">
        <Link
          href="/drafts/today"
          className="inline-flex min-h-[44px] items-center gap-2.5 rounded-md px-1 text-foreground transition-opacity hover:opacity-90 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <PrologLogo className="h-5 w-auto" />
          <span className="border-l border-border pl-2.5 text-sm font-semibold tracking-tight">
            Prolog
          </span>
        </Link>

        <div
          ref={topbarControlsRef}
          className="relative flex items-center gap-1 sm:gap-1.5"
        >
          {/* Command Search Trigger */}
          <button
            type="button"
            onClick={openCommandPalette}
            aria-label="Cari workspace (Ctrl+K)"
            className="group inline-flex min-h-[44px] min-w-[44px] sm:w-[240px] items-center justify-center rounded-md focus:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
          >
            <span className="flex h-8 w-full items-center justify-center sm:justify-between gap-2 rounded-md border border-border bg-surface-active px-2 sm:px-2.5 text-xs text-text-secondary transition-colors group-hover:border-border-strong group-hover:text-foreground">
              <span className="flex min-w-0 items-center gap-2">
                <Search className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline truncate">
                  Cari workspace...
                </span>
              </span>
              <kbd className="hidden sm:inline-flex shrink-0 items-center rounded border border-border bg-card px-1.5 py-0.5 font-mono text-[10px] text-text-secondary">
                Ctrl K
              </kbd>
            </span>
          </button>

          {/* Keyboard Shortcuts Help (?) */}
          <button
            ref={helpButtonRef}
            type="button"
            onClick={() => togglePopover("help")}
            aria-label="Pintasan keyboard dan bantuan"
            aria-expanded={openPopover === "help"}
            aria-haspopup="dialog"
            className="group inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-md focus:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
          >
            <span
              className={cn(
                "inline-flex h-8 w-8 items-center justify-center rounded-md border transition-colors",
                openPopover === "help"
                  ? "border-border-strong bg-surface-active text-foreground"
                  : "border-transparent text-text-secondary group-hover:border-border group-hover:bg-surface-hover group-hover:text-foreground"
              )}
            >
              <HelpCircle className="h-4 w-4" aria-hidden="true" />
            </span>
          </button>

          {/* Sync & Integrations Status (Bell) */}
          <button
            ref={syncButtonRef}
            type="button"
            onClick={() => togglePopover("sync")}
            aria-label={syncAriaLabel}
            aria-expanded={openPopover === "sync"}
            aria-haspopup="dialog"
            className="group inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-md focus:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
          >
            <span
              className={cn(
                "relative inline-flex h-8 w-8 items-center justify-center rounded-md border transition-colors",
                openPopover === "sync"
                  ? "border-border-strong bg-surface-active text-foreground"
                  : "border-transparent text-text-secondary group-hover:border-border group-hover:bg-surface-hover group-hover:text-foreground"
              )}
            >
              <Bell className="h-4 w-4" aria-hidden="true" />
              {accountsLoaded && needsRelinkCount > 0 ? (
                <span
                  aria-hidden="true"
                  className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-[var(--destructive)] ring-2 ring-[var(--topbar-bg)]"
                />
              ) : null}
            </span>
          </button>

          {/* Compact Theme Toggle on Mobile */}
          <div
            className="md:hidden"
            onClickCapture={() => setOpenPopover(null)}
          >
            <ThemeToggle
              compact
              studioDefaultDark
              className="min-h-[44px] min-w-[44px] px-0 rounded-md border-transparent bg-transparent text-text-secondary hover:border-border hover:bg-surface-hover hover:text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>

          {/* Account Avatar Menu */}
          <button
            ref={accountButtonRef}
            type="button"
            onClick={() => togglePopover("account")}
            aria-label="Menu akun"
            aria-expanded={openPopover === "account"}
            aria-haspopup="dialog"
            className="group inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-md focus:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
          >
            <span
              className={cn(
                "inline-flex h-8 w-8 items-center justify-center rounded-full border bg-card text-xs font-medium text-foreground transition-colors",
                openPopover === "account"
                  ? "border-border-strong bg-surface-active"
                  : "border-border group-hover:border-border-strong group-hover:bg-surface-hover"
              )}
            >
              {userInitial}
            </span>
          </button>

          {/* Help Popover */}
          {openPopover === "help" ? (
            <div
              role="dialog"
              aria-label="Pintasan keyboard"
              className="absolute right-0 top-[calc(100%+0.5rem)] z-50 w-72 max-w-[calc(100vw-1.5rem)] max-h-[calc(100dvh-5rem)] overflow-y-auto rounded-xl border border-border bg-popover p-3 text-popover-foreground shadow-xl"
            >
              <div className="mb-2 flex items-center justify-between border-b border-border pb-2">
                <span className="font-mono text-[11px] font-medium uppercase tracking-widest text-text-secondary">
                  Pintasan Keyboard
                </span>
              </div>
              <ul className="space-y-1.5">
                {KEYBOARD_SHORTCUTS.map((item) => (
                  <li
                    key={item.label}
                    className="flex items-center justify-between gap-2 px-1 py-1 text-xs"
                  >
                    <span className="text-muted-foreground">{item.label}</span>
                    <span className="flex items-center gap-1">
                      {item.keys.map((k) => (
                        <kbd
                          key={k}
                          className="inline-flex min-w-[24px] items-center justify-center rounded border border-border bg-surface-subtle px-1.5 py-0.5 font-mono text-[10px] text-foreground"
                        >
                          {k}
                        </kbd>
                      ))}
                    </span>
                  </li>
                ))}
              </ul>
              <div className="mt-2 border-t border-border pt-2">
                <Link
                  href="/privacy"
                  onClick={() => setOpenPopover(null)}
                  className="flex min-h-[44px] items-center gap-2 rounded-lg px-2 text-xs text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Shield className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Kebijakan Privasi & OAuth</span>
                </Link>
              </div>
            </div>
          ) : null}

          {/* Sync & Integrations Popover */}
          {openPopover === "sync" ? (
            <div
              role="dialog"
              aria-label="Status integrasi dan sinkronisasi"
              className="absolute right-0 top-[calc(100%+0.5rem)] z-50 w-80 max-w-[calc(100vw-1.5rem)] max-h-[calc(100dvh-5rem)] overflow-y-auto rounded-xl border border-border bg-popover p-3 text-popover-foreground shadow-xl"
            >
              <div className="mb-2.5 flex items-center justify-between gap-2 border-b border-border pb-2">
                <span className="font-mono text-[11px] font-medium uppercase tracking-widest text-text-secondary">
                  Integrasi & Sync
                </span>
                {accountsLoaded ? (
                  <span
                    className={cn(
                      "rounded-full border px-2 py-0.5 font-mono text-[10px] tabular-nums",
                      needsRelinkCount > 0
                        ? "border-[var(--error-fg)]/30 bg-[var(--error-bg)] text-[var(--error-fg)]"
                        : connectedCount > 0
                          ? "border-[var(--badge-emerald-border)] bg-[var(--badge-emerald-bg)] text-[var(--badge-emerald-fg)]"
                          : "border-border bg-surface-subtle text-text-secondary"
                    )}
                  >
                    {needsRelinkCount > 0
                      ? `${needsRelinkCount} perlu taut ulang`
                      : connectedCount > 0
                        ? `${connectedCount} aktif`
                        : "Belum tertaut"}
                  </span>
                ) : null}
              </div>

              {!accountsLoaded ? (
                <p className="py-3 text-xs text-muted-foreground">
                  Memuat status integrasi...
                </p>
              ) : accounts.length === 0 ? (
                <p className="py-3 text-xs text-muted-foreground">
                  Belum ada akun GitHub atau Google yang terhubung.
                </p>
              ) : (
                <ul className="space-y-1.5">
                  {accounts.map((acc) => (
                    <li
                      key={acc.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-border bg-surface-subtle px-2.5 py-2"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-medium text-foreground">
                          {acc.accountLabel}
                        </p>
                        <p className="font-mono text-[10px] uppercase tracking-wider text-text-secondary">
                          {acc.provider === "github" ? "GitHub" : "Google"}
                        </p>
                      </div>
                      <span
                        className={cn(
                          "shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-medium",
                          acc.status === "connected"
                            ? "border-[var(--badge-emerald-border)] bg-[var(--badge-emerald-bg)] text-[var(--badge-emerald-fg)]"
                            : acc.status === "needs_relink"
                              ? "border-[var(--error-fg)]/30 bg-[var(--error-bg)] text-[var(--error-fg)]"
                              : "border-border bg-card text-text-secondary"
                        )}
                      >
                        {acc.status === "connected"
                          ? "Terhubung"
                          : acc.status === "needs_relink"
                            ? "Taut ulang"
                            : "Terputus"}
                      </span>
                    </li>
                  ))}
                </ul>
              )}

              <div className="mt-3 flex items-center gap-2 border-t border-border pt-2.5">
                <button
                  type="button"
                  onClick={() => void handleSyncNow()}
                  disabled={syncing}
                  className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-lg bg-primary px-3 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                >
                  <RefreshCw
                    className={cn("h-3.5 w-3.5", syncing && "animate-spin")}
                    aria-hidden="true"
                  />
                  <span>{syncing ? "Menyinkronkan..." : "Sync sekarang"}</span>
                </button>
                <Link
                  href="/settings/internship?tab=integrations"
                  onClick={() => setOpenPopover(null)}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-border bg-card px-3 text-xs font-medium text-foreground transition-colors hover:bg-surface-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  Kelola
                </Link>
              </div>
            </div>
          ) : null}

          {/* Account Menu Popover */}
          {openPopover === "account" ? (
            <div
              role="dialog"
              aria-label="Menu akun"
              className="absolute right-0 top-[calc(100%+0.5rem)] z-50 w-72 max-w-[calc(100vw-1.5rem)] max-h-[calc(100dvh-5rem)] overflow-y-auto rounded-xl border border-border bg-popover p-2 text-popover-foreground shadow-xl"
            >
              <div className="border-b border-border px-2.5 py-2">
                <p className="truncate text-sm font-medium text-foreground">
                  {userInfo?.name ?? "Mahasiswa"}
                </p>
                <p className="truncate text-xs text-muted-foreground">
                  {userInfo?.email ?? "Akun Prolog"}
                </p>
              </div>

              <div className="py-1">
                <Link
                  href="/settings/internship"
                  onClick={() => setOpenPopover(null)}
                  className="flex min-h-[44px] items-center rounded-lg px-2.5 text-sm text-foreground transition-colors hover:bg-surface-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  Profil Magang
                </Link>
                <Link
                  href="/settings/internship?tab=integrations"
                  onClick={() => setOpenPopover(null)}
                  className="flex min-h-[44px] items-center rounded-lg px-2.5 text-sm text-foreground transition-colors hover:bg-surface-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  Integrasi & Repo
                </Link>
                <Link
                  href="/onboarding"
                  onClick={() => setOpenPopover(null)}
                  className="flex min-h-[44px] items-center rounded-lg px-2.5 text-sm text-foreground transition-colors hover:bg-surface-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  Onboarding
                </Link>
                <Link
                  href="/privacy"
                  onClick={() => setOpenPopover(null)}
                  className="flex min-h-[44px] items-center rounded-lg px-2.5 text-sm text-foreground transition-colors hover:bg-surface-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  Kebijakan Privasi
                </Link>
              </div>

              <div className="border-t border-border px-1.5 py-2">
                <div className="mb-1.5 px-1 font-mono text-[10px] font-medium uppercase tracking-widest text-text-secondary">
                  Tema
                </div>
                <div
                  role="group"
                  aria-label="Pilih tema"
                  className="grid grid-cols-2 gap-1 rounded-lg border border-border bg-surface-subtle p-1"
                >
                  <button
                    type="button"
                    aria-pressed={currentTheme === "light"}
                    onClick={() => applyStudioTheme("light")}
                    className={cn(
                      "inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-md px-2 text-xs font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer",
                      currentTheme === "light"
                        ? "bg-card text-foreground shadow-xs border border-border"
                        : "text-text-secondary hover:text-foreground"
                    )}
                  >
                    <Sun className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Mode terang</span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={currentTheme === "dark"}
                    onClick={() => applyStudioTheme("dark")}
                    className={cn(
                      "inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-md px-2 text-xs font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer",
                      currentTheme === "dark"
                        ? "bg-card text-foreground shadow-xs border border-border"
                        : "text-text-secondary hover:text-foreground"
                    )}
                  >
                    <Moon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Mode gelap</span>
                  </button>
                </div>
              </div>

              <div className="border-t border-border pt-1">
                <button
                  type="button"
                  onClick={() => void handleLogout()}
                  className="flex min-h-[44px] w-full items-center gap-2.5 rounded-lg px-2.5 text-sm text-foreground transition-colors hover:bg-surface-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                >
                  <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Keluar</span>
                </button>
              </div>
            </div>
          ) : null}
        </div>
      </header>

      <div className="flex flex-1 min-w-0">
        {/* Collapsible Desktop Sidebar (>= 768px) */}
        <aside
          aria-label="Navigasi utama"
          className={cn(
            "hidden md:flex md:sticky md:top-14 md:self-start md:h-[calc(100dvh-3.5rem)] md:overflow-y-auto shrink-0 flex-col border-r border-[var(--sidebar-border)] bg-[var(--sidebar)] transition-[width] duration-150 py-4",
            sidebarCollapsed ? "md:w-14 px-1.5 items-center" : "md:w-64 px-3"
          )}
        >
          <nav className="flex w-full flex-col gap-5">
            {/* Workspace Group */}
            <div className="flex flex-col gap-1">
              {!sidebarCollapsed ? (
                <div className="px-2.5 pb-1 font-mono text-[10px] font-medium uppercase tracking-widest text-text-secondary">
                  Workspace
                </div>
              ) : null}
              {WORKSPACE_NAV_ITEMS.map(
                ({ href, matchPrefix, label, icon: Icon }) => {
                  const active = isNavActive(pathname, href, matchPrefix);
                  return (
                    <Link
                      key={href}
                      href={href}
                      aria-current={active ? "page" : undefined}
                      aria-label={sidebarCollapsed ? label : undefined}
                      title={sidebarCollapsed ? label : undefined}
                      className={cn(
                        "flex min-h-[44px] items-center rounded-md text-sm transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        sidebarCollapsed
                          ? "w-11 justify-center px-0"
                          : "w-full gap-3 px-2.5",
                        active
                          ? "bg-[var(--sidebar-accent)] text-[var(--sidebar-accent-foreground)] font-medium"
                          : "text-[var(--sidebar-foreground)] hover:bg-surface-hover hover:text-foreground"
                      )}
                    >
                      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                      {!sidebarCollapsed ? (
                        <span className="truncate">{label}</span>
                      ) : null}
                    </Link>
                  );
                }
              )}
            </div>

            {/* Konfigurasi Group */}
            <div className="flex flex-col gap-1">
              {!sidebarCollapsed ? (
                <div className="px-2.5 pb-1 font-mono text-[10px] font-medium uppercase tracking-widest text-text-secondary">
                  Konfigurasi
                </div>
              ) : null}

              <div className="flex items-center gap-1">
                <Link
                  href="/settings/internship"
                  aria-current={settingsActive ? "page" : undefined}
                  aria-label={sidebarCollapsed ? "Pengaturan" : undefined}
                  title={sidebarCollapsed ? "Pengaturan" : undefined}
                  className={cn(
                    "flex min-h-[44px] items-center rounded-md text-sm transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    sidebarCollapsed
                      ? "w-11 justify-center px-0"
                      : "flex-1 min-w-0 gap-3 px-2.5",
                    settingsActive
                      ? "bg-[var(--sidebar-accent)] text-[var(--sidebar-accent-foreground)] font-medium"
                      : "text-[var(--sidebar-foreground)] hover:bg-surface-hover hover:text-foreground"
                  )}
                >
                  <Settings className="h-4 w-4 shrink-0" aria-hidden="true" />
                  {!sidebarCollapsed ? (
                    <span className="truncate">Pengaturan</span>
                  ) : null}
                </Link>

                {!sidebarCollapsed ? (
                  <button
                    type="button"
                    onClick={() => setSettingsExpanded((prev) => !prev)}
                    aria-label={
                      settingsExpanded
                        ? "Tutup sub-menu pengaturan"
                        : "Buka sub-menu pengaturan"
                    }
                    aria-expanded={settingsExpanded}
                    className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-md text-[var(--sidebar-foreground)] transition-colors hover:bg-surface-hover hover:text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                  >
                    <ChevronDown
                      className={cn(
                        "h-4 w-4 transition-transform duration-150",
                        settingsExpanded ? "rotate-0" : "-rotate-90"
                      )}
                      aria-hidden="true"
                    />
                  </button>
                ) : null}
              </div>

              {!sidebarCollapsed && settingsExpanded ? (
                <div className="ml-4 flex flex-col gap-0.5 border-l border-[var(--sidebar-border)] pl-2.5">
                  {SETTINGS_SUB_ITEMS.map((sub) => (
                    <Link
                      key={sub.href}
                      href={sub.href}
                      className="flex min-h-[44px] items-center rounded-md px-2.5 text-xs text-[var(--sidebar-foreground)] transition-colors hover:bg-surface-hover hover:text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <span className="truncate">{sub.label}</span>
                    </Link>
                  ))}
                </div>
              ) : null}
            </div>
          </nav>

          {/* Sidebar Footer */}
          <div className="mt-auto flex w-full flex-col gap-1.5 border-t border-[var(--sidebar-border)] pt-3">
            {accountsLoaded ? (
              <Link
                href="/settings/internship?tab=integrations"
                aria-label={
                  needsRelinkCount > 0
                    ? `${needsRelinkCount} integrasi perlu taut ulang`
                    : connectedCount > 0
                      ? `${connectedCount} integrasi aktif`
                      : "Hubungkan integrasi GitHub atau Google"
                }
                title={
                  sidebarCollapsed
                    ? needsRelinkCount > 0
                      ? `Perlu taut ulang (${needsRelinkCount})`
                      : connectedCount > 0
                        ? `${connectedCount} integrasi aktif`
                        : "Hubungkan integrasi"
                    : undefined
                }
                className={cn(
                  "flex min-h-[44px] items-center rounded-md border text-xs font-medium transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  sidebarCollapsed
                    ? "w-11 justify-center px-0 self-center"
                    : "w-full justify-start gap-2.5 px-2.5",
                  needsRelinkCount > 0
                    ? "border-[var(--error-fg)]/30 bg-[var(--error-bg)] text-[var(--error-fg)] hover:opacity-90"
                    : "border-border bg-card text-[var(--sidebar-foreground)] hover:bg-surface-hover hover:text-foreground"
                )}
              >
                {needsRelinkCount > 0 ? (
                  <AlertCircle
                    className="h-4 w-4 shrink-0"
                    aria-hidden="true"
                  />
                ) : (
                  <Link2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                )}
                {!sidebarCollapsed ? (
                  <span className="truncate tabular-nums">
                    {needsRelinkCount > 0
                      ? `Perlu taut ulang (${needsRelinkCount})`
                      : connectedCount > 0
                        ? `${connectedCount} integrasi aktif`
                        : "Hubungkan integrasi"}
                  </span>
                ) : null}
              </Link>
            ) : null}

            <button
              type="button"
              onClick={() => writeSidebarCollapsed(!sidebarCollapsed)}
              aria-label={
                sidebarCollapsed ? "Perluas sidebar" : "Ciutkan sidebar"
              }
              title={sidebarCollapsed ? "Perluas sidebar" : "Ciutkan sidebar"}
              className={cn(
                "flex min-h-[44px] items-center rounded-md text-xs font-medium text-[var(--sidebar-foreground)] transition-colors hover:bg-surface-hover hover:text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer",
                sidebarCollapsed
                  ? "w-11 justify-center px-0 self-center"
                  : "w-full justify-start gap-2.5 px-2.5"
              )}
            >
              {sidebarCollapsed ? (
                <PanelLeftOpen
                  className="h-4 w-4 shrink-0"
                  aria-hidden="true"
                />
              ) : (
                <>
                  <PanelLeftClose
                    className="h-4 w-4 shrink-0"
                    aria-hidden="true"
                  />
                  <span className="truncate">Ciutkan sidebar</span>
                </>
              )}
            </button>
          </div>
        </aside>

        {/* Main Content */}
        <main className="flex-1 min-w-0 w-full px-3 sm:px-6 md:px-8 py-5 sm:py-8 pb-24 md:pb-10">
          <div className="mx-auto w-full max-w-6xl">{children}</div>
        </main>
      </div>

      {/* Mobile Bottom Navigation (< 768px) */}
      <nav
        aria-label="Navigasi bawah"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 border-t border-border bg-[var(--topbar-bg)] backdrop-blur-sm pb-[env(safe-area-inset-bottom)]"
      >
        <ul className="grid grid-cols-4 gap-1 px-2 py-1">
          {MOBILE_NAV_ITEMS.map(({ href, matchPrefix, label, icon: Icon }) => {
            const active = isNavActive(pathname, href, matchPrefix);
            return (
              <li key={href}>
                <Link
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex flex-col items-center justify-center min-h-[48px] rounded-md px-1.5 py-1 text-[11px] font-medium transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    active
                      ? "bg-[var(--sidebar-accent)] text-[var(--sidebar-accent-foreground)]"
                      : "text-[var(--sidebar-foreground)] hover:text-foreground"
                  )}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="mt-1 truncate max-w-full">{label}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      <StudioCommandPalette
        open={commandPaletteOpen}
        onClose={() => setCommandPaletteOpen(false)}
        onTriggerSync={handleSyncNow}
        onToggleTheme={handleToggleTheme}
      />
    </div>
  );
}
