import Link from "next/link";
import { AppShell } from "@/components/app-shell";

export default function WeeklySummaryPage() {
  return (
    <AppShell>
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between border-b border-border pb-6">
        <div>
          <p className="text-xs font-medium text-muted-foreground">
            Kesejahteraan Digital · UN SDG 3
          </p>
          <h1 className="type-expressive-title text-2xl sm:text-3xl text-foreground mt-1">
            Ringkasan Minggu Ini
          </h1>
          <p className="text-sm text-muted-foreground mt-1.5">
            Timeline aktivitas 7 hari dan sinyal kepadatan kerja berbasis aturan
            (tanpa streak atau skor produktivitas).
          </p>
        </div>
        <Link
          href="/reports"
          className="inline-flex items-center justify-center rounded-[var(--radius-button)] bg-primary px-4 min-h-[44px] text-sm font-medium text-primary-foreground hover:opacity-90 transition-opacity duration-150"
        >
          Buka Logbook &amp; Export
        </Link>
      </header>

      <section className="mt-8 grid gap-4">
        <div className="rounded-[var(--radius-card)] border border-border bg-card p-6">
          <h2 className="text-base font-semibold text-foreground">
            Timeline 7 Hari
          </h2>
          <p className="text-sm text-muted-foreground mt-1.5">
            Belum ada aktivitas tercatat pada minggu ini. Grafik distribusi jam
            dan tabel aksesibel (sr-only) akan tampil setelah sinkronisasi
            berjalan.
          </p>
        </div>

        <div className="rounded-[var(--radius-card)] border border-signal-border/40 bg-signal-bg p-5 text-signal-fg">
          <h2 className="text-base font-semibold">Sinyal Kepadatan</h2>
          <p className="text-sm mt-1">
            Panel ini menampilkan skor kepadatan 0 sampai 3 dengan alasan netral
            satu kalimat per aturan yang terpicu, bukan diagnosis medis.
          </p>
        </div>
      </section>
    </AppShell>
  );
}
