"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  AlertCircle,
  CalendarRange,
  ClipboardCheck,
  FileSpreadsheet,
  Link2,
  LogOut,
  Settings,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { PrologLogo } from "@/components/prolog-logo";
import { ThemeToggle } from "@/components/theme-toggle";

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

const NAV_ITEMS = [
  {
    href: "/drafts/today",
    label: "Draf Hari Ini",
    shortLabel: "Draf",
    icon: ClipboardCheck,
  },
  {
    href: "/summary/weekly",
    label: "Ringkasan Mingguan",
    shortLabel: "Mingguan",
    icon: CalendarRange,
  },
  {
    href: "/reports",
    label: "Logbook & Export",
    shortLabel: "Laporan",
    icon: FileSpreadsheet,
  },
  {
    href: "/settings/internship",
    label: "Pengaturan",
    shortLabel: "Setelan",
    icon: Settings,
  },
] as const;

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [userInfo, setUserInfo] = useState<ShellUserInfo | null>(null);
  const [accounts, setAccounts] = useState<ShellLinkedAccount[]>([]);
  const [accountsLoaded, setAccountsLoaded] = useState(false);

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

  const connectedCount = accounts.filter((a) => a.status === "connected").length;
  const needsRelinkCount = accounts.filter(
    (a) => a.status === "needs_relink"
  ).length;
  const userInitial = (userInfo?.name?.trim()[0] ?? "M").toUpperCase();

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-background text-foreground">
      {/* Slim Sidebar Navigation Rail (>= 768px) */}
      <aside
        aria-label="Navigasi utama"
        className="hidden md:flex md:sticky md:top-0 md:self-start md:h-dvh md:overflow-y-auto md:w-20 lg:w-64 shrink-0 flex-col border-r border-border bg-card px-3 lg:px-4 py-6 gap-6"
      >
        <div className="px-2">
          <Link
            href="/drafts/today"
            className="inline-flex items-center gap-2.5 text-foreground"
          >
            <PrologLogo className="h-7 w-auto" />
            <div className="hidden lg:block">
              <span className="block text-base font-semibold tracking-tight leading-none">
                Prolog
              </span>
              <span className="block text-[11px] text-muted-foreground mt-1">
                Internship Log · SDG 3
              </span>
            </div>
          </Link>
        </div>

        <nav className="flex flex-col gap-1">
          {NAV_ITEMS.map(({ href, label, shortLabel, icon: Icon }) => {
            const active = pathname === href || pathname.startsWith(`${href}/`);
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative flex flex-col lg:flex-row items-center lg:gap-3 rounded-[var(--radius-button)] px-3 py-2.5 min-h-[44px] text-xs lg:text-sm font-medium transition-colors duration-150",
                  active
                    ? "bg-[var(--primary-soft)] text-[var(--primary-soft-fg)] font-semibold"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground"
                )}
              >
                {active ? (
                  <span
                    aria-hidden="true"
                    className="hidden lg:block absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full bg-primary"
                  />
                ) : null}
                <Icon
                  className={cn(
                    "h-4 w-4 shrink-0",
                    active ? "text-primary" : "text-current"
                  )}
                  aria-hidden="true"
                />
                <span className="lg:hidden mt-1 text-[11px]">{shortLabel}</span>
                <span className="hidden lg:inline">{label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="mt-auto flex flex-col gap-2 border-t border-border pt-4">
          {accountsLoaded && (
            <Link
              href="/settings/internship?tab=integrations"
              aria-label={
                needsRelinkCount > 0
                  ? `${needsRelinkCount} integrasi perlu taut ulang`
                  : connectedCount > 0
                    ? `${connectedCount} integrasi aktif`
                    : "Hubungkan integrasi GitHub atau Google Calendar"
              }
              className={cn(
                "flex items-center justify-center lg:justify-start gap-2 rounded-[var(--radius-button)] px-2.5 py-2 min-h-[38px] text-xs font-medium transition-colors duration-150",
                needsRelinkCount > 0
                  ? "border border-[var(--error-fg)]/30 bg-[var(--error-bg)] text-[var(--error-fg)] hover:opacity-90"
                  : "border border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground"
              )}
            >
              {needsRelinkCount > 0 ? (
                <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              ) : (
                <Link2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              )}
              <span className="hidden lg:inline truncate tabular-nums">
                {needsRelinkCount > 0
                  ? `Perlu taut ulang (${needsRelinkCount})`
                  : connectedCount > 0
                    ? `${connectedCount} integrasi aktif`
                    : "Hubungkan integrasi"}
              </span>
            </Link>
          )}

          {userInfo && (
            <div
              className="flex items-center justify-center lg:justify-start gap-2.5 px-2 py-1.5"
              title={`${userInfo.name} (${userInfo.email})`}
            >
              <span
                aria-hidden="true"
                className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-border bg-[var(--primary-soft)] text-xs font-semibold text-[var(--primary-soft-fg)]"
              >
                {userInitial}
              </span>
              <div className="hidden lg:block min-w-0">
                <p className="truncate text-xs font-medium text-foreground">
                  {userInfo.name}
                </p>
                <p className="truncate text-[11px] text-muted-foreground">
                  {userInfo.email}
                </p>
              </div>
            </div>
          )}

          <div className="flex flex-col lg:flex-row items-stretch lg:items-center gap-1.5 pt-1">
            <ThemeToggle className="w-full lg:flex-1 justify-center lg:justify-start" />
            <button
              type="button"
              onClick={handleLogout}
              aria-label="Keluar dari akun"
              title="Keluar dari akun"
              className="inline-flex items-center justify-center gap-2 rounded-[var(--radius-button)] border border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground min-h-[40px] px-3 text-xs font-medium transition-colors duration-150 cursor-pointer"
            >
              <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="lg:sr-only">Keluar</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Top Bar (< 768px) */}
      <header className="md:hidden flex items-center justify-between border-b border-border bg-card px-4 py-3">
        <Link
          href="/drafts/today"
          className="inline-flex items-center gap-2 text-foreground min-h-[44px]"
        >
          <PrologLogo className="h-6 w-auto" />
          <span className="text-base font-semibold tracking-tight">Prolog</span>
        </Link>
        <div className="flex items-center gap-2">
          {accountsLoaded && needsRelinkCount > 0 ? (
            <Link
              href="/settings/internship?tab=integrations"
              aria-label="Perbaiki tautan integrasi"
              className="inline-flex items-center justify-center rounded-[var(--radius-button)] border border-[var(--error-fg)]/30 bg-[var(--error-bg)] text-[var(--error-fg)] min-h-[40px] min-w-[40px]"
            >
              <AlertCircle className="h-4 w-4" aria-hidden="true" />
            </Link>
          ) : userInfo ? (
            <span
              title={`${userInfo.name} (${userInfo.email})`}
              aria-label={`Masuk sebagai ${userInfo.email}`}
              className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-border bg-muted text-xs font-semibold text-foreground"
            >
              {userInitial}
            </span>
          ) : null}
          <ThemeToggle compact />
          <button
            type="button"
            onClick={handleLogout}
            aria-label="Keluar dari akun"
            className="inline-flex items-center justify-center rounded-[var(--radius-button)] border border-border bg-background text-foreground hover:bg-muted min-h-[44px] min-w-[44px] cursor-pointer"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </header>

      {/* Main Content — min-w-0 prevents wide tables/charts from overflowing flex-row; bottom padding prevents sticky bottom nav from obscuring focus */}
      <main className="flex-1 min-w-0 w-full max-w-[1280px] mx-auto px-4 sm:px-8 lg:px-10 py-6 sm:py-8 pb-24 md:pb-12">
        {children}
      </main>

      {/* Bottom Navigation (< 768px) */}
      <nav
        aria-label="Navigasi bawah"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 border-t border-border bg-card pb-[env(safe-area-inset-bottom)]"
      >
        <ul className="grid grid-cols-4 gap-1 px-2 py-1.5">
          {NAV_ITEMS.map(({ href, shortLabel, icon: Icon }) => {
            const active = pathname === href || pathname.startsWith(`${href}/`);
            return (
              <li key={href}>
                <Link
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "relative flex flex-col items-center justify-center min-h-[48px] rounded-[var(--radius-button)] px-1.5 py-1 text-[11px] font-medium transition-colors duration-150",
                    active
                      ? "bg-[var(--primary-soft)] text-[var(--primary-soft-fg)] font-semibold"
                      : "text-muted-foreground"
                  )}
                >
                  {active ? (
                    <span
                      aria-hidden="true"
                      className="absolute top-0.5 h-[2.5px] w-7 rounded-full bg-primary"
                    />
                  ) : null}
                  <Icon
                    className={cn("h-4 w-4", active ? "text-primary" : "text-current")}
                    aria-hidden="true"
                  />
                  <span className="mt-1 truncate max-w-full">{shortLabel}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
