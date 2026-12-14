"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Search } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { GoogleSourceRoutingPanel } from "@/components/google-source-routing-panel";
import { GitHubIcon, GoogleIcon } from "@/components/provider-icons";
import { StudioPageHeader } from "@/components/studio/studio-page-header";
import type { GoogleSourceConfig } from "@/db/schema";
import { useUnlinkAccount } from "@/hooks/use-unlink-account";
import { cn } from "@/lib/utils";

type LinkedAccountSummary = {
  id: string;
  provider: "github" | "google";
  accountLabel: string;
  status: "connected" | "needs_relink" | "disconnected";
  scopes: string[];
  sourceConfig?: GoogleSourceConfig | null;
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

type SettingsTab = "profile" | "integrations";

const TIMEZONE_OPTIONS = [
  { value: "Asia/Jakarta", label: "Asia/Jakarta (WIB)" },
  { value: "Asia/Makassar", label: "Asia/Makassar (WITA)" },
  { value: "Asia/Jayapura", label: "Asia/Jayapura (WIT)" },
  { value: "Asia/Singapore", label: "Asia/Singapore (SGT)" },
  { value: "UTC", label: "UTC" },
];

const TIMEZONE_SHORT_LABELS: Record<string, string> = {
  "Asia/Jakarta": "WIB",
  "Asia/Makassar": "WITA",
  "Asia/Jayapura": "WIT",
  "Asia/Singapore": "SGT",
  UTC: "UTC",
};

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

function SettingsContent() {
  const searchParams = useSearchParams();
  const githubNotice = searchParams.get("github");
  const googleNotice = searchParams.get("google");
  const requestedTab = searchParams.get("tab");
  const tabSignal = `${requestedTab ?? ""}|${githubNotice ?? ""}|${googleNotice ?? ""}`;

  const [prevTabSignal, setPrevTabSignal] = useState(tabSignal);
  const [activeTab, setActiveTab] = useState<SettingsTab>(() => {
    if (requestedTab === "integrations" || githubNotice || googleNotice) {
      return "integrations";
    }
    return "profile";
  });

  if (prevTabSignal !== tabSignal) {
    setPrevTabSignal(tabSignal);
    if (requestedTab === "integrations" || githubNotice || googleNotice) {
      setActiveTab("integrations");
    } else if (requestedTab === "profile" || !requestedTab) {
      setActiveTab("profile");
    }
  }

  const [accounts, setAccounts] = useState<LinkedAccountSummary[]>([]);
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
        const [accRes, internRes] = await Promise.all([
          fetch("/api/linked-accounts", { cache: "no-store" }),
          fetch("/api/internship", { cache: "no-store" }),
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
        toast.error(data.error ?? "Gagal menyimpan profil magang.");
        return;
      }
      toast.success("Profil magang dan zona waktu diperbarui.");
    } catch {
      toast.error("Tidak dapat terhubung ke server.");
    } finally {
      setSavingProfile(false);
    }
  }

  const visibleAccounts = useMemo(
    () => [...githubAccounts, ...googleAccounts],
    [githubAccounts, googleAccounts]
  );

  const needsRelinkCount = useMemo(
    () => visibleAccounts.filter((a) => a.status === "needs_relink").length,
    [visibleAccounts]
  );
  const anyNeedsRelink = needsRelinkCount > 0;
  const connectedAccountCount = useMemo(
    () => visibleAccounts.filter((a) => a.status === "connected").length,
    [visibleAccounts]
  );

  return (
    <div className="space-y-6">
      <StudioPageHeader
        title="Pengaturan"
        badge="CONFIGURATION"
        subtitle="Kelola profil magang, zona waktu sinyal kepadatan, serta tautan akun GitHub dan Google (Calendar & Drive)."
        kpis={[
          {
            label: "AKUN TERTAUT",
            value: String(connectedAccountCount),
            hint: anyNeedsRelink
              ? `${needsRelinkCount} perlu taut ulang`
              : `${githubAccounts.length} GitHub · ${googleAccounts.length} Google`,
          },
          {
            label: "TARGET MINGGUAN",
            value: `${targetHoursPerWeek || "40"} jam`,
          },
          {
            label: "ZONA WAKTU",
            value: TIMEZONE_SHORT_LABELS[timezone] ?? timezone,
          },
        ]}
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
              Profil Magang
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
                Profil Magang &amp; Zona Waktu
              </h2>
              <p className="mt-1 text-xs text-muted-foreground">
                Informasi ini digunakan untuk kop export logbook program studi
                serta perhitungan sinyal kepadatan kerja harian.
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <label
                  htmlFor="s-company"
                  className="text-[11px] font-medium uppercase tracking-wider text-text-secondary"
                >
                  Nama instansi / perusahaan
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
                  Posisi magang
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
                  Pembimbing (opsional)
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
                <input
                  id="s-start"
                  type="date"
                  required
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className={cn(STUDIO_INPUT_CLASS, "tabular-nums")}
                />
              </div>

              <div className="grid gap-1.5">
                <label
                  htmlFor="s-end"
                  className="text-[11px] font-medium uppercase tracking-wider text-text-secondary"
                >
                  Tanggal selesai
                </label>
                <input
                  id="s-end"
                  type="date"
                  required
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className={cn(STUDIO_INPUT_CLASS, "tabular-nums")}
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
              <select
                id="s-tz"
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                className={STUDIO_INPUT_CLASS}
              >
                {TIMEZONE_OPTIONS.map((tz) => (
                  <option key={tz.value} value={tz.value}>
                    {tz.label}
                  </option>
                ))}
              </select>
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
          className="grid gap-6"
        >
          {githubNotice === "connected" && (
            <div
              role="status"
              className="rounded-xl border border-[var(--badge-emerald-border)] bg-[var(--badge-emerald-bg)] px-5 py-3.5 text-sm text-[var(--badge-emerald-fg)]"
            >
              Akun GitHub berhasil diperbarui. Pilih repository magang yang
              ingin dicatat di bawah.
            </div>
          )}

          {googleNotice === "connected" && (
            <div
              role="status"
              className="rounded-xl border border-[var(--badge-emerald-border)] bg-[var(--badge-emerald-bg)] px-5 py-3.5 text-sm text-[var(--badge-emerald-fg)]"
            >
              Akun Google berhasil ditautkan. Anda dapat mengatur Google
              Calendar dan Google Drive per akun di bawah.
            </div>
          )}

          {/* Multi-Account GitHub & Repository Allowlist Card */}
          <div className="rounded-xl border border-border bg-surface-subtle p-5 sm:p-6 space-y-5">
            <div className="flex flex-col gap-4 border-b border-border pb-4 sm:flex-row sm:items-start sm:justify-between">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-border bg-card text-foreground">
                  <GitHubIcon className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base font-semibold tracking-tight text-foreground">
                    GitHub &amp; Daftar Repository Magang
                  </h2>
                  <p className="text-xs sm:text-sm text-muted-foreground mt-1 max-w-2xl leading-relaxed">
                    Anda dapat menautkan lebih dari satu akun GitHub (misalnya
                    pribadi dan kantor/kampus). Hanya repository yang dicentang
                    yang akan dicatat judul commit dan PR-nya, tanpa membaca isi
                    kode.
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
                        : "Secara bawaan hanya repository publik yang tampil. Aktifkan akses tambahan bila repository magang Anda bersifat privat."}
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
          <div className="rounded-xl border border-border bg-surface-subtle p-5 sm:p-6 space-y-5">
            <div className="flex flex-col gap-4 border-b border-border pb-4 sm:flex-row sm:items-start sm:justify-between">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-border bg-card">
                  <GoogleIcon className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base font-semibold tracking-tight text-foreground">
                    Google Calendar &amp; Google Drive
                  </h2>
                  <p className="text-xs sm:text-sm text-muted-foreground mt-1 max-w-2xl leading-relaxed">
                    Anda dapat menautkan akun Google pribadi maupun akun kantor
                    atau kampus, lalu memilih sumber Calendar dan Drive yang
                    aktif per akun (tanpa mengunduh isi dokumen dan nol akses
                    Gmail).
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
                          sourceConfig={acc.sourceConfig}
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
        </section>
      )}
    </div>
  );
}

function SettingsSkeleton() {
  return (
    <div className="space-y-6 animate-pulse">
      <div className="space-y-4">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="space-y-2">
            <div className="h-7 w-40 rounded bg-surface-active" />
            <div className="h-4 w-80 max-w-full rounded bg-surface-subtle" />
          </div>
          <div className="flex gap-4">
            <div className="h-11 w-24 rounded bg-surface-subtle" />
            <div className="h-11 w-24 rounded bg-surface-subtle" />
            <div className="h-11 w-20 rounded bg-surface-subtle" />
          </div>
        </div>
        <div className="h-11 w-64 rounded-lg border border-border bg-surface-subtle" />
      </div>
      <div className="h-80 rounded-xl border border-border bg-surface-subtle" />
    </div>
  );
}

export default function SettingsInternshipPage() {
  return (
    <AppShell>
      <Suspense fallback={<SettingsSkeleton />}>
        <SettingsContent />
      </Suspense>
    </AppShell>
  );
}
