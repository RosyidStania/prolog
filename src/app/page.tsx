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
import { StudioPublicHeader } from "@/components/studio/studio-public-header";
import { getAuthenticatedUser } from "@/lib/auth/guard";

async function LandingAuthCta() {
  await connection();
  const user = await getAuthenticatedUser();

  if (user) {
    return (
      <Link
        href="/drafts/today"
        className="inline-flex min-h-[44px] items-center justify-center rounded-md bg-primary px-4 text-xs sm:text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        Buka Workspace
      </Link>
    );
  }

  return (
    <Link
      href="/register"
      className="inline-flex min-h-[44px] items-center justify-center rounded-md bg-primary px-4 text-xs sm:text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      Daftar
    </Link>
  );
}

export default function HomePage() {
  return (
    <div className="studio-theme min-h-screen bg-background text-foreground flex flex-col">
      <StudioPublicHeader
        maxWidthClass="max-w-6xl"
        rightActions={
          <Suspense
            fallback={
              <Link
                href="/login"
                className="inline-flex min-h-[44px] items-center justify-center rounded-md bg-primary px-4 text-xs sm:text-sm font-medium text-primary-foreground"
              >
                Masuk
              </Link>
            }
          >
            <LandingAuthCta />
          </Suspense>
        }
      />

      <main className="flex-1">
        {/* Minimalist Geiger Studio Hero */}
        <section className="mx-auto max-w-6xl px-4 sm:px-8 py-14 sm:py-20 lg:py-28">
          <div className="grid gap-12 lg:grid-cols-[1.08fr_0.92fr] lg:items-center">
            <div className="space-y-6">
              <h1 className="text-3xl sm:text-4xl lg:text-[44px] font-bold tracking-tight leading-[1.1] text-foreground max-w-xl">
                Log aktivitas otomatis tanpa mengorbankan waktu istirahat.
              </h1>

              <p className="text-sm sm:text-base text-muted-foreground leading-relaxed max-w-[52ch]">
                Rangkum aktivitas GitHub, Google Calendar, dan Drive menjadi draf
                harian, pantau kepadatan jam kerja, lalu ekspor Excel (.xlsx).
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <DemoLoginButton variant="primary" label="Coba Akun Demo" />
                <Link
                  href="/login"
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-md border border-border bg-card px-4 text-sm font-medium text-foreground transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span>Masuk</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>

              <p className="font-mono text-xs text-text-secondary pt-1">
                Hanya metadata · Tanpa akses Gmail · Enkripsi AES-256-GCM
              </p>
            </div>

            {/* Product Specimen Preview */}
            <aside
              aria-label="Pratinjau draf aktivitas dan sinyal kepadatan"
              className="overflow-hidden rounded-xl border border-border bg-surface-subtle"
            >
              <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
                <p className="text-sm font-semibold text-foreground">
                  Draf Hari Ini
                </p>
                <span className="rounded-full border border-border bg-card px-2.5 py-0.5 font-mono text-xs font-medium text-foreground tabular-nums">
                  2j 15m
                </span>
              </div>

              <div className="divide-y divide-border bg-background/60">
                <div className="p-4 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <span className="inline-flex items-center gap-1.5 font-medium text-text-secondary">
                      <GitBranch className="h-3 w-3" aria-hidden="true" />
                      GitHub · 3 commit
                    </span>
                    <span className="font-mono tabular-nums text-foreground font-medium">
                      09:10 - 10:35 · 1j 25m
                    </span>
                  </div>
                  <p className="text-sm font-semibold text-foreground">
                    Integrasi endpoint ringkasan mingguan
                  </p>
                </div>

                <div className="bg-[var(--signal-bg)]/45 p-4 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center gap-1.5 font-medium text-text-secondary">
                        <Calendar className="h-3 w-3" aria-hidden="true" />
                        Calendar
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full border border-[var(--signal-border)] bg-[var(--signal-bg)] px-2 py-0.5 font-mono text-[10px] font-medium text-[var(--signal-fg)]">
                        <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                        Lewat 22:00
                      </span>
                    </div>
                    <span className="font-mono tabular-nums text-foreground font-medium">
                      21:30 - 22:20 · 50 mnt
                    </span>
                  </div>
                  <p className="text-sm font-semibold text-foreground">
                    Rapat evaluasi rilis fitur bersama tim
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 border-t border-border bg-card px-5 py-3 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-2 font-medium text-foreground">
                  <FileSpreadsheet
                    className="h-4 w-4 shrink-0 text-text-secondary"
                    aria-hidden="true"
                  />
                  Export Excel (.xlsx)
                </span>
                <span className="inline-flex items-center gap-1 font-mono text-[11px] text-text-secondary">
                  <Check className="h-3.5 w-3.5 text-foreground" aria-hidden="true" />
                  1 klik
                </span>
              </div>
            </aside>
          </div>
        </section>

        {/* Minimal 3-Step Workflow Ledger */}
        <section
          aria-labelledby="workflow-heading"
          className="border-t border-border bg-surface-subtle/40 py-12 sm:py-16"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-8 grid gap-8 lg:grid-cols-[0.38fr_0.62fr] lg:items-start">
            <div>
              <h2
                id="workflow-heading"
                className="text-xl sm:text-2xl font-semibold tracking-tight text-foreground"
              >
                Cara kerja
              </h2>
              <p className="text-sm text-muted-foreground mt-1.5 max-w-xs">
                Tanpa streak, skor produktivitas, atau pelacakan pihak luar.
              </p>
            </div>

            <ol className="divide-y divide-border rounded-xl border border-border bg-surface-subtle">
              <li className="grid gap-1.5 p-4 sm:p-5 sm:grid-cols-[44px_1fr] sm:items-baseline">
                <span className="font-mono text-xs font-semibold text-text-secondary tabular-nums">
                  01
                </span>
                <div>
                  <h3 className="text-sm font-semibold text-foreground">
                    Hubungkan sumber aktivitas
                  </h3>
                  <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
                    Pilih repository GitHub serta kalender dan folder Google
                    yang relevan.
                  </p>
                </div>
              </li>
              <li className="grid gap-1.5 p-4 sm:p-5 sm:grid-cols-[44px_1fr] sm:items-baseline">
                <span className="font-mono text-xs font-semibold text-text-secondary tabular-nums">
                  02
                </span>
                <div>
                  <h3 className="text-sm font-semibold text-foreground">
                    Tinjau draf harian
                  </h3>
                  <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
                    Sunting judul, catat hasil kerja, dan pantau kepadatan jam
                    kerja Anda.
                  </p>
                </div>
              </li>
              <li className="grid gap-1.5 p-4 sm:p-5 sm:grid-cols-[44px_1fr] sm:items-baseline">
                <span className="font-mono text-xs font-semibold text-text-secondary tabular-nums">
                  03
                </span>
                <div>
                  <h3 className="text-sm font-semibold text-foreground">
                    Unduh laporan Excel (.xlsx)
                  </h3>
                  <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
                    Sesuaikan info header dan urutan kolom laporan sesuai
                    kebutuhan, lalu ekspor.
                  </p>
                </div>
              </li>
            </ol>
          </div>
        </section>
      </main>

      <footer className="border-t border-border bg-surface-subtle/40">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 sm:px-8 py-6 text-xs text-text-secondary sm:flex-row sm:items-center sm:justify-between">
          <p>Prolog · Log Aktivitas &amp; Ritme Kerja</p>
          <div className="flex flex-wrap items-center gap-4">
            <Link
              href="/privacy"
              className="inline-flex min-h-[44px] sm:min-h-0 items-center hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
            >
              Kebijakan Privasi
            </Link>
            <Link
              href="/login"
              className="inline-flex min-h-[44px] sm:min-h-0 items-center hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
            >
              Masuk
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
