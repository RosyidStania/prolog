"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import { Search } from "lucide-react";
import { toast } from "sonner";
import { ScrollReveal } from "@/components/landing/scroll-reveal";
import {
  GitHubIcon,
  GoogleIcon,
  JiraIcon,
  SupabaseIcon,
  VercelIcon,
} from "@/components/provider-icons";
import {
  PatConnectCard,
  ProviderSourceRoutingPanel,
} from "@/components/provider-source-routing-panel";
import { StudioDatePickerButton } from "@/components/studio/studio-date-picker-button";
import { StudioPageHeader } from "@/components/studio/studio-page-header";
import { StudioPublicHeader } from "@/components/studio/studio-public-header";
import { StudioSelect } from "@/components/studio/studio-select";
import type { GoogleSourceConfig, ProviderSourceConfig } from "@/db/schema";
import { useUnlinkAccount, type OAuthProvider } from "@/hooks/use-unlink-account";
import { cn } from "@/lib/utils";

type LinkedAccountSummary = {
  id: string;
  provider: OAuthProvider;
  accountLabel: string;
  status: "connected" | "needs_relink" | "disconnected";
  scopes: string[];
  sourceConfig?: ProviderSourceConfig | null;
  updatedAt: string;
};

function asGoogleConfig(
  cfg: ProviderSourceConfig | null | undefined
): GoogleSourceConfig | null {
  if (cfg && "calendar_enabled" in cfg) {
    return cfg;
  }
  return null;
}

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

const STUDIO_INPUT_CLASS =
  "min-h-[44px] rounded-md border border-border bg-background px-3.5 text-sm text-foreground placeholder:text-text-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

function defaultEndIsoDate(): string {
  const dt = new Date();
  dt.setDate(dt.getDate() + 90);
  return dt.toISOString().slice(0, 10);
}

function renderAccountStatusBadge(isRelink: boolean) {
  if (isRelink) {
    return (
      <span className="inline-flex items-center rounded border border-border bg-error-container px-2 py-0.5 font-mono text-[11px] font-medium text-on-error-container">
        Perlu taut ulang
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded border border-[var(--badge-emerald-border)] bg-[var(--badge-emerald-bg)] px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--badge-emerald-fg)]">
      Terhubung
    </span>
  );
}

