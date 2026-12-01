import Link from "next/link";
import { AppShell } from "@/components/app-shell";

export default function WeeklySummaryPage() {
  return (
    <AppShell>
      <header className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between border-b border-border pb-5">
        <div>
          <h1 className="type-expressive-title text-2xl sm:text-3xl font-semibold text-on-surface">
            Ringkasan Minggu Ini
          </h1>
          <p className="text-sm text-on-surface-variant mt-1">
            Timeline aktivitas 7 hari dan sinyal kepadatan kerja berbasis aturan
            (tanpa streak atau skor produktivitas).
          </p>
        </div>
        <Link
          href="/export"
          className="inline-flex items-center justify-center rounded-full bg-primary px-5 min-h-[44px] text-sm font-medium text-primary-foreground"
        >
          Siapkan draft laporan
        </Link>
      </header>

      <section className="mt-6 grid gap-4">
        <div className="rounded-[var(--radius-card)] border border-border bg-surface-low p-6">
          <h2 className="text-base font-semibold text-on-surface">
            Timeline 7 Hari
          </h2>
          <p className="text-sm text-on-surface-variant mt-1">
            Belum ada draf diterima pada minggu ini. Grafik aktivitas dan tabel
            aksesibel akan tampil setelah data sinkronisasi tersedia di Sprint
            3.
          </p>
        </div>

        <div className="rounded-[var(--radius-card)] bg-tertiary-container p-5 text-on-tertiary-container">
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
