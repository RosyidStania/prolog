import Link from "next/link";
import { AppShell } from "@/components/app-shell";

export default function DraftTodayPage() {
  return (
    <AppShell>
      <header className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between border-b border-border pb-5">
        <div>
          <h1 className="type-expressive-title text-2xl sm:text-3xl font-semibold text-on-surface">
            Draf Hari Ini
          </h1>
          <p className="text-sm text-on-surface-variant mt-1">
            Tinjau aktivitas dari Coding, Rapat, Dokumen, dan Manual dalam
            hitungan menit.
          </p>
        </div>
        <Link
          href="/onboarding"
          className="inline-flex items-center justify-center rounded-full bg-primary px-5 min-h-[44px] text-sm font-medium text-primary-foreground hover:opacity-90 transition-opacity"
        >
          Tautkan akun sumber
        </Link>
      </header>

      <section
        aria-label="Daftar draf aktivitas hari ini"
        className="mt-8 rounded-[var(--radius-card)] border border-border bg-surface-low p-8 text-center"
      >
        <p className="text-base font-medium text-on-surface">
          Tidak ada aktivitas tercatat. Tidak apa-apa.
        </p>
        <p className="text-sm text-on-surface-variant mt-2 max-w-md mx-auto">
          Setelah GitHub, Google Calendar, atau Google Drive ditautkan pada
          Sprint 1 dan 2, draf aktivitas harian akan muncul di sini untuk
          diterima, diedit dampaknya, atau dibuang.
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <Link
            href="/dev/tokens"
            className="inline-flex items-center justify-center rounded-full bg-secondary-container px-4 min-h-[44px] text-sm font-medium text-on-secondary-container hover:opacity-90 transition-opacity"
          >
            Lihat token M3 (/dev/tokens)
          </Link>
        </div>
      </section>
    </AppShell>
  );
}
