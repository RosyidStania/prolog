"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import {
  Activity,
  ArrowRight,
  Calendar,
  Check,
  Clock,
  FileSpreadsheet,
  FileText,
  GitBranch,
  Loader2,
  Lock,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";
import { PrologLogo } from "@/components/prolog-logo";
import { cn } from "@/lib/utils";

type HeroVariant = "framed" | "stacked";
type QuickStartMode = "demo" | "account";
type FeatureTabId = "auto" | "privacy" | "rhythm" | "export";

interface FeatureTabSpec {
  id: FeatureTabId;
  label: string;
  headlineTop: string;
  headlineMuted: string;
  description: string;
  highlights: readonly string[];
}

const FEATURE_TABS: readonly FeatureTabSpec[] = [
  {
    id: "auto",
    label: "OTOMATIS",
    headlineTop: "CATATAN HARIAN TERSUSUN SENDIRI",
    headlineMuted: "DARI SUMBER KERJA AKTIF ANDA",
    description:
      "Commit GitHub, agenda Google Calendar, dan dokumen Drive dirangkum otomatis menjadi draf rapi siap tinjau dalam hitungan detik.",
    highlights: [
      "Sinkronisasi multi-akun GitHub dan Google",
      "Mode ringkas per hari atau detail per commit",
      "Tambah aktivitas manual kapan saja",
    ],
  },
  {
    id: "privacy",
    label: "PRIVASI",
    headlineTop: "CUKUP METADATA JUDUL & WAKTU",
    headlineMuted: "TANPA MEMBACA ISI KODE ATAU EMAIL",
    description:
      "Autentikasi login dipisah dari tautan sumber aktivitas. Token terenkripsi AES-256-GCM dengan kendali penuh di tangan Anda.",
    highlights: [
      "Nol akses Gmail dan nol pembacaan diff kode",
      "Pilih repository & folder yang ingin dicatat",
      "Putus tautan sumber kapan saja dalam 1 klik",
    ],
  },
  {
    id: "rhythm",
    label: "RITME KERJA",
    headlineTop: "PANTAU KEPADATAN JAM KERJA",
    headlineMuted: "TANPA SKOR ATAU GAMIFIKASI TOKSIK",
    description:
      "Lihat distribusi jam Harian, Mingguan, Bulanan, hingga Tahunan beserta sinyal kepadatan lokal agar waktu istirahat tetap terjaga.",
    highlights: [
      "Deteksi sesi malam lewat batas normal",
      "Pengingat jeda ringan tanpa penalti",
      "Ringkasan timeline per sumber aktivitas",
    ],
  },
  {
    id: "export",
    label: "EXPORT EXCEL",
    headlineTop: "SATU KLIK UNDUH FILE .XLSX",
    headlineMuted: "FORMAT HEADER & KOLOM SESUAI KEBUTUHAN",
    description:
      "Saring catatan diterima, atur kolom tabel dan info header laporan sesuka Anda, lalu ekspor ke Excel siap kirim.",
    highlights: [
      "Urutan dan nama kolom bisa disesuaikan",
      "Info header kustom (Proyek, Tim, ID)",
      "Riwayat file ekspor tersimpan rapi",
    ],
  },
];

function OutlineWord({ children }: { children: string }) {
  return (
    <span className="inline-block">
      <span aria-hidden="true" className="loki-outline">
        {children}
      </span>
      <span className="sr-only">{children}</span>
    </span>
  );
}

