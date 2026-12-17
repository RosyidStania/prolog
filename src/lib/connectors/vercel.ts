import type { VercelSourceConfig } from "@/db/schema";
import { redactSensitiveTokens } from "@/lib/crypto";
import { pathSafeIdSchema } from "@/lib/validators/source-config";
import {
  fetchBearerConnectorJson,
  nonEmptyString,
  truncateConnectorText,
} from "./http";
import type { ConnectorResult, NormalizedActivity } from "./types";

const VERCEL_DEPLOYMENTS_ENDPOINT = "https://api.vercel.com/v6/deployments";
const VERCEL_EVENTS_ENDPOINT = "https://api.vercel.com/v3/events";
const DEFAULT_LOOKBACK_MS = 7 * 24 * 60 * 60_000;
const MAX_TITLE_LENGTH = 140;
const VERCEL_403_RATE_LIMIT_RE = /ratelimit|rate\s*limit|too_many_requests/i;

// Deployment records come from /v6/deployments with exact READY durations;
// excluding "deployment" from /v3/events avoids double-counting as +15m estimates.
export const ALLOWED_VERCEL_SETUP_EVENT_TYPES = new Set([
  "project-created",
  "domain-add",
  "domain-delete",
  "env-variable-add",
  "env-variable-update",
  "env-variable-delete",
]);

type RawVercelDeployment = {
  uid?: unknown;
  id?: unknown;
  name?: unknown;
  projectId?: unknown;
  project?: { id?: unknown; name?: unknown } | null;
  url?: unknown;
  inspectorUrl?: unknown;
  target?: unknown;
  state?: unknown;
  readyState?: unknown;
  createdAt?: unknown;
  created?: unknown;
  ready?: unknown;
  readyAt?: unknown;
};

type RawVercelEvent = {
  id?: unknown;
  type?: unknown;
  createdAt?: unknown;
  created?: unknown;
  projectId?: unknown;
  projectName?: unknown;
  payload?: unknown;
};

/**
 * Computes Vercel deployment duration in minutes clamped to [5, 60] when `readyAtMs`
 * is valid and >= `createdAtMs`, falling back to a 15-minute estimate otherwise.
 */
export function computeVercelDeploymentDurationMinutes(
  createdAtMs: number,
  readyAtMs: number | null | undefined
): { durationMinutes: number; isEstimated: boolean } {
  if (
    Number.isFinite(createdAtMs) &&
    typeof readyAtMs === "number" &&
    Number.isFinite(readyAtMs) &&
    readyAtMs >= createdAtMs
  ) {
    const minutes = Math.round((readyAtMs - createdAtMs) / 60_000);
    return {
      durationMinutes: Math.max(5, Math.min(60, minutes)),
      isEstimated: false,
    };
  }

  return { durationMinutes: 15, isEstimated: true };
}

function parseTimestampMs(raw: unknown): number | null {
  if (typeof raw === "number") {
    return Number.isFinite(raw) && raw > 0 ? raw : null;
  }
  if (typeof raw === "string" && raw.trim()) {
    const parsed = /^\d{13}$/.test(raw.trim()) ? Number(raw) : Date.parse(raw.trim());
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  }
  return null;
}

function normalizeExternalUrl(raw: unknown): string | null {
  const trimmed = nonEmptyString(raw);
  if (!trimmed) return null;

  const candidate = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : /^[a-z0-9.-]+\.[a-z]{2,}(\/[^\s]*)?$/i.test(trimmed)
      ? `https://${trimmed}`
      : null;
  if (!candidate) return null;

  try {
    const parsed = new URL(candidate);
    if (
      (parsed.protocol !== "http:" && parsed.protocol !== "https:") ||
      parsed.username ||
      parsed.password
    ) {
      return null;
    }
    return redactSensitiveTokens(candidate);
  } catch {
    return null;
  }
}

function extractSafeTarget(rawTarget: unknown): string | null {
  if (typeof rawTarget === "string") {
    return nonEmptyString(rawTarget);
  }
  if (Array.isArray(rawTarget)) {
    const parts = rawTarget
      .filter((item): item is string => typeof item === "string")
      .map((item) => item.trim())
      .filter(Boolean);
    return parts.length > 0 ? parts.join(", ") : null;
  }
  return null;
}

