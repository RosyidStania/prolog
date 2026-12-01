"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  CalendarRange,
  ClipboardCheck,
  FileSpreadsheet,
  LogOut,
  Settings,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { ThemeToggle } from "@/components/theme-toggle";

const NAV_ITEMS = [
  { href: "/", label: "Draf Hari Ini", shortLabel: "Draf", icon: ClipboardCheck },
  {
    href: "/mingguan",
    label: "Ringkasan Mingguan",
    shortLabel: "Mingguan",
    icon: CalendarRange,
  },
  {
    href: "/export",
    label: "Export & Laporan",
    shortLabel: "Laporan",
    icon: FileSpreadsheet,
  },
  {
    href: "/pengaturan",
    label: "Pengaturan",
    shortLabel: "Setelan",
    icon: Settings,
  },
] as const;

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  return (
    <div className="min-h-screen flex flex-col sm:flex-row bg-surface text-on-surface">
      {/* Navigation Rail (>=600px) */}
      <aside
        aria-label="Navigasi utama"
        className="hidden sm:flex sm:w-20 lg:w-60 shrink-0 flex-col border-r border-border bg-surface-low px-3 py-5 gap-6"
      >
        <div className="px-2">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-base font-semibold tracking-tight text-on-surface"
          >
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-primary-foreground text-sm font-bold">
              P
            </span>
            <span className="hidden lg:inline">Prolog</span>
          </Link>
        </div>

        <nav className="flex flex-col gap-1.5">
          {NAV_ITEMS.map(({ href, label, shortLabel, icon: Icon }) => {
            const active =
              href === "/" ? pathname === "/" : pathname.startsWith(href);
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex flex-col lg:flex-row items-center lg:gap-3 rounded-full px-3 py-2.5 min-h-[44px] text-xs lg:text-sm font-medium transition-colors",
                  active
                    ? "bg-primary-container text-on-primary-container"
                    : "text-on-surface-variant hover:bg-surface-container"
                )}
              >
                <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
                <span className="lg:hidden mt-1 text-[11px]">{shortLabel}</span>
                <span className="hidden lg:inline">{label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="mt-auto flex flex-col gap-2 px-1">
          <ThemeToggle className="w-full" />
          <Link
            href="/onboarding"
            className="block rounded-[var(--radius-card)] bg-surface-container px-3 py-2.5 text-xs text-on-surface-variant hover:text-on-surface transition-colors"
          >
            <span className="hidden lg:inline">Onboarding & Tautan Akun</span>
            <span className="lg:hidden">Tautan</span>
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            aria-label="Keluar dari akun"
            className="inline-flex items-center justify-center gap-2 rounded-full border border-border bg-surface text-on-surface-variant hover:bg-surface-container hover:text-on-surface min-h-[44px] px-3 text-xs font-medium transition-colors cursor-pointer"
          >
            <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="hidden lg:inline">Keluar</span>
          </button>
        </div>
      </aside>

      {/* Mobile Top Bar (<600px) */}
      <header className="sm:hidden flex items-center justify-between border-b border-border bg-surface-low px-4 py-2.5">
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-base font-semibold tracking-tight text-on-surface min-h-[44px]"
        >
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-primary-foreground text-sm font-bold">
            P
          </span>
          <span>Prolog</span>
        </Link>
        <div className="flex items-center gap-2">
          <ThemeToggle compact />
          <button
            type="button"
            onClick={handleLogout}
            aria-label="Keluar dari akun"
            className="inline-flex items-center justify-center rounded-full border border-border bg-surface-container text-on-surface min-h-[44px] min-w-[44px] cursor-pointer"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </header>

      {/* Main Content — bottom padding prevents sticky bottom nav from obscuring focus */}
      <main className="flex-1 w-full max-w-4xl mx-auto px-4 sm:px-8 py-6 pb-24 sm:pb-10">
        {children}
      </main>

      {/* Bottom Navigation (<600px) */}
      <nav
        aria-label="Navigasi bawah"
        className="sm:hidden fixed bottom-0 inset-x-0 z-40 border-t border-border bg-surface-low/95 backdrop-blur-sm"
      >
        <ul className="grid grid-cols-4 gap-1 px-2 py-1.5">
          {NAV_ITEMS.map(({ href, shortLabel, icon: Icon }) => {
            const active =
              href === "/" ? pathname === "/" : pathname.startsWith(href);
            return (
              <li key={href}>
                <Link
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex flex-col items-center justify-center min-h-[48px] rounded-full px-2 py-1 text-[11px] font-medium transition-colors",
                    active
                      ? "bg-primary-container text-on-primary-container"
                      : "text-on-surface-variant"
                  )}
                >
                  <Icon className="h-5 w-5" aria-hidden="true" />
                  <span className="mt-0.5">{shortLabel}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
