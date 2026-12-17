import type { SupabaseSourceConfig } from "@/db/schema";
import { redactSensitiveTokens } from "@/lib/crypto";
import { pathSafeIdSchema } from "@/lib/validators/source-config";
import {
  fetchBearerConnectorJson,
  nonEmptyString,
  truncateConnectorText,
} from "./http";
import type { ConnectorResult, NormalizedActivity } from "./types";

const SUPABASE_API_ORIGIN = "https://api.supabase.com/v1";
const MAX_DDL_WINDOW_MS = 24 * 60 * 60_000 - 1_000; // strictly < 24h
const MAX_TITLE_LENGTH = 140;
const MAX_DDL_SUMMARY_LENGTH = 80;
const SUPABASE_403_RATE_LIMIT_RE = /ratelimit|rate\s*limit|too_many_requests/i;
const DDL_STATEMENT_RE =
  /^(?:CREATE(?:\s+OR\s+REPLACE)?\s+(?:TEMP(?:ORARY)?\s+|UNIQUE\s+)?(?:TABLE|VIEW|MATERIALIZED\s+VIEW|INDEX|FUNCTION|TRIGGER|POLICY|TYPE|SCHEMA|EXTENSION|SEQUENCE|DOMAIN|RULE)|ALTER\s+(?:TABLE|VIEW|MATERIALIZED\s+VIEW|INDEX|FUNCTION|TRIGGER|POLICY|TYPE|SCHEMA|EXTENSION|SEQUENCE|DOMAIN)|DROP\s+(?:TABLE|VIEW|MATERIALIZED\s+VIEW|INDEX|FUNCTION|TRIGGER|POLICY|TYPE|SCHEMA|EXTENSION|SEQUENCE|DOMAIN|RULE)|POLICY\s+)/i;

type RawSupabaseProject = {
  created_at?: unknown;
  id?: unknown;
  ref?: unknown;
  name?: unknown;
  status?: unknown;
};

type RawSupabaseMigration = {
  version?: unknown;
  name?: unknown;
  inserted_at?: unknown;
  created_at?: unknown;
};

type RawSupabaseFunction = {
  id?: unknown;
  slug?: unknown;
  name?: unknown;
  version?: unknown;
  status?: unknown;
  created_at?: unknown;
  updated_at?: unknown;
};

type RawSupabaseLogRow = {
  id?: unknown;
  timestamp?: unknown;
  event_message?: unknown;
};

function parseTimestampMs(raw: unknown): number | null {
  if (typeof raw === "number") {
    if (!Number.isFinite(raw) || raw <= 0) return null;
    if (raw >= 1e14) return Math.floor(raw / 1_000); // microseconds
    if (raw >= 1e12) return Math.floor(raw); // milliseconds
    return Math.floor(raw * 1_000); // seconds
  }

  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    if (/^\d+(\.\d+)?$/.test(trimmed)) {
      return parseTimestampMs(Number(trimmed));
    }
    const parsed = Date.parse(trimmed);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  }

  return null;
}

function parseMigrationVersionMs(version: string): number | null {
  const fullMatch = version.match(
    /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})/
  );
  if (fullMatch) {
    const [, y, m, d, hh, mm, ss] = fullMatch.map(Number);
    const ts = Date.UTC(y, m - 1, d, hh, mm, ss);
    const dt = new Date(ts);
    if (
      dt.getUTCFullYear() === y &&
      dt.getUTCMonth() === m - 1 &&
      dt.getUTCDate() === d &&
      dt.getUTCHours() === hh &&
      dt.getUTCMinutes() === mm &&
      dt.getUTCSeconds() === ss
    ) {
      return ts;
    }
    return null;
  }

  const dateMatch = version.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (dateMatch) {
    const [, y, m, d] = dateMatch.map(Number);
    const ts = Date.UTC(y, m - 1, d, 0, 0, 0);
    const dt = new Date(ts);
    if (
      dt.getUTCFullYear() === y &&
      dt.getUTCMonth() === m - 1 &&
      dt.getUTCDate() === d
    ) {
      return ts;
    }
  }

  return null;
}