function extractSafeEnvKey(payload: Record<string, unknown>): string | null {
  // Explicitly inspect only key-name identifiers; never touch value/envValue/secret/env.
  const rawKey =
    nonEmptyString(payload.key) ??
    nonEmptyString(payload.envName) ??
    nonEmptyString(payload.name);
  return rawKey ? redactSensitiveTokens(rawKey) : null;
}

function resolveEventProjectId(
  raw: RawVercelEvent,
  payloadObj: Record<string, unknown>,
  projectFilter: ReadonlySet<string>
): { projectId: string | null; allowed: boolean } {
  const directId =
    nonEmptyString(raw.projectId) ?? nonEmptyString(payloadObj.projectId);
  if (directId) {
    return {
      projectId: directId,
      allowed: projectFilter.size === 0 || projectFilter.has(directId),
    };
  }

  if (Array.isArray(payloadObj.projectIds)) {
    const ids = payloadObj.projectIds
      .filter((id): id is string => typeof id === "string")
      .map((id) => id.trim())
      .filter(Boolean);
    if (projectFilter.size > 0) {
      const matched = ids.find((id) => projectFilter.has(id)) ?? null;
      return { projectId: matched, allowed: matched !== null };
    }
    return { projectId: ids[0] ?? null, allowed: true };
  }

  return { projectId: null, allowed: projectFilter.size === 0 };
}

function buildSetupEventCopy(opts: {
  eventType: string;
  projectName: string;
  envKey: string | null;
  domain: string | null;
}): { title: string; summary: string } {
  const fallback = "Aktivitas Vercel";
  switch (opts.eventType) {
    case "env-variable-add":
      return {
        title: truncateConnectorText(
          opts.envKey ? `Tambah env var ${opts.envKey}` : "Tambah env var Vercel",
          MAX_TITLE_LENGTH,
          fallback
        ),
        summary: `Menambahkan env var ${opts.envKey ?? "(tanpa nama)"} pada ${opts.projectName}`,
      };
    case "env-variable-update":
      return {
        title: truncateConnectorText(
          opts.envKey ? `Perbarui env var ${opts.envKey}` : "Perbarui env var Vercel",
          MAX_TITLE_LENGTH,
          fallback
        ),
        summary: `Memperbarui env var ${opts.envKey ?? "(tanpa nama)"} pada ${opts.projectName}`,
      };
    case "env-variable-delete":
      return {
        title: truncateConnectorText(
          opts.envKey ? `Hapus env var ${opts.envKey}` : "Hapus env var Vercel",
          MAX_TITLE_LENGTH,
          fallback
        ),
        summary: `Menghapus env var ${opts.envKey ?? "(tanpa nama)"} pada ${opts.projectName}`,
      };
    case "project-created":
      return {
        title: truncateConnectorText(
          `Buat project Vercel ${opts.projectName}`,
          MAX_TITLE_LENGTH,
          fallback
        ),
        summary: `Membuat project Vercel ${opts.projectName}`,
      };
    case "domain-add":
      return {
        title: truncateConnectorText(
          opts.domain ? `Tambah domain ${opts.domain}` : "Tambah domain Vercel",
          MAX_TITLE_LENGTH,
          fallback
        ),
        summary: `Menambahkan domain ${opts.domain ?? "custom"} pada ${opts.projectName}`,
      };
    case "domain-delete":
      return {
        title: truncateConnectorText(
          opts.domain ? `Hapus domain ${opts.domain}` : "Hapus domain Vercel",
          MAX_TITLE_LENGTH,
          fallback
        ),
        summary: `Menghapus domain ${opts.domain ?? "custom"} pada ${opts.projectName}`,
      };
    default:
      return {
        title: truncateConnectorText(
          `Event deployment ${opts.projectName}`,
          MAX_TITLE_LENGTH,
          fallback
        ),
        summary: `Aktivitas deployment pada ${opts.projectName}`,
      };
  }
}

function asRecord(raw: unknown): Record<string, unknown> {
  return raw && typeof raw === "object" && !Array.isArray(raw)
    ? (raw as Record<string, unknown>)
    : {};
}

/**
 * Fetches metadata-only deployments and setup events from Vercel Hobby REST API.
 * Strictly discards any environment variable secret values from `/v3/events`.
 */
