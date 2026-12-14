"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { AppShell } from "@/components/app-shell";
import { GitHubIcon, GoogleIcon } from "@/components/provider-icons";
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

type GoogleConfigDraft = {
  calendarEnabled: boolean;
  calendarIdsText: string;
  driveEnabled: boolean;
  driveFolderIdsText: string;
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

function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

function defaultEndIsoDate(): string {
  const dt = new Date();
  dt.setDate(dt.getDate() + 90);
  return dt.toISOString().slice(0, 10);
}

function toGoogleConfigDraft(
  config: GoogleSourceConfig | null | undefined
): GoogleConfigDraft {
  const calendarIds = config?.selected_calendar_ids ?? ["primary"];
  const folderIds = config?.selected_drive_folder_ids ?? [];
  return {
    calendarEnabled: config?.calendar_enabled ?? true,
    calendarIdsText: calendarIds.join(", "),
    driveEnabled: config?.drive_enabled ?? false,
    driveFolderIdsText: folderIds.join(", "),
  };
}

function parseCsvIds(raw: string): string[] {
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

function SettingsContent() {
  const searchParams = useSearchParams();
  const githubNotice = searchParams.get("github");
  const googleNotice = searchParams.get("google");
  const requestedTab = searchParams.get("tab");

  const [activeTab, setActiveTab] = useState<SettingsTab>(() => {
    if (requestedTab === "integrations" || githubNotice || googleNotice) {
      return "integrations";
    }
    return "profile";
  });

  const [accounts, setAccounts] = useState<LinkedAccountSummary[]>([]);
  const [selectedGithubAccountId, setSelectedGithubAccountId] = useState<
    string | null
  >(null);
  const [googleConfigDrafts, setGoogleConfigDrafts] = useState<
    Record<string, GoogleConfigDraft>
  >({});
  const [savingGoogleAccountId, setSavingGoogleAccountId] = useState<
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
            const loaded = accData.accounts ?? [];
            setAccounts(loaded);
            const draftMap: Record<string, GoogleConfigDraft> = {};
            for (const acc of loaded) {
              if (acc.provider === "google") {
                draftMap[acc.id] = toGoogleConfigDraft(acc.sourceConfig);
              }
            }
            setGoogleConfigDrafts(draftMap);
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

  function updateGoogleDraft(
    accountId: string,
    patch: Partial<GoogleConfigDraft>,
    fallbackConfig?: GoogleSourceConfig | null
  ) {
    setGoogleConfigDrafts((prev) => {
      const current = prev[accountId] ?? toGoogleConfigDraft(fallbackConfig);
      return {
        ...prev,
        [accountId]: { ...current, ...patch },
      };
    });
  }

  async function handleSaveGoogleConfig(acc: LinkedAccountSummary) {
    const draft =
      googleConfigDrafts[acc.id] ?? toGoogleConfigDraft(acc.sourceConfig);
    const parsedCalendars = parseCsvIds(draft.calendarIdsText);
    const parsedFolders = parseCsvIds(draft.driveFolderIdsText);

    setSavingGoogleAccountId(acc.id);
    try {
      const res = await fetch("/api/linked-accounts", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          accountId: acc.id,
          calendarEnabled: draft.calendarEnabled,
          selectedCalendarIds:
            parsedCalendars.length > 0 ? parsedCalendars : ["primary"],
          driveEnabled: draft.driveEnabled,
          selectedDriveFolderIds: parsedFolders,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        account?: LinkedAccountSummary;
        error?: string;
      };
      if (!res.ok || !data.account) {
        toast.error(data.error ?? "Gagal menyimpan pengaturan sumber Google.");
        return;
      }

      setAccounts((prev) =>
        prev.map((item) => (item.id === acc.id ? data.account! : item))
      );
      setGoogleConfigDrafts((prev) => ({
        ...prev,
        [acc.id]: toGoogleConfigDraft(data.account!.sourceConfig),
      }));
      toast.success(
        `Pengaturan Calendar & Drive untuk ${acc.accountLabel} tersimpan.`
      );
    } catch {
      toast.error("Tidak dapat terhubung ke server.");
    } finally {
      setSavingGoogleAccountId(null);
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

  const anyNeedsRelink = accounts.some(
    (a) => a.status === "needs_relink" && !pendingUnlinkById[a.id]
  );

  return (
    <section className="mt-6 grid gap-6">
      <div
        role="tablist"
        aria-label="Kategori pengaturan"
        className="inline-flex w-full sm:w-auto self-start rounded-[var(--radius-button)] border border-border bg-muted p-1 gap-1"
      >
        <button
          type="button"
          role="tab"
          id="tab-profile"
          aria-selected={activeTab === "profile"}
          aria-controls="panel-profile"
          onClick={() => setActiveTab("profile")}
          className={cn(
            "flex-1 sm:flex-initial inline-flex min-h-[40px] items-center justify-center rounded-[6px] px-4 text-xs sm:text-sm font-medium transition-colors duration-150 cursor-pointer",
            activeTab === "profile"
              ? "bg-card text-foreground shadow-xs"
              : "text-muted-foreground hover:text-foreground"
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
            "flex-1 sm:flex-initial inline-flex min-h-[40px] items-center justify-center gap-2 rounded-[6px] px-4 text-xs sm:text-sm font-medium transition-colors duration-150 cursor-pointer",
            activeTab === "integrations"
              ? "bg-card text-foreground shadow-xs"
              : "text-muted-foreground hover:text-foreground"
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

      {activeTab === "profile" ? (
        <div
          id="panel-profile"
          role="tabpanel"
          aria-labelledby="tab-profile"
          className="grid gap-6"
        >
          <form
            onSubmit={handleSaveProfile}
            className="rounded-[var(--radius-card)] border border-border bg-card p-6 grid gap-4"
          >
            <h2 className="text-lg font-semibold text-foreground">
              Profil Magang &amp; Zona Waktu
            </h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <label
                  htmlFor="s-company"
                  className="text-xs font-medium text-foreground"
                >
                  Nama instansi / perusahaan
                </label>
                <input
                  id="s-company"
                  type="text"
                  required
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  className="min-h-[44px] rounded-[var(--radius-button)] border border-border bg-background px-3.5 text-sm text-foreground"
                />
              </div>
              <div className="grid gap-1.5">
                <label
                  htmlFor="s-position"
                  className="text-xs font-medium text-foreground"
                >
                  Posisi magang
                </label>
                <input
                  id="s-position"
                  type="text"
                  required
                  value={position}
                  onChange={(e) => setPosition(e.target.value)}
                  className="min-h-[44px] rounded-[var(--radius-button)] border border-border bg-background px-3.5 text-sm text-foreground"
                />
              </div>
              <div className="grid gap-1.5">
                <label
                  htmlFor="s-supervisor"
                  className="text-xs font-medium text-foreground"
                >
                  Pembimbing (opsional)
                </label>
                <input
                  id="s-supervisor"
                  type="text"
                  value={supervisorName}
                  onChange={(e) => setSupervisorName(e.target.value)}
                  className="min-h-[44px] rounded-[var(--radius-button)] border border-border bg-background px-3.5 text-sm text-foreground"
                />
              </div>
              <div className="grid gap-1.5">
                <label
                  htmlFor="s-hours"
                  className="text-xs font-medium text-foreground"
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
                  className="min-h-[44px] rounded-[var(--radius-button)] border border-border bg-background px-3.5 text-sm text-foreground tabular-nums"
                />
              </div>
              <div className="grid gap-1.5">
                <label
                  htmlFor="s-start"
                  className="text-xs font-medium text-foreground"
                >
                  Tanggal mulai
                </label>
                <input
                  id="s-start"
                  type="date"
                  required
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="min-h-[44px] rounded-[var(--radius-button)] border border-border bg-background px-3.5 text-sm text-foreground tabular-nums"
                />
              </div>
              <div className="grid gap-1.5">
                <label
                  htmlFor="s-end"
                  className="text-xs font-medium text-foreground"
                >
                  Tanggal selesai
                </label>
                <input
                  id="s-end"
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
                htmlFor="s-tz"
                className="text-xs font-medium text-foreground"
              >
                Zona waktu sinyal kepadatan
              </label>
              <select
                id="s-tz"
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

            <div>
              <button
                type="submit"
                disabled={savingProfile}
                className="inline-flex items-center justify-center rounded-[var(--radius-button)] bg-primary px-5 min-h-[44px] text-sm font-medium text-primary-foreground hover:opacity-90 transition-opacity disabled:opacity-50 cursor-pointer"
              >
                {savingProfile ? "Menyimpan..." : "Simpan Profil"}
              </button>
            </div>
          </form>
        </div>
      ) : (
        <div
          id="panel-integrations"
          role="tabpanel"
          aria-labelledby="tab-integrations"
          className="grid gap-6"
        >
          {githubNotice === "connected" && (
            <div
              role="status"
              className="rounded-[var(--radius-card)] border border-border bg-card px-5 py-4 text-sm text-foreground"
            >
              Akun GitHub berhasil diperbarui. Pilih repository magang yang
              ingin dicatat di bawah.
            </div>
          )}

          {googleNotice === "connected" && (
            <div
              role="status"
              className="rounded-[var(--radius-card)] border border-border bg-card px-5 py-4 text-sm text-foreground"
            >
              Akun Google berhasil ditautkan. Anda dapat mengatur Google
              Calendar dan Google Drive per akun di bawah.
            </div>
          )}

          {/* Multi-Account GitHub & Repository Allowlist Card */}
          <div className="rounded-[var(--radius-card)] border border-border bg-card p-6 grid gap-5">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div className="flex items-start gap-3">
                <GitHubIcon className="h-5 w-5 shrink-0 mt-0.5 text-foreground" />
                <div>
                  <h2 className="text-lg font-semibold text-foreground">
                    GitHub &amp; Daftar Repository Magang
                  </h2>
                  <p className="text-sm text-muted-foreground mt-1 max-w-2xl leading-relaxed">
                    Anda dapat menautkan lebih dari satu akun GitHub (misalnya
                    pribadi dan kantor/kampus). Hanya repository yang dicentang
                    yang akan dicatat judul commit dan PR-nya, tanpa membaca isi
                    kode.
                  </p>
                </div>
              </div>

              <a
                href="/api/oauth/github/connect?mode=add&next=/settings/internship?tab=integrations"
                className="inline-flex shrink-0 items-center justify-center gap-2 rounded-[var(--radius-button)] bg-primary px-4 min-h-[44px] text-xs font-medium text-primary-foreground hover:opacity-90 transition-opacity"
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
              <ul className="divide-y divide-border rounded-[var(--radius-button)] border border-border bg-background">
                {githubAccounts.map((acc) => {
                  const isRelink = acc.status === "needs_relink";
                  const isActive = activeGithubAccountId === acc.id;
                  return (
                    <li
                      key={acc.id}
                      className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-medium text-foreground">
                          {acc.accountLabel}
                        </span>
                        {isRelink ? (
                          <span className="inline-flex items-center rounded-[var(--radius-pill)] bg-error-container px-2.5 py-0.5 text-[11px] font-medium text-on-error-container">
                            Perlu taut ulang
                          </span>
                        ) : (
                          <span className="inline-flex items-center rounded-[var(--radius-pill)] border border-border bg-card px-2.5 py-0.5 text-[11px] font-medium text-foreground">
                            Terhubung
                          </span>
                        )}
                        {connectedGithubAccounts.length > 1 &&
                          acc.status === "connected" && (
                            <button
                              type="button"
                              onClick={() => setSelectedGithubAccountId(acc.id)}
                              className={cn(
                                "inline-flex min-h-[28px] items-center rounded-[var(--radius-pill)] border px-2.5 text-[11px] font-medium transition-colors cursor-pointer",
                                isActive
                                  ? "border-primary bg-primary text-primary-foreground"
                                  : "border-border bg-card text-muted-foreground hover:text-foreground"
                              )}
                            >
                              {isActive ? "Sedang diatur" : "Atur repository"}
                            </button>
                          )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <a
                          href={`/api/oauth/github/connect?mode=${isRelink ? "relink" : "add"}&next=/settings/internship?tab=integrations`}
                          className="inline-flex items-center justify-center rounded-[var(--radius-button)] border border-border bg-card px-3 min-h-[36px] text-xs font-medium text-foreground hover:bg-muted transition-colors"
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
                          className="inline-flex items-center justify-center rounded-[var(--radius-button)] border border-border bg-card px-3 min-h-[36px] text-xs font-medium text-muted-foreground hover:bg-muted hover:text-destructive transition-colors cursor-pointer"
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
              <>
                <div className="rounded-[var(--radius-button)] border border-border bg-background p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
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
                      className="inline-flex shrink-0 items-center justify-center rounded-[var(--radius-button)] border border-border bg-card px-4 min-h-[44px] text-xs font-medium text-foreground hover:bg-muted transition-colors"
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

                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <input
                    type="search"
                    aria-label="Cari repository GitHub"
                    value={repoSearch}
                    onChange={(e) => setRepoSearch(e.target.value)}
                    placeholder="Cari repository (owner/nama)..."
                    className="min-h-[44px] w-full sm:max-w-sm rounded-[var(--radius-button)] border border-border bg-background px-3.5 text-sm text-foreground placeholder:text-muted-foreground"
                  />
                  <div className="flex items-center gap-2.5">
                    <span className="inline-flex shrink-0 items-center rounded-[var(--radius-pill)] border border-border bg-muted px-3 py-1 text-xs font-medium text-foreground tabular-nums">
                      {selectedRepos.size} dipilih
                    </span>
                    <button
                      type="button"
                      disabled={savingAllowlist}
                      onClick={handleSaveAllowlist}
                      className="inline-flex shrink-0 items-center justify-center rounded-[var(--radius-button)] bg-primary px-5 min-h-[44px] text-sm font-medium text-primary-foreground hover:opacity-90 transition-opacity disabled:opacity-50 cursor-pointer"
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
                  <ul className="divide-y divide-border rounded-[var(--radius-button)] border border-border bg-background max-h-80 overflow-y-auto">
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
              </>
            )}
          </div>

          {/* Multi-Account Google Calendar & Google Drive Card */}
          <div className="rounded-[var(--radius-card)] border border-border bg-card p-6 grid gap-5">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div className="flex items-start gap-3">
                <GoogleIcon className="h-5 w-5 shrink-0 mt-0.5" />
                <div>
                  <h2 className="text-lg font-semibold text-foreground">
                    Google Calendar &amp; Google Drive
                  </h2>
                  <p className="text-sm text-muted-foreground mt-1 max-w-2xl leading-relaxed">
                    Anda dapat menautkan akun Google pribadi maupun akun kantor
                    atau kampus, lalu memilih sumber Calendar dan Drive yang
                    aktif per akun (tanpa mengunduh isi dokumen dan nol akses
                    Gmail).
                  </p>
                </div>
              </div>

              <a
                href="/api/oauth/google/connect?mode=add&next=/settings/internship?tab=integrations"
                className="inline-flex shrink-0 items-center justify-center gap-2 rounded-[var(--radius-button)] bg-primary px-4 min-h-[44px] text-xs font-medium text-primary-foreground hover:opacity-90 transition-opacity"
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
                  const draft =
                    googleConfigDrafts[acc.id] ??
                    toGoogleConfigDraft(acc.sourceConfig);
                  const isSavingThis = savingGoogleAccountId === acc.id;

                  return (
                    <div
                      key={acc.id}
                      className="rounded-[var(--radius-button)] border border-border bg-background p-4 space-y-4"
                    >
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-medium text-foreground">
                            {acc.accountLabel}
                          </span>
                          {isRelink ? (
                            <span className="inline-flex items-center rounded-[var(--radius-pill)] bg-error-container px-2.5 py-0.5 text-[11px] font-medium text-on-error-container">
                              Perlu taut ulang
                            </span>
                          ) : (
                            <span className="inline-flex items-center rounded-[var(--radius-pill)] border border-border bg-card px-2.5 py-0.5 text-[11px] font-medium text-foreground">
                              Terhubung
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <a
                            href="/api/oauth/google/connect?mode=add&next=/settings/internship?tab=integrations"
                            className="inline-flex items-center justify-center rounded-[var(--radius-button)] border border-border bg-card px-3 min-h-[36px] text-xs font-medium text-foreground hover:bg-muted transition-colors"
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
                            className="inline-flex items-center justify-center rounded-[var(--radius-button)] border border-border bg-card px-3 min-h-[36px] text-xs font-medium text-muted-foreground hover:bg-muted hover:text-destructive transition-colors cursor-pointer"
                          >
                            Putuskan
                          </button>
                        </div>
                      </div>

                      {acc.status === "connected" && (
                        <div className="grid gap-3 border-t border-border pt-3 sm:grid-cols-2">
                          <div className="space-y-2 rounded-[var(--radius-button)] border border-border bg-card p-3">
                            <label className="flex items-start gap-2.5 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={draft.calendarEnabled}
                                onChange={(e) =>
                                  updateGoogleDraft(
                                    acc.id,
                                    { calendarEnabled: e.target.checked },
                                    acc.sourceConfig
                                  )
                                }
                                className="mt-0.5 h-4 w-4 accent-primary"
                              />
                              <div>
                                <span className="block text-xs font-semibold text-foreground">
                                  Google Calendar (Jadwal Rapat)
                                </span>
                                <span className="block text-[11px] text-muted-foreground mt-0.5">
                                  Mencatat jadwal pertemuan dan rapat kerja
                                  harian.
                                </span>
                              </div>
                            </label>

                            {draft.calendarEnabled && (
                              <div className="grid gap-1 pt-1">
                                <label
                                  htmlFor={`gcal-ids-${acc.id}`}
                                  className="text-[11px] font-medium text-muted-foreground"
                                >
                                  ID Kalender (pisahkan koma, bawaan: primary)
                                </label>
                                <input
                                  id={`gcal-ids-${acc.id}`}
                                  type="text"
                                  value={draft.calendarIdsText}
                                  onChange={(e) =>
                                    updateGoogleDraft(
                                      acc.id,
                                      { calendarIdsText: e.target.value },
                                      acc.sourceConfig
                                    )
                                  }
                                  placeholder="primary"
                                  className="min-h-[36px] rounded-[var(--radius-button)] border border-input bg-background px-2.5 text-xs text-foreground"
                                />
                              </div>
                            )}
                          </div>

                          <div className="space-y-2 rounded-[var(--radius-button)] border border-border bg-card p-3">
                            <label className="flex items-start gap-2.5 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={draft.driveEnabled}
                                onChange={(e) =>
                                  updateGoogleDraft(
                                    acc.id,
                                    { driveEnabled: e.target.checked },
                                    acc.sourceConfig
                                  )
                                }
                                className="mt-0.5 h-4 w-4 accent-primary"
                              />
                              <div>
                                <span className="block text-xs font-semibold text-foreground">
                                  Google Drive (Dokumen Kerja)
                                </span>
                                <span className="block text-[11px] text-muted-foreground mt-0.5">
                                  Hanya mencatat nama file &amp; waktu perubahan
                                  (tanpa mengunduh isi dokumen).
                                </span>
                              </div>
                            </label>

                            {draft.driveEnabled && (
                              <div className="grid gap-1 pt-1">
                                <label
                                  htmlFor={`gdrive-ids-${acc.id}`}
                                  className="text-[11px] font-medium text-muted-foreground"
                                >
                                  Filter ID Folder Drive (opsional, kosongkan
                                  untuk semua)
                                </label>
                                <input
                                  id={`gdrive-ids-${acc.id}`}
                                  type="text"
                                  value={draft.driveFolderIdsText}
                                  onChange={(e) =>
                                    updateGoogleDraft(
                                      acc.id,
                                      { driveFolderIdsText: e.target.value },
                                      acc.sourceConfig
                                    )
                                  }
                                  placeholder="Kosongkan untuk semua file kerja"
                                  className="min-h-[36px] rounded-[var(--radius-button)] border border-input bg-background px-2.5 text-xs text-foreground"
                                />
                              </div>
                            )}
                          </div>

                          <div className="sm:col-span-2 flex justify-end">
                            <button
                              type="button"
                              disabled={isSavingThis}
                              onClick={() => handleSaveGoogleConfig(acc)}
                              className="inline-flex min-h-[38px] items-center justify-center rounded-[var(--radius-button)] bg-primary px-4 text-xs font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50 transition-opacity cursor-pointer"
                            >
                              {isSavingThis
                                ? "Menyimpan..."
                                : "Simpan Pengaturan Google"}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

export default function SettingsInternshipPage() {
  return (
    <AppShell>
      <header className="border-b border-border pb-6">
        <p className="text-xs font-medium text-muted-foreground">Konfigurasi</p>
        <h1 className="type-expressive-title text-2xl sm:text-3xl text-foreground mt-1">
          Pengaturan
        </h1>
        <p className="text-sm text-muted-foreground mt-1.5">
          Kelola profil magang, zona waktu, serta tautan akun GitHub dan Google
          (Calendar &amp; Drive).
        </p>
      </header>

      <Suspense
        fallback={
          <p className="mt-8 text-sm text-muted-foreground">
            Memuat pengaturan...
          </p>
        }
      >
        <SettingsContent />
      </Suspense>
    </AppShell>
  );
}
