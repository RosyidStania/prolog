import type { JiraSourceConfig } from "@/db/schema";
import { redactSensitiveTokens } from "@/lib/crypto";
import { TokenNeedsRelinkError } from "@/lib/oauth/token-manager";
import { pathSafeIdSchema } from "@/lib/validators/source-config";
import {
  fetchBearerConnectorJson,
  nonEmptyString,
  truncateConnectorText,
} from "./http";
import {
  ConnectorRateLimitError,
  type ConnectorResult,
  type NormalizedActivity,
} from "./types";

export const MAX_JIRA_ISSUES_PER_CYCLE = 20;

const JIRA_API_ORIGIN = "https://api.atlassian.com/ex/jira";
const DEFAULT_LOOKBACK_MS = 7 * 24 * 60 * 60_000;
const MAX_TITLE_LENGTH = 140;
const SEARCH_MAX_RESULTS = 50;
const CHANGELOG_MAX_RESULTS = 50;
const JIRA_PROJECT_KEY_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/;
const JIRA_403_RATE_LIMIT_RE = /ratelimit|rate\s*limit|too_many_requests/i;

type RawJiraIssue = {
  id?: unknown;
  key?: unknown;
  fields?: {
    summary?: unknown;
    status?: { name?: unknown } | null;
    issuetype?: { name?: unknown } | null;
    project?: { key?: unknown; name?: unknown } | null;
    updated?: unknown;
  } | null;
};

type RawJiraChangelogItem = {
  field?: unknown;
  from?: unknown;
  fromString?: unknown;
  to?: unknown;
  toString?: unknown;
};

type RawJiraChangelogHistory = {
  id?: unknown;
  author?: { accountId?: unknown } | null;
  created?: unknown;
  items?: unknown;
};

type RawJiraWorklog = {
  id?: unknown;
  author?: { accountId?: unknown } | null;
  started?: unknown;
  timeSpentSeconds?: unknown;
};

function asRecord(raw: unknown): Record<string, unknown> {
  return raw && typeof raw === "object" && !Array.isArray(raw)
    ? (raw as Record<string, unknown>)
    : {};
}

function parseJiraTimestampMs(raw: unknown): number | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  // Normalize Jira's "+0000" / "-0500" offset format to "+00:00" for consistent parsing.
  const normalized = trimmed.replace(/([+-]\d{2})(\d{2})$/, "$1:$2");
  const parsed = Date.parse(normalized);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function formatJqlParts(ms: number, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(ms));

  const year = parts.find((p) => p.type === "year")?.value ?? "1970";
  const month = parts.find((p) => p.type === "month")?.value ?? "01";
  const day = parts.find((p) => p.type === "day")?.value ?? "01";
  const rawHour = parts.find((p) => p.type === "hour")?.value ?? "00";
  const hour = rawHour === "24" ? "00" : rawHour;
  const minute = parts.find((p) => p.type === "minute")?.value ?? "00";
  return `${year}-${month}-${day} ${hour}:${minute}`;
}

function formatJiraJqlTimestamp(
  ms: number,
  timeZone?: string | null
): string {
  const tz = nonEmptyString(timeZone) ?? "UTC";
  try {
    return formatJqlParts(ms, tz);
  } catch {
    return formatJqlParts(ms, "UTC");
  }
}

function normalizeSafeHttpUrl(raw: unknown): string | null {
  const trimmed = nonEmptyString(raw);
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (
      (parsed.protocol !== "http:" && parsed.protocol !== "https:") ||
      parsed.username ||
      parsed.password
    ) {
      return null;
    }
    return redactSensitiveTokens(trimmed.replace(/\/+$/, ""));
  } catch {
    return null;
  }
}

function buildJiraSiteUrl(cloudId: string, path: string): string {
  return `${JIRA_API_ORIGIN}/${encodeURIComponent(cloudId)}${path}`;
}

function buildIssueBrowseUrl(
  siteUrl: string | null,
  issueKey: string
): string | null {
  if (!siteUrl) return null;
  return `${siteUrl}/browse/${encodeURIComponent(issueKey)}`;
}

