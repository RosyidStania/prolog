import Link from "next/link";
import { AppShell } from "@/components/app-shell";

export default function DraftTodayPage() {
  return (
    <AppShell>
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between border-b border-border pb-6">
        <div>
          <p className="text-[11px] uppercase tracking-[0.16em] text-on-surface-variant">
            Logbook Harian
          </p>
          <h1 className="type-expressive-title text-3xl sm:text-4xl text-on-surface mt-1">
            Draf <span className="italic">Hari Ini</span>
          </h1>
          <p className="text-sm text-on-surface-variant mt-2">
            Tinjau aktivitas dari Coding, Rapat, Dokumen, dan Manual dalam
            hitungan menit.
          </p>
        </div>
        <Link
          href="/onboarding"
          className="inline-flex items-center justify-center rounded-none bg-primary px-6 min-h-[44px] text-xs uppercase tracking-[0.12em] font-medium text-primary-foreground hover:opacity-85 transition-opacity"
        >
          Tautkan Akun
        </Link>
      </header>

      <section
        aria-label="Daftar draf aktivitas hari ini"
        className="mt-10 rounded-[var(--radius-card)] border border-border bg-surface-low p-10 text-center"
      >
        <p className="font-serif text-xl text-on-surface">
          Tidak ada aktivitas tercatat. Tidak apa-apa.
        </p>
        <p className="text-sm text-on-surface-variant mt-2.5 max-w-md mx-auto leading-relaxed">
          Setelah GitHub, Google Calendar, atau Google Drive ditautkan pada
          Sprint 1 dan 2, draf aktivitas harian akan muncul di sini untuk
          diterima, diedit dampaknya, atau dibuang.
        </p>
        <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
          <Link
            href="/dev/tokens"
            className="inline-flex items-center justify-center rounded-none border border-border bg-surface px-5 min-h-[44px] text-xs uppercase tracking-[0.1em] font-medium text-on-surface hover:bg-surface-container transition-colors"
          >
            Lihat Token Desain
          </Link>
        </div>
      </section>
    </AppShell>
  );
}
