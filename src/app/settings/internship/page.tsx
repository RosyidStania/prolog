"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { saveCustomFieldsAction } from "@/actions/reports";
import { AppShell } from "@/components/app-shell";
import { GitHubIcon, GoogleIcon } from "@/components/provider-icons";
import type { CustomFieldItem } from "@/db/schema";
import { useUnlinkAccount } from "@/hooks/use-unlink-account";
import { CUSTOM_FIELD_PRESETS } from "@/lib/reports/template";

type LinkedAccountSummary = {
  id: string;
  provider: "github" | "google";
  accountLabel: string;
  status: "connected" | "needs_relink" | "disconnected";
  scopes: string[];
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
  customFields?: CustomFieldItem[];
};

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

function SettingsContent() {
  const searchParams = useSearchParams();
  const githubNotice = searchParams.get("github");

  const [accounts, setAccounts] = useState<LinkedAccountSummary[]>([]);
  const [githubAccountId, setGithubAccountId] = useState<string | null>(null);

  const [companyName, setCompanyName] = useState("");
  const [position, setPosition] = useState("");
  const [supervisorName, setSupervisorName] = useState("");
  const [startDate, setStartDate] = useState(todayIsoDate);
  const [endDate, setEndDate] = useState(defaultEndIsoDate);
  const [targetHoursPerWeek, setTargetHoursPerWeek] = useState("40");
  const [timezone, setTimezone] = useState("Asia/Jakarta");
  const [savingProfile, setSavingProfile] = useState(false);

  const [customFields, setCustomFields] = useState<CustomFieldItem[]>([]);
  const [savingCustomFields, setSavingCustomFields] = useState(false);

  const [repos, setRepos] = useState<RepoItem[]>([]);
  const [hasPrivateScope, setHasPrivateScope] = useState(false);
  const [selectedRepos, setSelectedRepos] = useState<Set<string>>(new Set());
  const [repoSearch, setRepoSearch] = useState("");
  const [loadingRepos, setLoadingRepos] = useState(true);
  const [reposError, setReposError] = useState<string | null>(null);
  const [savingAllowlist, setSavingAllowlist] = useState(false);

  const { pendingUnlink, scheduleUnlink } = useUnlinkAccount();

  useEffect(() => {
    let cancelled = false;

    async function loadAll() {
      try {
        const [accRes, internRes, reposRes] = await Promise.all([
          fetch("/api/linked-accounts", { cache: "no-store" }),
          fetch("/api/internship", { cache: "no-store" }),
          fetch("/api/github/repos", { cache: "no-store" }),
        ]);

        if (cancelled) return;

        if (accRes.ok) {
          const accData = (await accRes.json()) as {
            accounts: LinkedAccountSummary[];
          };
          if (!cancelled) setAccounts(accData.accounts ?? []);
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
              setCustomFields(internData.internship.customFields ?? []);
            }
          }
        }

        if (reposRes.status === 404) {
          if (!cancelled) {
            setRepos([]);
            setHasPrivateScope(false);
          }
        } else {
          const repoData = (await reposRes.json().catch(() => ({}))) as {
            accountId?: string;
            repos?: RepoItem[];
            hasPrivateScope?: boolean;
            allowedRepos?: string[];
            error?: string;
          };
          if (!cancelled) {
            if (!reposRes.ok) {
              setReposError(
                repoData.error ?? "Gagal memuat daftar repository GitHub."
              );
            } else {
              setGithubAccountId(repoData.accountId ?? null);
              setRepos(repoData.repos ?? []);
              setHasPrivateScope(Boolean(repoData.hasPrivateScope));
              setSelectedRepos(new Set(repoData.allowedRepos ?? []));
            }
          }
        }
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

    void loadAll();
    return () => {
      cancelled = true;
    };
  }, []);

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
        toast.error(data.error ?? "Gagal menyimpan allowlist repository.");
        return;
      }
      setSelectedRepos(new Set(data.allowedRepos ?? []));
      toast(
        `Allowlist tersimpan (${data.allowedRepos?.length ?? 0} repository aktif).`
      );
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
      toast("Profil magang dan zona waktu diperbarui.");
    } catch {
      toast.error("Tidak dapat terhubung ke server.");
    } finally {
      setSavingProfile(false);
    }
  }

  function handleAddCustomField(preset?: { key: string; label: string }) {
    if (customFields.length >= 10) {
      toast.error("Maksimal 10 variabel header custom prodi.");
      return;
    }
    if (preset && customFields.some((item) => item.key === preset.key)) {
      toast.message(`Variabel "${preset.key}" sudah ada.`);
      return;
    }
    const nextKey = preset?.key ?? `field_${customFields.length + 1}`;
    const nextLabel = preset?.label ?? `Variabel ${customFields.length + 1}`;
    setCustomFields((prev) => [
      ...prev,
      { key: nextKey, label: nextLabel, value: "" },
    ]);
  }

  function handleUpdateCustomField(
    index: number,
    patch: Partial<CustomFieldItem>
  ) {
    setCustomFields((prev) =>
      prev.map((item, idx) => (idx === index ? { ...item, ...patch } : item))
    );
  }

  function handleRemoveCustomField(index: number) {
    setCustomFields((prev) => prev.filter((_, idx) => idx !== index));
  }

  async function handleSaveCustomFields(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSavingCustomFields(true);
    try {
      const res = await saveCustomFieldsAction({ customFields });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      setCustomFields(res.data);
      toast.success(
        `Variabel header prodi tersimpan (${res.data.length} variabel).`
      );
    } finally {
      setSavingCustomFields(false);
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

  return (
    <section className="mt-8 grid gap-6">
      {githubNotice === "connected" && (
        <div
          role="status"
          className="rounded-[var(--radius-card)] border border-border bg-card px-5 py-4 text-sm text-foreground"
        >
          Tautan GitHub diperbarui. Daftar repository di bawah telah
          disinkronkan dengan izin terbaru Anda.
        </div>
      )}

      {/* Allowlist Repository GitHub */}
      <div className="rounded-[var(--radius-card)] border border-border bg-card p-6 grid gap-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-foreground flex items-center gap-2.5">
              <GitHubIcon className="h-5 w-5 shrink-0 text-foreground" />
              <span>Allowlist Repository GitHub</span>
            </h2>
            <p className="text-sm text-muted-foreground mt-1 max-w-2xl leading-relaxed">
              Hanya repository yang dicentang di sini yang akan dibaca
              metadatanya oleh connector GitHub. Repository lain tidak pernah
              disentuh.
            </p>
          </div>
          {githubConnected && (
            <span className="inline-flex shrink-0 items-center rounded-[var(--radius-pill)] border border-border bg-muted px-3 py-1 text-xs font-medium text-foreground tabular-nums">
              {selectedRepos.size} dipilih
            </span>
          )}
        </div>

        {!githubConnected && !githubNeedsRelink && (
          <div className="rounded-[var(--radius-button)] border border-border bg-background p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-muted-foreground">
              Tautkan akun GitHub terlebih dahulu untuk memilih repository
              allowlist.
            </p>
            <a
              href="/api/oauth/github/connect?mode=add&next=/settings/internship"
              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-[var(--radius-button)] bg-primary px-4 min-h-[44px] text-sm font-medium text-primary-foreground hover:opacity-90 transition-opacity"
            >
              <GitHubIcon className="h-4 w-4 shrink-0" />
              <span>Tautkan GitHub</span>
            </a>
          </div>
        )}

        {githubNeedsRelink && (
          <div
            role="alert"
            className="rounded-[var(--radius-button)] bg-error-container px-4 py-3 text-sm text-on-error-container flex flex-wrap items-center justify-between gap-3"
          >
            <span>Tautan GitHub perlu taut ulang sebelum memuat repository.</span>
            <a
              href="/api/oauth/github/connect?mode=relink&next=/settings/internship"
              className="inline-flex items-center justify-center rounded-[var(--radius-button)] bg-primary px-4 min-h-[44px] text-sm font-medium text-primary-foreground"
            >
              Taut Ulang GitHub
            </a>
          </div>
        )}

        {githubConnected && (
          <>
            <div className="rounded-[var(--radius-button)] border border-border bg-background p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="max-w-xl">
                <p className="text-xs font-semibold text-foreground">
                  {hasPrivateScope
                    ? "Akses metadata repository privat aktif"
                    : "Opt-in repository privat (opsional)"}
                </p>
                <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                  {hasPrivateScope
                    ? "Repository privat kini tampil dengan badge Private. Prolog tetap hanya membaca metadata commit, PR, dan issue tanpa diff atau isi kode."
                    : "Secara bawaan repository privat disembunyikan. Aktifkan izin repo jika ingin memilih repo privat; akses tetap metadata-only tanpa diff atau isi kode."}
                </p>
              </div>
              {!hasPrivateScope && (
                <a
                  href="/api/oauth/github/connect?mode=upgrade&private=true&next=/settings/internship"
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
              <button
                type="button"
                disabled={savingAllowlist}
                onClick={handleSaveAllowlist}
                className="inline-flex shrink-0 items-center justify-center rounded-[var(--radius-button)] bg-primary px-5 min-h-[44px] text-sm font-medium text-primary-foreground hover:opacity-90 transition-opacity disabled:opacity-50"
              >
                {savingAllowlist ? "Menyimpan..." : "Simpan Allowlist"}
              </button>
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

      {/* Status Tautan Akun */}
      <div className="rounded-[var(--radius-card)] border border-border bg-card p-6 grid gap-4">
        <h2 className="text-lg font-semibold text-foreground">
          Status Tautan Akun
        </h2>

        <div className="grid gap-3">
          <div className="rounded-[var(--radius-button)] border border-border bg-background p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3">
              <GitHubIcon className="h-5 w-5 shrink-0 text-foreground" />
              <div>
                <p className="text-sm font-medium text-foreground">GitHub</p>
                <div className="mt-1 text-xs">
                  {pendingUnlink.github ? (
                    <span className="text-muted-foreground">
                      Memutuskan tautan dalam 5 detik...
                    </span>
                  ) : githubConnected ? (
                    <span className="text-muted-foreground">
                      Terhubung: {githubAccount.accountLabel}
                    </span>
                  ) : githubNeedsRelink ? (
                    <span className="inline-flex items-center rounded-[var(--radius-pill)] bg-error-container px-2.5 py-0.5 font-medium text-on-error-container">
                      Perlu taut ulang
                    </span>
                  ) : (
                    <span className="text-muted-foreground">Belum ditaut</span>
                  )}
                </div>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <a
                href="/api/oauth/github/connect?mode=add&next=/settings/internship"
                className="inline-flex items-center justify-center rounded-[var(--radius-button)] border border-border bg-card px-4 min-h-[44px] text-xs font-medium text-foreground hover:bg-muted transition-colors"
              >
                {githubConnected ? "Taut Ulang" : "Tautkan"}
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
                        setHasPrivateScope(false);
                      },
                    })
                  }
                  className="inline-flex items-center justify-center rounded-[var(--radius-button)] border border-border bg-background px-4 min-h-[44px] text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                >
                  Putuskan tautan
                </button>
              )}
            </div>
          </div>

          <div className="rounded-[var(--radius-button)] border border-border bg-background p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3">
              <GoogleIcon className="h-5 w-5 shrink-0" />
              <div>
                <p className="text-sm font-medium text-foreground">
                  Google Calendar
                </p>
                <div className="mt-1 text-xs">
                  {pendingUnlink.google ? (
                    <span className="text-muted-foreground">
                      Memutuskan tautan dalam 5 detik...
                    </span>
                  ) : googleConnected ? (
                    <span className="text-muted-foreground">
                      Terhubung: {googleAccount.accountLabel}
                    </span>
                  ) : googleNeedsRelink ? (
                    <span className="inline-flex items-center rounded-[var(--radius-pill)] bg-error-container px-2.5 py-0.5 font-medium text-on-error-container">
                      Perlu taut ulang
                    </span>
                  ) : (
                    <span className="text-muted-foreground">Belum ditaut</span>
                  )}
                </div>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <a
                href="/api/oauth/google/connect?mode=add&next=/settings/internship"
                className="inline-flex items-center justify-center rounded-[var(--radius-button)] border border-border bg-card px-4 min-h-[44px] text-xs font-medium text-foreground hover:bg-muted transition-colors"
              >
                {googleConnected ? "Taut Ulang" : "Tautkan"}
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
                  className="inline-flex items-center justify-center rounded-[var(--radius-button)] border border-border bg-background px-4 min-h-[44px] text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                >
                  Putuskan tautan
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Profil Magang & Zona Waktu */}
      <form
        onSubmit={handleSaveProfile}
        className="rounded-[var(--radius-card)] border border-border bg-card p-6 grid gap-4"
      >
        <h2 className="text-lg font-semibold text-foreground">
          Profil Magang &amp; Zona Waktu
        </h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-1.5">
            <label htmlFor="s-company" className="text-xs font-medium text-foreground">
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
            <label htmlFor="s-position" className="text-xs font-medium text-foreground">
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
            <label htmlFor="s-supervisor" className="text-xs font-medium text-foreground">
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
            <label htmlFor="s-hours" className="text-xs font-medium text-foreground">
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
            <label htmlFor="s-start" className="text-xs font-medium text-foreground">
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
            <label htmlFor="s-end" className="text-xs font-medium text-foreground">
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
          <label htmlFor="s-tz" className="text-xs font-medium text-foreground">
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
            className="inline-flex items-center justify-center rounded-[var(--radius-button)] bg-primary px-5 min-h-[44px] text-sm font-medium text-primary-foreground hover:opacity-90 transition-opacity disabled:opacity-50"
          >
            {savingProfile ? "Menyimpan..." : "Simpan Profil"}
          </button>
        </div>
      </form>

      {/* Variabel Header Custom Prodi (maks. 10) */}
      <form
        onSubmit={handleSaveCustomFields}
        className="rounded-[var(--radius-card)] border border-border bg-card p-6 grid gap-4"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-foreground">
              Variabel Header Custom Prodi
            </h2>
            <p className="text-sm text-muted-foreground mt-1 max-w-2xl leading-relaxed">
              Tambahkan hingga 10 variabel identitas kampus (seperti NIM, Prodi,
              Fakultas, Divisi) untuk ditampilkan pada blok header Excel dan
              kolom kustom di{" "}
              <Link href="/reports" className="underline text-foreground">
                Logbook &amp; Export
              </Link>
              .
            </p>
          </div>
          <span className="inline-flex shrink-0 items-center rounded-[var(--radius-pill)] border border-border bg-muted px-3 py-1 text-xs font-medium text-foreground tabular-nums">
            {customFields.length}/10 variabel
          </span>
        </div>

        {/* Preset Quick-Add Chips */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-muted-foreground">Tambah cepat:</span>
          {CUSTOM_FIELD_PRESETS.map((preset) => (
            <button
              key={preset.key}
              type="button"
              disabled={customFields.length >= 10}
              onClick={() => handleAddCustomField(preset)}
              className="inline-flex min-h-[32px] items-center gap-1 rounded-[var(--radius-pill)] border border-border bg-background px-3 text-xs font-medium text-foreground hover:bg-muted disabled:opacity-50 transition-colors cursor-pointer"
            >
              <Plus className="h-3 w-3" aria-hidden="true" />
              {preset.label}
            </button>
          ))}
          <button
            type="button"
            disabled={customFields.length >= 10}
            onClick={() => handleAddCustomField()}
            className="inline-flex min-h-[32px] items-center gap-1 rounded-[var(--radius-pill)] border border-border bg-secondary px-3 text-xs font-medium text-secondary-foreground hover:bg-muted disabled:opacity-50 transition-colors cursor-pointer"
          >
            <Plus className="h-3 w-3" aria-hidden="true" />
            Variabel Kustom
          </button>
        </div>

        {customFields.length === 0 ? (
          <p className="rounded-[var(--radius-button)] border border-dashed border-border bg-background px-4 py-4 text-xs text-muted-foreground">
            Belum ada variabel header prodi. Klik salah satu tombol Tambah cepat
            di atas atau Variabel Kustom.
          </p>
        ) : (
          <div className="space-y-3">
            {customFields.map((field, index) => (
              <div
                key={`${index}-${field.key}`}
                className="grid gap-3 rounded-[var(--radius-button)] border border-border bg-background p-3.5 sm:grid-cols-[1fr_1fr_1.4fr_auto] sm:items-end"
              >
                <div className="grid gap-1">
                  <label
                    htmlFor={`cf-key-${index}`}
                    className="text-[11px] font-medium text-muted-foreground"
                  >
                    Key (a-z, 0-9, _)
                  </label>
                  <input
                    id={`cf-key-${index}`}
                    type="text"
                    required
                    pattern="[a-z0-9_]{2,32}"
                    value={field.key}
                    onChange={(e) =>
                      handleUpdateCustomField(index, {
                        key: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ""),
                      })
                    }
                    className="min-h-[40px] rounded-[var(--radius-button)] border border-border bg-card px-3 font-mono text-xs text-foreground"
                  />
                </div>
                <div className="grid gap-1">
                  <label
                    htmlFor={`cf-label-${index}`}
                    className="text-[11px] font-medium text-muted-foreground"
                  >
                    Label Header
                  </label>
                  <input
                    id={`cf-label-${index}`}
                    type="text"
                    required
                    maxLength={64}
                    value={field.label}
                    onChange={(e) =>
                      handleUpdateCustomField(index, { label: e.target.value })
                    }
                    className="min-h-[40px] rounded-[var(--radius-button)] border border-border bg-card px-3 text-sm text-foreground"
                  />
                </div>
                <div className="grid gap-1">
                  <label
                    htmlFor={`cf-val-${index}`}
                    className="text-[11px] font-medium text-muted-foreground"
                  >
                    Nilai
                  </label>
                  <input
                    id={`cf-val-${index}`}
                    type="text"
                    maxLength={200}
                    placeholder="Isi nilai header prodi"
                    value={field.value}
                    onChange={(e) =>
                      handleUpdateCustomField(index, { value: e.target.value })
                    }
                    className="min-h-[40px] rounded-[var(--radius-button)] border border-border bg-card px-3 text-sm text-foreground"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => handleRemoveCustomField(index)}
                  aria-label={`Hapus variabel ${field.label || field.key}`}
                  className="inline-flex h-10 w-10 items-center justify-center rounded-[var(--radius-button)] border border-border bg-card text-muted-foreground hover:text-destructive hover:bg-muted transition-colors cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        )}

        <div>
          <button
            type="submit"
            disabled={savingCustomFields}
            className="inline-flex items-center justify-center rounded-[var(--radius-button)] bg-primary px-5 min-h-[44px] text-sm font-medium text-primary-foreground hover:opacity-90 transition-opacity disabled:opacity-50"
          >
            {savingCustomFields
              ? "Menyimpan..."
              : "Simpan Variabel Header Prodi"}
          </button>
        </div>
      </form>

      <div>
        <Link
          href="/onboarding"
          className="inline-flex items-center justify-center rounded-[var(--radius-button)] border border-border bg-card px-4 min-h-[44px] text-sm font-medium text-foreground hover:bg-muted transition-colors"
        >
          Buka Wizard Onboarding
        </Link>
      </div>
    </section>
  );
}

export default function SettingsInternshipPage() {
  return (
    <AppShell>
      <header className="border-b border-border pb-6">
        <p className="text-xs font-medium text-muted-foreground">Konfigurasi</p>
        <h1 className="type-expressive-title text-2xl sm:text-3xl text-foreground mt-1">
          Pengaturan Profil &amp; Allowlist
        </h1>
        <p className="text-sm text-muted-foreground mt-1.5">
          Kelola profil magang, zona waktu sinyal kepadatan, tautan akun, dan
          daftar repository GitHub yang boleh dibaca metadatanya.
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