function resolveJiraSites(sourceConfig?: JiraSourceConfig | null): {
  cloudIds: string[];
  siteUrlByCloudId: Map<string, string | null>;
} {
  const siteUrlByCloudId = new Map<string, string | null>();
  for (const resource of sourceConfig?.accessible_resources ?? []) {
    if (!resource || typeof resource !== "object") continue;
    const cloudId = nonEmptyString(resource.cloud_id);
    if (!cloudId || !pathSafeIdSchema.safeParse(cloudId).success) continue;
    if (!siteUrlByCloudId.has(cloudId)) {
      siteUrlByCloudId.set(cloudId, normalizeSafeHttpUrl(resource.url));
    }
  }

  const rawCloudIds =
    sourceConfig?.selected_jira_cloud_ids &&
    sourceConfig.selected_jira_cloud_ids.length > 0
      ? sourceConfig.selected_jira_cloud_ids
      : (sourceConfig?.accessible_resources ?? []).map((r) => r.cloud_id);

  const cloudIds: string[] = [];
  const seen = new Set<string>();
  for (const rawId of rawCloudIds) {
    const cloudId = nonEmptyString(rawId);
    if (!cloudId || seen.has(cloudId)) continue;
    if (!pathSafeIdSchema.safeParse(cloudId).success) continue;
    seen.add(cloudId);
    cloudIds.push(cloudId);
  }

  return { cloudIds, siteUrlByCloudId };
}

function resolveSelectedProjectKeys(
  rawKeys?: readonly string[]
): { hasFilter: boolean; keys: string[]; upperSet: Set<string> } {
  const input = rawKeys ?? [];
  const hasFilter = input.length > 0;
  const keys: string[] = [];
  const upperSet = new Set<string>();

  for (const rawKey of input) {
    const key = nonEmptyString(rawKey);
    if (!key || !JIRA_PROJECT_KEY_RE.test(key)) continue;
    const upper = key.toUpperCase();
    if (upperSet.has(upper)) continue;
    upperSet.add(upper);
    keys.push(key);
  }

  return { hasFilter, keys, upperSet };
}

function buildSearchJql(
  sinceMs: number,
  projectKeys: readonly string[],
  timeZone?: string | null
): string {
  const clauses = [`updated >= "${formatJiraJqlTimestamp(sinceMs, timeZone)}"`];
  if (projectKeys.length > 0) {
    const quotedKeys = projectKeys.map((key) => `"${key}"`).join(", ");
    clauses.push(`project IN (${quotedKeys})`);
  }
  clauses.push("(assignee = currentUser() OR status CHANGED BY currentUser())");
  return `${clauses.join(" AND ")} ORDER BY updated DESC`;
}

function resolveIssueProjectKey(
  issueKey: string,
  rawIssue: RawJiraIssue
): string {
  const fromField = nonEmptyString(rawIssue.fields?.project?.key);
  if (fromField) return fromField;
  const dashIdx = issueKey.indexOf("-");
  return dashIdx > 0 ? issueKey.slice(0, dashIdx) : issueKey;
}

function formatIssueTitle(issueKey: string, rawSummary: unknown): string {
  const cleanedSummary = nonEmptyString(rawSummary)
    ? truncateConnectorText(String(rawSummary), MAX_TITLE_LENGTH, issueKey)
    : issueKey;
  if (
    cleanedSummary === issueKey ||
    cleanedSummary.startsWith(`${issueKey}:`) ||
    cleanedSummary.startsWith(`${issueKey} `)
  ) {
    return cleanedSummary;
  }
  return truncateConnectorText(
    `${issueKey}: ${cleanedSummary}`,
    MAX_TITLE_LENGTH,
    issueKey
  );
}

function extractRawId(raw: unknown): string | null {
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return String(raw);
  }
  return nonEmptyString(raw);
}

