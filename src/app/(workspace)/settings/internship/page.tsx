"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Search } from "lucide-react";
import { GoogleSourceRoutingPanel } from "@/components/google-source-routing-panel";
import {
  GitHubIcon,
  GoogleIcon,
  JiraIcon,
  SupabaseIcon,
  VercelIcon,
  ZoomIcon,
} from "@/components/provider-icons";
import {
  PatConnectCard,
  ProviderSourceRoutingPanel,
} from "@/components/provider-source-routing-panel";
import { StudioDatePickerButton } from "@/components/studio/studio-date-picker-button";
import { StudioPageHeader } from "@/components/studio/studio-page-header";
import { StudioSelect } from "@/components/studio/studio-select";
import type { GoogleSourceConfig, ProviderSourceConfig } from "@/db/schema";
import { useUnlinkAccount, type OAuthProvider } from "@/hooks/use-unlink-account";
import { resolveOAuthCallbackState } from "@/lib/oauth/callback-notices";
import { cn } from "@/lib/utils";

type LinkedAccountSummary = {
  id: string;
  provider: OAuthProvider;
  accountLabel: string;
  status: "connected" | "needs_relink" | "disconnected";
  scopes: string[];
  sourceConfig?: ProviderSourceConfig | null;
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

type SettingsTab = "profile" | "integrations";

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

const extraProviders = [
  {
    provider: "vercel" as const,
    title: "Vercel",
    description:
      "Pantau status deployment READY dan event setup build tanpa nilai environment variable.",
    Icon: VercelIcon,
    supportsPat: true,
  },
  {
    provider: "supabase" as const,
    title: "Supabase",
    description:
      "Mengambil riwayat migrasi DB, Edge Functions, dan log DDL dalam 24 jam terakhir.",
    Icon: SupabaseIcon,
    supportsPat: true,
  },
  {
    provider: "jira" as const,
    title: "Jira Cloud",
    description:
      "Mendukung Jira Cloud (*.atlassian.net) untuk status transisi dan worklog pribadi.",
    Icon: JiraIcon,
    supportsPat: false,
  },
] as const;

const integrations = [
  { provider: "github", title: "GitHub", Icon: GitHubIcon },
  { provider: "google", title: "Google", Icon: GoogleIcon },
  ...extraProviders,
  { provider: "zoom", title: "Zoom", Icon: ZoomIcon },
] as const;

type Integration = (typeof integrations)[number]["provider"];

function SettingsContent() {
  const searchParams = useSearchParams();
  const callbackState = resolveOAuthCallbackState(searchParams);
  const tabSignal = callbackState.signalKey;

  const [prevTabSignal, setPrevTabSignal] = useState(tabSignal);
  const [activeTab, setActiveTab] = useState<SettingsTab>(
    () => callbackState.initialSettingsTab
  );

  const initialProvider = callbackState.notices[0]?.provider ?? "github";
  const [activeProvider, setActiveProvider] = useState<Integration>(initialProvider);

  if (prevTabSignal !== tabSignal) {
    setPrevTabSignal(tabSignal);
    setActiveProvider(initialProvider);
    setActiveTab(callbackState.initialSettingsTab);
  }

  const [accounts, setAccounts] = useState<LinkedAccountSummary[]>([]);
  const [syncErrorByAccountId, setSyncErrorByAccountId] = useState<
    Record<string, string | null>
  >({});
  const [selectedGithubAccountId, setSelectedGithubAccountId] = useState<
    string | null
  >(null);

  const [companyName, setCompanyName] = useState("");
  const [position, setPosition] = useState("");
  const [supervisorName, setSupervisorName] = useState("");
  const [startDate, setStartDate] = useState(todayIsoDate);
  const [endDate, setEndDate] = useState(defaultEndIsoDate);
  const [targetHoursPerWeek, setTargetHoursPerWeek] = useState("40");
  const [timezone, setTimezone] = useState("Asia/Jakarta");
  const [savingProfile, setSavingProfile] = useState(false);

  const [repos, setRepos] = useState<RepoItem[]>([]);
  const [hasPrivateScope, setHasPrivateScope] = useState(false);
  const [selectedRepos, setSelectedRepos] = useState<Set<string>>(new Set());
  const [repoSearch, setRepoSearch] = useState("");
  const [loadingRepos, setLoadingRepos] = useState(false);
  const [reposError, setReposError] = useState<string | null>(null);
  const [savingAllowlist, setSavingAllowlist] = useState(false);

  const { pendingUnlink, pendingUnlinkById, scheduleUnlink } =
    useUnlinkAccount();

  useEffect(() => {
    let cancelled = false;

    async function loadInitial() {
      try {
        const [accRes, internRes, syncRes] = await Promise.all([
          fetch("/api/linked-accounts", { cache: "no-store" }),
          fetch("/api/internship", { cache: "no-store" }),
          fetch("/api/sync/status", { cache: "no-store" }),
        ]);

        if (cancelled) return;

        if (accRes.ok) {
          const accData = (await accRes.json()) as {
            accounts: LinkedAccountSummary[];
          };
          if (!cancelled) {
            setAccounts(accData.accounts ?? []);
          }
        }

        if (syncRes.ok) {
          const syncData = (await syncRes.json()) as {
            syncStates?: Array<{
              linkedAccountId: string;
              errorMessage: string | null;
            }>;
          };
          if (!cancelled) {
            const errMap: Record<string, string | null> = {};
            for (const row of syncData.syncStates ?? []) {
              if (row.errorMessage) {
                errMap[row.linkedAccountId] = row.errorMessage;
              }
            }
            setSyncErrorByAccountId(errMap);
          }
        }

        if (internRes.ok) {
          const internData = (await internRes.json()) as {
            internship: InternshipProfile | null;
            timezone: string;
          };
          if (!cancelled) {
            if (internData.timezone) setTimezone(internData.timezone);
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
        }
      } catch {
        if (!cancelled) {
          setReposError("Tidak dapat terhubung ke server.");
        }
      }
    }

    void loadInitial();
    return () => {
      cancelled = true;
    };
  }, []);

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

  useEffect(() => {
    if (!activeGithubAccountId) return;

    let cancelled = false;

    async function loadReposForAccount(accountId: string) {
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
          setHasPrivateScope(false);
          setSelectedRepos(new Set());
          return;
        }

        const repoData = (await res.json().catch(() => ({}))) as {
          accountId?: string;
          repos?: RepoItem[];
          hasPrivateScope?: boolean;
          allowedRepos?: string[];
          error?: string;
        };
        if (cancelled) return;

        if (!res.ok) {
          setReposError(
            repoData.error ?? "Gagal memuat daftar repository GitHub."
          );
          setRepos([]);
          return;
        }

        setRepos(repoData.repos ?? []);
        setHasPrivateScope(Boolean(repoData.hasPrivateScope));
        setSelectedRepos(new Set(repoData.allowedRepos ?? []));
      } catch {
        if (!cancelled) {
          setReposError("Tidak dapat terhubung ke server.");
        }
      } finally {
        if (!cancelled) {
          setLoadingRepos(false);
        }
      }
    }

    void loadReposForAccount(activeGithubAccountId);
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

  async function handleSaveAllowlist() {
    if (!activeGithubAccountId) return;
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
        await fetch("/api/sync", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ sources: ["github"] }),
        }).catch(() => null);
        toast.success(
          `Pilihan repository tersimpan (${savedCount} aktif). Menarik seluruh riwayat commit di latar belakang.`
        );
      } else {
        toast.success("Pilihan repository tersimpan (0 aktif).");
      }
    } catch {
      toast.error("Tidak dapat terhubung ke server.");
    } finally {
      setSavingAllowlist(false);
    }
  }

  async function handleSaveProfile(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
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
        toast.error(data.error ?? "Gagal menyimpan profil.");
        return;
      }
      toast.success("Profil dan zona waktu diperbarui.");
    } catch {
      toast.error("Tidak dapat terhubung ke server.");
    } finally {
      setSavingProfile(false);
    }
  }

  const accountsByProvider = {
    github: githubAccounts,
    google: googleAccounts,
    ...extraProviderAccounts,
    zoom: accounts.filter(a => a.provider === "zoom" && !pendingUnlinkById[a.id]),
  };
  const choices = integrations.map((item) => {
    const list = accountsByProvider[item.provider];
    const needsRelink = list.some((account) => account.status === "needs_relink");
    const connected = list.filter((account) => account.status === "connected").length;
    const status = needsRelink
      ? "Tautkan ulang"
      : connected > 0
        ? `${connected} akun`
        : "Belum terhubung";
    return { ...item, status, needsRelink };
  });
  const anyNeedsRelink = choices.some((item) => item.needsRelink);

  return (
    <div className="space-y-6">
      <StudioPageHeader
        title="Pengaturan"
        toolbar={
          <div
            role="tablist"
            aria-label="Kategori pengaturan"
            className="inline-flex w-full sm:w-auto self-start rounded-lg border border-border bg-surface-subtle p-1 gap-1"
          >
            <button
              type="button"
              role="tab"
              id="tab-profile"
              aria-selected={activeTab === "profile"}
              aria-controls="panel-profile"
              onClick={() => setActiveTab("profile")}
              className={cn(
                "flex-1 sm:flex-initial inline-flex min-h-[44px] items-center justify-center rounded-md border px-4 text-xs sm:text-sm font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer",
                activeTab === "profile"
                  ? "border-border bg-card text-foreground"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              )}
            >
              Profil Kerja
            </button>

            <button
              type="button"
              role="tab"
              id="tab-integrations"
              aria-selected={activeTab === "integrations"}
              aria-controls="panel-integrations"
              onClick={() => setActiveTab("integrations")}
              className={cn(
                "flex-1 sm:flex-initial inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md border px-4 text-xs sm:text-sm font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer",
                activeTab === "integrations"
                  ? "border-border bg-card text-foreground"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              )}
            >
              <span>Integrasi &amp; Repo</span>
              {anyNeedsRelink ? (
                <span
                  aria-label="Ada integrasi yang perlu ditautkan ulang"
                  className="h-2 w-2 rounded-full bg-[var(--error-fg)]"
                />
              ) : null}
            </button>
          </div>
        }
      />

      {activeTab === "profile" ? (
        <section
          id="panel-profile"
          role="tabpanel"
          aria-labelledby="tab-profile"
          className="grid gap-6"
        >
          <form
            onSubmit={handleSaveProfile}
            className="rounded-xl border border-border bg-surface-subtle p-5 sm:p-6 space-y-5"
          >
            <div className="border-b border-border pb-4">
              <h2 className="text-base font-semibold tracking-tight text-foreground">
                Profil &amp; Zona Waktu
              </h2>
              <p className="mt-1 text-xs text-muted-foreground">
                Digunakan untuk header export laporan dan batas waktu lokal.
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <label
                  htmlFor="s-company"
                  className="text-[11px] font-medium uppercase tracking-wider text-text-secondary"
                >
                  Organisasi / Tim
                </label>
                <input
                  id="s-company"
                  type="text"
                  required
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  className={STUDIO_INPUT_CLASS}
                />
              </div>

              <div className="grid gap-1.5">
                <label
                  htmlFor="s-position"
                  className="text-[11px] font-medium uppercase tracking-wider text-text-secondary"
                >
                  Peran / Posisi
                </label>
                <input
                  id="s-position"
                  type="text"
                  required
                  value={position}
                  onChange={(e) => setPosition(e.target.value)}
                  className={STUDIO_INPUT_CLASS}
                />
              </div>

              <div className="grid gap-1.5">
                <label
                  htmlFor="s-supervisor"
                  className="text-[11px] font-medium uppercase tracking-wider text-text-secondary"
                >
                  Penanggung jawab (opsional)
                </label>
                <input
                  id="s-supervisor"
                  type="text"
                  value={supervisorName}
                  onChange={(e) => setSupervisorName(e.target.value)}
                  className={STUDIO_INPUT_CLASS}
                />
              </div>

              <div className="grid gap-1.5">
                <label
                  htmlFor="s-hours"
                  className="text-[11px] font-medium uppercase tracking-wider text-text-secondary"
                >
                  Target jam mingguan
                </label>
                <input
                  id="s-hours"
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
                  htmlFor="s-start"
                  className="text-[11px] font-medium uppercase tracking-wider text-text-secondary"
                >
                  Tanggal mulai
                </label>
                <StudioDatePickerButton
                  id="s-start"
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
                  htmlFor="s-end"
                  className="text-[11px] font-medium uppercase tracking-wider text-text-secondary"
                >
                  Tanggal selesai
                </label>
                <StudioDatePickerButton
                  id="s-end"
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
                htmlFor="s-tz"
                className="text-[11px] font-medium uppercase tracking-wider text-text-secondary"
              >
                Zona waktu sinyal kepadatan
              </label>
              <StudioSelect
                id="s-tz"
                ariaLabel="Pilih zona waktu sinyal kepadatan"
                value={timezone}
                options={TIMEZONE_OPTIONS}
                onChange={setTimezone}
              />
            </div>

            <div className="border-t border-border pt-4">
              <button
                type="submit"
                disabled={savingProfile}
                className="inline-flex min-h-[44px] items-center justify-center rounded-md bg-primary px-5 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 cursor-pointer"
              >
                {savingProfile ? "Menyimpan..." : "Simpan Profil"}
              </button>
            </div>
          </form>
        </section>
      ) : (
        <section
          id="panel-integrations"
          role="tabpanel"
          aria-labelledby="tab-integrations"
          className="@container grid min-w-0 grid-cols-1 gap-4"
        >
          <div
            role="group"
            aria-label="Pilih aplikasi"
            className="hidden grid-cols-6 gap-1 rounded-lg border border-border bg-surface-subtle p-1 @min-[700px]:grid"
          >
            {choices.map(({ provider, title, Icon, status, needsRelink }) => (
              <button
                key={provider}
                type="button"
                aria-pressed={activeProvider === provider}
                onClick={() => setActiveProvider(provider)}
                className="flex min-h-14 cursor-pointer items-center justify-center gap-2 rounded-md border border-transparent text-left hover:bg-muted aria-pressed:border-border aria-pressed:bg-card focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Icon className="size-5 shrink-0" />
                <span>
                  <span className="block text-sm font-medium">{title}</span>
                  <span className={cn("block text-xs", needsRelink ? "text-destructive" : "text-muted-foreground")}>
                    {status}
                  </span>
                </span>
              </button>
            ))}
          </div>
          <select
            aria-label="Pilih aplikasi"
            className="min-h-11 w-full rounded-lg border border-border bg-card px-3 text-sm text-foreground @min-[700px]:hidden"
            value={activeProvider}
            onChange={(event) => setActiveProvider(event.target.value as Integration)}
          >
            {choices.map(({ provider, title, status }) => (
              <option key={provider} value={provider}>{title} · {status}</option>
            ))}
          </select>

          {callbackState.notices.filter((notice) => notice.provider === activeProvider).map((notice) => (
            <div
              key={`${notice.provider}-${notice.status}`}
              role={notice.role}
              className={cn(
                "rounded-xl border px-5 py-3.5 text-sm",
                notice.status === "connected"
                  ? "border-[var(--badge-emerald-border)] bg-[var(--badge-emerald-bg)] text-[var(--badge-emerald-fg)]"
                  : "border-destructive/30 bg-error-container text-on-error-container"
              )}
            >
              {notice.message}
            </div>
          ))}

          {/* Multi-Account GitHub & Repository Allowlist Card */}
          <div
            hidden={activeProvider !== "github"}
            className="min-w-0 rounded-xl border border-border bg-surface-subtle p-5 sm:p-6 space-y-5"
          >
            <div className="flex flex-col gap-4 border-b border-border pb-4 sm:flex-row sm:items-start sm:justify-between">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-border bg-card text-foreground">
                  <GitHubIcon className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base font-semibold tracking-tight text-foreground">
                    GitHub &amp; Repository
                  </h2>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Hanya judul commit &amp; PR dari repository terpilih yang
                    dicatat, tanpa membaca isi kode.
                  </p>
                </div>
              </div>

              <a
                href="/api/oauth/github/connect?mode=add&next=/settings/internship?tab=integrations"
                className="inline-flex shrink-0 min-h-[44px] items-center justify-center gap-2 rounded-md bg-primary px-4 text-xs sm:text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <GitHubIcon className="h-4 w-4 shrink-0" />
                <span>
                  {githubAccounts.length > 0
                    ? "+ Tambah Akun GitHub"
                    : "Tautkan GitHub"}
                </span>
              </a>
            </div>

            {githubAccounts.length === 0 ? (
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
                              {isActive ? "Sedang diatur" : "Atur repository"}
                            </button>
                          )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <a
                          href={`/api/oauth/github/connect?mode=${isRelink ? "relink" : "add"}&next=/settings/internship?tab=integrations`}
                          className="inline-flex min-h-[44px] items-center justify-center rounded-md border border-border bg-background px-3.5 text-xs font-medium text-foreground transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          {isRelink ? "Taut Ulang Sekarang" : "Perbarui Izin"}
                        </a>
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
                                }
                              },
                            })
                          }
                          className="inline-flex min-h-[44px] items-center justify-center rounded-md border border-border bg-background px-3.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-surface-hover hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                        >
                          Putuskan
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}

            {activeGithubAccount && (
              <div className="space-y-4">
                <div className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="max-w-xl">
                    <p className="text-xs font-semibold text-foreground">
                      {hasPrivateScope
                        ? `Repository privat aktif (${activeGithubAccount.accountLabel})`
                        : `Sertakan repository privat untuk ${activeGithubAccount.accountLabel} (opsional)`}
                    </p>
                    <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                      {hasPrivateScope
                        ? "Repository privat tampil dengan label Private. Prolog tetap hanya mencatat judul commit, PR, dan issue tanpa membaca isi kode."
                        : "Secara bawaan hanya repository publik yang tampil. Aktifkan akses tambahan bila repository Anda bersifat privat."}
                    </p>
                  </div>
                  {!hasPrivateScope && (
                    <a
                      href="/api/oauth/github/connect?mode=upgrade&private=true&next=/settings/internship?tab=integrations"
                      className="inline-flex shrink-0 min-h-[44px] items-center justify-center rounded-md border border-border bg-background px-4 text-xs font-medium text-foreground transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      Aktifkan repo privat
                    </a>
                  )}
                </div>

                {reposError && (
                  <div
                    role="alert"
                    className="rounded-lg border border-border bg-error-container px-4 py-3 text-sm text-on-error-container"
                  >
                    {reposError}
                  </div>
                )}

                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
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
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="inline-flex shrink-0 min-h-[44px] items-center rounded-md border border-border bg-card px-3 font-mono text-xs font-medium text-foreground tabular-nums">
                      {selectedRepos.size} dipilih
                    </span>
                    <button
                      type="button"
                      disabled={savingAllowlist}
                      onClick={handleSaveAllowlist}
                      className="inline-flex shrink-0 min-h-[44px] items-center justify-center rounded-md bg-primary px-5 text-xs sm:text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 cursor-pointer"
                    >
                      {savingAllowlist
                        ? "Menyimpan..."
                        : "Simpan Pilihan Repository"}
                    </button>
                  </div>
                </div>

                {loadingRepos ? (
                  <p className="text-sm text-muted-foreground">
                    Memuat daftar repository GitHub...
                  </p>
                ) : filteredRepos.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    Tidak ada repository yang cocok.
                  </p>
                ) : (
                  <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card max-h-80 overflow-y-auto">
                    {filteredRepos.map((repo) => {
                      const checked = selectedRepos.has(repo.fullName);
                      return (
                        <li key={repo.fullName}>
                          <label className="flex min-h-[44px] items-start gap-3 px-4 py-3 cursor-pointer hover:bg-surface-hover transition-colors">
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
          </div>

          {/* Multi-Account Google Calendar & Google Drive Card */}
          <div
            hidden={activeProvider !== "google"}
            className="min-w-0 rounded-xl border border-border bg-surface-subtle p-5 sm:p-6 space-y-5"
          >
            <div className="flex flex-col gap-4 border-b border-border pb-4 sm:flex-row sm:items-start sm:justify-between">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-border bg-card">
                  <GoogleIcon className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base font-semibold tracking-tight text-foreground">
                    Google Calendar &amp; Drive
                  </h2>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Pilih kalender dan folder aktif per akun (tanpa isi
                    dokumen dan tanpa akses Gmail).
                  </p>
                </div>
              </div>

              <a
                href="/api/oauth/google/connect?mode=add&next=/settings/internship?tab=integrations"
                className="inline-flex shrink-0 min-h-[44px] items-center justify-center gap-2 rounded-md bg-primary px-4 text-xs sm:text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <GoogleIcon className="h-4 w-4 shrink-0" />
                <span>
                  {googleAccounts.length > 0
                    ? "+ Tambah Akun Google"
                    : "Tautkan Google"}
                </span>
              </a>
            </div>

            {googleAccounts.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                Belum ada akun Google yang ditautkan.
              </p>
            ) : (
              <div className="space-y-4">
                {googleAccounts.map((acc) => {
                  const isRelink = acc.status === "needs_relink";

                  return (
                    <div
                      key={acc.id}
                      className="rounded-lg border border-border bg-background p-4 space-y-4"
                    >
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-medium text-foreground">
                            {acc.accountLabel}
                          </span>
                          {renderAccountStatusBadge(isRelink)}
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <a
                            href="/api/oauth/google/connect?mode=add&next=/settings/internship?tab=integrations"
                            className="inline-flex min-h-[44px] items-center justify-center rounded-md border border-border bg-card px-3.5 text-xs font-medium text-foreground transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            {isRelink ? "Taut Ulang Sekarang" : "Perbarui Izin"}
                          </a>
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
                            className="inline-flex min-h-[44px] items-center justify-center rounded-md border border-border bg-card px-3.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-surface-hover hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                          >
                            Putuskan
                          </button>
                        </div>
                      </div>

                      {acc.status === "connected" && (
                        <GoogleSourceRoutingPanel
                          accountId={acc.id}
                          accountLabel={acc.accountLabel}
                          sourceConfig={asGoogleConfig(acc.sourceConfig)}
                          onSaved={(nextConfig) => {
                            setAccounts((prev) =>
                              prev.map((item) =>
                                item.id === acc.id
                                  ? { ...item, sourceConfig: nextConfig }
                                  : item
                              )
                            );
                          }}
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <section hidden={activeProvider !== "zoom"} className="space-y-4 rounded-xl border border-border bg-surface-subtle p-5">
            <h2 className="font-semibold">Zoom Host</h2>
            <p className="text-sm text-muted-foreground">
              Catat rapat yang Anda selenggarakan setelah akun ditautkan. Rapat peserta tetap dapat dicatat lewat Google Calendar.
            </p>
            <a href="/api/oauth/zoom/connect?next=/settings/internship?tab=integrations"
              className="inline-flex min-h-11 items-center rounded-md bg-primary px-4 text-sm text-primary-foreground">
              Tautkan akun Zoom
            </a>
            {accountsByProvider.zoom.map(acc => (
              <div key={acc.id} className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
                <span className="break-all text-sm">{acc.accountLabel}</span>
                <button type="button" className="min-h-11 rounded-md border border-border bg-card px-4 text-sm"
                  onClick={() => scheduleUnlink("zoom", {
                    accountId: acc.id, accountLabel: acc.accountLabel,
                    onCommitted: () => setAccounts(prev => prev.filter(row => row.id !== acc.id)),
                  })}>
                  Putuskan
                </button>
              </div>
            ))}
          </section>

          {/* Multi-Account Vercel, Supabase & Jira Cloud Cards */}
          {extraProviders.map((item) => {
            const list = extraProviderAccounts[item.provider];
            const Icon = item.Icon;

            return (
              <div
                key={item.provider}
                hidden={activeProvider !== item.provider}
                className="rounded-xl border border-border bg-surface-subtle p-5 sm:p-6 space-y-5"
              >
                <div className="flex flex-col gap-4 border-b border-border pb-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="flex items-start gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-border bg-card text-foreground">
                      <Icon className="h-5 w-5" />
                    </div>
                    <div>
                      <h2 className="text-base font-semibold tracking-tight text-foreground">
                        {item.title}
                      </h2>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {item.description}
                      </p>
                    </div>
                  </div>

                  <a
                    href={`/api/oauth/${item.provider}/connect?mode=add&next=/settings/internship?tab=integrations`}
                    className="inline-flex shrink-0 min-h-[44px] items-center justify-center gap-2 rounded-md bg-primary px-4 text-xs sm:text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>
                      {list.length > 0
                        ? `+ Tambah Akun ${item.title}`
                        : `Tautkan ${item.title}`}
                    </span>
                  </a>
                </div>

                {item.supportsPat ? (
                  <PatConnectCard
                    provider={item.provider}
                    onConnected={() => void reloadAccounts()}
                  />
                ) : null}

                {list.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    Belum ada akun {item.title} yang ditautkan.
                  </p>
                ) : (
                  <div className="space-y-4">
                    {list.map((acc) => {
                      const isRelink = acc.status === "needs_relink";
                      return (
                        <div
                          key={acc.id}
                          className="rounded-lg border border-border bg-background p-4 space-y-4"
                        >
                          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-medium text-foreground">
                                {acc.accountLabel}
                              </span>
                              {renderAccountStatusBadge(isRelink)}
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              <a
                                href={`/api/oauth/${item.provider}/connect?mode=add&next=/settings/internship?tab=integrations`}
                                className="inline-flex min-h-[44px] items-center justify-center rounded-md border border-border bg-card px-3.5 text-xs font-medium text-foreground transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                              >
                                {isRelink
                                  ? "Taut Ulang Sekarang"
                                  : "Perbarui Izin"}
                              </a>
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
                                className="inline-flex min-h-[44px] items-center justify-center rounded-md border border-border bg-card px-3.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-surface-hover hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                              >
                                Putuskan
                              </button>
                            </div>
                          </div>

                          {acc.status === "connected" ? (
                            <ProviderSourceRoutingPanel
                              accountId={acc.id}
                              provider={item.provider}
                              accountLabel={acc.accountLabel}
                              sourceConfig={acc.sourceConfig}
                              syncErrorMessage={syncErrorByAccountId[acc.id]}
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
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </section>
      )}
    </div>
  );
}

function SettingsSkeleton() {
  return (
    <div className="space-y-6 animate-pulse">
      <div className="space-y-4">
        <div className="h-7 w-40 rounded bg-surface-active" />
        <div className="h-11 w-64 rounded-lg border border-border bg-surface-subtle" />
      </div>
      <div className="h-80 rounded-xl border border-border bg-surface-subtle" />
    </div>
  );
}

export default function SettingsInternshipPage() {
  return (
    <Suspense fallback={<SettingsSkeleton />}>
      <SettingsContent />
    </Suspense>
  );
}
