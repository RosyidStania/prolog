import Link from "next/link";
import { AppShell } from "@/components/app-shell";

export default function ReportsPage() {
  return (
    <AppShell>
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between border-b border-border pb-6">
        <div>
          <p className="text-xs font-medium text-muted-foreground">
            Logbook &amp; Ekspor Prodi
          </p>
          <h1 className="type-expressive-title text-2xl sm:text-3xl text-foreground mt-1">
            Logbook DataTable &amp; Export Excel
          </h1>
          <p className="text-sm text-muted-foreground mt-1.5">
            Telusuri seluruh draf yang diterima, sesuaikan kolom format prodi,
            lalu unduh file Excel (.xlsx) dalam 1 klik untuk dosen atau mentor.
          </p>
        </div>
        <Link
          href="/drafts/today"
          className="inline-flex items-center justify-center rounded-[var(--radius-button)] border border-border bg-card px-4 min-h-[44px] text-sm font-medium text-foreground hover:bg-muted transition-colors duration-150"
        >
          Ke Draf Hari Ini
        </Link>
      </header>

      <section className="mt-8 grid gap-4">
        <div className="rounded-[var(--radius-card)] border border-border bg-card p-6">
          <h2 className="text-base font-semibold text-foreground">
            Logbook Diterima
          </h2>
          <p className="text-sm text-muted-foreground mt-1.5">
            Belum ada draf yang diterima pada rentang tanggal ini. Terima draf
            di layar Draf Hari Ini agar muncul di DataTable dan siap diekspor ke
            Excel (.xlsx).
          </p>
        </div>

        <div className="rounded-[var(--radius-card)] border border-border bg-card p-6">
          <h2 className="text-base font-semibold text-foreground">
            Riwayat Export (.xlsx)
          </h2>
          <p className="text-sm text-muted-foreground mt-1.5">
            Belum ada laporan yang diekspor. Endpoint{" "}
            <code className="rounded bg-muted px-1.5 py-0.5 text-xs">
              POST /api/reports/export
            </code>{" "}
            akan menghasilkan file Excel (.xlsx) via ExcelJS sesuai konfigurasi{" "}
            <span className="font-medium text-foreground">
              Sesuaikan Format Prodi
            </span>
            .
          </p>
        </div>
      </section>
    </AppShell>
  );
}
