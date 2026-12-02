"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { toast } from "sonner";
import { AppShell } from "@/components/app-shell";
import { GitHubIcon, GoogleIcon } from "@/components/provider-icons";
import { useUnlinkAccount } from "@/hooks/use-unlink-account";

type LinkedAccountSummary = {
  id: string;
  provider: "github" | "google";
  providerUsername: string | null;
  status: "connected" | "needs_relink" | "disconnected";
  scopes: string[];
  updatedAt: string;
};

type InternshipProfile = {
  companyName: string;
  roleTitle: string;
  supervisorName: string | null;
  startDate: string;
  endDate: string | null;
  weeklyTargetHours: number;
};

type WizardStep = 1 | 2 | 3;

const TIMEZONE_OPTIONS = [
  { value: "Asia/Jakarta", label: "Asia/Jakarta (WIB)" },
  { value: "Asia/Makassar", label: "Asia/Makassar (WITA)" },
  { value: "Asia/Jayapura", label: "Asia/Jayapura (WIT)" },
  { value: "Asia/Singapore", label: "Asia/Singapore (SGT)" },
  { value: "UTC", label: "UTC" },
];

function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

function OnboardingContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const githubNotice = searchParams.get("github");
  const googleNotice = searchParams.get("google");

  const [step, setStep] = useState<WizardStep>(() => {
    if (googleNotice) return 3;
    if (githubNotice) return 2;
    return 1;
  });

  const [accounts, setAccounts] = useState<LinkedAccountSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Step 1 profile form state
  const [companyName, setCompanyName] = useState("");
  const [roleTitle, setRoleTitle] = useState("");
  const [supervisorName, setSupervisorName] = useState("");
  const [startDate, setStartDate] = useState(todayIsoDate);
  const [endDate, setEndDate] = useState("");
  const [weeklyTargetHours, setWeeklyTargetHours] = useState("40");
  const [timezone, setTimezone] = useState("Asia/Jakarta");
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [completing, setCompleting] = useState(false);

  const { pendingUnlink, scheduleUnlink } = useUnlinkAccount();

  useEffect(() => {
    let cancelled = false;

    async function loadInitialData() {
      try {
        const [accRes, internRes] = await Promise.all([
          fetch("/api/linked-accounts", { cache: "no-store" }),
          fetch("/api/internship", { cache: "no-store" }),
        ]);

        if (!accRes.ok) {
          throw new Error("Gagal memuat status tautan akun.");
        }
        const accData = (await accRes.json()) as {
          accounts: LinkedAccountSummary[];
        };
        if (cancelled) return;
        setAccounts(accData.accounts ?? []);

        if (internRes.ok) {
          const internData = (await internRes.json()) as {
            internship: InternshipProfile | null;
            timezone: string;
          };
          if (cancelled) return;
          if (internData.timezone) {
            setTimezone(internData.timezone);
          }
          if (internData.internship) {
            setCompanyName(internData.internship.companyName);
            setRoleTitle(internData.internship.roleTitle);
            setSupervisorName(internData.internship.supervisorName ?? "");
            setStartDate(internData.internship.startDate);
            setEndDate(internData.internship.endDate ?? "");
            setWeeklyTargetHours(
              String(internData.internship.weeklyTargetHours)
            );
          }
        }
      } catch (err) {
        if (!cancelled) {
          setLoadError(
            err instanceof Error ? err.message : "Gagal memuat data onboarding."
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void loadInitialData();
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleSaveProfile(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setProfileError(null);
    setSavingProfile(true);
    try {
      const res = await fetch("/api/internship", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          companyName,
          roleTitle,
          supervisorName: supervisorName || null,
          startDate,
          endDate: endDate || null,
          weeklyTargetHours: Number(weeklyTargetHours),
          timezone,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setProfileError(data.error ?? "Gagal menyimpan profil magang.");
        return;
      }
      toast("Profil magang tersimpan.");
      setStep(2);
    } catch {
      setProfileError("Tidak dapat terhubung ke server.");
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleFinishOnboarding() {
    setCompleting(true);
    try {
      const res = await fetch("/api/internship", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ completeOnboarding: true }),
      });
      if (!res.ok) {
        toast.error("Gagal menyelesaikan onboarding. Silakan coba lagi.");
        return;
      }
      router.push("/");
    } catch {
      toast.error("Tidak dapat terhubung ke server.");
    } finally {
      setCompleting(false);
    }
  }

  const githubAccount = accounts.find((a) => a.provider === "github");
  const githubConnected =
    githubAccount?.status === "connected" && !pendingUnlink.github;
  const githubNeedsRelink =
    githubAccount?.status === "needs_relink" && !pendingUnlink.github;

  const googleAccount = accounts.find((a) => a.provider === "google");
  const googleConnected =
    googleAccount?.status === "connected" && !pendingUnlink.google;
  const googleNeedsRelink =
    googleAccount?.status === "needs_relink" && !pendingUnlink.google;

  const steps: Array<{ id: WizardStep; label: string }> = [
    { id: 1, label: "1. Profil Magang" },
    { id: 2, label: "2. Tautan GitHub" },
    { id: 3, label: "3. Tautan Google" },
  ];

  return (
    <section className="mt-8 grid gap-6">
      <nav
        aria-label="Langkah onboarding"
        className="grid grid-cols-1 gap-2 sm:grid-cols-3"
      >
        {steps.map((item) => {
          const isCurrent = step === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setStep(item.id)}
              aria-current={isCurrent ? "step" : undefined}
              className={`min-h-[44px] px-4 text-left text-xs uppercase tracking-[0.14em] font-medium border transition-colors ${
                isCurrent
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-surface text-on-surface hover:bg-surface-low"
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>

      {githubNotice === "connected" && (
        <div
          role="status"
          className="rounded-[var(--radius-card)] border border-border bg-surface-low px-5 py-4 text-sm text-on-surface"
        >
          Akun GitHub berhasil ditautkan dengan izin metadata saja (
          <code>read:user public_repo</code>).
        </div>
      )}

      {githubNotice === "denied" && (
        <div
          role="alert"
          className="rounded-[var(--radius-card)] bg-error-container px-5 py-4 text-sm text-on-error-container"
        >
          Otorisasi GitHub dibatalkan. Anda dapat mencoba menautkan kembali
          kapan saja.
        </div>
      )}

      {googleNotice === "connected" && (
        <div
          role="status"
          className="rounded-[var(--radius-card)] border border-border bg-surface-low px-5 py-4 text-sm text-on-surface"
        >
          Akun Google berhasil ditautkan dengan izin metadata Calendar &amp;
          Drive (tanpa akses Gmail).
        </div>
      )}

      {googleNotice === "denied" && (
        <div
          role="alert"
          className="rounded-[var(--radius-card)] bg-error-container px-5 py-4 text-sm text-on-error-container"
        >
          Otorisasi Google dibatalkan. Anda dapat mencoba menautkan kembali
          kapan saja.
        </div>
      )}

      {googleNotice === "error" && (
        <div
          role="alert"
          className="rounded-[var(--radius-card)] bg-error-container px-5 py-4 text-sm text-on-error-container"
        >
          Penautan Google gagal diproses. Silakan coba menautkan kembali.
        </div>
      )}

      {loadError && (
        <div
          role="alert"
          className="rounded-[var(--radius-card)] bg-error-container px-5 py-4 text-sm text-on-error-container"
        >
          {loadError}
        </div>
      )}

      {step === 1 && (
        <form
          onSubmit={handleSaveProfile}
          className="rounded-[var(--radius-card)] border border-border bg-surface-low p-6 grid gap-5"
        >
          <div>
            <p className="text-[11px] uppercase tracking-[0.16em] text-on-surface-variant">
              Langkah 1 dari 3
            </p>
            <h2 className="font-serif text-xl text-on-surface mt-1">
              Profil Magang &amp; Target Jam Mingguan
            </h2>
            <p className="text-sm text-on-surface-variant mt-1.5 leading-relaxed">
              Digunakan untuk header laporan logbook dan evaluasi sinyal
              kepadatan sesuai zona waktu Anda.
            </p>
          </div>

          {profileError && (
            <div
              role="alert"
              className="bg-error-container px-4 py-3 text-sm text-on-error-container"
            >
              {profileError}
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <label
                htmlFor="companyName"
                className="text-xs font-medium text-on-surface"
              >
                Nama perusahaan / instansi
              </label>
              <input
                id="companyName"
                type="text"
                required
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                placeholder="Contoh: PT Prolog Nusantara"
                className="min-h-[44px] rounded-none border border-border bg-surface px-3.5 text-sm text-on-surface placeholder:text-on-surface-variant focus:border-on-surface"
              />
            </div>

            <div className="grid gap-1.5">
              <label
                htmlFor="roleTitle"
                className="text-xs font-medium text-on-surface"
              >
                Posisi / peran magang
              </label>
              <input
                id="roleTitle"
                type="text"
                required
                value={roleTitle}
                onChange={(e) => setRoleTitle(e.target.value)}
                placeholder="Contoh: Software Engineering Intern"
                className="min-h-[44px] rounded-none border border-border bg-surface px-3.5 text-sm text-on-surface placeholder:text-on-surface-variant focus:border-on-surface"
              />
            </div>

            <div className="grid gap-1.5">
              <label
                htmlFor="supervisorName"
                className="text-xs font-medium text-on-surface"
              >
                Nama pembimbing (opsional)
              </label>
              <input
                id="supervisorName"
                type="text"
                value={supervisorName}
                onChange={(e) => setSupervisorName(e.target.value)}
                placeholder="Hanya untuk header dokumen export"
                className="min-h-[44px] rounded-none border border-border bg-surface px-3.5 text-sm text-on-surface placeholder:text-on-surface-variant focus:border-on-surface"
              />
            </div>

            <div className="grid gap-1.5">
              <label
                htmlFor="weeklyTargetHours"
                className="text-xs font-medium text-on-surface"
              >
                Target jam per minggu
              </label>
              <input
                id="weeklyTargetHours"
                type="number"
                min={1}
                max={100}
                required
                value={weeklyTargetHours}
                onChange={(e) => setWeeklyTargetHours(e.target.value)}
                className="min-h-[44px] rounded-none border border-border bg-surface px-3.5 text-sm text-on-surface focus:border-on-surface"
              />
            </div>

            <div className="grid gap-1.5">
              <label
                htmlFor="startDate"
                className="text-xs font-medium text-on-surface"
              >
                Tanggal mulai
              </label>
              <input
                id="startDate"
                type="date"
                required
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="min-h-[44px] rounded-none border border-border bg-surface px-3.5 text-sm text-on-surface focus:border-on-surface"
              />
            </div>

            <div className="grid gap-1.5">
              <label
                htmlFor="endDate"
                className="text-xs font-medium text-on-surface"
              >
                Tanggal selesai (opsional)
              </label>
              <input
                id="endDate"
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="min-h-[44px] rounded-none border border-border bg-surface px-3.5 text-sm text-on-surface focus:border-on-surface"
              />
            </div>
          </div>

          <div className="grid gap-1.5 max-w-sm">
            <label
              htmlFor="timezone"
              className="text-xs font-medium text-on-surface"
            >
              Zona waktu
            </label>
            <select
              id="timezone"
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
              className="min-h-[44px] rounded-none border border-border bg-surface px-3.5 text-sm text-on-surface focus:border-on-surface"
            >
              {TIMEZONE_OPTIONS.map((tz) => (
                <option key={tz.value} value={tz.value}>
                  {tz.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="submit"
              disabled={savingProfile}
              className="inline-flex items-center justify-center rounded-none bg-primary px-6 min-h-[44px] text-xs uppercase tracking-[0.12em] font-medium text-primary-foreground hover:opacity-85 transition-opacity disabled:opacity-50"
            >
              {savingProfile ? "Menyimpan..." : "Simpan & Lanjut ke GitHub"}
            </button>
          </div>
        </form>
      )}

      {step === 2 && (
        <div className="rounded-[var(--radius-card)] border border-border bg-surface-low p-6 grid gap-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-[11px] uppercase tracking-[0.16em] text-on-surface-variant">
                Langkah 2 dari 3
              </p>
              <h2 className="font-serif text-xl text-on-surface mt-1 flex items-center gap-2.5">
                <GitHubIcon className="h-5 w-5 shrink-0 text-on-surface" />
                <span>Tautan GitHub</span>
              </h2>
              <p className="text-sm text-on-surface-variant mt-1.5 max-w-lg leading-relaxed">
                Hanya membaca metadata commit, pull request, dan issue pada
                repository publik terpilih (tanpa diff kode).
              </p>
              <div className="mt-3 text-xs font-medium">
                {loading ? (
                  <span className="text-on-surface-variant">
                    Memeriksa status...
                  </span>
                ) : pendingUnlink.github ? (
                  <span className="text-on-surface-variant">
                    Memutuskan tautan dalam 5 detik...
                  </span>
                ) : githubConnected ? (
                  <span className="inline-flex items-center border border-border bg-surface px-2.5 py-1 text-on-surface">
                    Terhubung: @{githubAccount.providerUsername ?? "github"}
                  </span>
                ) : githubNeedsRelink ? (
                  <span className="inline-flex items-center bg-error-container px-2.5 py-1 text-on-error-container">
                    Perlu taut ulang
                  </span>
                ) : (
                  <span className="text-on-surface-variant">Belum ditaut</span>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <a
                href="/api/oauth/github/start?next=/onboarding"
                className="inline-flex shrink-0 items-center justify-center gap-2.5 rounded-none bg-primary px-6 min-h-[44px] text-xs uppercase tracking-[0.12em] font-medium text-primary-foreground hover:opacity-85 transition-opacity"
              >
                <GitHubIcon className="h-4 w-4 shrink-0" />
                <span>
                  {githubConnected
                    ? "Taut Ulang GitHub"
                    : githubNeedsRelink
                      ? "Taut Ulang Sekarang"
                      : "Tautkan GitHub"}
                </span>
              </a>

              {(githubConnected || githubNeedsRelink) && (
                <button
                  type="button"
                  onClick={() =>
                    scheduleUnlink("github", {
                      onCommitted: () => {
                        setAccounts((prev) =>
                          prev.filter((a) => a.provider !== "github")
                        );
                      },
                    })
                  }
                  className="inline-flex shrink-0 items-center justify-center rounded-none border border-border bg-surface px-4 min-h-[44px] text-xs uppercase tracking-[0.12em] font-medium text-on-surface hover:bg-surface-high transition-colors"
                >
                  Putuskan tautan
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
            <button
              type="button"
              onClick={() => setStep(1)}
              className="inline-flex items-center justify-center rounded-none border border-border bg-surface px-5 min-h-[44px] text-xs uppercase tracking-[0.12em] font-medium text-on-surface hover:bg-surface-high transition-colors"
            >
              Kembali
            </button>

            <div className="flex flex-wrap items-center gap-3">
              {!githubConnected && (
                <button
                  type="button"
                  onClick={() => setStep(3)}
                  className="inline-flex items-center justify-center rounded-none border border-border bg-surface px-5 min-h-[44px] text-xs uppercase tracking-[0.12em] font-medium text-on-surface hover:bg-surface-high transition-colors"
                >
                  Lewati dulu
                </button>
              )}
              {githubConnected && (
                <button
                  type="button"
                  onClick={() => setStep(3)}
                  className="inline-flex items-center justify-center rounded-none bg-primary px-6 min-h-[44px] text-xs uppercase tracking-[0.12em] font-medium text-primary-foreground hover:opacity-85 transition-opacity"
                >
                  Lanjut ke Google
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {step === 3 && (
        <div className="rounded-[var(--radius-card)] border border-border bg-surface-low p-6 grid gap-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-[11px] uppercase tracking-[0.16em] text-on-surface-variant">
                Langkah 3 dari 3
              </p>
              <h2 className="font-serif text-xl text-on-surface mt-1 flex items-center gap-2.5">
                <GoogleIcon className="h-5 w-5 shrink-0" />
                <span>Tautan Google Calendar &amp; Drive</span>
              </h2>
              <p className="text-sm text-on-surface-variant mt-1.5 max-w-lg leading-relaxed">
                Hanya membaca jadwal Calendar dan metadata file Drive (tanpa isi
                file dan nol akses Gmail).
              </p>
              <div className="mt-3 text-xs font-medium">
                {loading ? (
                  <span className="text-on-surface-variant">
                    Memeriksa status...
                  </span>
                ) : pendingUnlink.google ? (
                  <span className="text-on-surface-variant">
                    Memutuskan tautan dalam 5 detik...
                  </span>
                ) : googleConnected ? (
                  <span className="inline-flex items-center border border-border bg-surface px-2.5 py-1 text-on-surface">
                    Terhubung: {googleAccount.providerUsername ?? "google"}
                  </span>
                ) : googleNeedsRelink ? (
                  <span className="inline-flex items-center bg-error-container px-2.5 py-1 text-on-error-container">
                    Perlu taut ulang
                  </span>
                ) : (
                  <span className="text-on-surface-variant">Belum ditaut</span>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <a
                href="/api/oauth/google/start?next=/onboarding"
                className="inline-flex shrink-0 items-center justify-center gap-2.5 rounded-none bg-primary px-6 min-h-[44px] text-xs uppercase tracking-[0.12em] font-medium text-primary-foreground hover:opacity-85 transition-opacity"
              >
                <GoogleIcon className="h-4 w-4 shrink-0" />
                <span>
                  {googleConnected
                    ? "Taut Ulang Google"
                    : googleNeedsRelink
                      ? "Taut Ulang Sekarang"
                      : "Tautkan Google"}
                </span>
              </a>

              {(googleConnected || googleNeedsRelink) && (
                <button
                  type="button"
                  onClick={() =>
                    scheduleUnlink("google", {
                      onCommitted: () => {
                        setAccounts((prev) =>
                          prev.filter((a) => a.provider !== "google")
                        );
                      },
                    })
                  }
                  className="inline-flex shrink-0 items-center justify-center rounded-none border border-border bg-surface px-4 min-h-[44px] text-xs uppercase tracking-[0.12em] font-medium text-on-surface hover:bg-surface-high transition-colors"
                >
                  Putuskan tautan
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
            <button
              type="button"
              onClick={() => setStep(2)}
              className="inline-flex items-center justify-center rounded-none border border-border bg-surface px-5 min-h-[44px] text-xs uppercase tracking-[0.12em] font-medium text-on-surface hover:bg-surface-high transition-colors"
            >
              Kembali
            </button>

            <div className="flex flex-wrap items-center gap-3">
              {!googleConnected && (
                <button
                  type="button"
                  disabled={completing}
                  onClick={handleFinishOnboarding}
                  className="inline-flex items-center justify-center rounded-none border border-border bg-surface px-5 min-h-[44px] text-xs uppercase tracking-[0.12em] font-medium text-on-surface hover:bg-surface-high transition-colors disabled:opacity-50"
                >
                  {completing ? "Menyelesaikan..." : "Lewati dulu"}
                </button>
              )}
              {googleConnected && (
                <button
                  type="button"
                  disabled={completing}
                  onClick={handleFinishOnboarding}
                  className="inline-flex items-center justify-center rounded-none bg-primary px-6 min-h-[44px] text-xs uppercase tracking-[0.12em] font-medium text-primary-foreground hover:opacity-85 transition-opacity disabled:opacity-50"
                >
                  {completing ? "Menyelesaikan..." : "Selesai & ke Draf Hari Ini"}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 pt-2 text-xs text-on-surface-variant">
        <Link
          href="/pengaturan"
          className="underline underline-offset-4 hover:text-on-surface"
        >
          Atur allowlist repository GitHub di Pengaturan
        </Link>
        <Link
          href="/"
          className="underline underline-offset-4 hover:text-on-surface"
        >
          Ke Draf Hari Ini
        </Link>
      </div>
    </section>
  );
}

export default function OnboardingPage() {
  return (
    <AppShell>
      <header className="border-b border-border pb-6">
        <p className="text-[11px] uppercase tracking-[0.16em] text-on-surface-variant">
          Pengaturan Awal
        </p>
        <h1 className="type-expressive-title text-3xl sm:text-4xl text-on-surface mt-1">
          Onboarding &amp; <span className="italic">Tautan Akun</span>
        </h1>
        <p className="text-sm text-on-surface-variant mt-2">
          Lengkapi profil magang dan tautkan GitHub serta Google (Calendar dan
          metadata Drive, tanpa Gmail). Semua tautan bersifat opsional dan dapat
          dilewati dulu.
        </p>
      </header>

      <Suspense
        fallback={
          <p className="mt-8 text-sm text-on-surface-variant">
            Memuat status onboarding...
          </p>
        }
      >
        <OnboardingContent />
      </Suspense>
    </AppShell>
  );
}
