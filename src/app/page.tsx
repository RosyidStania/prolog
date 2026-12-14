import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  Check,
  FileSpreadsheet,
  GitBranch,
} from "lucide-react";
import { DemoLoginButton } from "@/components/demo-login-button";
import { PrologLogo } from "@/components/prolog-logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { getAuthenticatedUser } from "@/lib/auth/guard";

async function LandingAuthCta() {
  await connection();
  const user = await getAuthenticatedUser();

  if (user) {
    return (
      <Link
        href="/drafts/today"
        className="inline-flex min-h-[40px] items-center justify-center rounded-[var(--radius-button)] bg-primary px-4 text-xs sm:text-sm font-medium text-primary-foreground hover:opacity-90 transition-opacity"
      >
        Buka Dashboard
      </Link>
    );
  }

  return (
    <Link
      href="/register"
      className="inline-flex min-h-[40px] items-center justify-center rounded-[var(--radius-button)] bg-primary px-4 text-xs sm:text-sm font-medium text-primary-foreground hover:opacity-90 transition-opacity"
    >
      Daftar
    </Link>
  );
}

export default function HomePage() {
  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      {/* Top Bar */}
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex max-w-[1200px] items-center justify-between gap-4 px-4 sm:px-8 py-4">
          <Link
            href="/"
            className="inline-flex items-center gap-2.5 text-foreground min-h-[40px]"
          >
            <PrologLogo className="h-7 w-auto" />
            <span className="text-base font-semibold tracking-tight">
              Prolog
            </span>
          </Link>

          <nav
            aria-label="Navigasi landing page"
            className="flex items-center gap-2 sm:gap-3"
          >
            <ThemeToggle compact />
            <Suspense
              fallback={
                <Link
                  href="/login"
                  className="inline-flex min-h-[40px] items-center justify-center rounded-[var(--radius-button)] bg-primary px-4 text-xs sm:text-sm font-medium text-primary-foreground"
                >
                  Masuk
                </Link>
              }
            >
              <LandingAuthCta />
            </Suspense>
          </nav>
        </div>
      </header>

      <main className="flex-1">
        {/* Asymmetric Hero (Left: concise editorial copy + 1 primary CTA · Right: real product specimen) */}
        <section className="mx-auto max-w-[1200px] px-4 sm:px-8 py-12 sm:py-16 lg:py-24">
          <div className="grid gap-10 lg:grid-cols-[1.1fr_0.9fr] lg:items-center">
            <div className="space-y-5">
              <p className="text-xs font-medium text-muted-foreground">
                UN SDG 3 · Sub-Tema 3: Smart Lifestyle &amp; Digital Wellbeing
              </p>

              <h1 className="type-expressive-title text-3xl sm:text-4xl lg:text-[44px] leading-[1.12] text-foreground max-w-xl">
                Logbook magang otomatis tanpa mengorbankan waktu istirahat.
              </h1>

              <p className="text-sm sm:text-base text-muted-foreground leading-relaxed max-w-[54ch]">
                Rangkum jejak GitHub, Calendar, dan Drive menjadi draf harian,
                pantau kepadatan jam kerja secara tenang, dan ekspor Excel
                (.xlsx) sesuai format prodi.
              </p>

              <div className="flex flex-wrap items-center gap-4 pt-1">
                <DemoLoginButton
                  variant="primary"
                  label="Coba Akun Demo (Data 2 Minggu)"
                />
                <Link
                  href="/login"
                  className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-medium text-foreground underline underline-offset-4 hover:opacity-80 transition-opacity"
                >
                  <span>Masuk dengan akun</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>

              <p className="text-xs text-muted-foreground pt-1">
                Hanya metadata · Nol akses Gmail · Enkripsi AES-256-GCM
              </p>
            </div>

            {/* Product Specimen Preview */}
            <aside
              aria-label="Pratinjau draf harian dan sinyal kepadatan"
              className="rounded-[var(--radius-card)] border border-border bg-card p-5 space-y-3.5"
            >
              <div className="flex items-center justify-between border-b border-border pb-3">
                <p className="text-sm font-semibold text-foreground">
                  Draf Aktivitas &amp; Ritme Kerja
                </p>
                <span className="text-xs font-mono font-medium text-[var(--primary-soft-fg)] bg-[var(--primary-soft)] rounded-[var(--radius-pill)] px-2.5 py-0.5 tabular-nums">
                  2j 15m tercatat
                </span>
              </div>

              <div className="divide-y divide-border rounded-[var(--radius-button)] border border-border bg-background">
                <div className="p-3.5 space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <span className="inline-flex items-center gap-1 font-medium text-muted-foreground">
                      <GitBranch className="h-3 w-3" aria-hidden="true" />
                      GitHub · 3 commit
                    </span>
                    <span className="font-mono tabular-nums text-foreground font-medium">
                      09:10–10:35 · 1j 25m
                    </span>
                  </div>
                  <p className="text-sm font-semibold text-foreground">
                    Integrasi endpoint ringkasan mingguan
                  </p>
                </div>

                <div className="bg-[var(--signal-bg)]/45 p-3.5 space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center gap-1 font-medium text-muted-foreground">
                        <Calendar className="h-3 w-3" aria-hidden="true" />
                        Calendar
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-[var(--radius-pill)] border border-[var(--signal-border)] bg-[var(--signal-bg)] px-2 py-0.5 font-medium text-[var(--signal-fg)]">
                        <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                        Lewat 22:00
                      </span>
                    </div>
                    <span className="font-mono tabular-nums text-foreground font-medium">
                      21:30–22:20 · 50 mnt
                    </span>
                  </div>
                  <p className="text-sm font-semibold text-foreground">
                    Rapat evaluasi rilis fitur bersama tim
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 pt-1 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-2 font-medium text-foreground">
                  <FileSpreadsheet
                    className="h-4 w-4 shrink-0 text-primary"
                    aria-hidden="true"
                  />
                  Ekspor Excel (.xlsx) Format Prodi
                </span>
                <span className="inline-flex items-center gap-1">
                  <Check className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                  1 klik
                </span>
              </div>
            </aside>
          </div>
        </section>

        {/* Concise Asymmetric 3-Step Ledger (replaces multi-section card bloat) */}
        <section
          aria-labelledby="workflow-heading"
          className="border-t border-border bg-card py-10 sm:py-14"
        >
          <div className="mx-auto max-w-[1200px] px-4 sm:px-8 grid gap-6 lg:grid-cols-[0.38fr_0.62fr] lg:items-start">
            <div>
              <h2
                id="workflow-heading"
                className="text-xl sm:text-2xl font-semibold tracking-tight text-foreground"
              >
                Cara kerja dalam tiga langkah
              </h2>
              <p className="text-sm text-muted-foreground mt-1.5 max-w-xs">
                Tanpa streak, skor produktivitas, atau peran login dosen.
              </p>
            </div>

            <ol className="divide-y divide-border border-t border-b border-border lg:border-t-0 lg:border-b-0">
              <li className="grid gap-1.5 py-4 first:pt-0 last:pb-0 sm:grid-cols-[44px_1fr] sm:items-baseline">
                <span className="font-mono text-xs font-semibold text-primary tabular-nums">
                  01
                </span>
                <div>
                  <h3 className="text-sm font-semibold text-foreground">
                    Hubungkan sumber kerja seperlunya
                  </h3>
                  <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
                    Pilih repository GitHub magang dan kalender/folder Google
                    yang relevan.
                  </p>
                </div>
              </li>
              <li className="grid gap-1.5 py-4 first:pt-0 last:pb-0 sm:grid-cols-[44px_1fr] sm:items-baseline">
                <span className="font-mono text-xs font-semibold text-primary tabular-nums">
                  02
                </span>
                <div>
                  <h3 className="text-sm font-semibold text-foreground">
                    Tinjau draf dalam 5 menit
                  </h3>
                  <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
                    Sunting judul, tambah dampak kerja, dan pantau sinyal
                    kepadatan jam kerja.
                  </p>
                </div>
              </li>
              <li className="grid gap-1.5 py-4 first:pt-0 last:pb-0 sm:grid-cols-[44px_1fr] sm:items-baseline">
                <span className="font-mono text-xs font-semibold text-primary tabular-nums">
                  03
                </span>
                <div>
                  <h3 className="text-sm font-semibold text-foreground">
                    Unduh Excel (.xlsx) format Prodi
                  </h3>
                  <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
                    Sesuaikan info kop (NIM, Prodi) dan urutan kolom, lalu ekspor
                    siap kumpul.
                  </p>
                </div>
              </li>
            </ol>
          </div>
        </section>
      </main>

      <footer className="border-t border-border bg-card">
        <div className="mx-auto flex max-w-[1200px] flex-col gap-3 px-4 sm:px-8 py-6 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <p>
            Prolog (Project Log) · Logbook Magang &amp; Kesejahteraan Digital UN
            SDG 3
          </p>
          <div className="flex flex-wrap items-center gap-4">
            <Link href="/privacy" className="hover:text-foreground">
              Kebijakan Privasi
            </Link>
            <p className="text-[11px]">TECHCOMFEST 2027 · Sub-Tema 3</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