function OnboardingSkeleton() {
  return (
    <section className="mt-8 grid gap-6 animate-pulse" aria-hidden="true">
      <div className="h-12 rounded-lg border border-border bg-surface-subtle" />
      <div className="h-96 rounded-xl border border-border bg-surface-subtle p-6 space-y-5">
        <div className="h-5 w-48 rounded bg-surface-active" />
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="h-11 rounded-md bg-background border border-border" />
          <div className="h-11 rounded-md bg-background border border-border" />
          <div className="h-11 rounded-md bg-background border border-border" />
          <div className="h-11 rounded-md bg-background border border-border" />
        </div>
      </div>
    </section>
  );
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

  const [selectedGithubAccountId, setSelectedGithubAccountId] = useState<
    string | null
  >(null);
  const [repos, setRepos] = useState<RepoItem[]>([]);
  const [hasPrivateScope, setHasPrivateScope] = useState(false);
  const [selectedRepos, setSelectedRepos] = useState<Set<string>>(new Set());
  const [repoSearch, setRepoSearch] = useState("");
  const [loadingRepos, setLoadingRepos] = useState(false);
  const [reposError, setReposError] = useState<string | null>(null);
  const [savingAllowlist, setSavingAllowlist] = useState(false);
  const [savingGoogleAccountId, setSavingGoogleAccountId] = useState<
    string | null
  >(null);

  const { pendingUnlink, pendingUnlinkById, scheduleUnlink } =
    useUnlinkAccount();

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
        setProfileError(data.error ?? "Gagal menyimpan profil.");
        return;
      }
      toast("Profil tersimpan.");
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

  const githubAccounts = useMemo(
    () =>
      accounts.filter(
        (a) =>
          a.provider === "github" &&
          !pendingUnlink.github &&
          !pendingUnlinkById[a.id]
      ),
    [accounts, pendingUnlink.github, pendingUnlinkById]
  );

  const googleAccounts = useMemo(
    () =>
      accounts.filter(
        (a) =>
          a.provider === "google" &&
          !pendingUnlink.google &&
          !pendingUnlinkById[a.id]
      ),
    [accounts, pendingUnlink.google, pendingUnlinkById]
  );

  const extraProviderAccounts = useMemo(
    () => ({
      vercel: accounts.filter(
        (a) =>
          a.provider === "vercel" &&
          !pendingUnlink.vercel &&
          !pendingUnlinkById[a.id]
      ),
      supabase: accounts.filter(
        (a) =>
          a.provider === "supabase" &&
          !pendingUnlink.supabase &&
          !pendingUnlinkById[a.id]
      ),
      jira: accounts.filter(
        (a) =>
          a.provider === "jira" &&
          !pendingUnlink.jira &&
          !pendingUnlinkById[a.id]
      ),
    }),
    [
      accounts,
      pendingUnlink.vercel,
      pendingUnlink.supabase,
      pendingUnlink.jira,
      pendingUnlinkById,
    ]
  );

  async function reloadAccounts() {
    const res = await fetch("/api/linked-accounts", { cache: "no-store" });
    if (!res.ok) return;
    const data = (await res.json()) as { accounts?: LinkedAccountSummary[] };
    setAccounts(data.accounts ?? []);
  }

  const connectedGithubAccounts = useMemo(
    () => githubAccounts.filter((a) => a.status === "connected"),
    [githubAccounts]
  );

  const activeGithubAccount = useMemo(
    () =>
      connectedGithubAccounts.find((a) => a.id === selectedGithubAccountId) ??
      connectedGithubAccounts[0] ??
      null,
    [connectedGithubAccounts, selectedGithubAccountId]
  );

  const activeGithubAccountId = activeGithubAccount?.id ?? null;
  const githubConnected = connectedGithubAccounts.length > 0;
  const googleConnected = googleAccounts.some((a) => a.status === "connected");

  useEffect(() => {
    if (!activeGithubAccountId) return;

    let cancelled = false;

    async function loadGitHubRepos(accountId: string) {
      await Promise.resolve();
      if (cancelled) return;
      setLoadingRepos(true);
      setReposError(null);

      try {
        const res = await fetch(
          `/api/github/repos?accountId=${encodeURIComponent(accountId)}`,
          { cache: "no-store" }
        );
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

    void loadGitHubRepos(activeGithubAccountId);
    return () => {
      cancelled = true;
    };
  }, [activeGithubAccountId]);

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
    if (!activeGithubAccountId) {
      setStep(3);
      return;
    }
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
          accountId: activeGithubAccountId,
          allowedRepos: selectedList,
          repos: repoDetails,
          privateReposOptIn: hasPrivateScope,
          resyncFullHistory: true,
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
      const savedCount = data.allowedRepos?.length ?? 0;
      setSelectedRepos(new Set(data.allowedRepos ?? []));
      if (savedCount > 0) {
        void fetch("/api/sync", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ sources: ["github"] }),
        }).catch(() => null);
        toast.success(
          `Pilihan repository tersimpan (${savedCount} aktif). Riwayat commit mulai ditarik otomatis.`
        );
      } else {
        toast.success("Pilihan repository tersimpan (0 aktif).");
      }
      setStep(3);
    } catch {
      toast.error("Tidak dapat terhubung ke server.");
    } finally {
      setSavingAllowlist(false);
    }
  }

  async function handleToggleGoogleSource(
    acc: LinkedAccountSummary,
    patch: { calendarEnabled?: boolean; driveEnabled?: boolean }
  ) {
    const current = asGoogleConfig(acc.sourceConfig) ?? {
      calendar_enabled: true,
      selected_calendar_ids: ["primary"],
      drive_enabled: false,
      selected_drive_folder_ids: [],
    };
    const nextCalendar = patch.calendarEnabled ?? current.calendar_enabled;
    const nextDrive = patch.driveEnabled ?? current.drive_enabled;

    setSavingGoogleAccountId(acc.id);
    try {
      const res = await fetch("/api/linked-accounts", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          accountId: acc.id,
          calendarEnabled: nextCalendar,
          selectedCalendarIds: current.selected_calendar_ids,
          driveEnabled: nextDrive,
          selectedDriveFolderIds: current.selected_drive_folder_ids,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        account?: LinkedAccountSummary;
        error?: string;
      };
      if (!res.ok || !data.account) {
        toast.error(data.error ?? "Gagal memperbarui sumber Google.");
        return;
      }
      setAccounts((prev) =>
        prev.map((item) => (item.id === acc.id ? data.account! : item))
      );
      toast.success(`Sumber aktivitas ${acc.accountLabel} diperbarui.`);
    } catch {
      toast.error("Tidak dapat terhubung ke server.");
    } finally {
      setSavingGoogleAccountId(null);
    }
  }

  const steps: Array<{ id: WizardStep; label: string }> = [
    { id: 1, label: "1. Profil Kerja" },
    { id: 2, label: "2. Tautan GitHub" },
    { id: 3, label: "3. Tautan Google" },
  ];

  return (
    <section className="mt-8 grid gap-6">
      {/* Geiger Studio 3-step segmented horizontal stepper */}
      <nav aria-label="Langkah onboarding">
        <div className="sm:hidden flex items-center justify-between gap-2 rounded-lg border border-border bg-surface-subtle p-1.5 pl-3">
          <div className="min-w-0">
            <p className="text-[11px] font-mono uppercase tracking-wider text-text-secondary tabular-nums">
              Langkah {step} dari 3
            </p>
            <p className="text-xs font-semibold text-foreground truncate">
              {steps.find((item) => item.id === step)?.label}
            </p>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {steps.map((item) => {
              const isCurrent = step === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setStep(item.id)}
                  aria-current={isCurrent ? "step" : undefined}
                  aria-label={item.label}
                  className={cn(
                    "min-h-[44px] min-w-[44px] rounded-md text-xs font-mono font-semibold border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer",
                    isCurrent
                      ? "border-border bg-card text-foreground"
                      : "border-transparent bg-transparent text-muted-foreground hover:bg-surface-hover hover:text-foreground"
                  )}
                >
                  {item.id}
                </button>
              );
            })}
          </div>
        </div>

        <div className="hidden sm:grid sm:grid-cols-3 rounded-lg border border-border bg-surface-subtle p-1 gap-1">
          {steps.map((item) => {
            const isCurrent = step === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setStep(item.id)}
                aria-current={isCurrent ? "step" : undefined}
                className={cn(
                  "min-h-[44px] rounded-md border px-4 text-left text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer",
                  isCurrent
                    ? "border-border bg-card text-foreground font-semibold"
                    : "border-transparent text-muted-foreground hover:bg-surface-hover hover:text-foreground"
                )}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </nav>

      {githubNotice === "connected" && (
        <div
          role="status"
          className="rounded-xl border border-[var(--badge-emerald-border)] bg-[var(--badge-emerald-bg)] px-5 py-3.5 text-sm text-[var(--badge-emerald-fg)]"
        >
          Akun GitHub berhasil ditautkan (hanya membaca judul commit &amp; PR,
          tanpa isi kode).
        </div>
      )}

      {githubNotice === "denied" && (
        <div
          role="alert"
          className="rounded-xl border border-destructive/30 bg-error-container px-5 py-3.5 text-sm text-on-error-container"
        >
          Otorisasi GitHub dibatalkan. Anda dapat mencoba menautkan kembali
          kapan saja.
        </div>
      )}

      {googleNotice === "connected" && (
        <div
          role="status"
          className="rounded-xl border border-[var(--badge-emerald-border)] bg-[var(--badge-emerald-bg)] px-5 py-3.5 text-sm text-[var(--badge-emerald-fg)]"
        >
          Akun Google berhasil ditautkan untuk Calendar &amp; Drive (tanpa
          mengunduh isi dokumen dan nol akses Gmail).
        </div>
      )}

      {googleNotice === "denied" && (
        <div
          role="alert"
          className="rounded-xl border border-destructive/30 bg-error-container px-5 py-3.5 text-sm text-on-error-container"
        >
          Otorisasi Google dibatalkan. Anda dapat mencoba menautkan kembali
          kapan saja.
        </div>
      )}

      {googleNotice === "error" && (
        <div
          role="alert"
          className="rounded-xl border border-destructive/30 bg-error-container px-5 py-3.5 text-sm text-on-error-container"
        >
          Penautan Google gagal diproses. Silakan coba menautkan kembali.
        </div>
      )}

      {loadError && (
        <div
          role="alert"
          className="rounded-xl border border-destructive/30 bg-error-container px-5 py-3.5 text-sm text-on-error-container"
        >
          {loadError}
        </div>
      )}

      {step === 1 && (
        <form
          onSubmit={handleSaveProfile}
          className="rounded-xl border border-border bg-surface-subtle p-5 sm:p-6 grid gap-5"
        >
          <div className="border-b border-border pb-4">
            <p className="font-mono text-[11px] font-medium uppercase tracking-wider text-text-secondary">
              Langkah 1 dari 3
            </p>
            <h2 className="text-lg font-semibold tracking-tight text-foreground mt-1">
              Profil Kerja &amp; Target Jam Mingguan
            </h2>
            <p className="text-xs sm:text-sm text-muted-foreground mt-1 leading-relaxed">
              Digunakan untuk header laporan Excel (.xlsx) dan evaluasi
              sinyal kepadatan sesuai zona waktu Anda.
            </p>
          </div>

          {profileError && (
            <div
              role="alert"
              className="rounded-md border border-destructive/30 bg-error-container px-4 py-3 text-sm text-on-error-container"
            >
              {profileError}
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <label
                htmlFor="companyName"
                className="text-[11px] font-medium uppercase tracking-wider text-text-secondary"
              >
                Organisasi / Tim
              </label>
              <input
                id="companyName"
                type="text"
                required
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                placeholder="Contoh: Tim Produk / PT Prolog"
                className={STUDIO_INPUT_CLASS}
              />
            </div>

            <div className="grid gap-1.5">
              <label
                htmlFor="position"
                className="text-[11px] font-medium uppercase tracking-wider text-text-secondary"
              >
                Peran / Posisi
              </label>
              <input
                id="position"
                type="text"
                required
                value={position}
                onChange={(e) => setPosition(e.target.value)}
                placeholder="Contoh: Software Engineer"
                className={STUDIO_INPUT_CLASS}
              />
            </div>

            <div className="grid gap-1.5">
              <label
                htmlFor="supervisorName"
                className="text-[11px] font-medium uppercase tracking-wider text-text-secondary"
              >
                Penanggung jawab (opsional)
              </label>
              <input
                id="supervisorName"
                type="text"
                value={supervisorName}
                onChange={(e) => setSupervisorName(e.target.value)}
                placeholder="Hanya untuk header laporan Excel"
                className={STUDIO_INPUT_CLASS}
              />
            </div>

            <div className="grid gap-1.5">
              <label
                htmlFor="targetHoursPerWeek"
                className="text-[11px] font-medium uppercase tracking-wider text-text-secondary"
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
                className={cn(STUDIO_INPUT_CLASS, "tabular-nums")}
              />
            </div>

            <div className="grid gap-1.5">
              <label
                htmlFor="startDate"
                className="text-[11px] font-medium uppercase tracking-wider text-text-secondary"
              >
                Tanggal mulai
              </label>
              <StudioDatePickerButton
                id="startDate"
                fullWidth
                ariaLabel="Pilih tanggal mulai"
                value={startDate}
                rangeStart={startDate}
                rangeEnd={endDate}
                onSelectDate={setStartDate}
              />
            </div>

            <div className="grid gap-1.5">
              <label
                htmlFor="endDate"
                className="text-[11px] font-medium uppercase tracking-wider text-text-secondary"
              >
                Tanggal selesai
              </label>
              <StudioDatePickerButton
                id="endDate"
                fullWidth
                align="right"
                ariaLabel="Pilih tanggal selesai"
                value={endDate}
                rangeStart={startDate}
                rangeEnd={endDate}
                onSelectDate={setEndDate}
              />
            </div>
          </div>

          <div className="grid gap-1.5 max-w-sm">
            <label
              htmlFor="timezone"
              className="text-[11px] font-medium uppercase tracking-wider text-text-secondary"
            >
              Zona waktu
            </label>
            <StudioSelect
              id="timezone"
              ariaLabel="Pilih zona waktu"
              value={timezone}
              options={TIMEZONE_OPTIONS}
              onChange={setTimezone}
            />
          </div>

          <div className="flex flex-wrap items-center gap-3 border-t border-border pt-4">
            <button
              type="submit"
              disabled={savingProfile || completing}
              className="inline-flex items-center justify-center rounded-md bg-primary px-5 min-h-[44px] text-sm font-medium text-primary-foreground hover:opacity-90 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 cursor-pointer"
            >
              {savingProfile ? "Menyimpan..." : "Simpan & Lanjut ke GitHub"}
            </button>
            <button
              type="button"
              disabled={savingProfile || completing}
              onClick={handleFinishOnboarding}
              className="inline-flex items-center justify-center rounded-md border border-border bg-card px-4 min-h-[44px] text-sm font-medium text-foreground hover:bg-surface-hover transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 cursor-pointer"
            >
              {completing ? "Membuka..." : "Lewati dulu"}
            </button>
          </div>
        </form>
      )}

      {step === 2 && (
        <div className="rounded-xl border border-border bg-surface-subtle p-5 sm:p-6 grid gap-6">
          <div className="flex flex-col gap-4 border-b border-border pb-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-border bg-card text-foreground">
                <GitHubIcon className="h-5 w-5" />
              </div>
              <div>
                <p className="font-mono text-[11px] font-medium uppercase tracking-wider text-text-secondary">
                  Langkah 2 dari 3
                </p>
                <h2 className="text-lg font-semibold tracking-tight text-foreground mt-1">
                  Tautan GitHub &amp; Pilih Repository
                </h2>
                <p className="text-xs sm:text-sm text-muted-foreground mt-1 max-w-lg leading-relaxed">
                  Tautkan satu atau lebih akun GitHub agar Prolog dapat menarik
                  judul commit, pull request, dan issue dari repository pilihan
                  Anda (tanpa isi kode).
                </p>
              </div>
            </div>

            <a
              href="/api/oauth/github/connect?mode=add&next=/onboarding"
              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-md bg-primary px-5 min-h-[44px] text-sm font-medium text-primary-foreground hover:opacity-90 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <GitHubIcon className="h-4 w-4 shrink-0" />
              <span>
                {githubAccounts.length > 0
                  ? "+ Tambah Akun GitHub"
                  : "Tautkan GitHub"}
              </span>
            </a>
          </div>

          {loading ? (
            <p className="text-xs text-muted-foreground">
              Memeriksa status tautan GitHub...
            </p>
          ) : githubAccounts.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              Belum ada akun GitHub yang ditautkan.
            </p>
          ) : (
            <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
              {githubAccounts.map((acc) => {
                const isRelink = acc.status === "needs_relink";
                const isActive = activeGithubAccountId === acc.id;
                return (
                  <li
                    key={acc.id}
                    className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-medium text-foreground">
                        {acc.accountLabel}
                      </span>
                      {renderAccountStatusBadge(isRelink)}
                      {connectedGithubAccounts.length > 1 &&
                        acc.status === "connected" && (
                          <button
                            type="button"
                            onClick={() => setSelectedGithubAccountId(acc.id)}
                            className={cn(
                              "inline-flex min-h-[44px] items-center rounded-md border px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer",
                              isActive
                                ? "border-border-strong bg-surface-active text-foreground"
                                : "border-border bg-background text-muted-foreground hover:bg-surface-hover hover:text-foreground"
                            )}
                          >
                            {isActive ? "Sedang dipilih" : "Pilih repo"}
                          </button>
                        )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {isRelink && (
                        <a
                          href="/api/oauth/github/connect?mode=relink&next=/onboarding"
                          className="inline-flex items-center justify-center rounded-md bg-primary px-3.5 min-h-[44px] text-xs font-medium text-primary-foreground hover:opacity-90 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          Taut Ulang Sekarang
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          scheduleUnlink("github", {
                            accountId: acc.id,
                            accountLabel: acc.accountLabel,
                            onCommitted: () => {
                              setAccounts((prev) =>
                                prev.filter((item) => item.id !== acc.id)
                              );
                              if (activeGithubAccountId === acc.id) {
                                setRepos([]);
                                setHasPrivateScope(false);
                                setSelectedRepos(new Set());
                                setReposError(null);
                                setLoadingRepos(false);
                              }
                            },
                          })
                        }
                        className="inline-flex items-center justify-center rounded-md border border-border bg-background px-3.5 min-h-[44px] text-xs font-medium text-muted-foreground hover:bg-surface-hover hover:text-destructive transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                      >
                        Putuskan tautan
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          {githubConnected && (
            <div className="grid gap-4 border-t border-border pt-5">
              <div className="rounded-lg border border-border bg-card p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="max-w-lg">
                  <p className="text-xs font-semibold text-foreground">
                    {hasPrivateScope
                      ? "Akses repository privat aktif"
                      : "Tampilkan repository privat (opsional)"}
                  </p>
                  <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                    {hasPrivateScope
                      ? "Repository privat ditandai dengan badge Private. Prolog tetap hanya membaca judul commit dan PR tanpa isi kode."
                      : "Secara bawaan hanya repository publik yang tampil. Aktifkan izin tambahan bila repository Anda bersifat privat."}
                  </p>
                </div>
                {!hasPrivateScope && (
                  <a
                    href="/api/oauth/github/connect?mode=upgrade&private=true&next=/onboarding"
                    className="inline-flex shrink-0 items-center justify-center rounded-md border border-border bg-background px-4 min-h-[44px] text-xs font-medium text-foreground hover:bg-surface-hover transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    Aktifkan repo privat
                  </a>
                )}
              </div>

              {reposError && (
                <div
                  role="alert"
                  className="rounded-lg border border-destructive/30 bg-error-container px-4 py-3 text-sm text-on-error-container"
                >
                  {reposError}
                </div>
              )}

              <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                <div className="relative w-full sm:max-w-sm">
                  <Search
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-secondary"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    aria-label="Cari repository GitHub"
                    value={repoSearch}
                    onChange={(e) => setRepoSearch(e.target.value)}
                    placeholder="Cari repository (owner/nama)..."
                    className={cn(STUDIO_INPUT_CLASS, "w-full pl-9")}
                  />
                </div>
                <span className="inline-flex shrink-0 min-h-[44px] items-center self-start sm:self-auto rounded-md border border-border bg-card px-3 font-mono text-xs font-medium text-foreground tabular-nums">
                  {selectedRepos.size} dipilih
                </span>
              </div>

              {selectedRepos.size === 0 && !loadingRepos && (
                <p className="rounded-lg border border-[var(--signal-border)] bg-[var(--signal-bg)] px-4 py-3 text-xs text-[var(--signal-fg)]">
                  Pilih minimal 1 repository agar commit dan pull request dapat
                  ditarik saat sinkronisasi.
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
                <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card max-h-72 overflow-y-auto">
                  {filteredRepos.map((repo) => {
                    const checked = selectedRepos.has(repo.fullName);
                    return (
                      <li key={repo.fullName}>
                        <label className="flex items-start gap-3 px-4 py-3 min-h-[44px] cursor-pointer hover:bg-surface-hover transition-colors">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleRepo(repo.fullName)}
                            className="mt-0.5 h-4 w-4 shrink-0 accent-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono text-xs sm:text-sm font-medium text-foreground break-all">
                                {repo.fullName}
                              </span>
                              {repo.isPrivate && (
                                <span className="inline-flex items-center rounded border border-border bg-surface-subtle px-1.5 py-0.5 font-mono text-[10px] font-medium text-text-secondary">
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

          <div className="space-y-4 border-t border-border pt-5">
            <div>
              <h3 className="text-sm font-semibold tracking-tight text-foreground">
                Integrasi DevOps &amp; Manajemen Tugas (Opsional)
              </h3>
              <p className="mt-0.5 text-xs text-muted-foreground leading-relaxed">
                Tautkan Vercel, Supabase, atau Jira Cloud untuk mencatat
                deployment dan progres tugas secara otomatis. Anda dapat
                melewatinya dan mengatur nanti di Pengaturan.
              </p>
            </div>

            <div className="grid gap-3">
              {(
                [
                  {
                    provider: "vercel" as const,
                    label: "Vercel",
                    description: "Deployment READY dan event setup build.",
                    Icon: VercelIcon,
                    supportsPat: true,
                  },
                  {
                    provider: "supabase" as const,
                    label: "Supabase",
                    description: "Migrasi DB, Edge Functions, dan log DDL 24 jam.",
                    Icon: SupabaseIcon,
                    supportsPat: true,
                  },
                  {
                    provider: "jira" as const,
                    label: "Jira Cloud",
                    description:
                      "Transisi isu dan worklog pribadi (*.atlassian.net).",
                    Icon: JiraIcon,
                    supportsPat: false,
                  },
                ] as const
              ).map((item) => {
                const list = extraProviderAccounts[item.provider];
                const Icon = item.Icon;
                return (
                  <div
                    key={item.provider}
                    className="rounded-lg border border-border bg-card p-4 space-y-3"
                  >
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex items-start gap-2.5">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-border bg-background text-foreground">
                          <Icon className="h-4 w-4" />
                        </div>
                        <div>
                          <p className="text-sm font-medium text-foreground">
                            {item.label}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {item.description}
                          </p>
                        </div>
                      </div>
                      <a
                        href={`/api/oauth/${item.provider}/connect?mode=add&next=/onboarding`}
                        className="inline-flex shrink-0 items-center justify-center rounded-md border border-border bg-background px-3.5 min-h-[44px] text-xs font-medium text-foreground hover:bg-surface-hover transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {list.length > 0
                          ? `+ Tambah ${item.label}`
                          : `Tautkan ${item.label}`}
                      </a>
                    </div>

                    {item.supportsPat ? (
                      <PatConnectCard
                        provider={item.provider}
                        onConnected={() => void reloadAccounts()}
                      />
                    ) : null}

                    {list.map((acc) => (
                      <div
                        key={acc.id}
                        className="rounded-md border border-border bg-background p-3 space-y-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-medium text-foreground">
                              {acc.accountLabel}
                            </span>
                            {renderAccountStatusBadge(
                              acc.status === "needs_relink"
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              scheduleUnlink(item.provider, {
                                accountId: acc.id,
                                accountLabel: acc.accountLabel,
                                onCommitted: () => {
                                  setAccounts((prev) =>
                                    prev.filter((row) => row.id !== acc.id)
                                  );
                                },
                              })
                            }
                            className="inline-flex items-center justify-center rounded-md border border-border bg-card px-3 min-h-[44px] text-xs font-medium text-muted-foreground hover:bg-surface-hover hover:text-destructive transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                          >
                            Putuskan
                          </button>
                        </div>

                        {acc.status === "connected" ? (
                          <ProviderSourceRoutingPanel
                            accountId={acc.id}
                            provider={item.provider}
                            accountLabel={acc.accountLabel}
                            sourceConfig={acc.sourceConfig}
                            onSaved={(nextConfig) => {
                              setAccounts((prev) =>
                                prev.map((row) =>
                                  row.id === acc.id
                                    ? { ...row, sourceConfig: nextConfig }
                                    : row
                                )
                              );
                            }}
                          />
                        ) : null}
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
            <button
              type="button"
              onClick={() => setStep(1)}
              className="inline-flex items-center justify-center rounded-md border border-border bg-card px-4 min-h-[44px] text-sm font-medium text-foreground hover:bg-surface-hover transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
            >
              Kembali
            </button>

            <div className="flex flex-wrap items-center gap-3">
              {!githubConnected ? (
                <button
                  type="button"
                  onClick={() => setStep(3)}
                  className="inline-flex items-center justify-center rounded-md border border-border bg-card px-4 min-h-[44px] text-sm font-medium text-foreground hover:bg-surface-hover transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                >
                  Lewati dulu
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={savingAllowlist}
                    onClick={() => setStep(3)}
                    className="inline-flex items-center justify-center rounded-md border border-border bg-card px-4 min-h-[44px] text-sm font-medium text-foreground hover:bg-surface-hover transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 cursor-pointer"
                  >
                    Lewati pilih repo dulu
                  </button>
                  <button
                    type="button"
                    disabled={savingAllowlist}
                    onClick={handleSaveAllowlistAndContinue}
                    className="inline-flex items-center justify-center rounded-md bg-primary px-5 min-h-[44px] text-sm font-medium text-primary-foreground hover:opacity-90 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 cursor-pointer"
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
        <div className="rounded-xl border border-border bg-surface-subtle p-5 sm:p-6 grid gap-6">
          <div className="flex flex-col gap-4 border-b border-border pb-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-border bg-card">
                <GoogleIcon className="h-5 w-5" />
              </div>
              <div>
                <p className="font-mono text-[11px] font-medium uppercase tracking-wider text-text-secondary">
                  Langkah 3 dari 3
                </p>
                <h2 className="text-lg font-semibold tracking-tight text-foreground mt-1">
                  Tautan Google Calendar &amp; Drive
                </h2>
                <p className="text-xs sm:text-sm text-muted-foreground mt-1 max-w-lg leading-relaxed">
                  Tautkan akun Google pribadi maupun kerja, lalu pilih layanan
                  yang ingin dicatat (tanpa mengunduh isi dokumen dan nol akses
                  Gmail).
                </p>
              </div>
            </div>

            <a
              href="/api/oauth/google/connect?mode=add&next=/onboarding"
              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-md bg-primary px-5 min-h-[44px] text-sm font-medium text-primary-foreground hover:opacity-90 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <GoogleIcon className="h-4 w-4 shrink-0" />
              <span>
                {googleAccounts.length > 0
                  ? "+ Tambah Akun Google"
                  : "Tautkan Google"}
              </span>
            </a>
          </div>

          {loading ? (
            <p className="text-xs text-muted-foreground">
              Memeriksa status tautan Google...
            </p>
          ) : googleAccounts.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              Belum ada akun Google yang ditautkan.
            </p>
          ) : (
            <div className="space-y-3">
              {googleAccounts.map((acc) => {
                const isRelink = acc.status === "needs_relink";
                const googleCfg = asGoogleConfig(acc.sourceConfig);
                const calEnabled = googleCfg?.calendar_enabled ?? true;
                const driveEnabled = googleCfg?.drive_enabled ?? false;
                const busyThis = savingGoogleAccountId === acc.id;

                return (
                  <div
                    key={acc.id}
                    className="rounded-lg border border-border bg-card p-4 space-y-3"
                  >
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-medium text-foreground">
                          {acc.accountLabel}
                        </span>
                        {renderAccountStatusBadge(isRelink)}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {isRelink && (
                          <a
                            href="/api/oauth/google/connect?mode=add&next=/onboarding"
                            className="inline-flex items-center justify-center rounded-md bg-primary px-3.5 min-h-[44px] text-xs font-medium text-primary-foreground hover:opacity-90 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            Taut Ulang Sekarang
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            scheduleUnlink("google", {
                              accountId: acc.id,
                              accountLabel: acc.accountLabel,
                              onCommitted: () => {
                                setAccounts((prev) =>
                                  prev.filter((item) => item.id !== acc.id)
                                );
                              },
                            })
                          }
                          className="inline-flex items-center justify-center rounded-md border border-border bg-background px-3.5 min-h-[44px] text-xs font-medium text-muted-foreground hover:bg-surface-hover hover:text-destructive transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                        >
                          Putuskan tautan
                        </button>
                      </div>
                    </div>

                    {acc.status === "connected" && (
                      <div className="flex flex-wrap items-center gap-3 border-t border-border pt-3 text-xs">
                        <label className="inline-flex min-h-[44px] items-center gap-2.5 rounded-md border border-border bg-background px-3 py-2 hover:bg-surface-hover transition-colors cursor-pointer">
                          <input
                            type="checkbox"
                            disabled={busyThis}
                            checked={calEnabled}
                            onChange={(e) =>
                              void handleToggleGoogleSource(acc, {
                                calendarEnabled: e.target.checked,
                              })
                            }
                            className="h-4 w-4 accent-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          />
                          <span className="font-medium text-foreground">
                            Catat jadwal Google Calendar
                          </span>
                        </label>

                        <label className="inline-flex min-h-[44px] items-center gap-2.5 rounded-md border border-border bg-background px-3 py-2 hover:bg-surface-hover transition-colors cursor-pointer">
                          <input
                            type="checkbox"
                            disabled={busyThis}
                            checked={driveEnabled}
                            onChange={(e) =>
                              void handleToggleGoogleSource(acc, {
                                driveEnabled: e.target.checked,
                              })
                            }
                            className="h-4 w-4 accent-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          />
                          <span className="font-medium text-foreground">
                            Catat perubahan file Google Drive
                          </span>
                        </label>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          <div className="space-y-4 border-t border-border pt-5">
            <div>
              <h3 className="text-sm font-semibold tracking-tight text-foreground">
                Integrasi DevOps &amp; Manajemen Tugas (Opsional)
              </h3>
              <p className="mt-0.5 text-xs text-muted-foreground leading-relaxed">
                Tautkan Vercel, Supabase, atau Jira Cloud untuk mencatat
                deployment dan progres tugas secara otomatis. Anda dapat
                melewatinya dan mengatur nanti di Pengaturan.
              </p>
            </div>

            <div className="grid gap-3">
              {(
                [
                  {
                    provider: "vercel" as const,
                    label: "Vercel",
                    description: "Deployment READY dan event setup build.",
                    Icon: VercelIcon,
                    supportsPat: true,
                  },
                  {
                    provider: "supabase" as const,
                    label: "Supabase",
                    description: "Migrasi DB, Edge Functions, dan log DDL 24 jam.",
                    Icon: SupabaseIcon,
                    supportsPat: true,
                  },
                  {
                    provider: "jira" as const,
                    label: "Jira Cloud",
                    description:
                      "Transisi isu dan worklog pribadi (*.atlassian.net).",
                    Icon: JiraIcon,
                    supportsPat: false,
                  },
                ] as const
              ).map((item) => {
                const list = extraProviderAccounts[item.provider];
                const Icon = item.Icon;
                return (
                  <div
                    key={item.provider}
                    className="rounded-lg border border-border bg-card p-4 space-y-3"
                  >
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex items-start gap-2.5">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-border bg-background text-foreground">
                          <Icon className="h-4 w-4" />
                        </div>
                        <div>
                          <p className="text-sm font-medium text-foreground">
                            {item.label}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {item.description}
                          </p>
                        </div>
                      </div>
                      <a
                        href={`/api/oauth/${item.provider}/connect?mode=add&next=/onboarding`}
                        className="inline-flex shrink-0 items-center justify-center rounded-md border border-border bg-background px-3.5 min-h-[44px] text-xs font-medium text-foreground hover:bg-surface-hover transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {list.length > 0
                          ? `+ Tambah ${item.label}`
                          : `Tautkan ${item.label}`}
                      </a>
                    </div>

                    {item.supportsPat ? (
                      <PatConnectCard
                        provider={item.provider}
                        onConnected={() => void reloadAccounts()}
                      />
                    ) : null}

                    {list.map((acc) => (
                      <div
                        key={acc.id}
                        className="rounded-md border border-border bg-background p-3 space-y-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-medium text-foreground">
                              {acc.accountLabel}
                            </span>
                            {renderAccountStatusBadge(
                              acc.status === "needs_relink"
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              scheduleUnlink(item.provider, {
                                accountId: acc.id,
                                accountLabel: acc.accountLabel,
                                onCommitted: () => {
                                  setAccounts((prev) =>
                                    prev.filter((row) => row.id !== acc.id)
                                  );
                                },
                              })
                            }
                            className="inline-flex items-center justify-center rounded-md border border-border bg-card px-3 min-h-[44px] text-xs font-medium text-muted-foreground hover:bg-surface-hover hover:text-destructive transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                          >
                            Putuskan
                          </button>
                        </div>

                        {acc.status === "connected" ? (
                          <ProviderSourceRoutingPanel
                            accountId={acc.id}
                            provider={item.provider}
                            accountLabel={acc.accountLabel}
                            sourceConfig={acc.sourceConfig}
                            onSaved={(nextConfig) => {
                              setAccounts((prev) =>
                                prev.map((row) =>
                                  row.id === acc.id
                                    ? { ...row, sourceConfig: nextConfig }
                                    : row
                                )
                              );
                            }}
                          />
                        ) : null}
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
            <button
              type="button"
              onClick={() => setStep(2)}
              className="inline-flex items-center justify-center rounded-md border border-border bg-card px-4 min-h-[44px] text-sm font-medium text-foreground hover:bg-surface-hover transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
            >
              Kembali
            </button>

            <div className="flex flex-wrap items-center gap-3">
              {!googleConnected && (
                <button
                  type="button"
                  disabled={completing}
                  onClick={handleFinishOnboarding}
                  className="inline-flex items-center justify-center rounded-md border border-border bg-card px-4 min-h-[44px] text-sm font-medium text-foreground hover:bg-surface-hover transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 cursor-pointer"
                >
                  {completing ? "Menyelesaikan..." : "Lewati dulu"}
                </button>
              )}
              {googleConnected && (
                <button
                  type="button"
                  disabled={completing}
                  onClick={handleFinishOnboarding}
                  className="inline-flex items-center justify-center rounded-md bg-primary px-5 min-h-[44px] text-sm font-medium text-primary-foreground hover:opacity-90 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 cursor-pointer"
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
    <div className="studio-theme min-h-screen bg-background text-foreground flex flex-col">
      <StudioPublicHeader maxWidthClass="max-w-6xl" />

      <main className="relative flex-1 overflow-hidden">
        {/* Subtle Aurora Wash matching landing page, auth, and privacy */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-0 overflow-hidden"
        >
          <div className="aurora-blob-neutral absolute -top-24 right-[-8%] h-[460px] w-[660px]" />
          <div className="aurora-blob-amber absolute top-[28%] -left-28 h-[500px] w-[680px]" />
          <div className="aurora-blob-emerald absolute -bottom-24 left-[18%] h-[480px] w-[680px]" />
        </div>

        <div className="relative z-10 mx-auto w-full max-w-4xl px-4 sm:px-8 py-10 sm:py-12">
          <ScrollReveal y={14}>
            <StudioPageHeader
              title="Setup Awal"
              subtitle="Lengkapi profil dan tautkan sumber aktivitas (opsional, hanya metadata judul & waktu)."
            />
          </ScrollReveal>

          <Suspense fallback={<OnboardingSkeleton />}>
            <OnboardingContent />
          </Suspense>
        </div>
      </main>

      <footer className="border-t border-border bg-surface-subtle/40">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 sm:px-8 py-6 text-xs text-text-secondary sm:flex-row sm:items-center sm:justify-between">
          <p>Prolog</p>
          <div className="flex flex-wrap items-center gap-4">
            <Link
              href="/privacy"
              className="inline-flex min-h-[44px] sm:min-h-0 items-center hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
            >
              Kebijakan Privasi
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
