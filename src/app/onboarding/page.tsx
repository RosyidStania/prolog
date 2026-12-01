import Link from "next/link";
import { AppShell } from "@/components/app-shell";

export default function OnboardingPage() {
  return (
    <AppShell>
      <header className="border-b border-border pb-5">
        <h1 className="text-2xl sm:text-3xl font-semibold text-on-surface">
          Onboarding & Tautan Akun
        </h1>
        <p className="text-sm text-on-surface-variant mt-1">
          Lengkapi profil magang dan tautkan GitHub serta Google (Calendar dan
          metadata Drive, tanpa Gmail).
        </p>
      </header>

      <section className="mt-6 grid gap-4">
        <div className="rounded-[var(--radius-card)] border border-border bg-surface-low p-5">
          <h2 className="text-base font-semibold text-on-surface">
            1. Profil Magang
          </h2>
          <p className="text-sm text-on-surface-variant mt-1">
            Form profil magang dan target jam mingguan akan dihubungkan ke tabel{" "}
            <code className="rounded bg-surface-container px-1.5 py-0.5 text-xs">
              internships
            </code>{" "}
            pada Sprint 1.
          </p>
        </div>

        <div className="rounded-[var(--radius-card)] border border-border bg-surface-low p-5">
          <h2 className="text-base font-semibold text-on-surface">
            2. Tautan GitHub & Google
          </h2>
          <p className="text-sm text-on-surface-variant mt-1">
            Status koneksi provider (Connected, Perlu taut ulang, Belum ditaut)
            dan enkripsi token akan diaktifkan bersama OAuth callback di{" "}
            <code className="rounded bg-surface-container px-1.5 py-0.5 text-xs">
              /api/oauth/*
            </code>
            .
          </p>
        </div>

        <div>
          <Link
            href="/"
            className="inline-flex items-center justify-center rounded-full bg-secondary-container px-5 min-h-[44px] text-sm font-medium text-on-secondary-container"
          >
            Kembali ke Draf Hari Ini
          </Link>
        </div>
      </section>
    </AppShell>
  );
}