async function fetchSiteIssues(opts: {
  cloudId: string;
  accessToken: string;
  fetchImpl: typeof fetch;
  nowMs: number;
  jqlSinceMs: number;
  projectKeys: readonly string[];
}): Promise<{ currentUserAccountId: string; issues: RawJiraIssue[] }> {
  const myselfRes = await fetchBearerConnectorJson({
    url: buildJiraSiteUrl(opts.cloudId, "/rest/api/3/myself"),
    accessToken: opts.accessToken,
    provider: "jira",
    providerLabel: "Jira",
    fetchImpl: opts.fetchImpl,
    nowMs: opts.nowMs,
    errorPrefix: `Gagal membaca profil Jira (${opts.cloudId})`,
    rateLimitBodyRe: JIRA_403_RATE_LIMIT_RE,
    treat403AsRelink: false,
  });

  const myselfPayload = asRecord(myselfRes.payload);
  const currentUserAccountId = nonEmptyString(myselfPayload.accountId);
  if (!currentUserAccountId) {
    throw new Error(`Profil Jira (${opts.cloudId}) tidak memuat accountId.`);
  }

  const userTimeZone = nonEmptyString(myselfPayload.timeZone);
  const jql = buildSearchJql(opts.jqlSinceMs, opts.projectKeys, userTimeZone);

  // Strictly metadata-only fields without `expand` to stay within Jira Free quotas.
  const searchRes = await fetchBearerConnectorJson({
    url: buildJiraSiteUrl(opts.cloudId, "/rest/api/3/search/jql"),
    method: "POST",
    body: JSON.stringify({
      jql,
      fields: ["summary", "status", "issuetype", "project", "updated"],
      maxResults: SEARCH_MAX_RESULTS,
    }),
    accessToken: opts.accessToken,
    provider: "jira",
    providerLabel: "Jira",
    fetchImpl: opts.fetchImpl,
    nowMs: opts.nowMs,
    errorPrefix: `Jira search/jql API gagal (${opts.cloudId})`,
    rateLimitBodyRe: JIRA_403_RATE_LIMIT_RE,
    treat403AsRelink: false,
  });

  const searchPayload = asRecord(searchRes.payload);
  const issues = Array.isArray(searchPayload.issues)
    ? (searchPayload.issues as RawJiraIssue[])
    : [];

  return { currentUserAccountId, issues };
}

