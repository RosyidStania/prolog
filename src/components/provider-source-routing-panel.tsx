"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Loader2, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import type {
  JiraSourceConfig,
  ProviderSourceConfig,
  SupabaseSourceConfig,
  VercelSourceConfig,
} from "@/db/schema";
import { cn } from "@/lib/utils";

type ManagedProvider = "vercel" | "supabase" | "jira";

type VercelProject = {
  id: string;
  name: string;
  framework: string | null;
  updatedAt: number | null;
};

type SupabaseProject = {
  ref: string;
  name: string;
  organizationId: string | null;
  status: string;
  isPaused: boolean;
};

type JiraSite = {
  cloud_id: string;
  name: string;
  url: string;
};

type JiraProject = {
  cloudId: string;
  siteName: string;
  id: string;
  key: string;
  name: string;
  projectTypeKey: string | null;
};

type JiraSiteError = {
  cloudId: string;
  siteName: string;
  error: string;
};

export interface ProviderSourceRoutingPanelProps {
  accountId: string;
  provider: ManagedProvider;
  accountLabel: string;
  sourceConfig: ProviderSourceConfig | null | undefined;
  syncErrorMessage?: string | null;
  onSaved: (nextConfig: ProviderSourceConfig) => void;
}

function readVercelConfig(
  cfg: ProviderSourceConfig | null | undefined
): VercelSourceConfig {
  if (cfg && "selected_vercel_project_ids" in cfg) {
    return {
      selected_vercel_project_ids: cfg.selected_vercel_project_ids ?? [],
      team_id: cfg.team_id ?? null,
      include_setup_events: cfg.include_setup_events ?? true,
    };
  }
  return {
    selected_vercel_project_ids: [],
    team_id: null,
    include_setup_events: true,
  };
}

function readSupabaseConfig(
  cfg: ProviderSourceConfig | null | undefined
): SupabaseSourceConfig {
  if (cfg && "selected_supabase_project_refs" in cfg) {
    return {
      selected_supabase_project_refs: cfg.selected_supabase_project_refs ?? [],
      include_ddl_logs: cfg.include_ddl_logs ?? true,
    };
  }
  return {
    selected_supabase_project_refs: [],
    include_ddl_logs: true,
  };
}

function readJiraConfig(
  cfg: ProviderSourceConfig | null | undefined
): JiraSourceConfig {
  if (cfg && "selected_jira_cloud_ids" in cfg) {
    return {
      selected_jira_cloud_ids: cfg.selected_jira_cloud_ids ?? [],
      selected_jira_project_keys: cfg.selected_jira_project_keys ?? [],
      include_worklogs: cfg.include_worklogs ?? true,
      accessible_resources: cfg.accessible_resources,
    };
  }
  return {
    selected_jira_cloud_ids: [],
    selected_jira_project_keys: [],
    include_worklogs: true,
  };
}

