import { AppShell } from "@/components/app-shell";

export default function ExportReportsPage() {
  return (
    <AppShell>
      <header className="border-b border-border pb-5">
        <h1 className="text-2xl sm:text-3xl font-semibold text-on-surface">
          Export & Riwayat Laporan
        </h1>
        <p className="text-sm text-on-surface-variant mt-1">
          Pilih rentang tanggal draf yang diterima, export ke Google Docs dan
          Google Sheets dengan izin inkremental, lalu salin tautannya untuk
          pembimbing.
        </p>
      </header>

      <section className="mt-6 rounded-[var(--radius-card)] border border-border bg-surface-low p-6">
        <h2 className="text-base font-semibold text-on-surface">
          Riwayat Laporan
        </h2>
        <p className="text-sm text-on-surface-variant mt-2">
          Belum ada laporan yang diekspor. Endpoint{" "}
          <code className="rounded bg-surface-container px-1.5 py-0.5 text-xs">
            POST /api/reports/export
          </code>{" "}
          sudah disiapkan pada kontrak S0 dan akan terhubung ke Google Docs dan
          Sheets API pada Sprint 4.
        </p>
      </section>
    </AppShell>
  );
}