async function fetchIssueDetailActivities(opts: {
  cloudId: string;
  issueKey: string;
  projectKey: string;
  issueTitle: string;
  issueUrl: string | null;
  currentUserAccountId: string;
  includeWorklogs: boolean;
  sinceMs: number | null;
  nowMs: number;
  accountLabel: string;
  accessToken: string;
  fetchImpl: typeof fetch;
}): Promise<NormalizedActivity[]> {
  const activities: NormalizedActivity[] = [];
  const unitKey = `jira:${opts.cloudId}:${opts.issueKey}`;

  // 1. Per-issue changelog (author-filtered status transitions only)
  const changelogRes = await fetchBearerConnectorJson({
    url: buildJiraSiteUrl(
      opts.cloudId,
      `/rest/api/3/issue/${encodeURIComponent(opts.issueKey)}/changelog?maxResults=${CHANGELOG_MAX_RESULTS}`
    ),
    accessToken: opts.accessToken,
    provider: "jira",
    providerLabel: "Jira",
    fetchImpl: opts.fetchImpl,
    nowMs: opts.nowMs,
    errorPrefix: `Jira changelog API gagal (${opts.issueKey})`,
    rateLimitBodyRe: JIRA_403_RATE_LIMIT_RE,
    allowOptionalStatuses: [403, 404],
    treat403AsRelink: false,
  });

  if (!changelogRes.skippedOptional) {
    const payload = asRecord(changelogRes.payload);
    const histories = Array.isArray(payload.values)
      ? (payload.values as RawJiraChangelogHistory[])
      : Array.isArray(payload.histories)
        ? (payload.histories as RawJiraChangelogHistory[])
        : [];

    for (const history of histories) {
      if (!history || typeof history !== "object") continue;
      if (
        nonEmptyString(history.author?.accountId) !== opts.currentUserAccountId
      ) {
        continue;
      }

      const createdMs = parseJiraTimestampMs(history.created);
      if (createdMs === null) continue;
      if (opts.sinceMs !== null && createdMs < opts.sinceMs) continue;

      const historyId = extractRawId(history.id) ?? String(createdMs);
      const items = Array.isArray(history.items)
        ? (history.items as RawJiraChangelogItem[])
        : [];

      for (let itemIdx = 0; itemIdx < items.length; itemIdx += 1) {
        const item = items[itemIdx];
        if (!item || typeof item !== "object" || item.field !== "status") {
          continue;
        }

        const rawFrom =
          nonEmptyString(item.fromString) ?? nonEmptyString(item.from);
        const rawTo = nonEmptyString(item.toString) ?? nonEmptyString(item.to);
        const fromValue = rawFrom ? redactSensitiveTokens(rawFrom) : null;
        const toValue = rawTo ? redactSensitiveTokens(rawTo) : null;
        const summaryText =
          fromValue && toValue
            ? `Status ${opts.issueKey}: ${fromValue} → ${toValue}`
            : toValue
              ? `Status ${opts.issueKey}: ${toValue}`
              : `Perubahan status ${opts.issueKey}`;

        activities.push({
          source: "jira",
          category: "planning",
          externalId: `jira:${opts.cloudId}:chg:${opts.issueKey}:${historyId}:${itemIdx}`,
          title: opts.issueTitle,
          summary: truncateConnectorText(
            summaryText,
            MAX_TITLE_LENGTH,
            `Perubahan status ${opts.issueKey}`
          ),
          occurredAt: new Date(createdMs),
          endedAt: null,
          durationMinutes: 0,
          externalUrl: opts.issueUrl,
          metadata: {
            kind: "changelog",
            cloud_id: opts.cloudId,
            issue_key: opts.issueKey,
            project_key: opts.projectKey,
            unit_key: unitKey,
            field_changed: "status",
            from_value: fromValue,
            to_value: toValue,
            account_label: opts.accountLabel,
            is_duration_estimated: true,
          },
        });
      }
    }
  }

  // 2. Per-issue worklogs (never inspect or persist comment bodies)
  if (opts.includeWorklogs) {
    const worklogRes = await fetchBearerConnectorJson({
      url: buildJiraSiteUrl(
        opts.cloudId,
        `/rest/api/3/issue/${encodeURIComponent(opts.issueKey)}/worklog`
      ),
      accessToken: opts.accessToken,
      provider: "jira",
      providerLabel: "Jira",
      fetchImpl: opts.fetchImpl,
      nowMs: opts.nowMs,
      errorPrefix: `Jira worklog API gagal (${opts.issueKey})`,
      rateLimitBodyRe: JIRA_403_RATE_LIMIT_RE,
      allowOptionalStatuses: [403, 404],
      treat403AsRelink: false,
    });

    if (!worklogRes.skippedOptional) {
      const payload = asRecord(worklogRes.payload);
      const worklogs = Array.isArray(payload.worklogs)
        ? (payload.worklogs as RawJiraWorklog[])
        : [];

      for (const worklog of worklogs) {
        if (!worklog || typeof worklog !== "object") continue;
        if (
          nonEmptyString(worklog.author?.accountId) !==
          opts.currentUserAccountId
        ) {
          continue;
        }

        const startedMs = parseJiraTimestampMs(worklog.started);
        if (startedMs === null) continue;
        if (opts.sinceMs !== null && startedMs < opts.sinceMs) continue;

        if (
          typeof worklog.timeSpentSeconds !== "number" ||
          !Number.isFinite(worklog.timeSpentSeconds) ||
          worklog.timeSpentSeconds <= 0
        ) {
          continue;
        }

        const worklogId = extractRawId(worklog.id);
        if (!worklogId) continue;

        const durationMinutes = Math.max(
          1,
          Math.round(worklog.timeSpentSeconds / 60)
        );
        const startedDate = new Date(startedMs);

        activities.push({
          source: "jira",
          category: "planning",
          externalId: `jira:${opts.cloudId}:wl:${opts.issueKey}:${worklogId}`,
          title: opts.issueTitle,
          summary: `Worklog ${durationMinutes} menit pada ${opts.issueKey}`,
          occurredAt: startedDate,
          endedAt: new Date(startedDate.getTime() + durationMinutes * 60_000),
          durationMinutes,
          externalUrl: opts.issueUrl,
          metadata: {
            kind: "worklog",
            cloud_id: opts.cloudId,
            issue_key: opts.issueKey,
            project_key: opts.projectKey,
            unit_key: unitKey,
            worklog_id: worklogId,
            time_spent_seconds: worklog.timeSpentSeconds,
            account_label: opts.accountLabel,
            is_duration_estimated: false,
          },
        });
      }
    }
  }

  return activities;
}