function HeroStackedDeck() {
  return (
    <div
      aria-label="Pratinjau berlapis ruang kerja Prolog"
      className="relative mx-auto mb-10 w-full max-w-[540px] pt-8"
    >
      {/* Back card 2 */}
      <div
        aria-hidden="true"
        className="mx-auto h-10 w-[84%] rounded-t-2xl border-x-[4px] border-t-[4px] border-[#2b292c] bg-[#161616] opacity-75"
      />
      {/* Back card 1 */}
      <div
        aria-hidden="true"
        className="mx-auto -mt-5 h-10 w-[92%] rounded-t-2xl border-x-[4px] border-t-[4px] border-[#2b292c] bg-[#181818] opacity-90"
      />
      {/* Front main specimen card */}
      <div className="-mt-5 rounded-2xl border-[4px] border-[#2b292c] bg-[#161616] p-5 sm:p-6 shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/10 pb-3.5">
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full bg-[#00ff22]" />
            <span className="loki-ui-caps text-xs font-semibold text-white">
              DRAF HARI INI
            </span>
          </div>
          <span className="rounded-full border border-[#00ff22]/40 bg-[#00ff22]/10 px-2.5 py-0.5 font-mono text-[11px] font-medium text-[#00ff22] tabular-nums">
            3j 40m tercatat
          </span>
        </div>

        <div className="mt-4 divide-y divide-white/10 rounded-xl border border-white/10 bg-[#121212]">
          <div className="flex items-start justify-between gap-3 p-3.5">
            <div className="min-w-0">
              <p className="inline-flex items-center gap-1.5 font-mono text-[11px] text-[#a3a3a3]">
                <GitBranch className="h-3 w-3 text-[#00ff22]" aria-hidden="true" />
                <span>GitHub · 4 commit</span>
              </p>
              <p className="mt-1 truncate text-sm font-medium text-white">
                Refactor API sinkronisasi metadata &amp; cache
              </p>
            </div>
            <span className="shrink-0 font-mono text-xs text-[#d4d4d4] tabular-nums">
              2j 10m
            </span>
          </div>

          <div className="flex items-start justify-between gap-3 p-3.5">
            <div className="min-w-0">
              <p className="inline-flex items-center gap-1.5 font-mono text-[11px] text-[#a3a3a3]">
                <Calendar className="h-3 w-3" aria-hidden="true" />
                <span>Calendar · Rapat tim</span>
              </p>
              <p className="mt-1 truncate text-sm font-medium text-white">
                Review sprint dan evaluasi jadwal rilis
              </p>
            </div>
            <span className="shrink-0 font-mono text-xs text-[#d4d4d4] tabular-nums">
              1j 30m
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

function FeaturePreviewPanel({ activeTab }: { activeTab: FeatureTabId }) {
  if (activeTab === "auto") {
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <span className="loki-ui-caps text-xs font-semibold text-white">
            SINKRONISASI SUMBER
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#00ff22]/40 bg-[#00ff22]/10 px-2.5 py-0.5 font-mono text-[11px] text-[#00ff22]">
            <RefreshCw className="h-3 w-3" aria-hidden="true" />
            Aktif
          </span>
        </div>
        <ul className="space-y-2.5 text-xs">
          <li className="flex items-center justify-between rounded-xl border border-white/10 bg-[#1c1c1c] px-3.5 py-3">
            <span className="inline-flex items-center gap-2.5 font-medium text-white">
              <GitBranch className="h-4 w-4 text-[#00ff22]" aria-hidden="true" />
              GitHub Repositories
            </span>
            <span className="font-mono text-[#a3a3a3]">3 repo dipilih</span>
          </li>
          <li className="flex items-center justify-between rounded-xl border border-white/10 bg-[#1c1c1c] px-3.5 py-3">
            <span className="inline-flex items-center gap-2.5 font-medium text-white">
              <Calendar className="h-4 w-4 text-[#00ff22]" aria-hidden="true" />
              Google Calendar
            </span>
            <span className="font-mono text-[#a3a3a3]">Utama &amp; Tim</span>
          </li>
          <li className="flex items-center justify-between rounded-xl border border-white/10 bg-[#1c1c1c] px-3.5 py-3">
            <span className="inline-flex items-center gap-2.5 font-medium text-white">
              <FileText className="h-4 w-4 text-[#00ff22]" aria-hidden="true" />
              Google Drive
            </span>
            <span className="font-mono text-[#a3a3a3]">2 folder kerja</span>
          </li>
        </ul>
      </div>
    );
  }

  if (activeTab === "privacy") {
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <span className="loki-ui-caps text-xs font-semibold text-white">
            BATASAN AKSES DATA
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-2.5 py-0.5 font-mono text-[11px] text-[#d4d4d4]">
            <Lock className="h-3 w-3 text-[#00ff22]" aria-hidden="true" />
            AES-256-GCM
          </span>
        </div>
        <div className="grid gap-2.5 text-xs">
          <div className="flex items-center justify-between rounded-xl border border-white/10 bg-[#1c1c1c] px-3.5 py-3">
            <span className="text-white">Judul &amp; durasi aktivitas</span>
            <span className="font-mono text-[#00ff22]">DIBACA</span>
          </div>
          <div className="flex items-center justify-between rounded-xl border border-white/10 bg-[#1c1c1c] px-3.5 py-3">
            <span className="text-[#d4d4d4]">Isi kode &amp; diff commit</span>
            <span className="font-mono text-[#a3a3a3]">DIBLOKIR</span>
          </div>
          <div className="flex items-center justify-between rounded-xl border border-white/10 bg-[#1c1c1c] px-3.5 py-3">
            <span className="text-[#d4d4d4]">Gmail &amp; isi dokumen Drive</span>
            <span className="font-mono text-[#a3a3a3]">NOL AKSES</span>
          </div>
        </div>
      </div>
    );
  }

  if (activeTab === "rhythm") {
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <span className="loki-ui-caps text-xs font-semibold text-white">
            DISTRIBUSI JAM PEKAN INI
          </span>
          <span className="inline-flex items-center gap-1.5 font-mono text-xs text-[#00ff22] tabular-nums">
            <Activity className="h-3.5 w-3.5" aria-hidden="true" />
            34.5 / 40 jam
          </span>
        </div>
        <div className="grid grid-cols-7 items-end gap-2 pt-4 h-36">
          {[
            { day: "SEN", pct: "68%" },
            { day: "SEL", pct: "84%" },
            { day: "RAB", pct: "72%" },
            { day: "KAM", pct: "92%", warn: true },
            { day: "JUM", pct: "60%" },
            { day: "SAB", pct: "18%" },
            { day: "MIN", pct: "0%" },
          ].map((bar) => (
            <div key={bar.day} className="flex h-full flex-col items-center justify-end gap-2">
              <div className="flex w-full flex-1 items-end rounded-md bg-white/[0.04] p-1">
                <div
                  className={cn(
                    "w-full rounded-sm transition-all",
                    bar.warn ? "bg-amber-400" : "bg-[#00ff22]"
                  )}
                  style={{ height: bar.pct }}
                />
              </div>
              <span className="font-mono text-[10px] text-[#a3a3a3]">
                {bar.day}
              </span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between border-b border-white/10 pb-3">
        <span className="loki-ui-caps text-xs font-semibold text-white">
          EKSPOR EXCEL (.XLSX)
        </span>
        <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-[#00ff22]">
          <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
          Siap unduh
        </span>
      </div>
      <div className="overflow-hidden rounded-xl border border-white/10 bg-[#121212] text-xs">
        <div className="grid grid-cols-3 border-b border-white/10 bg-[#1c1c1c] px-3 py-2 font-mono text-[10px] uppercase tracking-wider text-[#a3a3a3]">
          <span>Tanggal</span>
          <span>Aktivitas</span>
          <span className="text-right">Durasi</span>
        </div>
        <div className="divide-y divide-white/10">
          <div className="grid grid-cols-3 px-3 py-2.5 text-white tabular-nums">
            <span className="font-mono text-[#d4d4d4]">14 Des</span>
            <span className="truncate">Integrasi API</span>
            <span className="text-right font-mono">120 mnt</span>
          </div>
          <div className="grid grid-cols-3 px-3 py-2.5 text-white tabular-nums">
            <span className="font-mono text-[#d4d4d4]">15 Des</span>
            <span className="truncate">Review desain</span>
            <span className="text-right font-mono">90 mnt</span>
          </div>
          <div className="grid grid-cols-3 px-3 py-2.5 text-white tabular-nums">
            <span className="font-mono text-[#d4d4d4]">16 Des</span>
            <span className="truncate">Uji aksesibilitas</span>
            <span className="text-right font-mono">105 mnt</span>
          </div>
        </div>
      </div>
    </div>
  );
}

export function LokiLandingClient({
  authCta,
}: {
  authCta: ReactNode;
}) {
  const router = useRouter();
  const [heroVariant, setHeroVariant] = useState<HeroVariant>("framed");
  const [quickMode, setQuickMode] = useState<QuickStartMode>("demo");
  const [activeTab, setActiveTab] = useState<FeatureTabId>("auto");
  const [demoPhase, setDemoPhase] = useState<"idle" | "loading" | "redirecting">("idle");

  const activeFeature =
    FEATURE_TABS.find((t) => t.id === activeTab) ?? FEATURE_TABS[0];

  async function handleDemoStart() {
    if (demoPhase !== "idle") return;
    setDemoPhase("loading");
    try {
      const res = await fetch("/api/auth/demo", { method: "POST" });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        redirectTo?: string;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        toast.error(data.error ?? "Gagal membuka akun demo.");
        setDemoPhase("idle");
        return;
      }
      setDemoPhase("redirecting");
      toast.success("Masuk ke akun demo (data contoh 2 minggu).");
      router.push(data.redirectTo ?? "/drafts/today");
      router.refresh();
    } catch {
      toast.error("Koneksi terganggu. Silakan coba lagi.");
      setDemoPhase("idle");
    }
  }

  return (
    <div className="loki-landing relative min-h-screen flex flex-col bg-[#121212] text-white">
      <div
        aria-hidden="true"
        className="loki-dot-grid pointer-events-none fixed inset-0 z-0"
      />
      {/* Sticky Minimal Top Navigation */}
      <header className="sticky top-0 z-40 h-[84px] bg-[#121212]/80 backdrop-blur-md">
        <div className="mx-auto flex h-full max-w-[1440px] items-center justify-between gap-4 px-4 sm:px-7">
          <Link
            href="/"
            className="inline-flex min-h-[44px] items-center gap-2.5 rounded-lg px-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00ff22]"
          >
            <PrologLogo className="h-6 w-auto text-[#00ff22]" />
            <span className="loki-ui-caps text-lg font-bold text-white">
              PROLOG
            </span>
          </Link>

          <nav
            aria-label="Navigasi utama"
            className="hidden md:flex items-center gap-7 rounded-xl border border-white/[0.08] bg-[#1c1c1c] px-6 py-2.5"
          >
            <a
              href="#pratinjau"
              className="loki-ui-caps text-sm font-medium text-[#d4d4d4] transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00ff22] rounded"
            >
              PRATINJAU
            </a>
            <a
              href="#fitur"
              className="loki-ui-caps text-sm font-medium text-[#d4d4d4] transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00ff22] rounded"
            >
              FITUR
            </a>
            <Link
              href="/privacy"
              className="loki-ui-caps text-sm font-medium text-[#d4d4d4] transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00ff22] rounded"
            >
              PRIVASI
            </Link>
          </nav>

          <div className="flex items-center gap-2 sm:gap-2.5">
            <Link
              href="/login"
              className="loki-ui-caps inline-flex min-h-[44px] items-center justify-center rounded-xl border border-white/10 bg-[#1c1c1c] px-4 text-xs sm:text-sm font-medium text-white transition-colors hover:bg-[#262626] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00ff22]"
            >
              MASUK
            </Link>
            {authCta}
          </div>
        </div>
      </header>

      <main className="relative z-10 flex-1">
        {/* Section 1: Cyber-Editorial Hero */}
        <section className="relative overflow-hidden px-4 sm:px-7 pt-10 pb-16 sm:pt-14 sm:pb-24">
          {/* Flanking angled showcase specimens in framed variant on wide screens */}
          {heroVariant === "framed" ? (
            <>
              <div
                aria-hidden="true"
                className="pointer-events-none hidden xl:block absolute left-6 top-20 w-[250px] -rotate-6 rounded-2xl border-[4px] border-[#2b292c] bg-[#161616] p-4 shadow-2xl opacity-85"
              >
                <div className="flex items-center justify-between border-b border-white/10 pb-2 text-[11px] font-mono text-[#a3a3a3]">
                  <span>GITHUB SYNC</span>
                  <span className="text-[#00ff22]">+4 COMMIT</span>
                </div>
                <p className="mt-2.5 text-xs font-medium text-white">
                  Refactor endpoint ekspor &amp; ringkasan
                </p>
                <p className="mt-2 font-mono text-[11px] text-[#a3a3a3] tabular-nums">
                  09:15 - 11:25 · 2j 10m
                </p>
              </div>

              <div
                aria-hidden="true"
                className="pointer-events-none hidden xl:block absolute right-6 top-24 w-[250px] rotate-6 rounded-2xl border-[4px] border-[#2b292c] bg-[#161616] p-4 shadow-2xl opacity-85"
              >
                <div className="flex items-center justify-between border-b border-white/10 pb-2 text-[11px] font-mono text-[#a3a3a3]">
                  <span>RITME KERJA</span>
                  <span className="text-[#00ff22]">TENANG</span>
                </div>
                <p className="mt-2.5 font-mono text-2xl font-bold text-white tabular-nums">
                  32.5 jam
                </p>
                <p className="mt-1 text-xs text-[#a3a3a3]">
                  Dari target 40 jam pekan ini
                </p>
              </div>
            </>
          ) : null}

          <div className="relative z-10 mx-auto max-w-[920px] text-center">
            {heroVariant === "stacked" ? <HeroStackedDeck /> : null}

            <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-white/10 bg-[#1c1c1c] px-3.5 py-1.5">
              <ShieldCheck
                className="h-3.5 w-3.5 text-[#00ff22]"
                aria-hidden="true"
              />
              <span className="loki-ui-caps text-xs font-medium text-[#d4d4d4]">
                HANYA METADATA · ENKRIPSI AES-256-GCM
              </span>
            </div>

            {heroVariant === "framed" ? (
              <h1 className="loki-display mx-auto max-w-4xl text-[42px] sm:text-[58px] lg:text-[72px] text-white">
                CATAT <OutlineWord>AKTIVITAS</OutlineWord> OTOMATIS TANPA{" "}
                <OutlineWord>LEMBUR</OutlineWord>
              </h1>
            ) : (
              <h1 className="loki-display mx-auto max-w-4xl text-[38px] sm:text-[52px] lg:text-[62px] text-white">
                <OutlineWord>LOG</OutlineWord> KERJA YANG TETAP MENJAGA{" "}
                <OutlineWord>RITME</OutlineWord> ANDA
              </h1>
            )}

            <p className="mx-auto mt-5 max-w-[560px] text-base sm:text-xl leading-[1.45] text-[#d4d4d4]">
              Rangkum jejak GitHub, Calendar, dan Drive menjadi catatan harian,
              pantau kepadatan jam kerja, lalu ekspor Excel siap pakai.
            </p>

            {/* Quick Mode Pill Switcher + Animated Neon Border Action Bar */}
            <div className="mx-auto mt-8 flex max-w-[560px] flex-col items-center gap-4">
              <div
                role="group"
                aria-label="Pilih cara mulai"
                className="inline-flex rounded-full border border-white/10 bg-[#1c1c1c] p-1"
              >
                <button
                  type="button"
                  aria-pressed={quickMode === "demo"}
                  onClick={() => setQuickMode("demo")}
                  className={cn(
                    "loki-ui-caps min-h-[44px] rounded-full px-5 text-xs sm:text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00ff22] cursor-pointer",
                    quickMode === "demo"
                      ? "bg-white text-black"
                      : "text-[#d4d4d4] hover:text-white"
                  )}
                >
                  AKUN DEMO
                </button>
                <button
                  type="button"
                  aria-pressed={quickMode === "account"}
                  onClick={() => setQuickMode("account")}
                  className={cn(
                    "loki-ui-caps min-h-[44px] rounded-full px-5 text-xs sm:text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00ff22] cursor-pointer",
                    quickMode === "account"
                      ? "bg-white text-black"
                      : "text-[#d4d4d4] hover:text-white"
                  )}
                >
                  BUAT AKUN
                </button>
              </div>

              <div className="loki-glow-ring w-full shadow-2xl">
                <div className="flex items-center justify-between gap-3 rounded-[22px] bg-[#1f1f1f] px-4 py-2.5 sm:px-5 sm:py-3">
                  <span className="truncate text-left text-sm sm:text-base font-medium text-[#d4d4d4]">
                    {quickMode === "demo"
                      ? "Coba ruang kerja instan (data contoh 2 minggu)"
                      : "Daftar gratis via Email, Google, atau GitHub"}
                  </span>

                  {quickMode === "demo" ? (
                    <button
                      type="button"
                      disabled={demoPhase !== "idle"}
                      aria-busy={demoPhase !== "idle"}
                      onClick={handleDemoStart}
                      className="loki-cta-neon inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-xl px-3.5 sm:px-4 text-xs sm:text-sm font-bold uppercase tracking-wider transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:opacity-60 cursor-pointer"
                    >
                      <span>
                        {demoPhase === "idle" ? "COBA DEMO" : "MEMBUKA..."}
                      </span>
                      {demoPhase !== "idle" ? (
                        <Loader2
                          className="h-4 w-4 animate-spin"
                          aria-hidden="true"
                        />
                      ) : (
                        <ArrowRight className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>
                  ) : (
                    <Link
                      href="/register"
                      className="loki-cta-neon inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-xl px-3.5 sm:px-4 text-xs sm:text-sm font-bold uppercase tracking-wider transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                    >
                      <span>DAFTAR</span>
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Link>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={() =>
                  setHeroVariant((prev) =>
                    prev === "framed" ? "stacked" : "framed"
                  )
                }
                className="loki-ui-caps mt-1 inline-flex min-h-[44px] items-center gap-2 rounded-full border border-white/15 bg-gradient-to-b from-white/20 to-white/10 px-5 text-xs font-semibold text-white transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00ff22] cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>GANTI PRATINJAU</span>
              </button>
            </div>
          </div>
        </section>

        {/* Section 2: Workspace Preview Showcase */}
        <section
          id="pratinjau"
          aria-labelledby="showcase-heading"
          className="px-4 sm:px-7 py-16 sm:py-24"
        >
          <div className="mx-auto max-w-[1160px]">
            <div className="mx-auto max-w-3xl text-center">
              <h2
                id="showcase-heading"
                className="loki-display text-3xl sm:text-5xl lg:text-[64px] text-white"
              >
                SATU <OutlineWord>WORKSPACE</OutlineWord> UNTUK SEMUA JEJAK KERJA
              </h2>
              <p className="mx-auto mt-4 max-w-[54ch] text-sm sm:text-lg text-[#cccccc]">
                Kelola draf harian, ringkasan jam kerja, hingga ekspor laporan
                dalam satu antarmuka gelap yang tenang dan bebas distraksi.
              </p>
            </div>

            <div className="mt-10 overflow-hidden rounded-2xl border-[4px] border-[#2b292c] bg-[#161616] shadow-2xl">
              {/* Mock Topbar */}
              <div className="flex h-12 items-center justify-between border-b border-white/10 bg-[#1a1a1a] px-4">
                <div className="flex items-center gap-2.5">
                  <PrologLogo className="h-4 w-auto text-[#00ff22]" />
                  <span className="text-xs font-semibold text-white">Prolog</span>
                </div>
                <div className="flex items-center gap-2 font-mono text-[11px] text-[#a3a3a3]">
                  <span className="hidden sm:inline rounded border border-white/10 bg-[#202020] px-2 py-0.5">
                    Ctrl K
                  </span>
                  <span className="h-6 w-6 rounded-full border border-white/15 bg-[#202020] inline-flex items-center justify-center text-[10px] text-white">
                    A
                  </span>
                </div>
              </div>

              {/* Mock Workspace Split */}
              <div className="grid md:grid-cols-[200px_1fr]">
                <div className="hidden md:flex flex-col gap-1 border-r border-white/10 bg-[#141414] p-3 text-xs">
                  <span className="rounded-md bg-white/10 px-2.5 py-2 font-medium text-white">
                    Draf Hari Ini
                  </span>
                  <span className="rounded-md px-2.5 py-2 text-[#a3a3a3]">
                    Ringkasan
                  </span>
                  <span className="rounded-md px-2.5 py-2 text-[#a3a3a3]">
                    Log &amp; Export
                  </span>
                  <span className="rounded-md px-2.5 py-2 text-[#a3a3a3]">
                    Pengaturan
                  </span>
                </div>

                <div className="p-5 sm:p-6 space-y-5">
                  <div className="grid grid-cols-1 divide-y divide-white/10 rounded-xl border border-white/10 bg-[#1c1c1c] sm:grid-cols-3 sm:divide-x sm:divide-y-0">
                    <div className="p-3.5">
                      <p className="font-mono text-[10px] uppercase tracking-wider text-[#a3a3a3]">
                        Diterima
                      </p>
                      <p className="mt-1 font-mono text-xl font-bold text-white tabular-nums">
                        12 entri
                      </p>
                    </div>
                    <div className="p-3.5">
                      <p className="font-mono text-[10px] uppercase tracking-wider text-[#a3a3a3]">
                        Total Durasi
                      </p>
                      <p className="mt-1 font-mono text-xl font-bold text-white tabular-nums">
                        6j 45m
                      </p>
                    </div>
                    <div className="p-3.5">
                      <p className="font-mono text-[10px] uppercase tracking-wider text-[#a3a3a3]">
                        Ritme Kerja
                      </p>
                      <p className="mt-1 font-mono text-xl font-bold text-[#00ff22]">
                        Terjaga
                      </p>
                    </div>
                  </div>

                  <div className="divide-y divide-white/10 rounded-xl border border-white/10 bg-[#1a1a1a]">
                    <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs">
                      <div className="flex items-center gap-2.5">
                        <GitBranch
                          className="h-3.5 w-3.5 text-[#00ff22]"
                          aria-hidden="true"
                        />
                        <span className="font-medium text-white">
                          Optimasi query ringkasan periode &amp; caching
                        </span>
                      </div>
                      <span className="font-mono text-[#a3a3a3] tabular-nums">
                        2j 15m
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs">
                      <div className="flex items-center gap-2.5">
                        <Calendar
                          className="h-3.5 w-3.5 text-[#00ff22]"
                          aria-hidden="true"
                        />
                        <span className="font-medium text-white">
                          Sinkronisasi arsitektur mingguan tim inti
                        </span>
                      </div>
                      <span className="font-mono text-[#a3a3a3] tabular-nums">
                        1j 00m
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Section 3: Interactive 4-Tab Feature Showcase */}
        <section
          id="fitur"
          aria-labelledby="features-heading"
          className="px-4 sm:px-7 py-16 sm:py-24"
        >
          <div className="mx-auto max-w-[1200px]">
            <div className="mx-auto max-w-3xl text-center">
              <h2
                id="features-heading"
                className="loki-display text-3xl sm:text-5xl lg:text-[64px] text-white"
              >
                DIRANCANG AGAR <OutlineWord>FOKUS</OutlineWord> TETAP TERJAGA
              </h2>
            </div>

            <div
              role="tablist"
              aria-label="Fitur utama Prolog"
              className="mt-8 flex flex-wrap items-center justify-center gap-2"
            >
              {FEATURE_TABS.map((tab) => {
                const selected = tab.id === activeTab;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    id={`loki-tab-${tab.id}`}
                    aria-selected={selected}
                    aria-controls={`loki-panel-${tab.id}`}
                    onClick={() => setActiveTab(tab.id)}
                    className={cn(
                      "loki-ui-caps min-h-[44px] rounded-xl px-4 text-xs sm:text-sm font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00ff22] cursor-pointer",
                      selected
                        ? "border border-white/10 bg-[#1c1c1c] text-white"
                        : "border border-transparent text-[#a3a3a3] hover:text-white"
                    )}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <div
              id={`loki-panel-${activeFeature.id}`}
              role="tabpanel"
              aria-labelledby={`loki-tab-${activeFeature.id}`}
              className="mt-10 grid items-center gap-8 lg:grid-cols-[1.05fr_auto_0.95fr]"
            >
              <div className="rounded-2xl border-[4px] border-[#2b292c] bg-[#161616] p-6 shadow-2xl lg:-rotate-1">
                <FeaturePreviewPanel activeTab={activeFeature.id} />
              </div>

              {/* Curved Neon Green Arrow connecting preview to detail card */}
              <div aria-hidden="true" className="hidden lg:flex items-center">
                <svg
                  width="64"
                  height="36"
                  viewBox="0 0 64 36"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg"
                >
                  <path
                    d="M4 26C20 8 38 8 56 20"
                    stroke="#00ff22"
                    strokeWidth="2"
                    strokeLinecap="round"
                  />
                  <path
                    d="M48 22L58 21L53 12"
                    stroke="#00ff22"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </div>

              <div className="rounded-3xl border border-white/10 bg-[#1c1c1c] p-7 sm:p-8 space-y-5">
                <h3 className="loki-ui-caps text-2xl sm:text-[28px] font-bold leading-[1.1] tracking-tight">
                  <span className="block text-white">
                    {activeFeature.headlineTop}
                  </span>
                  <span className="block text-[#a3a3a3] font-medium">
                    {activeFeature.headlineMuted}
                  </span>
                </h3>

                <p className="text-sm sm:text-base leading-relaxed text-[#d4d4d4]">
                  {activeFeature.description}
                </p>

                <ul className="space-y-2.5 border-t border-white/10 pt-4 text-xs sm:text-sm text-[#d4d4d4]">
                  {activeFeature.highlights.map((item) => (
                    <li key={item} className="flex items-center gap-2.5">
                      <Check
                        className="h-4 w-4 shrink-0 text-[#00ff22]"
                        aria-hidden="true"
                      />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </section>

        {/* Section 4: Closing CTA */}
        <section className="relative overflow-hidden border-t border-white/10 px-4 sm:px-7 py-20 sm:py-28">
          <div
            aria-hidden="true"
            className="pointer-events-none select-none absolute inset-x-0 top-1/2 -translate-y-1/2 text-center loki-display text-[120px] sm:text-[200px] lg:text-[260px] text-white/[0.03]"
          >
            PROLOG
          </div>

          <div className="relative z-10 mx-auto max-w-3xl text-center">
            <p className="loki-ui-caps text-xs font-semibold text-[#a3a3a3]">
              SIAP MULAI DALAM HITUNGAN DETIK
            </p>
            <h2 className="loki-display mt-3 text-3xl sm:text-5xl lg:text-[64px] text-white">
              CATAT KERJA LEBIH <OutlineWord>TENANG</OutlineWord> DARI MANA SAJA
            </h2>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                disabled={demoPhase !== "idle"}
                onClick={handleDemoStart}
                className="loki-cta-neon loki-ui-caps inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-6 text-sm font-bold transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:opacity-60 cursor-pointer"
              >
                <Clock className="h-4 w-4" aria-hidden="true" />
                <span>
                  {demoPhase === "idle" ? "COBA AKUN DEMO" : "MEMBUKA..."}
                </span>
              </button>
              <Link
                href="/register"
                className="loki-ui-caps inline-flex min-h-[44px] items-center justify-center rounded-xl border border-white/15 bg-[#1c1c1c] px-6 text-sm font-medium text-white transition-colors hover:bg-[#262626] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00ff22]"
              >
                BUAT AKUN GRATIS
              </Link>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="relative z-10 border-t border-white/10 bg-[#121212]">
        <div className="mx-auto grid max-w-[1440px] gap-4 px-4 sm:px-7 py-7 text-xs text-[#a3a3a3] md:grid-cols-3 md:items-center">
          <p>Prolog (Project Log) · Log Aktivitas &amp; Ritme Kerja</p>

          <div className="flex flex-wrap items-center gap-4 md:justify-center">
            <span className="loki-ui-caps inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#1c1c1c] px-3 py-1.5 text-[11px] text-white">
              PRIVASI TERJAGA
            </span>
            <Link
              href="/privacy"
              className="inline-flex min-h-[44px] md:min-h-0 items-center underline underline-offset-4 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00ff22] rounded"
            >
              Kebijakan Privasi
            </Link>
          </div>

          <div className="flex items-center gap-4 md:justify-end">
            <Link
              href="/login"
              className="inline-flex min-h-[44px] md:min-h-0 items-center hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00ff22] rounded"
            >
              Masuk
            </Link>
            <Link
              href="/register"
              className="inline-flex min-h-[44px] md:min-h-0 items-center hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00ff22] rounded"
            >
              Daftar
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
