import Link from "next/link";
import { AppShell } from "@/components/app-shell";

export default function SettingsPage() {
  return (
    <AppShell>
      <header className="border-b border-border pb-5">
        <h1 className="text-2xl sm:text-3xl font-semibold text-on-surface">
          Pengaturan Profil & Allowlist Repo
        </h1>
        <p className="text-sm text-on-surface-variant mt-1">
          Kelola profil magang, zona waktu sinyal kepadatan, dan daftar
          repository GitHub yang boleh dibaca metadatanya.
        </p>
      </header>

      <section className="mt-6 grid gap-4">
        <div className="rounded-[var(--radius-card)] border border-border bg-surface-low p-5">
          <h2 className="text-base font-semibold text-on-surface">
            Allowlist Repository GitHub
          </h2>
          <p className="text-sm text-on-surface-variant mt-1">
            Secara bawaan hanya repository publik terpilih yang disinkronkan.
            Repository privat memerlukan opt-in eksplisit dan tetap hanya
            membaca metadata tanpa diff atau isi kode.
          </p>
        </div>

        <div className="rounded-[var(--radius-card)] border border-border bg-surface-low p-5">
          <h2 className="text-base font-semibold text-on-surface">
            Retensi Data 90 Hari
          </h2>
          <p className="text-sm text-on-surface-variant mt-1">
            Metadata mentah pada aktivitas dihapus otomatis 90 hari setelah draf
            terkait diterima, sementara ringkasan draf dan riwayat laporan tetap
            tersimpan.
          </p>
        </div>

        <div>
          <Link
            href="/onboarding"
            className="inline-flex items-center justify-center rounded-full bg-secondary-container px-5 min-h-[44px] text-sm font-medium text-on-secondary-container"
          >
            Kelola tautan akun
          </Link>
        </div>
      </section>
    </AppShell>
  );
}