/**
 * Fetches metadata-only Jira Cloud status transitions and worklogs using the two-step
 * JQL search (without `expand`) + per-issue changelog/worklog pattern capped at 20 issues.
 */
export async function fetchJiraActivities(opts: {
  accessToken: string;
  sourceConfig: JiraSourceConfig | null;
  accountLabel: string;
  sinceIso?: string | null;
  nowMs?: number;
  fetchImpl?: typeof fetch;
}): Promise<ConnectorResult> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const nowMs = opts.nowMs ?? Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const accountLabel = opts.accountLabel.trim() || "Jira";

  const parsedSinceMs = opts.sinceIso ? Date.parse(opts.sinceIso) : Number.NaN;
  const sinceMs = Number.isFinite(parsedSinceMs) ? parsedSinceMs : null;
  const jqlSinceMs = sinceMs ?? Math.max(0, nowMs - DEFAULT_LOOKBACK_MS);

  const { cloudIds, siteUrlByCloudId } = resolveJiraSites(opts.sourceConfig);
  const projectFilter = resolveSelectedProjectKeys(
    opts.sourceConfig?.selected_jira_project_keys
  );

  if (
    cloudIds.length === 0 ||
    (projectFilter.hasFilter && projectFilter.keys.length === 0)
  ) {
    return {
      activities: [],
      removedExternalIds: [],
      nextCursor: nowIso,
    };
  }

  const includeWorklogs = opts.sourceConfig?.include_worklogs !== false;
  const activities: NormalizedActivity[] = [];
  const siteErrors: Error[] = [];
  let fetchedIssueCount = 0;

  for (const cloudId of cloudIds) {
    if (fetchedIssueCount >= MAX_JIRA_ISSUES_PER_CYCLE) {
      break;
    }

    let siteResult: { currentUserAccountId: string; issues: RawJiraIssue[] };
    try {
      siteResult = await fetchSiteIssues({
        cloudId,
        accessToken: opts.accessToken,
        fetchImpl,
        nowMs,
        jqlSinceMs,
        projectKeys: projectFilter.keys,
      });
    } catch (err) {
      if (
        err instanceof TokenNeedsRelinkError ||
        err instanceof ConnectorRateLimitError
      ) {
        throw err;
      }
      siteErrors.push(err instanceof Error ? err : new Error(String(err)));
      continue;
    }

    const siteUrl = siteUrlByCloudId.get(cloudId) ?? null;

    for (const rawIssue of siteResult.issues) {
      if (fetchedIssueCount >= MAX_JIRA_ISSUES_PER_CYCLE) {
        break;
      }
      if (!rawIssue || typeof rawIssue !== "object") continue;

      const issueKey = nonEmptyString(rawIssue.key);
      if (!issueKey || !pathSafeIdSchema.safeParse(issueKey).success) {
        continue;
      }

      const projectKey = resolveIssueProjectKey(issueKey, rawIssue);
      if (
        projectFilter.upperSet.size > 0 &&
        !projectFilter.upperSet.has(projectKey.toUpperCase())
      ) {
        continue;
      }

      fetchedIssueCount += 1;
      const issueActivities = await fetchIssueDetailActivities({
        cloudId,
        issueKey,
        projectKey,
        issueTitle: formatIssueTitle(issueKey, rawIssue.fields?.summary),
        issueUrl: buildIssueBrowseUrl(siteUrl, issueKey),
        currentUserAccountId: siteResult.currentUserAccountId,
        includeWorklogs,
        sinceMs,
        nowMs,
        accountLabel,
        accessToken: opts.accessToken,
        fetchImpl,
      });
      activities.push(...issueActivities);
    }
  }

  if (siteErrors.length > 0 && siteErrors.length === cloudIds.length) {
    throw siteErrors[0];
  }

  return {
    activities,
    removedExternalIds: [],
    nextCursor: nowIso,
  };
}
