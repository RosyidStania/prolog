import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import {
  AlertTriangle,
  Calendar,
  Check,
  FileSpreadsheet,
  GitBranch,
  Lock,
  ShieldCheck,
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
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 sm:px-8 py-4">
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
            <Link
              href="/login"
              className="inline-flex min-h-[40px] items-center justify-center rounded-[var(--radius-button)] border border-border bg-background px-3.5 text-xs sm:text-sm font-medium text-foreground hover:bg-muted transition-colors"
            >
              Masuk
            </Link>
            <Suspense
              fallback={
                <Link
                  href="/register"
                  className="inline-flex min-h-[40px] items-center justify-center rounded-[var(--radius-button)] bg-primary px-4 text-xs sm:text-sm font-medium text-primary-foreground"
                >
                  Daftar
                </Link>
              }
            >
              <LandingAuthCta />
            </Suspense>
          </nav>
        </div>
      </header>

      <main className="flex-1">
        {/* Section 1: Asymmetric Hero & Real Product Specimen */}
        <section className="mx-auto max-w-6xl px-4 sm:px-8 py-12 sm:py-16 lg:py-20">
          <div className="grid gap-10 lg:grid-cols-[1.15fr_0.85fr] lg:items-center">
            <div className="space-y-6">
              <p className="text-xs font-medium tracking-wide text-muted-foreground">
                UN SDG 3 · Good Health and Well-Being · Logbook Magang Mahasiswa
              </p>

              <h1 className="type-expressive-title text-3xl sm:text-4xl lg:text-[42px] leading-[1.15] text-foreground">
                Catat logbook magang harian dalam lima menit, tanpa mengorbankan
                waktu istirahat.
              </h1>

              <p className="text-base text-muted-foreground leading-relaxed max-w-xl">
                Prolog merangkum aktivitas kerja Anda dari GitHub, Google
                Calendar, dan Google Drive menjadi draf harian yang rapi,
                memantau kepadatan jam kerja secara tenang tanpa tekanan
                gamifikasi, dan mengekspor Excel (.xlsx) sesuai format program
                studi.
              </p>

              <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-3 pt-1">
                <DemoLoginButton
                  variant="primary"
                  label="Coba Akun Demo (Data 2 Minggu)"
                />
                <Link
                  href="/login"
                  className="inline-flex min-h-[44px] items-center justify-center rounded-[var(--radius-button)] border border-border bg-card px-5 text-sm font-medium text-foreground hover:bg-muted transition-colors"
                >
                  Masuk / Buat Akun
                </Link>
              </div>

              <ul
                aria-label="Jaminan privasi dan kesejahteraan"
                className="grid gap-2 pt-2 text-xs text-muted-foreground sm:grid-cols-2"
              >
                <li className="flex items-center gap-2">
                  <ShieldCheck
                    className="h-4 w-4 shrink-0 text-foreground"
                    aria-hidden="true"
                  />
                  <span>Tanpa membaca isi kode atau isi dokumen</span>
                </li>
                <li className="flex items-center gap-2">
                  <Lock
                    className="h-4 w-4 shrink-0 text-foreground"
                    aria-hidden="true"
                  />
                  <span>Nol akses Gmail · Enkripsi AES-256-GCM</span>
                </li>
              </ul>
            </div>

            {/* Real Product Specimen Card (Calm Productivity tokens) */}
            <aside
              aria-label="Contoh tampilan draf harian dan sinyal kepadatan"
              className="rounded-[var(--radius-card)] border border-border bg-card p-5 sm:p-6 space-y-4"
            >
              <div className="flex items-center justify-between border-b border-border pb-3">
                <div>
                  <p className="text-[11px] font-medium text-muted-foreground">
                    Contoh Layar Harian
                  </p>
                  <p className="text-sm font-semibold text-foreground">
                    Draf Aktivitas &amp; Ritme Kerja
                  </p>
                </div>
                <span className="rounded-[var(--radius-pill)] border border-border bg-muted px-2.5 py-0.5 text-[11px] font-medium text-foreground tabular-nums">
                  2j 15m tercatat
                </span>
              </div>

              {/* Sample Normal Entry */}
              <div className="rounded-[var(--radius-button)] border border-border bg-background p-3.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span className="inline-flex items-center gap-1 rounded-[var(--radius-pill)] border border-border bg-card px-2 py-0.5 font-medium text-muted-foreground">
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
                <p className="text-xs text-muted-foreground">
                  Dampak: Data durasi 7 hari siap ditampilkan ke grafik logbook.
                </p>
              </div>

              {/* Sample Warm Amber Density Flag Entry */}
              <div className="rounded-[var(--radius-button)] border border-[var(--signal-border)] bg-[var(--signal-bg)]/45 p-3.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 rounded-[var(--radius-pill)] border border-border bg-card px-2 py-0.5 font-medium text-muted-foreground">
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
                <p className="text-xs text-muted-foreground">
                  Pengingat tenang: sesi melewati jam istirahat malam tanpa
                  penalti.
                </p>
              </div>

              {/* Sample Export Strip */}
              <div className="flex items-center justify-between gap-3 rounded-[var(--radius-button)] border border-border bg-muted/60 px-3.5 py-2.5 text-xs">
                <span className="inline-flex items-center gap-2 font-medium text-foreground">
                  <FileSpreadsheet className="h-4 w-4 shrink-0" aria-hidden="true" />
                  Siap ekspor ke Excel (.xlsx) Format Prodi
                </span>
                <span className="inline-flex items-center gap-1 text-muted-foreground">
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />1 klik
                </span>
              </div>
            </aside>
          </div>
        </section>

        {/* Section 2: UN SDG 3 & Privacy Principles */}
        <section
          aria-labelledby="principles-heading"
          className="border-t border-border bg-card py-12 sm:py-16"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-8 space-y-8">
            <div className="max-w-2xl">
              <p className="text-xs font-medium text-muted-foreground">
                Pendekatan Produk
              </p>
              <h2
                id="principles-heading"
                className="text-2xl font-semibold tracking-tight text-foreground mt-1"
              >
                Dirancang agar magang tetap sehat, jujur, dan aman secara data
              </h2>
            </div>

            <div className="grid gap-6 md:grid-cols-2">
              <article className="rounded-[var(--radius-card)] border border-border bg-background p-6 space-y-3">
                <h3 className="text-base font-semibold text-foreground">
                  Kesejahteraan Digital Tanpa Tekanan Gamifikasi (UN SDG 3)
                </h3>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  Banyak mahasiswa magang mengalami rapat beruntun dan kerja
                  larut malam tanpa menyadarinya. Prolog mengevaluasi 5 aturan
                  waktu kerja secara transparan dan objektif tanpa streak, skor
                  produktivitas, maupun diagnosis medis.
                </p>
                <ul className="space-y-1.5 text-xs text-foreground pt-1">
                  <li>· Durasi harian melebihi batas sehat target mingguan</li>
                  <li>· Rangkaian rapat beruntun tanpa jeda cukup</li>
                  <li>· Jeda antar-agenda di bawah 15 menit</li>
                  <li>· Aktivitas di jam istirahat malam (22:00–04:59)</li>
                  <li>· Aktivitas kerja pada akhir pekan</li>
                </ul>
              </article>

              <article className="rounded-[var(--radius-card)] border border-border bg-background p-6 space-y-3">
                <h3 className="text-base font-semibold text-foreground">
                  Privasi Ketat untuk Lingkungan Kerja &amp; Kampus
                </h3>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  Prolog memisahkan akun masuk aplikasi dari integrasi sumber
                  kerja. Mahasiswa memilih sendiri repository GitHub dan layanan
                  Google yang diizinkan, termasuk mendukung lebih dari satu akun
                  (pribadi dan kantor).
                </p>
                <ul className="space-y-1.5 text-xs text-foreground pt-1">
                  <li>· Hanya membaca judul aktivitas &amp; rentang waktu</li>
                  <li>· Tidak pernah mengambil diff kode atau isi file Drive</li>
                  <li>· Nol akses Gmail dan nol peran login dosen eksternal</li>
                  <li>· Catatan sensitif dienkripsi AES-256-GCM per akun</li>
                </ul>
              </article>
            </div>
          </div>
        </section>

        {/* Section 3: 3-Step Workflow Ledger */}
        <section
          aria-labelledby="workflow-heading"
          className="border-t border-border py-12 sm:py-16"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-8 space-y-8">
            <div className="max-w-2xl">
              <p className="text-xs font-medium text-muted-foreground">
                Alur Pemakaian
              </p>
              <h2
                id="workflow-heading"
                className="text-2xl font-semibold tracking-tight text-foreground mt-1"
              >
                Dari aktivitas harian menjadi laporan Excel siap kumpul
              </h2>
            </div>

            <ol className="divide-y divide-border rounded-[var(--radius-card)] border border-border bg-card">
              <li className="grid gap-2 p-5 sm:grid-cols-[80px_1fr] sm:items-baseline">
                <span className="font-mono text-xs font-semibold text-muted-foreground tabular-nums">
                  01
                </span>
                <div>
                  <h3 className="text-sm font-semibold text-foreground">
                    Isi profil magang &amp; pilih sumber kerja seperlunya
                  </h3>
                  <p className="text-xs sm:text-sm text-muted-foreground mt-1 leading-relaxed">
                    Tentukan perusahaan, target jam mingguan, lalu tautkan akun
                    GitHub (pilih repository magang saja) dan Google Calendar /
                    Drive bila dibutuhkan.
                  </p>
                </div>
              </li>
              <li className="grid gap-2 p-5 sm:grid-cols-[80px_1fr] sm:items-baseline">
                <span className="font-mono text-xs font-semibold text-muted-foreground tabular-nums">
                  02
                </span>
                <div>
                  <h3 className="text-sm font-semibold text-foreground">
                    Tinjau draf otomatis atau catat kegiatan manual
                  </h3>
                  <p className="text-xs sm:text-sm text-muted-foreground mt-1 leading-relaxed">
                    Commit pada repository yang sama diringkas menjadi satu
                    kartu harian agar tidak menumpuk. Rapikan judul, tambah
                    dampak kerja, lalu setujui ke logbook.
                  </p>
                </div>
              </li>
              <li className="grid gap-2 p-5 sm:grid-cols-[80px_1fr] sm:items-baseline">
                <span className="font-mono text-xs font-semibold text-muted-foreground tabular-nums">
                  03
                </span>
                <div>
                  <h3 className="text-sm font-semibold text-foreground">
                    Pantau ritme 7 hari &amp; unduh Excel (.xlsx) format Prodi
                  </h3>
                  <p className="text-xs sm:text-sm text-muted-foreground mt-1 leading-relaxed">
                    Periksa grafik beban kerja mingguan, sesuaikan info kop
                    (NIM, Program Studi, Dosen Pembimbing) serta urutan kolom,
                    lalu unduh laporan `.xlsx` dalam satu klik.
                  </p>
                </div>
              </li>
            </ol>
          </div>
        </section>
      </main>

      <footer className="border-t border-border bg-card">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 sm:px-8 py-6 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <p>
            Prolog (Project Log) · Logbook Magang &amp; Kesejahteraan Digital UN
            SDG 3
          </p>
          <div className="flex flex-wrap items-center gap-4">
            <Link href="/login" className="hover:text-foreground">
              Masuk
            </Link>
            <Link href="/register" className="hover:text-foreground">
              Daftar
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
