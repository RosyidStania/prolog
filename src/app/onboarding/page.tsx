"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { PrologLogo } from "@/components/prolog-logo";
import { GitHubIcon, GoogleIcon } from "@/components/provider-icons";
import { ThemeToggle } from "@/components/theme-toggle";
import { useUnlinkAccount } from "@/hooks/use-unlink-account";

type LinkedAccountSummary = {
  id: string;
  provider: "github" | "google";
  accountLabel: string;
  status: "connected" | "needs_relink" | "disconnected";
  scopes: string[];
  updatedAt: string;
};

type RepoItem = {
  id: number;
  fullName: string;
  name: string;
  owner: string;
  ownerType: "User" | "Organization";
  isPrivate: boolean;
  description: string | null;
  updatedAt: string | null;
};

type InternshipProfile = {
  companyName: string;
  position: string;
  supervisorName: string | null;
  startDate: string;
  endDate: string;
  targetHoursPerWeek: number;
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

function defaultEndIsoDate(): string {
  const dt = new Date();
  dt.setDate(dt.getDate() + 90);
  return dt.toISOString().slice(0, 10);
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

  const [companyName, setCompanyName] = useState("");
  const [position, setPosition] = useState("");
  const [supervisorName, setSupervisorName] = useState("");
  const [startDate, setStartDate] = useState(todayIsoDate);
  const [endDate, setEndDate] = useState(defaultEndIsoDate);
  const [targetHoursPerWeek, setTargetHoursPerWeek] = useState("40");
  const [timezone, setTimezone] = useState("Asia/Jakarta");
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [completing, setCompleting] = useState(false);

  const [githubAccountId, setGithubAccountId] = useState<string | null>(null);
  const [repos, setRepos] = useState<RepoItem[]>([]);
  const [hasPrivateScope, setHasPrivateScope] = useState(false);
  const [selectedRepos, setSelectedRepos] = useState<Set<string>>(new Set());
  const [repoSearch, setRepoSearch] = useState("");
  const [loadingRepos, setLoadingRepos] = useState(false);
  const [reposError, setReposError] = useState<string | null>(null);
  const [savingAllowlist, setSavingAllowlist] = useState(false);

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
            setPosition(internData.internship.position);
            setSupervisorName(internData.internship.supervisorName ?? "");
            setStartDate(internData.internship.startDate);
            setEndDate(internData.internship.endDate);
            setTargetHoursPerWeek(
              String(internData.internship.targetHoursPerWeek)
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
          position,
          supervisorName: supervisorName || null,
          startDate,
          endDate,
          targetHoursPerWeek: Number(targetHoursPerWeek),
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
      router.push("/drafts/today");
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

  useEffect(() => {
    if (!githubConnected) return;

    let cancelled = false;

    async function loadGitHubRepos() {
      await Promise.resolve();
      if (cancelled) return;
      setLoadingRepos(true);
      setReposError(null);

      try {
        const res = await fetch("/api/github/repos", { cache: "no-store" });
        if (cancelled) return;

        if (res.status === 404) {
          setRepos([]);
          return;
        }

        const data = (await res.json().catch(() => ({}))) as {
          accountId?: string;
          repos?: RepoItem[];
          hasPrivateScope?: boolean;
          allowedRepos?: string[];
          error?: string;
        };
        if (cancelled) return;

        if (!res.ok) {
          setReposError(
            data.error ?? "Gagal memuat daftar repository GitHub."
          );
          return;
        }

        setGithubAccountId(data.accountId ?? null);
        setRepos(data.repos ?? []);
        setHasPrivateScope(Boolean(data.hasPrivateScope));
        setSelectedRepos(new Set(data.allowedRepos ?? []));
      } catch {
        if (!cancelled) {
          setReposError("Tidak dapat memuat daftar repository GitHub.");
        }
      } finally {
        if (!cancelled) {
          setLoadingRepos(false);
        }
      }
    }

    void loadGitHubRepos();
    return () => {
      cancelled = true;
    };
  }, [githubConnected]);

  const filteredRepos = useMemo(() => {
    const q = repoSearch.trim().toLowerCase();
    if (!q) return repos;
    return repos.filter(
      (r) =>
        r.fullName.toLowerCase().includes(q) ||
        (r.description ?? "").toLowerCase().includes(q)
    );
  }, [repos, repoSearch]);

  function toggleRepo(fullName: string) {
    setSelectedRepos((prev) => {
      const next = new Set(prev);
      if (next.has(fullName)) next.delete(fullName);
      else next.add(fullName);
      return next;
    });
  }

  async function handleSaveAllowlistAndContinue() {
    setSavingAllowlist(true);
    try {
      const selectedList = Array.from(selectedRepos);
      const repoDetails = repos
        .filter((r) => selectedRepos.has(r.fullName))
        .map((r) => ({
          id: r.id,
          full_name: r.fullName,
          is_private: r.isPrivate,
          owner_type: r.ownerType,
        }));

      const res = await fetch("/api/internship/allowlist", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          ...(githubAccountId ? { accountId: githubAccountId } : {}),
          allowedRepos: selectedList,
          repos: repoDetails,
          privateReposOptIn: hasPrivateScope,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        allowedRepos?: string[];
        error?: string;
      };
      if (!res.ok) {
        toast.error(data.error ?? "Gagal menyimpan pilihan repository.");
        return;
      }
      setSelectedRepos(new Set(data.allowedRepos ?? []));
      toast.success(
        `Allowlist tersimpan (${data.allowedRepos?.length ?? 0} repository aktif).`
      );
      setStep(3);
    } catch {
      toast.error("Tidak dapat terhubung ke server.");
    } finally {
      setSavingAllowlist(false);
    }
  }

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
              className={`min-h-[44px] rounded-[var(--radius-button)] px-4 text-left text-xs font-medium border transition-colors ${
                isCurrent
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-card text-foreground hover:bg-muted"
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
          className="rounded-[var(--radius-card)] border border-border bg-card px-5 py-4 text-sm text-foreground"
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
          className="rounded-[var(--radius-card)] border border-border bg-card px-5 py-4 text-sm text-foreground"
        >
          Akun Google berhasil ditautkan dengan izin metadata Calendar (tanpa
          akses Gmail).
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
          className="rounded-[var(--radius-card)] border border-border bg-card p-6 grid gap-5"
        >
          <div>
            <p className="text-xs font-medium text-muted-foreground">
              Langkah 1 dari 3
            </p>
            <h2 className="text-lg font-semibold text-foreground mt-1">
              Profil Magang &amp; Target Jam Mingguan
            </h2>
            <p className="text-sm text-muted-foreground mt-1 leading-relaxed">
              Digunakan untuk header laporan logbook Excel (.xlsx) dan evaluasi
              sinyal kepadatan sesuai zona waktu Anda.
            </p>
          </div>

          {profileError && (
            <div
              role="alert"
              className="rounded-[var(--radius-button)] bg-error-container px-4 py-3 text-sm text-on-error-container"
            >
              {profileError}
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <label
                htmlFor="companyName"
                className="text-xs font-medium text-foreground"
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
                className="min-h-[44px] rounded-[var(--radius-button)] border border-border bg-background px-3.5 text-sm text-foreground placeholder:text-muted-foreground"
              />
            </div>

            <div className="grid gap-1.5">
              <label
                htmlFor="position"
                className="text-xs font-medium text-foreground"
              >
                Posisi / peran magang
              </label>
              <input
                id="position"
                type="text"
                required
                value={position}
                onChange={(e) => setPosition(e.target.value)}
                placeholder="Contoh: Software Engineering Intern"
                className="min-h-[44px] rounded-[var(--radius-button)] border border-border bg-background px-3.5 text-sm text-foreground placeholder:text-muted-foreground"
              />
            </div>

            <div className="grid gap-1.5">
              <label
                htmlFor="supervisorName"
                className="text-xs font-medium text-foreground"
              >
                Nama pembimbing (opsional)
              </label>
              <input
                id="supervisorName"
                type="text"
                value={supervisorName}
                onChange={(e) => setSupervisorName(e.target.value)}
                placeholder="Hanya untuk header laporan Excel"
                className="min-h-[44px] rounded-[var(--radius-button)] border border-border bg-background px-3.5 text-sm text-foreground placeholder:text-muted-foreground"
              />
            </div>

            <div className="grid gap-1.5">
              <label
                htmlFor="targetHoursPerWeek"
                className="text-xs font-medium text-foreground"
              >
                Target jam per minggu
              </label>
              <input
                id="targetHoursPerWeek"
                type="number"
                min={1}
                max={80}
                required
                value={targetHoursPerWeek}
                onChange={(e) => setTargetHoursPerWeek(e.target.value)}
                className="min-h-[44px] rounded-[var(--radius-button)] border border-border bg-background px-3.5 text-sm text-foreground tabular-nums"
              />
            </div>

            <div className="grid gap-1.5">
              <label
                htmlFor="startDate"
                className="text-xs font-medium text-foreground"
              >
                Tanggal mulai
              </label>
              <input
                id="startDate"
                type="date"
                required
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="min-h-[44px] rounded-[var(--radius-button)] border border-border bg-background px-3.5 text-sm text-foreground tabular-nums"
              />
            </div>

            <div className="grid gap-1.5">
              <label
                htmlFor="endDate"
                className="text-xs font-medium text-foreground"
              >
                Tanggal selesai
              </label>
              <input
                id="endDate"
                type="date"
                required
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="min-h-[44px] rounded-[var(--radius-button)] border border-border bg-background px-3.5 text-sm text-foreground tabular-nums"
              />
            </div>
          </div>

          <div className="grid gap-1.5 max-w-sm">
            <label
              htmlFor="timezone"
              className="text-xs font-medium text-foreground"
            >
              Zona waktu
            </label>
            <select
              id="timezone"
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
              className="min-h-[44px] rounded-[var(--radius-button)] border border-border bg-background px-3.5 text-sm text-foreground"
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
              disabled={savingProfile || completing}
              className="inline-flex items-center justify-center rounded-[var(--radius-button)] bg-primary px-5 min-h-[44px] text-sm font-medium text-primary-foreground hover:opacity-90 transition-opacity disabled:opacity-50 cursor-pointer"
            >
              {savingProfile ? "Menyimpan..." : "Simpan & Lanjut ke GitHub"}
            </button>
            <button
              type="button"
              disabled={savingProfile || completing}
              onClick={handleFinishOnboarding}
              className="inline-flex items-center justify-center rounded-[var(--radius-button)] border border-border bg-background px-4 min-h-[44px] text-sm font-medium text-foreground hover:bg-muted transition-colors disabled:opacity-50 cursor-pointer"
            >
              {completing ? "Membuka..." : "Lewati dulu"}
            </button>
          </div>
        </form>
      )}

      {step === 2 && (
        <div className="rounded-[var(--radius-card)] border border-border bg-card p-6 grid gap-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-xs font-medium text-muted-foreground">
                Langkah 2 dari 3
              </p>
              <h2 className="text-lg font-semibold text-foreground mt-1 flex items-center gap-2.5">
                <GitHubIcon className="h-5 w-5 shrink-0 text-foreground" />
                <span>Tautan GitHub &amp; Pilih Repository</span>
              </h2>
              <p className="text-sm text-muted-foreground mt-1 max-w-lg leading-relaxed">
                Login aplikasi sebelumnya hanya untuk masuk akun. Tautkan GitHub
                di sini agar Prolog bisa menarik judul commit, pull request, dan
                issue dari repository magang yang Anda pilih (tanpa isi kode).
              </p>
              <div className="mt-3 text-xs font-medium">
                {loading ? (
                  <span className="text-muted-foreground">
                    Memeriksa status...
                  </span>
                ) : pendingUnlink.github ? (
                  <span className="text-muted-foreground">
                    Memutuskan tautan dalam 5 detik...
                  </span>
                ) : githubConnected ? (
                  <span className="inline-flex items-center rounded-[var(--radius-pill)] border border-border bg-background px-2.5 py-1 text-foreground">
                    Terhubung: {githubAccount.accountLabel}
                  </span>
                ) : githubNeedsRelink ? (
                  <span className="inline-flex items-center rounded-[var(--radius-pill)] bg-error-container px-2.5 py-1 text-on-error-container">
                    Perlu taut ulang
                  </span>
                ) : (
                  <span className="text-muted-foreground">Belum ditaut</span>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <a
                href="/api/oauth/github/connect?mode=add&next=/onboarding"
                className="inline-flex shrink-0 items-center justify-center gap-2 rounded-[var(--radius-button)] bg-primary px-5 min-h-[44px] text-sm font-medium text-primary-foreground hover:opacity-90 transition-opacity"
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
                        setRepos([]);
                        setGithubAccountId(null);
                        setHasPrivateScope(false);
                        setSelectedRepos(new Set());
                        setReposError(null);
                        setLoadingRepos(false);
                      },
                    })
                  }
                  className="inline-flex shrink-0 items-center justify-center rounded-[var(--radius-button)] border border-border bg-background px-4 min-h-[44px] text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground transition-colors cursor-pointer"
                >
                  Putuskan tautan
                </button>
              )}
            </div>
          </div>

          {githubConnected && (
            <div className="grid gap-4 border-t border-border pt-5">
              <div className="rounded-[var(--radius-button)] border border-border bg-background p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="max-w-lg">
                  <p className="text-xs font-semibold text-foreground">
                    {hasPrivateScope
                      ? "Akses repository privat aktif"
                      : "Tampilkan repository privat (opsional)"}
                  </p>
                  <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                    {hasPrivateScope
                      ? "Repository privat ditandai dengan badge Private. Prolog tetap hanya membaca judul commit dan PR tanpa isi kode."
                      : "Secara bawaan hanya repository publik yang tampil. Aktifkan izin tambahan bila repository magang Anda bersifat privat."}
                  </p>
                </div>
                {!hasPrivateScope && (
                  <a
                    href="/api/oauth/github/connect?mode=upgrade&private=true&next=/onboarding"
                    className="inline-flex shrink-0 items-center justify-center rounded-[var(--radius-button)] border border-border bg-card px-4 min-h-[40px] text-xs font-medium text-foreground hover:bg-muted transition-colors"
                  >
                    Aktifkan repo privat
                  </a>
                )}
              </div>

              {reposError && (
                <div
                  role="alert"
                  className="rounded-[var(--radius-button)] bg-error-container px-4 py-3 text-sm text-on-error-container"
                >
                  {reposError}
                </div>
              )}

              <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                <input
                  type="search"
                  aria-label="Cari repository GitHub"
                  value={repoSearch}
                  onChange={(e) => setRepoSearch(e.target.value)}
                  placeholder="Cari repository (owner/nama)..."
                  className="min-h-[44px] w-full sm:max-w-sm rounded-[var(--radius-button)] border border-border bg-background px-3.5 text-sm text-foreground placeholder:text-muted-foreground"
                />
                <span className="inline-flex shrink-0 items-center self-start sm:self-auto rounded-[var(--radius-pill)] border border-border bg-muted px-3 py-1 text-xs font-medium text-foreground tabular-nums">
                  {selectedRepos.size} dipilih
                </span>
              </div>

              {selectedRepos.size === 0 && !loadingRepos && (
                <p className="rounded-[var(--radius-button)] border border-[var(--signal-border)] bg-[var(--signal-bg)]/40 px-3.5 py-2.5 text-xs text-[var(--signal-fg)]">
                  Pilih minimal 1 repository magang agar commit dan pull request
                  dapat ditarik saat sinkronisasi.
                </p>
              )}

              {loadingRepos ? (
                <p className="text-sm text-muted-foreground">
                  Memuat daftar repository GitHub...
                </p>
              ) : filteredRepos.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Tidak ada repository yang cocok.
                </p>
              ) : (
                <ul className="divide-y divide-border rounded-[var(--radius-button)] border border-border bg-background max-h-72 overflow-y-auto">
                  {filteredRepos.map((repo) => {
                    const checked = selectedRepos.has(repo.fullName);
                    return (
                      <li key={repo.fullName}>
                        <label className="flex items-start gap-3 px-4 py-3 min-h-[44px] cursor-pointer hover:bg-muted/60 transition-colors">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleRepo(repo.fullName)}
                            className="mt-1 h-4 w-4 accent-primary"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-medium text-foreground break-all">
                                {repo.fullName}
                              </span>
                              {repo.isPrivate && (
                                <span className="inline-flex items-center rounded-[var(--radius-pill)] border border-border bg-muted px-2 py-0.5 text-[11px] font-medium text-foreground">
                                  Private
                                </span>
                              )}
                            </div>
                            {repo.description && (
                              <p className="text-xs text-muted-foreground mt-0.5 line-clamp-1">
                                {repo.description}
                              </p>
                            )}
                          </div>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
            <button
              type="button"
              onClick={() => setStep(1)}
              className="inline-flex items-center justify-center rounded-[var(--radius-button)] border border-border bg-background px-4 min-h-[44px] text-sm font-medium text-foreground hover:bg-muted transition-colors cursor-pointer"
            >
              Kembali
            </button>

            <div className="flex flex-wrap items-center gap-3">
              {!githubConnected ? (
                <button
                  type="button"
                  onClick={() => setStep(3)}
                  className="inline-flex items-center justify-center rounded-[var(--radius-button)] border border-border bg-background px-4 min-h-[44px] text-sm font-medium text-foreground hover:bg-muted transition-colors cursor-pointer"
                >
                  Lewati dulu
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={savingAllowlist}
                    onClick={() => setStep(3)}
                    className="inline-flex items-center justify-center rounded-[var(--radius-button)] border border-border bg-background px-4 min-h-[44px] text-sm font-medium text-foreground hover:bg-muted transition-colors disabled:opacity-50 cursor-pointer"
                  >
                    Lewati pilih repo dulu
                  </button>
                  <button
                    type="button"
                    disabled={savingAllowlist}
                    onClick={handleSaveAllowlistAndContinue}
                    className="inline-flex items-center justify-center rounded-[var(--radius-button)] bg-primary px-5 min-h-[44px] text-sm font-medium text-primary-foreground hover:opacity-90 transition-opacity disabled:opacity-50 cursor-pointer"
                  >
                    {savingAllowlist
                      ? "Menyimpan..."
                      : "Simpan Repo & Lanjut ke Google"}
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {step === 3 && (
        <div className="rounded-[var(--radius-card)] border border-border bg-card p-6 grid gap-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-xs font-medium text-muted-foreground">
                Langkah 3 dari 3
              </p>
              <h2 className="text-lg font-semibold text-foreground mt-1 flex items-center gap-2.5">
                <GoogleIcon className="h-5 w-5 shrink-0" />
                <span>Tautan Google Calendar</span>
              </h2>
              <p className="text-sm text-muted-foreground mt-1 max-w-lg leading-relaxed">
                Hanya membaca jadwal Calendar (tanpa isi dokumen dan nol akses
                Gmail).
              </p>
              <div className="mt-3 text-xs font-medium">
                {loading ? (
                  <span className="text-muted-foreground">
                    Memeriksa status...
                  </span>
                ) : pendingUnlink.google ? (
                  <span className="text-muted-foreground">
                    Memutuskan tautan dalam 5 detik...
                  </span>
                ) : googleConnected ? (
                  <span className="inline-flex items-center rounded-[var(--radius-pill)] border border-border bg-background px-2.5 py-1 text-foreground">
                    Terhubung: {googleAccount.accountLabel}
                  </span>
                ) : googleNeedsRelink ? (
                  <span className="inline-flex items-center rounded-[var(--radius-pill)] bg-error-container px-2.5 py-1 text-on-error-container">
                    Perlu taut ulang
                  </span>
                ) : (
                  <span className="text-muted-foreground">Belum ditaut</span>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <a
                href="/api/oauth/google/connect?mode=add&next=/onboarding"
                className="inline-flex shrink-0 items-center justify-center gap-2 rounded-[var(--radius-button)] bg-primary px-5 min-h-[44px] text-sm font-medium text-primary-foreground hover:opacity-90 transition-opacity"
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
                  className="inline-flex shrink-0 items-center justify-center rounded-[var(--radius-button)] border border-border bg-background px-4 min-h-[44px] text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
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
              className="inline-flex items-center justify-center rounded-[var(--radius-button)] border border-border bg-background px-4 min-h-[44px] text-sm font-medium text-foreground hover:bg-muted transition-colors"
            >
              Kembali
            </button>

            <div className="flex flex-wrap items-center gap-3">
              {!googleConnected && (
                <button
                  type="button"
                  disabled={completing}
                  onClick={handleFinishOnboarding}
                  className="inline-flex items-center justify-center rounded-[var(--radius-button)] border border-border bg-background px-4 min-h-[44px] text-sm font-medium text-foreground hover:bg-muted transition-colors disabled:opacity-50"
                >
                  {completing ? "Menyelesaikan..." : "Lewati dulu"}
                </button>
              )}
              {googleConnected && (
                <button
                  type="button"
                  disabled={completing}
                  onClick={handleFinishOnboarding}
                  className="inline-flex items-center justify-center rounded-[var(--radius-button)] bg-primary px-5 min-h-[44px] text-sm font-medium text-primary-foreground hover:opacity-90 transition-opacity disabled:opacity-50"
                >
                  {completing ? "Menyelesaikan..." : "Selesai & ke Draf Hari Ini"}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

    </section>
  );
}

export default function OnboardingPage() {
  return (
    <main className="min-h-screen bg-background text-foreground px-4 py-8 sm:py-12">
      <div className="w-full max-w-2xl mx-auto">
        <div className="flex items-center justify-between mb-6">
          <div className="inline-flex items-center gap-2.5 text-foreground">
            <PrologLogo className="h-7 w-auto" />
            <span className="text-base font-semibold tracking-tight">
              Prolog
            </span>
          </div>
          <ThemeToggle compact />
        </div>

        <header className="border-b border-border pb-6">
          <p className="text-xs font-medium text-muted-foreground">
            Pengaturan Awal
          </p>
          <h1 className="type-expressive-title text-2xl sm:text-3xl text-foreground mt-1">
            Siapkan Akun Prolog Anda
          </h1>
          <p className="text-sm text-muted-foreground mt-1.5 leading-relaxed">
            Masuk aplikasi hanya memverifikasi identitas Anda. Di sini Anda
            dapat mengisi profil magang dan menautkan sumber aktivitas dari
            GitHub atau Google Calendar (hanya judul &amp; waktu, tanpa isi kode
            dan nol akses Gmail). Semua tautan bersifat opsional dan dapat
            dilewati dulu.
          </p>
        </header>

        <Suspense
          fallback={
            <p className="mt-8 text-sm text-muted-foreground">
              Memuat status onboarding...
            </p>
          }
        >
          <OnboardingContent />
        </Suspense>
      </div>
    </main>
  );
}
