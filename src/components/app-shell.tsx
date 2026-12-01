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
import { PrologLogo } from "@/components/prolog-logo";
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
      {/* Editorial Navigation Rail (>=600px) */}
      <aside
        aria-label="Navigasi utama"
        className="hidden sm:flex sm:w-20 lg:w-64 shrink-0 flex-col border-r border-border bg-surface px-4 py-7 gap-8"
      >
        <div className="px-2">
          <Link
            href="/"
            className="inline-flex items-center gap-3 text-on-surface"
          >
            <PrologLogo className="h-7 w-auto" />
            <span className="hidden lg:inline font-serif text-xl tracking-[0.14em] uppercase">
              Prolog
            </span>
          </Link>
        </div>

        <nav className="flex flex-col gap-1">
          {NAV_ITEMS.map(({ href, label, shortLabel, icon: Icon }) => {
            const active =
              href === "/" ? pathname === "/" : pathname.startsWith(href);
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex flex-col lg:flex-row items-center lg:gap-3 rounded-none px-3 py-2.5 min-h-[44px] text-xs lg:text-xs lg:uppercase lg:tracking-[0.08em] font-medium transition-colors",
                  active
                    ? "bg-primary text-primary-foreground"
                    : "text-on-surface-variant hover:bg-surface-low hover:text-on-surface"
                )}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="lg:hidden mt-1 text-[11px]">{shortLabel}</span>
                <span className="hidden lg:inline">{label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="mt-auto flex flex-col gap-2 border-t border-border pt-5">
          <ThemeToggle className="w-full" />
          <Link
            href="/onboarding"
            className="flex items-center justify-center lg:justify-start min-h-[44px] border border-border bg-surface-low px-3 text-xs tracking-wide uppercase text-on-surface-variant hover:text-on-surface transition-colors"
          >
            <span className="hidden lg:inline">Onboarding &amp; Akun</span>
            <span className="lg:hidden">Akun</span>
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            aria-label="Keluar dari akun"
            className="inline-flex items-center justify-center gap-2 rounded-none border border-border bg-surface text-on-surface-variant hover:bg-surface-low hover:text-on-surface min-h-[44px] px-3 text-xs tracking-wide uppercase font-medium transition-colors cursor-pointer"
          >
            <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="hidden lg:inline">Keluar</span>
          </button>
        </div>
      </aside>

      {/* Mobile Top Bar (<600px) */}
      <header className="sm:hidden flex items-center justify-between border-b border-border bg-surface px-4 py-3">
        <Link
          href="/"
          className="inline-flex items-center gap-2.5 text-on-surface min-h-[44px]"
        >
          <PrologLogo className="h-6 w-auto" />
          <span className="font-serif text-lg tracking-[0.14em] uppercase">
            Prolog
          </span>
        </Link>
        <div className="flex items-center gap-2">
          <ThemeToggle compact />
          <button
            type="button"
            onClick={handleLogout}
            aria-label="Keluar dari akun"
            className="inline-flex items-center justify-center rounded-none border border-border bg-surface text-on-surface hover:bg-surface-low min-h-[44px] min-w-[44px] cursor-pointer"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </header>

      {/* Main Content — bottom padding prevents sticky bottom nav from obscuring focus */}
      <main className="flex-1 w-full max-w-4xl mx-auto px-5 sm:px-10 py-8 sm:py-12 pb-24 sm:pb-14">
        {children}
      </main>

      {/* Bottom Navigation (<600px) */}
      <nav
        aria-label="Navigasi bawah"
        className="sm:hidden fixed bottom-0 inset-x-0 z-40 border-t border-border bg-surface/95 backdrop-blur-sm"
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
                    "flex flex-col items-center justify-center min-h-[48px] rounded-none px-2 py-1 text-[11px] font-medium transition-colors",
                    active
                      ? "bg-primary text-primary-foreground"
                      : "text-on-surface-variant"
                  )}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                  <span className="mt-1">{shortLabel}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