export async function fetchVercelActivities(opts: {
  cursorToken?: string | null;
  accessToken: string;
  sourceConfig?: VercelSourceConfig | null;
  accountLabel: string;
  sinceMs?: number;
  nowMs?: number;
  fetchImpl?: typeof fetch;
}): Promise<ConnectorResult> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const nowMs = opts.nowMs ?? Date.now();
  type Page = { since: number; started: number; deployments: number | null; events: number | null };
  const resume: Page | null = opts.cursorToken?.startsWith("vercel:")
    ? JSON.parse(opts.cursorToken.slice(7)) : null;
  const sinceMs = resume?.since ?? (
    typeof opts.sinceMs === "number" && Number.isFinite(opts.sinceMs)
      ? Math.max(0, Math.floor(opts.sinceMs))
      : Math.max(0, nowMs - DEFAULT_LOOKBACK_MS));
  const accountLabel = opts.accountLabel.trim() || "Vercel";

  const rawTeamId = nonEmptyString(opts.sourceConfig?.team_id);
  const teamId =
    rawTeamId && pathSafeIdSchema.safeParse(rawTeamId).success ? rawTeamId : null;

  const projectFilter = new Set(
    (opts.sourceConfig?.selected_vercel_project_ids ?? [])
      .map((id) => id.trim())
      .filter((id) => pathSafeIdSchema.safeParse(id).success)
  );

  const activities: NormalizedActivity[] = [];

  const started = resume?.started ?? nowMs;
  async function readPage<T>(kind: "deployments" | "events", endpoint: string, limit: number) {
    const until = resume?.[kind];
    if (until === null) return { rows: [], next: null };
    const url = new URL(endpoint);
    url.searchParams.set("since", String(sinceMs));
    url.searchParams.set("limit", String(limit));
    if (teamId) url.searchParams.set("teamId", teamId);
    if (until !== undefined) url.searchParams.set("until", String(until));
    const res = await fetchBearerConnectorJson({
      url: url.toString(), accessToken: opts.accessToken, provider: "vercel",
      providerLabel: "Vercel", fetchImpl, nowMs,
      errorPrefix: `Vercel ${kind} API gagal`, rateLimitBodyRe: VERCEL_403_RATE_LIMIT_RE,
    });
    const payload = asRecord(res.payload);
    const rows = Array.isArray(res.payload) ? res.payload : payload[kind];
    const pagination = asRecord(payload.pagination);
    let next = pagination.next;
    // Some event responses expose only the array. Re-read the timestamp
    // boundary and rely on the activity ID upsert for duplicates.
    if (!("next" in pagination) && Array.isArray(rows) && rows.length >= limit) {
      const last = asRecord(rows[rows.length - 1]);
      next = parseTimestampMs(last.createdAt ?? last.created);
      if (next === null) throw new Error("Batas waktu halaman Vercel tidak tersedia.");
    }
    if (next != null && (!Number.isFinite(Number(next)) || (until !== undefined && Number(next) >= until))) {
      throw new Error("Cursor Vercel tidak maju.");
    }
    return { rows: (Array.isArray(rows) ? rows : []) as T[], next: next == null ? null : Number(next) };
  }
  const { rows: rawDeployments, next: deployments } =
    await readPage<RawVercelDeployment>("deployments", VERCEL_DEPLOYMENTS_ENDPOINT, 50);
  let events: number | null = null;

  for (const raw of rawDeployments) {
    if (!raw || typeof raw !== "object") continue;
    const deployId = nonEmptyString(raw.uid) ?? nonEmptyString(raw.id);
    if (!deployId) continue;

    const projectId =
      nonEmptyString(raw.projectId) ?? nonEmptyString(raw.project?.id);
    if (projectFilter.size > 0 && (!projectId || !projectFilter.has(projectId))) {
      continue;
    }

    const createdAtMs = parseTimestampMs(raw.createdAt ?? raw.created);
    if (createdAtMs === null) continue;

    const resolvedProjectId =
      projectId ?? nonEmptyString(raw.name) ?? deployId;
    const projectName = redactSensitiveTokens(
      nonEmptyString(raw.project?.name) ??
        nonEmptyString(raw.name) ??
        resolvedProjectId
    );
    const readyAtMs = parseTimestampMs(raw.ready ?? raw.readyAt);
    const { durationMinutes, isEstimated } =
      computeVercelDeploymentDurationMinutes(createdAtMs, readyAtMs);
    const target = nonEmptyString(raw.target);
    const state =
      nonEmptyString(raw.state) ?? nonEmptyString(raw.readyState);
    const externalUrl =
      normalizeExternalUrl(raw.inspectorUrl) ?? normalizeExternalUrl(raw.url);

    const targetLabel =
      target === "production" ? "Production" : target ?? "Preview";
    const stateLabel = state ?? "UNKNOWN";

    activities.push({
      source: "vercel",
      category: "deployment",
      externalId: `vercel:deploy:${deployId}`,
      title: truncateConnectorText(
        `Deploy ${projectName} (${targetLabel})`,
        MAX_TITLE_LENGTH,
        "Deploy Vercel"
      ),
      summary: `Deployment Vercel ${stateLabel} (${targetLabel}) pada ${projectName}`,
      occurredAt: new Date(createdAtMs),
      endedAt: !isEstimated && readyAtMs !== null ? new Date(readyAtMs) : null,
      durationMinutes,
      externalUrl,
      metadata: {
        kind: "deployment",
        project_id: resolvedProjectId,
        project_name: projectName,
        unit_key: `vercel:${resolvedProjectId}`,
        target,
        state,
        event_type: null,
        url: externalUrl,
        account_label: accountLabel,
        is_duration_estimated: isEstimated,
      },
    });
  }

  // 2. Setup events (/v3/events) — strictly metadata-only, zero env secret values
  if (opts.sourceConfig?.include_setup_events !== false) {
    const page = await readPage<RawVercelEvent>("events", VERCEL_EVENTS_ENDPOINT, 100);
    events = page.next;
    const rawEvents = page.rows;

    for (const raw of rawEvents) {
      if (!raw || typeof raw !== "object") continue;
      const eventId = nonEmptyString(raw.id);
      const eventType = nonEmptyString(raw.type);
      if (
        !eventId ||
        !eventType ||
        !ALLOWED_VERCEL_SETUP_EVENT_TYPES.has(eventType)
      ) {
        continue;
      }

      const payloadObj = asRecord(raw.payload);
      const resolvedProject = resolveEventProjectId(raw, payloadObj, projectFilter);
      if (!resolvedProject.allowed) {
        continue;
      }

      const createdAtMs = parseTimestampMs(raw.createdAt ?? raw.created);
      if (createdAtMs === null) continue;

      const resolvedProjectId = resolvedProject.projectId ?? "account";
      const projectName = redactSensitiveTokens(
        nonEmptyString(raw.projectName) ??
          nonEmptyString(payloadObj.projectName) ??
          (eventType === "project-created"
            ? nonEmptyString(payloadObj.name)
            : null) ??
          resolvedProjectId
      );

      const envKey = eventType.startsWith("env-variable-")
        ? extractSafeEnvKey(payloadObj)
        : null;
      const domainRaw = nonEmptyString(payloadObj.domain);
      const domain = domainRaw ? redactSensitiveTokens(domainRaw) : null;
      const target = extractSafeTarget(payloadObj.target);
      const externalUrl = normalizeExternalUrl(payloadObj.url);
      const { title, summary } = buildSetupEventCopy({
        eventType,
        projectName,
        envKey,
        domain,
      });

      activities.push({
        source: "vercel",
        category: "deployment",
        externalId: `vercel:event:${eventId}`,
        title,
        summary,
        occurredAt: new Date(createdAtMs),
        endedAt: null,
        durationMinutes: 0,
        externalUrl,
        metadata: {
          kind: "setup_event",
          project_id: resolvedProjectId,
          project_name: projectName,
          unit_key: `vercel:${resolvedProjectId}`,
          target,
          state: null,
          event_type: eventType,
          url: externalUrl,
          account_label: accountLabel,
          is_duration_estimated: true,
          ...(envKey ? { env_key: envKey } : {}),
          ...(domain ? { domain } : {}),
        },
      });
    }
  }

  return {
    activities,
    removedExternalIds: [],
    nextCursor: deployments !== null || events !== null
      ? "vercel:" + JSON.stringify({ started, since: sinceMs, deployments, events })
      : new Date(started).toISOString(),
  };
}