function extractSafeDdlCommand(rawMessage: unknown): string | null {
  if (typeof rawMessage !== "string") return null;
  const normalized = rawMessage.replace(/\s+/g, " ").trim();
  if (!normalized) return null;

  const statementMatch = normalized.match(
    /^(?:[^'"]*\b(?:statement|execute\s+[^:]+):\s*)(.+)$/i
  );
  const candidate = (statementMatch ? statementMatch[1] : normalized)
    .replace(/^(?:\/\*[\s\S]*?\*\/\s*)+/, "")
    .trim();

  if (!DDL_STATEMENT_RE.test(candidate)) {
    return null;
  }

  // Mask string literals and redact token patterns before truncating to <= 80 chars.
  const sanitized = redactSensitiveTokens(
    candidate.replace(/'(?:''|[^'])*'/g, "'?'")
  );
  return truncateConnectorText(sanitized, MAX_DDL_SUMMARY_LENGTH) || null;
}

function buildFallbackLogId(
  projectRef: string,
  logMs: number,
  ddlCommand: string
): string {
  let hash = 0;
  const input = `${projectRef}:${logMs}:${ddlCommand}`;
  for (let i = 0; i < input.length; i += 1) {
    hash = (hash * 31 + input.charCodeAt(i)) >>> 0;
  }
  return `${logMs}-${hash.toString(36)}`;
}

function buildProjectUrl(projectRef: string, suffix: string): string {
  return `${SUPABASE_API_ORIGIN}/projects/${encodeURIComponent(projectRef)}${suffix}`;
}

function asArrayPayload<T>(payload: unknown, nestedKeys: readonly string[]): T[] {
  if (Array.isArray(payload)) {
    return payload as T[];
  }
  if (payload && typeof payload === "object") {
    const record = payload as Record<string, unknown>;
    if (record.truncated === true || record.has_more === true || record.next_page_token) {
      throw new Error("Hasil Supabase terpotong. Cursor sinkronisasi dipertahankan.");
    }
    for (const key of nestedKeys) {
      if (Array.isArray(record[key])) {
        return record[key] as T[];
      }
    }
  }
  return [];
}

/**
 * Fetches metadata-only Supabase migrations, Edge Functions, and <24h DDL logs
 * via Management API v1, gracefully skipping INACTIVE/PAUSED projects without relink errors.
 */
export async function fetchSupabaseActivities(opts: {
  cursorToken?: string | null;
  accessToken: string;
  sourceConfig?: SupabaseSourceConfig | null;
  accountLabel: string;
  sinceIso?: string | null;
  nowMs?: number;
  fetchImpl?: typeof fetch;
}): Promise<ConnectorResult> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const nowMs = opts.nowMs ?? Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const parsedSinceMs = opts.sinceIso ? Date.parse(opts.sinceIso) : Number.NaN;
  const resume: { since: number | null; started: number; after: string } | null =
    opts.cursorToken?.startsWith("supabase:") ? JSON.parse(opts.cursorToken.slice(9)) : null;
  const started = resume?.started ?? nowMs;
  const sinceMs = resume ? resume.since : Number.isFinite(parsedSinceMs) ? parsedSinceMs : null;
  const accountLabel = opts.accountLabel.trim() || "Supabase";

  const selectedRefs = new Set(
    (opts.sourceConfig?.selected_supabase_project_refs ?? [])
      .map((ref) => ref.trim())
      .filter((ref) => pathSafeIdSchema.safeParse(ref).success)
  );

  const projectsRes = await fetchBearerConnectorJson({
    url: `${SUPABASE_API_ORIGIN}/projects`,
    accessToken: opts.accessToken,
    provider: "supabase",
    providerLabel: "Supabase",
    fetchImpl,
    nowMs,
    errorPrefix: "Gagal membaca daftar project Supabase",
    rateLimitBodyRe: SUPABASE_403_RATE_LIMIT_RE,
  });

  const rawProjects = asArrayPayload<RawSupabaseProject>(projectsRes.payload, [
    "projects",
  ]);

  const activities: NormalizedActivity[] = [];
  const skippedPausedProjects: Array<{ projectRef: string; name: string }> = [];

  const refOf = (p: RawSupabaseProject) => nonEmptyString(p?.ref) ?? nonEmptyString(p?.id) ?? "";
  const projects = rawProjects.filter((p) => {
    const ref = refOf(p);
    return ref && pathSafeIdSchema.safeParse(ref).success &&
      (!selectedRefs.size || selectedRefs.has(ref)) && (!resume || ref > resume.after);
  }).sort((a,b) => refOf(a) < refOf(b) ? -1 : refOf(a) > refOf(b) ? 1 : 0);
  const batch = projects.slice(0, 5);
  for (const proj of batch) {
    const projectRef = refOf(proj);
    const projectName = redactSensitiveTokens(
      nonEmptyString(proj.name) ?? projectRef
    );
    const statusUpper = (nonEmptyString(proj.status) ?? "").toUpperCase();

    if (statusUpper.includes("INACTIVE") || statusUpper.includes("PAUSED")) {
      skippedPausedProjects.push({ projectRef, name: projectName });
      continue;
    }

    const unitKey = `supabase:${projectRef}`;
    const created = parseTimestampMs(proj.created_at);
    if (created !== null && created <= nowMs && (sinceMs === null || created >= sinceMs)) {
      activities.push({
        source: "supabase", category: "deployment", externalId: `${unitKey}:created`,
        title: truncateConnectorText(`Membuat proyek ${projectName}`, MAX_TITLE_LENGTH),
        summary: "Pembuatan proyek Supabase", occurredAt: new Date(created), endedAt: null,
        durationMinutes: 0, externalUrl: `https://supabase.com/dashboard/project/${projectRef}`,
        metadata: { kind: "project_created", project_ref: projectRef, project_name: projectName,
          unit_key: unitKey, account_label: accountLabel, is_duration_estimated: true },
      });
    }

    // 1. Database Migrations
    const migrationsRes = await fetchBearerConnectorJson({
      url: buildProjectUrl(projectRef, "/database/migrations"),
      accessToken: opts.accessToken,
      provider: "supabase",
      providerLabel: "Supabase",
      fetchImpl,
      nowMs,
      errorPrefix: `Supabase migrations API gagal (${projectRef})`,
      rateLimitBodyRe: SUPABASE_403_RATE_LIMIT_RE,
    });
    const migrations = asArrayPayload<RawSupabaseMigration>(
      migrationsRes.payload,
      ["migrations", "result"]
    );
    const migrationsUrl = `https://supabase.com/dashboard/project/${encodeURIComponent(projectRef)}/database/migrations`;

    for (const mig of migrations) {
      if (!mig || typeof mig !== "object") continue;
      const version =
        typeof mig.version === "number" && Number.isFinite(mig.version)
          ? String(mig.version)
          : nonEmptyString(mig.version);
      const migName = nonEmptyString(mig.name);
      const identifier = version ?? migName;
      if (!identifier) continue;

      const migMs =
        parseTimestampMs(mig.inserted_at ?? mig.created_at) ??
        (version ? parseMigrationVersionMs(version) : null);
      if (migMs === null) continue;
      if (sinceMs !== null && migMs < sinceMs) continue;

      const displayLabel = migName ?? identifier;
      activities.push({
        source: "supabase",
        category: "deployment",
        externalId: `supabase:${projectRef}:migration:${identifier}`,
        title: truncateConnectorText(
          `Migrasi DB: ${displayLabel}`,
          MAX_TITLE_LENGTH,
          "Migrasi DB Supabase"
        ),
        summary: `Migrasi database ${identifier} pada ${projectName}`,
        occurredAt: new Date(migMs),
        endedAt: null,
        durationMinutes: 0,
        externalUrl: migrationsUrl,
        metadata: {
          kind: "migration",
          project_ref: projectRef,
          project_name: projectName,
          unit_key: unitKey,
          migration_version: identifier,
          account_label: accountLabel,
          is_duration_estimated: true,
        },
      });
    }

    // 2. Edge Functions
    const functionsRes = await fetchBearerConnectorJson({
      url: buildProjectUrl(projectRef, "/functions"),
      accessToken: opts.accessToken,
      provider: "supabase",
      providerLabel: "Supabase",
      fetchImpl,
      nowMs,
      errorPrefix: `Supabase Edge Functions API gagal (${projectRef})`,
      rateLimitBodyRe: SUPABASE_403_RATE_LIMIT_RE,
    });
    const functions = asArrayPayload<RawSupabaseFunction>(
      functionsRes.payload,
      ["functions", "result"]
    );
    const functionsUrl = `https://supabase.com/dashboard/project/${encodeURIComponent(projectRef)}/functions`;

    for (const fn of functions) {
      if (!fn || typeof fn !== "object") continue;
      const slug =
        nonEmptyString(fn.slug) ??
        nonEmptyString(fn.name) ??
        nonEmptyString(fn.id);
      if (!slug) continue;

      const fnMs = parseTimestampMs(fn.updated_at ?? fn.created_at);
      if (fnMs === null) continue;
      if (sinceMs !== null && fnMs < sinceMs) continue;

      const fnName = redactSensitiveTokens(nonEmptyString(fn.name) ?? slug);
      const fnStatus = nonEmptyString(fn.status) ?? "ACTIVE";
      const fnVersion =
        typeof fn.version === "number" && Number.isFinite(fn.version)
          ? String(fn.version)
          : nonEmptyString(fn.version);
      const versionPart = fnVersion ? `v${fnVersion}` : String(fnMs);

      activities.push({
        source: "supabase",
        category: "deployment",
        externalId: `supabase:${projectRef}:fn:${slug}:${versionPart}`,
        title: truncateConnectorText(
          `Deploy Edge Function ${fnName}`,
          MAX_TITLE_LENGTH,
          "Deploy Edge Function"
        ),
        summary: `Edge Function ${slug} (${fnStatus}) pada ${projectName}`,
        occurredAt: new Date(fnMs),
        endedAt: null,
        durationMinutes: 0,
        externalUrl: functionsUrl,
        metadata: {
          kind: "edge_function",
          project_ref: projectRef,
          project_name: projectName,
          unit_key: unitKey,
          function_slug: slug,
          account_label: accountLabel,
          is_duration_estimated: true,
        },
      });
    }

    // 3. Optional Analytics DDL Logs (< 24h window, CREATE/ALTER/DROP/POLICY only)
    if (opts.sourceConfig?.include_ddl_logs !== false) {
      const minWindowStartMs = Math.max(0, nowMs - MAX_DDL_WINDOW_MS);
      const clampedStartMs =
        sinceMs !== null
          ? Math.min(nowMs, Math.max(sinceMs, minWindowStartMs))
          : minWindowStartMs;

      const logsUrl = new URL(
        buildProjectUrl(projectRef, "/analytics/endpoints/logs.all")
      );
      logsUrl.searchParams.set(
        "iso_timestamp_start",
        new Date(clampedStartMs).toISOString()
      );
      logsUrl.searchParams.set("iso_timestamp_end", nowIso);

      const logsRes = await fetchBearerConnectorJson({
        url: logsUrl.toString(),
        accessToken: opts.accessToken,
        provider: "supabase",
        providerLabel: "Supabase",
        fetchImpl,
        nowMs,
        errorPrefix: `Supabase DDL logs API gagal (${projectRef})`,
        rateLimitBodyRe: SUPABASE_403_RATE_LIMIT_RE,
        allowOptionalStatuses: [403, 404, 503],
      });

      if (!logsRes.skippedOptional) {
        const logRows = asArrayPayload<RawSupabaseLogRow>(logsRes.payload, [
          "result",
          "data",
          "logs",
        ]);
        const logsDashboardUrl = `https://supabase.com/dashboard/project/${encodeURIComponent(projectRef)}/logs/postgres-logs`;

        for (const row of logRows) {
          if (!row || typeof row !== "object") continue;
          const ddlCommand = extractSafeDdlCommand(row.event_message);
          if (!ddlCommand) continue;

          const logMs = parseTimestampMs(row.timestamp) ?? nowMs;
          const lowerBound =
            opts.nowMs !== undefined ? clampedStartMs : sinceMs;
          if ((lowerBound !== null && logMs < lowerBound) || logMs > nowMs) {
            continue;
          }

          const logId =
            nonEmptyString(row.id) ??
            buildFallbackLogId(projectRef, logMs, ddlCommand);

          activities.push({
            source: "supabase",
            category: "deployment",
            externalId: `supabase:${projectRef}:ddl:${logId}`,
            title: truncateConnectorText(
              `DDL: ${ddlCommand}`,
              MAX_TITLE_LENGTH,
              "DDL Supabase"
            ),
            summary: ddlCommand,
            occurredAt: new Date(logMs),
            endedAt: null,
            durationMinutes: 0,
            externalUrl: logsDashboardUrl,
            metadata: {
              kind: "ddl_log",
              project_ref: projectRef,
              project_name: projectName,
              unit_key: unitKey,
              ddl_command: ddlCommand,
              account_label: accountLabel,
              is_duration_estimated: true,
            },
          });
        }
      }
    }
  }

  return {
    activities,
    removedExternalIds: [],
    nextCursor: projects.length > batch.length
      ? "supabase:" + JSON.stringify({ started, since: sinceMs, after: refOf(batch[batch.length - 1]) })
      : new Date(started).toISOString(),
    skippedPausedProjects,
  };
}
