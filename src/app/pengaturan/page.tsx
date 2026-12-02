"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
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
};

type RepoItem = {
  fullName: string;
  name: string;
  owner: string;
  isPrivate: boolean;
  description: string | null;
  updatedAt: string | null;
};

type InternshipProfile = {
  companyName: string;
  roleTitle: string;
  supervisorName: string | null;
  startDate: string;
  endDate: string | null;
  weeklyTargetHours: number;
  allowedRepos: string[];
  privateReposOptIn: boolean;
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

function SettingsContent() {
  const searchParams = useSearchParams();
  const githubNotice = searchParams.get("github");

  const [accounts, setAccounts] = useState<LinkedAccountSummary[]>([]);
  const [hasInternship, setHasInternship] = useState(false);

  // Profile fields
  const [companyName, setCompanyName] = useState("");
  const [roleTitle, setRoleTitle] = useState("");
  const [supervisorName, setSupervisorName] = useState("");
  const [startDate, setStartDate] = useState(todayIsoDate);
  const [endDate, setEndDate] = useState("");
  const [weeklyTargetHours, setWeeklyTargetHours] = useState("40");
  const [timezone, setTimezone] = useState("Asia/Jakarta");
  const [savingProfile, setSavingProfile] = useState(false);

  // GitHub repos & allowlist state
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
              setHasInternship(true);
              setCompanyName(internData.internship.companyName);
              setRoleTitle(internData.internship.roleTitle);
              setSupervisorName(internData.internship.supervisorName ?? "");
              setStartDate(internData.internship.startDate);
              setEndDate(internData.internship.endDate ?? "");
              setWeeklyTargetHours(
                String(internData.internship.weeklyTargetHours)
              );
              setSelectedRepos(new Set(internData.internship.allowedRepos ?? []));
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
      const res = await fetch("/api/internship/allowlist", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          allowedRepos: Array.from(selectedRepos),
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
        toast.error(data.error ?? "Gagal menyimpan profil magang.");
        return;
      }
      setHasInternship(true);
      toast("Profil magang dan zona waktu diperbarui.");
    } catch {
      toast.error("Tidak dapat terhubung ke server.");
    } finally {
      setSavingProfile(false);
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
          className="rounded-[var(--radius-card)] border border-border bg-surface-low px-5 py-4 text-sm text-on-surface"
        >
          Tautan GitHub diperbarui. Daftar repository di bawah telah
          disinkronkan dengan izin terbaru Anda.
        </div>
      )}

      {/* Allowlist Repository GitHub */}
      <div className="rounded-[var(--radius-card)] border border-border bg-surface-low p-6 grid gap-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 className="font-serif text-xl text-on-surface flex items-center gap-2.5">
              <GitHubIcon className="h-5 w-5 shrink-0 text-on-surface" />
              <span>Allowlist Repository GitHub</span>
            </h2>
            <p className="text-sm text-on-surface-variant mt-1.5 max-w-2xl leading-relaxed">
              Hanya repository yang dicentang di sini yang akan dibaca
              metadatanya oleh connector GitHub. Repository lain tidak pernah
              disentuh.
            </p>
          </div>
          {githubConnected && (
            <span className="inline-flex shrink-0 items-center border border-border bg-surface px-3 py-1.5 text-xs font-medium text-on-surface">
              {selectedRepos.size} dipilih
            </span>
          )}
        </div>

        {!githubConnected && !githubNeedsRelink && (
          <div className="border border-border bg-surface p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-on-surface-variant">
              Tautkan akun GitHub terlebih dahulu untuk memilih repository
              allowlist.
            </p>
            <a
              href="/api/oauth/github/start?next=/pengaturan"
              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-none bg-primary px-5 min-h-[44px] text-xs uppercase tracking-[0.12em] font-medium text-primary-foreground hover:opacity-85 transition-opacity"
            >
              <GitHubIcon className="h-4 w-4 shrink-0" />
              <span>Tautkan GitHub</span>
            </a>
          </div>
        )}

        {githubNeedsRelink && (
          <div
            role="alert"
            className="bg-error-container px-4 py-3 text-sm text-on-error-container flex flex-wrap items-center justify-between gap-3"
          >
            <span>Tautan GitHub perlu taut ulang sebelum memuat repository.</span>
            <a
              href="/api/oauth/github/start?next=/pengaturan"
              className="inline-flex items-center justify-center rounded-none bg-primary px-4 min-h-[44px] text-xs uppercase tracking-[0.12em] font-medium text-primary-foreground"
            >
              Taut Ulang GitHub
            </a>
          </div>
        )}

        {githubConnected && (
          <>
            {/* Opt-in Private Repo disclosure */}
            <div className="border border-border bg-surface p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="max-w-xl">
                <p className="text-xs uppercase tracking-[0.14em] font-medium text-on-surface">
                  {hasPrivateScope
                    ? "Akses metadata repository privat aktif"
                    : "Opt-in repository privat (opsional)"}
                </p>
                <p className="text-xs text-on-surface-variant mt-1 leading-relaxed">
                  {hasPrivateScope
                    ? "Repository privat kini tampil dengan badge Private. Prolog tetap hanya membaca metadata commit, PR, dan issue tanpa diff atau isi kode."
                    : "Secara bawaan repository privat disembunyikan. Aktifkan izin repo jika ingin memilih repo privat; akses tetap metadata-only tanpa diff atau isi kode."}
                </p>
              </div>
              {!hasPrivateScope && (
                <a
                  href="/api/oauth/github/start?private=true&next=/pengaturan"
                  className="inline-flex shrink-0 items-center justify-center rounded-none border border-on-surface bg-surface px-4 min-h-[44px] text-xs uppercase tracking-[0.12em] font-medium text-on-surface hover:bg-primary hover:text-primary-foreground transition-colors"
                >
                  Aktifkan repo privat
                </a>
              )}
            </div>

            {reposError && (
              <div
                role="alert"
                className="bg-error-container px-4 py-3 text-sm text-on-error-container"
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
                className="min-h-[44px] w-full sm:max-w-sm rounded-none border border-border bg-surface px-3.5 text-sm text-on-surface placeholder:text-on-surface-variant focus:border-on-surface"
              />
              <button
                type="button"
                disabled={savingAllowlist || !hasInternship}
                onClick={handleSaveAllowlist}
                className="inline-flex shrink-0 items-center justify-center rounded-none bg-primary px-6 min-h-[44px] text-xs uppercase tracking-[0.12em] font-medium text-primary-foreground hover:opacity-85 transition-opacity disabled:opacity-50"
              >
                {savingAllowlist ? "Menyimpan..." : "Simpan Allowlist"}
              </button>
            </div>

            {!hasInternship && (
              <p className="text-xs text-on-surface-variant">
                Simpan profil magang di bawah terlebih dahulu agar allowlist
                dapat tersimpan.
              </p>
            )}

            {loadingRepos ? (
              <p className="text-sm text-on-surface-variant">
                Memuat daftar repository GitHub...
              </p>
            ) : filteredRepos.length === 0 ? (
              <p className="text-sm text-on-surface-variant">
                Tidak ada repository yang cocok.
              </p>
            ) : (
              <ul className="divide-y divide-border border border-border bg-surface max-h-80 overflow-y-auto">
                {filteredRepos.map((repo) => {
                  const checked = selectedRepos.has(repo.fullName);
                  return (
                    <li key={repo.fullName}>
                      <label className="flex items-start gap-3 px-4 py-3 min-h-[44px] cursor-pointer hover:bg-surface-low transition-colors">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleRepo(repo.fullName)}
                          className="mt-1 h-4 w-4 accent-primary"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-medium text-on-surface break-all">
                              {repo.fullName}
                            </span>
                            {repo.isPrivate && (
                              <span className="inline-flex items-center border border-on-surface px-1.5 py-0.5 text-[10px] uppercase tracking-[0.12em] font-medium text-on-surface">
                                Private
                              </span>
                            )}
                          </div>
                          {repo.description && (
                            <p className="text-xs text-on-surface-variant mt-0.5 line-clamp-1">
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

      {/* Tautan Akun dengan Unlink 5 detik Undo Toast */}
      <div className="rounded-[var(--radius-card)] border border-border bg-surface-low p-6 grid gap-4">
        <h2 className="font-serif text-xl text-on-surface">
          Status Tautan Akun
        </h2>

        <div className="grid gap-3">
          <div className="border border-border bg-surface p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3">
              <GitHubIcon className="h-5 w-5 shrink-0 text-on-surface" />
              <div>
                <p className="text-sm font-medium text-on-surface">GitHub</p>
                <div className="mt-1 text-xs">
                  {pendingUnlink.github ? (
                    <span className="text-on-surface-variant">
                      Memutuskan tautan dalam 5 detik...
                    </span>
                  ) : githubConnected ? (
                    <span className="text-on-surface-variant">
                      Terhubung: @{githubAccount.providerUsername ?? "github"}
                    </span>
                  ) : githubNeedsRelink ? (
                    <span className="inline-flex items-center bg-error-container px-2 py-0.5 font-medium text-on-error-container">
                      Perlu taut ulang
                    </span>
                  ) : (
                    <span className="text-on-surface-variant">Belum ditaut</span>
                  )}
                </div>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <a
                href="/api/oauth/github/start?next=/pengaturan"
                className="inline-flex items-center justify-center rounded-none border border-border bg-surface-low px-4 min-h-[44px] text-xs uppercase tracking-[0.12em] font-medium text-on-surface hover:bg-surface-high transition-colors"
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
                  className="inline-flex items-center justify-center rounded-none border border-border bg-surface px-4 min-h-[44px] text-xs uppercase tracking-[0.12em] font-medium text-on-surface hover:bg-surface-high transition-colors"
                >
                  Putuskan tautan
                </button>
              )}
            </div>
          </div>

          <div className="border border-border bg-surface p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3">
              <GoogleIcon className="h-5 w-5 shrink-0" />
              <div>
                <p className="text-sm font-medium text-on-surface">
                  Google Calendar &amp; Drive
                </p>
                <div className="mt-1 text-xs">
                  {pendingUnlink.google ? (
                    <span className="text-on-surface-variant">
                      Memutuskan tautan dalam 5 detik...
                    </span>
                  ) : googleConnected ? (
                    <span className="text-on-surface-variant">
                      Terhubung: {googleAccount.providerUsername ?? "google"}
                    </span>
                  ) : googleNeedsRelink ? (
                    <span className="inline-flex items-center bg-error-container px-2 py-0.5 font-medium text-on-error-container">
                      Perlu taut ulang
                    </span>
                  ) : (
                    <span className="text-on-surface-variant">Belum ditaut</span>
                  )}
                </div>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <a
                href="/api/oauth/google/start?next=/pengaturan"
                className="inline-flex items-center justify-center rounded-none border border-border bg-surface-low px-4 min-h-[44px] text-xs uppercase tracking-[0.12em] font-medium text-on-surface hover:bg-surface-high transition-colors"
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
                  className="inline-flex items-center justify-center rounded-none border border-border bg-surface px-4 min-h-[44px] text-xs uppercase tracking-[0.12em] font-medium text-on-surface hover:bg-surface-high transition-colors"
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
        className="rounded-[var(--radius-card)] border border-border bg-surface-low p-6 grid gap-4"
      >
        <h2 className="font-serif text-xl text-on-surface">
          Profil Magang &amp; Zona Waktu
        </h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-1.5">
            <label htmlFor="s-company" className="text-xs font-medium text-on-surface">
              Nama perusahaan
            </label>
            <input
              id="s-company"
              type="text"
              required
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              className="min-h-[44px] rounded-none border border-border bg-surface px-3.5 text-sm text-on-surface focus:border-on-surface"
            />
          </div>
          <div className="grid gap-1.5">
            <label htmlFor="s-role" className="text-xs font-medium text-on-surface">
              Posisi magang
            </label>
            <input
              id="s-role"
              type="text"
              required
              value={roleTitle}
              onChange={(e) => setRoleTitle(e.target.value)}
              className="min-h-[44px] rounded-none border border-border bg-surface px-3.5 text-sm text-on-surface focus:border-on-surface"
            />
          </div>
          <div className="grid gap-1.5">
            <label htmlFor="s-supervisor" className="text-xs font-medium text-on-surface">
              Pembimbing (opsional)
            </label>
            <input
              id="s-supervisor"
              type="text"
              value={supervisorName}
              onChange={(e) => setSupervisorName(e.target.value)}
              className="min-h-[44px] rounded-none border border-border bg-surface px-3.5 text-sm text-on-surface focus:border-on-surface"
            />
          </div>
          <div className="grid gap-1.5">
            <label htmlFor="s-hours" className="text-xs font-medium text-on-surface">
              Target jam mingguan
            </label>
            <input
              id="s-hours"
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
            <label htmlFor="s-start" className="text-xs font-medium text-on-surface">
              Tanggal mulai
            </label>
            <input
              id="s-start"
              type="date"
              required
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="min-h-[44px] rounded-none border border-border bg-surface px-3.5 text-sm text-on-surface focus:border-on-surface"
            />
          </div>
          <div className="grid gap-1.5">
            <label htmlFor="s-end" className="text-xs font-medium text-on-surface">
              Tanggal selesai (opsional)
            </label>
            <input
              id="s-end"
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="min-h-[44px] rounded-none border border-border bg-surface px-3.5 text-sm text-on-surface focus:border-on-surface"
            />
          </div>
        </div>

        <div className="grid gap-1.5 max-w-sm">
          <label htmlFor="s-tz" className="text-xs font-medium text-on-surface">
            Zona waktu sinyal kepadatan
          </label>
          <select
            id="s-tz"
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

        <div>
          <button
            type="submit"
            disabled={savingProfile}
            className="inline-flex items-center justify-center rounded-none bg-primary px-6 min-h-[44px] text-xs uppercase tracking-[0.12em] font-medium text-primary-foreground hover:opacity-85 transition-opacity disabled:opacity-50"
          >
            {savingProfile ? "Menyimpan..." : "Simpan Profil"}
          </button>
        </div>
      </form>

      {/* Retensi Data 90 Hari */}
      <div className="rounded-[var(--radius-card)] border border-border bg-surface-low p-5">
        <h2 className="font-serif text-lg text-on-surface">
          Retensi Data 90 Hari
        </h2>
        <p className="text-sm text-on-surface-variant mt-1 leading-relaxed">
          Metadata mentah pada aktivitas dihapus otomatis 90 hari setelah draf
          terkait diterima, sementara ringkasan draf dan riwayat laporan tetap
          tersimpan.
        </p>
      </div>

      <div>
        <Link
          href="/onboarding"
          className="inline-flex items-center justify-center rounded-none border border-border bg-surface px-5 min-h-[44px] text-xs uppercase tracking-[0.12em] font-medium text-on-surface hover:bg-surface-low transition-colors"
        >
          Buka Wizard Onboarding
        </Link>
      </div>
    </section>
  );
}

export default function SettingsPage() {
  return (
    <AppShell>
      <header className="border-b border-border pb-6">
        <p className="text-[11px] uppercase tracking-[0.16em] text-on-surface-variant">
          Konfigurasi
        </p>
        <h1 className="type-expressive-title text-3xl sm:text-4xl text-on-surface mt-1">
          Pengaturan &amp; <span className="italic">Allowlist Repo</span>
        </h1>
        <p className="text-sm text-on-surface-variant mt-2">
          Kelola profil magang, zona waktu sinyal kepadatan, tautan akun, dan
          daftar repository GitHub yang boleh dibaca metadatanya.
        </p>
      </header>

      <Suspense
        fallback={
          <p className="mt-8 text-sm text-on-surface-variant">
            Memuat pengaturan...
          </p>
        }
      >
        <SettingsContent />
      </Suspense>
    </AppShell>
  );
}