export function ProviderSourceRoutingPanel({
  accountId,
  provider,
  accountLabel,
  sourceConfig,
  syncErrorMessage,
  onSaved,
}: ProviderSourceRoutingPanelProps) {
  const initialVercel = useMemo(
    () => readVercelConfig(sourceConfig),
    [sourceConfig]
  );
  const initialSupabase = useMemo(
    () => readSupabaseConfig(sourceConfig),
    [sourceConfig]
  );
  const initialJira = useMemo(
    () => readJiraConfig(sourceConfig),
    [sourceConfig]
  );

  const [selectedVercelIds, setSelectedVercelIds] = useState<string[]>(
    initialVercel.selected_vercel_project_ids
  );
  const [includeSetupEvents, setIncludeSetupEvents] = useState<boolean>(
    initialVercel.include_setup_events
  );
  const [vercelProjects, setVercelProjects] = useState<VercelProject[]>([]);

  const [selectedSupabaseRefs, setSelectedSupabaseRefs] = useState<string[]>(
    initialSupabase.selected_supabase_project_refs
  );
  const [includeDdlLogs, setIncludeDdlLogs] = useState<boolean>(
    initialSupabase.include_ddl_logs
  );
  const [supabaseProjects, setSupabaseProjects] = useState<SupabaseProject[]>(
    []
  );

  const [selectedJiraCloudIds, setSelectedJiraCloudIds] = useState<string[]>(
    initialJira.selected_jira_cloud_ids
  );
  const [selectedJiraProjectKeys, setSelectedJiraProjectKeys] = useState<
    string[]
  >(initialJira.selected_jira_project_keys);
  const [includeWorklogs, setIncludeWorklogs] = useState<boolean>(
    initialJira.include_worklogs
  );
  const [jiraSites, setJiraSites] = useState<JiraSite[]>(
    initialJira.accessible_resources ?? []
  );
  const [jiraProjects, setJiraProjects] = useState<JiraProject[]>([]);
  const [jiraSiteErrors, setJiraSiteErrors] = useState<JiraSiteError[]>([]);

  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const loadResources = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await fetch(
        `/api/providers/${provider}/resources?accountId=${encodeURIComponent(accountId)}`,
        { cache: "no-store" }
      );
      const data = (await res.json().catch(() => ({}))) as Record<
        string,
        unknown
      >;
      if (!res.ok) {
        setLoadError(
          typeof data.error === "string"
            ? data.error
            : `Gagal memuat daftar resource ${provider}.`
        );
        return;
      }

      if (provider === "vercel") {
        setVercelProjects(
          Array.isArray(data.projects)
            ? (data.projects as VercelProject[])
            : []
        );
      } else if (provider === "supabase") {
        setSupabaseProjects(
          Array.isArray(data.projects)
            ? (data.projects as SupabaseProject[])
            : []
        );
      } else {
        setJiraSites(
          Array.isArray(data.sites) ? (data.sites as JiraSite[]) : []
        );
        setJiraProjects(
          Array.isArray(data.projects) ? (data.projects as JiraProject[]) : []
        );
        setJiraSiteErrors(
          Array.isArray(data.siteErrors)
            ? (data.siteErrors as JiraSiteError[])
            : []
        );
      }
      setLoaded(true);
    } catch {
      setLoadError(`Tidak dapat terhubung ke server saat memuat ${provider}.`);
    } finally {
      setLoading(false);
    }
  }, [accountId, provider]);

  useEffect(() => {
    let cancelled = false;

    async function fetchInitial() {
      try {
        const res = await fetch(
          `/api/providers/${provider}/resources?accountId=${encodeURIComponent(accountId)}`,
          { cache: "no-store" }
        );
        const data = (await res.json().catch(() => ({}))) as Record<
          string,
          unknown
        >;
        if (cancelled) return;
        if (!res.ok) {
          setLoadError(
            typeof data.error === "string"
              ? data.error
              : `Gagal memuat daftar resource ${provider}.`
          );
          return;
        }

        if (provider === "vercel") {
          setVercelProjects(
            Array.isArray(data.projects)
              ? (data.projects as VercelProject[])
              : []
          );
        } else if (provider === "supabase") {
          setSupabaseProjects(
            Array.isArray(data.projects)
              ? (data.projects as SupabaseProject[])
              : []
          );
        } else {
          setJiraSites(
            Array.isArray(data.sites) ? (data.sites as JiraSite[]) : []
          );
          setJiraProjects(
            Array.isArray(data.projects) ? (data.projects as JiraProject[]) : []
          );
          setJiraSiteErrors(
            Array.isArray(data.siteErrors)
              ? (data.siteErrors as JiraSiteError[])
              : []
          );
        }
        setLoaded(true);
      } catch {
        if (!cancelled) {
          setLoadError(
            `Tidak dapat terhubung ke server saat memuat ${provider}.`
          );
        }
      }
    }

    void fetchInitial();
    return () => {
      cancelled = true;
    };
  }, [accountId, provider]);

  function toggleValue(list: string[], value: string): string[] {
    return list.includes(value)
      ? list.filter((item) => item !== value)
      : [...list, value];
  }

  async function handleSave() {
    setSaving(true);
    try {
      const nextConfig: ProviderSourceConfig =
        provider === "vercel"
          ? {
              selected_vercel_project_ids: selectedVercelIds,
              include_setup_events: includeSetupEvents,
            }
          : provider === "supabase"
            ? {
                selected_supabase_project_refs: selectedSupabaseRefs,
                include_ddl_logs: includeDdlLogs,
              }
            : {
                selected_jira_cloud_ids: selectedJiraCloudIds,
                selected_jira_project_keys: selectedJiraProjectKeys,
                include_worklogs: includeWorklogs,
              };

      const res = await fetch("/api/linked-accounts", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          provider,
          accountId,
          sourceConfig: nextConfig,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        account?: { sourceConfig?: ProviderSourceConfig | null };
      };
      if (!res.ok) {
        toast.error(data.error ?? "Gagal menyimpan pengaturan integrasi.");
        return;
      }

      onSaved(data.account?.sourceConfig ?? nextConfig);
      toast.success(`Pengaturan ${accountLabel} berhasil disimpan.`);
    } catch {
      toast.error("Tidak dapat menghubungi server.");
    } finally {
      setSaving(false);
    }
  }

  const isJiraRateLimited =
    provider === "jira" &&
    typeof syncErrorMessage === "string" &&
    syncErrorMessage.includes("429");

  return (
    <div className="space-y-4 border-t border-border pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[11px] font-medium uppercase tracking-wider text-text-secondary">
          {provider === "vercel"
            ? "Pilih project Vercel"
            : provider === "supabase"
              ? "Pilih project Supabase"
              : "Pilih site & project Jira Cloud"}
        </p>
        <button
          type="button"
          onClick={() => void loadResources()}
          disabled={loading}
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs font-medium text-foreground transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 cursor-pointer"
        >
          {loading ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          <span>Muat ulang</span>
        </button>
      </div>

      {isJiraRateLimited ? (
        <div
          role="status"
          className="rounded-md border border-[var(--badge-amber-border)] bg-[var(--badge-amber-bg)] px-3 py-2 text-xs text-[var(--badge-amber-fg)]"
        >
          Batas frekuensi API Jira Cloud (429) tercapai pada sinkronisasi
          terakhir. Sinkronisasi berikutnya akan mencoba ulang secara otomatis.
        </div>
      ) : null}

      {provider === "vercel" && (
        <div className="space-y-3">
          {loading && !loaded ? (
            <p className="text-xs text-muted-foreground">
              Memuat daftar project Vercel...
            </p>
          ) : vercelProjects.length > 0 ? (
            <ul className="max-h-52 divide-y divide-border overflow-y-auto rounded-md border border-border bg-card">
              {vercelProjects.map((proj) => (
                <li key={proj.id}>
                  <label className="flex min-h-[44px] items-center gap-2.5 px-3 py-2 text-xs transition-colors hover:bg-surface-hover cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selectedVercelIds.includes(proj.id)}
                      onChange={() =>
                        setSelectedVercelIds((prev) =>
                          toggleValue(prev, proj.id)
                        )
                      }
                      className="h-4 w-4 shrink-0 accent-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    />
                    <span className="min-w-0 flex-1 truncate font-medium text-foreground">
                      {proj.name}
                    </span>
                    {proj.framework ? (
                      <span className="shrink-0 rounded border border-border bg-surface-subtle px-1.5 py-0.5 font-mono text-[10px] text-text-secondary">
                        {proj.framework}
                      </span>
                    ) : null}
                  </label>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-muted-foreground">
              Tidak ada project Vercel ditemukan atau semua project akan
              disinkronkan jika daftar kosong.
            </p>
          )}

          <label className="flex min-h-[44px] items-start gap-2.5 rounded-md border border-border bg-card px-3 py-2.5 text-xs cursor-pointer hover:bg-surface-hover transition-colors">
            <input
              type="checkbox"
              checked={includeSetupEvents}
              onChange={(e) => setIncludeSetupEvents(e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 accent-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
            <span className="leading-relaxed text-muted-foreground">
              <strong className="font-medium text-foreground">
                Catat event setup build
              </strong>{" "}
              (hanya metadata status, tanpa nilai environment variable).
            </span>
          </label>
        </div>
      )}

      {provider === "supabase" && (
        <div className="space-y-3">
          <p className="text-xs text-muted-foreground leading-relaxed">
            Mengambil riwayat migrasi DB, Edge Functions, dan log DDL dalam 24
            jam terakhir.
          </p>

          {loading && !loaded ? (
            <p className="text-xs text-muted-foreground">
              Memuat daftar project Supabase...
            </p>
          ) : supabaseProjects.length > 0 ? (
            <ul className="max-h-52 divide-y divide-border overflow-y-auto rounded-md border border-border bg-card">
              {supabaseProjects.map((proj) => (
                <li key={proj.ref}>
                  <label className="flex min-h-[44px] flex-wrap items-center gap-2 px-3 py-2 text-xs transition-colors hover:bg-surface-hover cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selectedSupabaseRefs.includes(proj.ref)}
                      onChange={() =>
                        setSelectedSupabaseRefs((prev) =>
                          toggleValue(prev, proj.ref)
                        )
                      }
                      className="h-4 w-4 shrink-0 accent-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    />
                    <span className="min-w-0 flex-1 truncate font-medium text-foreground">
                      {proj.name}{" "}
                      <span className="font-mono text-[11px] font-normal text-text-secondary">
                        ({proj.ref})
                      </span>
                    </span>
                    {proj.isPaused ? (
                      <span className="inline-flex shrink-0 items-center rounded border border-[var(--badge-amber-border)] bg-[var(--badge-amber-bg)] px-2 py-0.5 font-mono text-[10px] font-medium text-[var(--badge-amber-fg)]">
                        Proyek terjeda (&gt;7 hari idle)
                      </span>
                    ) : (
                      <span className="inline-flex shrink-0 items-center rounded border border-border bg-surface-subtle px-1.5 py-0.5 font-mono text-[10px] text-text-secondary">
                        {proj.status}
                      </span>
                    )}
                  </label>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-muted-foreground">
              Belum ada project Supabase ditemukan.
            </p>
          )}

          <label className="flex min-h-[44px] items-start gap-2.5 rounded-md border border-border bg-card px-3 py-2.5 text-xs cursor-pointer hover:bg-surface-hover transition-colors">
            <input
              type="checkbox"
              checked={includeDdlLogs}
              onChange={(e) => setIncludeDdlLogs(e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 accent-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
            <span className="leading-relaxed text-muted-foreground">
              <strong className="font-medium text-foreground">
                Sertakan log DDL 24 jam terakhir
              </strong>{" "}
              (hanya nama perintah skema, tanpa isi baris tabel).
            </span>
          </label>
        </div>
      )}

      {provider === "jira" && (
        <div className="space-y-3">
          <p className="text-xs text-muted-foreground leading-relaxed">
            Mendukung Jira Cloud (<code>*.atlassian.net</code>). Hanya status
            isu, transisi, dan worklog milik akun Anda yang dicatat.
          </p>

          {jiraSites.length > 0 ? (
            <div className="space-y-1.5">
              <p className="text-[11px] font-medium text-text-secondary">
                Workspace / Cloud Site
              </p>
              <ul className="divide-y divide-border rounded-md border border-border bg-card">
                {jiraSites.map((site) => (
                  <li key={site.cloud_id}>
                    <label className="flex min-h-[44px] items-center gap-2.5 px-3 py-2 text-xs transition-colors hover:bg-surface-hover cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selectedJiraCloudIds.includes(site.cloud_id)}
                        onChange={() =>
                          setSelectedJiraCloudIds((prev) =>
                            toggleValue(prev, site.cloud_id)
                          )
                        }
                        className="h-4 w-4 shrink-0 accent-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      />
                      <span className="min-w-0 flex-1 truncate font-medium text-foreground">
                        {site.name}
                      </span>
                      <span className="hidden sm:inline font-mono text-[10px] text-text-secondary">
                        {site.url}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {jiraSiteErrors.length > 0 ? (
            <div
              role="status"
              className="rounded-md border border-[var(--badge-amber-border)] bg-[var(--badge-amber-bg)] px-3 py-2 text-xs text-[var(--badge-amber-fg)]"
            >
              Sebagian site Jira gagal dimuat:{" "}
              {jiraSiteErrors.map((e) => e.siteName).join(", ")}.
            </div>
          ) : null}

          {loading && !loaded ? (
            <p className="text-xs text-muted-foreground">
              Memuat daftar project Jira Cloud...
            </p>
          ) : jiraProjects.length > 0 ? (
            <div className="space-y-1.5">
              <p className="text-[11px] font-medium text-text-secondary">
                Filter Project Key (kosongkan untuk semua)
              </p>
              <ul className="max-h-52 divide-y divide-border overflow-y-auto rounded-md border border-border bg-card">
                {jiraProjects.map((proj) => (
                  <li key={`${proj.cloudId}-${proj.key}`}>
                    <label className="flex min-h-[44px] items-center gap-2.5 px-3 py-2 text-xs transition-colors hover:bg-surface-hover cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selectedJiraProjectKeys.includes(proj.key)}
                        onChange={() =>
                          setSelectedJiraProjectKeys((prev) =>
                            toggleValue(prev, proj.key)
                          )
                        }
                        className="h-4 w-4 shrink-0 accent-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      />
                      <span className="font-mono text-[11px] font-medium text-foreground">
                        {proj.key}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-muted-foreground">
                        {proj.name}
                      </span>
                      <span className="shrink-0 font-mono text-[10px] text-text-secondary">
                        {proj.siteName}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">
              Belum ada project Jira Cloud ditemukan pada site yang terpilih.
            </p>
          )}

          <label className="flex min-h-[44px] items-start gap-2.5 rounded-md border border-border bg-card px-3 py-2.5 text-xs cursor-pointer hover:bg-surface-hover transition-colors">
            <input
              type="checkbox"
              checked={includeWorklogs}
              onChange={(e) => setIncludeWorklogs(e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 accent-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
            <span className="leading-relaxed text-muted-foreground">
              <strong className="font-medium text-foreground">
                Sertakan Jira Worklog pribadi
              </strong>{" "}
              (menggunakan durasi aktual dari log waktu Anda).
            </span>
          </label>
        </div>
      )}

      {loadError ? (
        <p
          role="alert"
          className="rounded-md border border-border bg-error-container px-3 py-2 text-xs text-on-error-container"
        >
          {loadError}
        </p>
      ) : null}

      <div className="flex justify-end pt-1">
        <button
          type="button"
          disabled={saving}
          onClick={() => void handleSave()}
          className="inline-flex min-h-[44px] items-center justify-center rounded-md bg-primary px-4 text-xs sm:text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 cursor-pointer"
        >
          {saving ? "Menyimpan..." : "Simpan Pengaturan"}
        </button>
      </div>
    </div>
  );
}

export interface PatConnectCardProps {
  provider: "vercel" | "supabase";
  onConnected: () => void;
}

export function PatConnectCard({ provider, onConnected }: PatConnectCardProps) {
  const [open, setOpen] = useState(false);
  const [token, setToken] = useState("");
  const [accountLabel, setAccountLabel] = useState("");
  const [teamId, setTeamId] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const label = provider === "vercel" ? "Vercel" : "Supabase";
  const tokenPrefix = provider === "vercel" ? "vcp_..." : "sbp_...";

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token.trim()) {
      setError("Token wajib diisi.");
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/linked-accounts/token", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          provider,
          token: token.trim(),
          ...(accountLabel.trim() ? { accountLabel: accountLabel.trim() } : {}),
          ...(provider === "vercel" && teamId.trim()
            ? { teamId: teamId.trim() }
            : {}),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? `Gagal menautkan token ${label}.`);
        return;
      }

      setToken("");
      setAccountLabel("");
      setTeamId("");
      setOpen(false);
      toast.success(`Akun ${label} berhasil ditautkan via token.`);
      onConnected();
    } catch {
      setError("Tidak dapat menghubungi server.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="rounded-lg border border-border bg-card p-3.5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">
          Alternatif gratis: gunakan Personal Access Token {label} (disimpan
          terenkripsi AES-256-GCM).
        </p>
        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          className="inline-flex min-h-[44px] items-center rounded-md border border-border bg-background px-3 text-xs font-medium text-foreground transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
        >
          {open ? "Tutup Form Token" : `Tautkan via Token ${label}`}
        </button>
      </div>

      {open ? (
        <form onSubmit={(e) => void handleSubmit(e)} className="grid gap-3 pt-1">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor={`${provider}-pat-token`}
                className="mb-1 block text-xs font-medium text-foreground"
              >
                Access Token {label}
              </label>
              <input
                id={`${provider}-pat-token`}
                type="password"
                autoComplete="off"
                required
                minLength={8}
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder={tokenPrefix}
                className={cn(
                  "min-h-[44px] w-full rounded-md border border-border bg-background px-3 font-mono text-xs text-foreground placeholder:text-text-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                )}
              />
            </div>

            <div>
              <label
                htmlFor={`${provider}-pat-label`}
                className="mb-1 block text-xs font-medium text-foreground"
              >
                Label Akun (opsional)
              </label>
              <input
                id={`${provider}-pat-label`}
                type="text"
                maxLength={120}
                value={accountLabel}
                onChange={(e) => setAccountLabel(e.target.value)}
                placeholder={`Tim ${label}`}
                className="min-h-[44px] w-full rounded-md border border-border bg-background px-3 text-xs text-foreground placeholder:text-text-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </div>
          </div>

          {provider === "vercel" ? (
            <div>
              <label
                htmlFor="vercel-pat-team"
                className="mb-1 block text-xs font-medium text-foreground"
              >
                Team ID Vercel (opsional)
              </label>
              <input
                id="vercel-pat-team"
                type="text"
                maxLength={200}
                value={teamId}
                onChange={(e) => setTeamId(e.target.value)}
                placeholder="team_..."
                className="min-h-[44px] w-full rounded-md border border-border bg-background px-3 font-mono text-xs text-foreground placeholder:text-text-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </div>
          ) : null}

          {error ? (
            <p
              role="alert"
              className="rounded-md border border-border bg-error-container px-3 py-2 text-xs text-on-error-container"
            >
              {error}
            </p>
          ) : null}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex min-h-[44px] items-center justify-center rounded-md bg-primary px-4 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 cursor-pointer"
            >
              {submitting ? "Memvalidasi..." : `Simpan Token ${label}`}
            </button>
          </div>
        </form>
      ) : null}
    </div>
  );
}
