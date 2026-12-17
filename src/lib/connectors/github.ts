import { redactSensitiveTokens } from "@/lib/crypto";
import { normalizeAllowedRepos } from "@/lib/github/repos";
import { GitHubRelinkRequiredError } from "@/lib/oauth/github";
import {
  ConnectorRateLimitError,
  defaultSleep,
  type ConnectorResult,
  type GitHubRawMetadata,
  type NormalizedActivity,
} from "./types";

const MAX_COMMIT_TITLE_LENGTH = 140;
const DEFAULT_MAX_RATE_LIMIT_RETRIES = 2;
const BASE_BACKOFF_MS = 60_000;
const MAX_WAIT_MS = 60_000;
const GITHUB_API_ORIGIN = "https://api.github.com";
export const DEFAULT_MAX_PAGES_PER_REPO = 30;

export function truncateCommitMessage(raw: string): string {
  const firstLine = raw.split(/\r?\n/, 1)[0]?.trim() ?? "";
  if (firstLine.length <= MAX_COMMIT_TITLE_LENGTH) {
    return firstLine || "Commit tanpa pesan";
  }
  return `${firstLine.slice(0, MAX_COMMIT_TITLE_LENGTH - 1).trimEnd()}…`;
}

export function parseGitHubNextLink(linkHeader: string | null): string | null {
  if (!linkHeader) return null;
  const parts = linkHeader.split(",");
  for (const part of parts) {
    const match = part.match(/<([^>]+)>\s*;\s*rel="next"/i);
    if (!match) continue;
    try {
      const parsed = new URL(match[1]);
      if (parsed.origin === GITHUB_API_ORIGIN && !parsed.username && !parsed.password) {
        return parsed.toString();
      }
    } catch {
      continue;
    }
  }
  return null;
}

function computeRawRateLimitWaitMs(
  response: Response,
  attempt: number,
  nowMs: number
): number {
  const retryAfter = response.headers.get("retry-after");
  if (retryAfter) {
    const seconds = Number(retryAfter);
    if (!Number.isFinite(seconds) && Number.isFinite(Date.parse(retryAfter))) {
      return Math.max(0, Date.parse(retryAfter) - nowMs);
    }
    if (Number.isFinite(seconds) && seconds >= 0) {
      return Math.round(seconds * 1_000);
    }
  }

  const resetHeader = response.headers.get("x-ratelimit-reset");
  if (response.headers.get("x-ratelimit-remaining") === "0" && resetHeader) {
    const resetEpochSec = Number(resetHeader);
    if (Number.isFinite(resetEpochSec) && resetEpochSec > 0) {
      const deltaMs = resetEpochSec * 1_000 - nowMs;
      if (deltaMs > 0) {
        return deltaMs;
      }
    }
  }

  return BASE_BACKOFF_MS * 2 ** attempt;
}

function isRateLimitHeader(response: Response): boolean {
  if (response.status === 429) return true;
  if (response.status === 403) {
    const remaining = response.headers.get("x-ratelimit-remaining");
    const retryAfter = response.headers.get("retry-after");
    return remaining === "0" || retryAfter !== null;
  }
  return false;
}

function nextGitHubPage(currentUrl: string, linkHeader: string | null): string | null {
  const next = parseGitHubNextLink(linkHeader);
  if (!next) return null;

  // GitHub can use /repositories/{id} in Link; keep the original repo and filters.
  const page = new URL(next).searchParams.get("page");
  const current = new URL(currentUrl);
  const nextPage = Number(page);
  if (!Number.isSafeInteger(nextPage) || nextPage <= Number(current.searchParams.get("page") ?? "1")) {
    throw new Error("Pagination GitHub tidak valid.");
  }
  current.searchParams.set("page", String(nextPage));
  return current.toString();
}

class GitHubHttpError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "GitHubHttpError";
    this.status = status;
  }
}

async function fetchGitHubJsonPage(opts: {
  url: string;
  accessToken: string;
  fetchImpl: typeof fetch;
  sleepImpl: (ms: number) => Promise<void>;
  nowMs: () => number;
  maxRateLimitRetries: number;
  allowEmptyRepo409?: boolean;
}): Promise<{ data: unknown[]; nextUrl: string | null }> {
  let attempt = 0;

  while (true) {
    const response = await opts.fetchImpl(opts.url, {
      cache: "no-store",
      redirect: "error",
      headers: {
        authorization: `Bearer ${opts.accessToken}`,
        accept: "application/vnd.github+json",
        "x-github-api-version": "2022-11-28",
        "user-agent": "Prolog-Internship-Logbook",
      },
    });

    if (response.status === 401) {
      throw new GitHubRelinkRequiredError(
        "Token GitHub ditolak atau kedaluwarsa. Perlu taut ulang."
      );
    }

    if (opts.allowEmptyRepo409 && response.status === 409) {
      return { data: [], nextUrl: null };
    }

    const headerRateLimited = isRateLimitHeader(response);
    let bodyText: string | null = null;
    let isRateLimited = headerRateLimited;

    if (!isRateLimited && response.status === 403) {
      bodyText = await response.text().catch(() => "");
      if (bodyText.toLowerCase().includes("rate limit")) {
        isRateLimited = true;
      }
    }

    if (isRateLimited) {
      const waitMs = computeRawRateLimitWaitMs(response, attempt, opts.nowMs());
      if (waitMs <= MAX_WAIT_MS && attempt < opts.maxRateLimitRetries) {
        attempt += 1;
        await opts.sleepImpl(waitMs);
        continue;
      }
      const detail =
        bodyText !== null ? bodyText : await response.text().catch(() => "");
      throw new ConnectorRateLimitError(
        `GitHub API rate limit tercapai (HTTP ${response.status}): ${detail.slice(0, 120)}`,
        response.status,
        waitMs
      );
    }

    if (!response.ok) {
      const detail =
        bodyText !== null ? bodyText : await response.text().catch(() => "");
      throw new GitHubHttpError(
        response.status,
        redactSensitiveTokens(
          `GitHub API gagal (HTTP ${response.status}): ${detail.slice(0, 160)}`
        )
      );
    }

    const payload: unknown = await response.json();
    if (!Array.isArray(payload)) throw new Error("Respons GitHub tidak valid.");
    const nextUrl = nextGitHubPage(opts.url, response.headers.get("link"));
    return { data: payload, nextUrl };
  }
}

type RawGitHubCommit = {
  sha?: string;
  html_url?: string;
  commit?: {
    message?: string;
    author?: { date?: string };
    committer?: { date?: string };
  };
  author?: { login?: string } | null;
};

type RawGitHubIssueOrPr = {
  number?: number;
  title?: string;
  state?: string;
  html_url?: string;
  created_at?: string;
  updated_at?: string;
  user?: { login?: string } | null;
  pull_request?: {
    url?: string;
    merged_at?: string | null;
  };
};

type RawGitHubDeployment = {
  id?: number;
  ref?: string;
  environment?: string;
  html_url?: string | null;
  created_at?: string;
  updated_at?: string;
};

type RawGitHubDeploymentStatus = {
  state?: string;
  environment_url?: string | null;
  target_url?: string | null;
  log_url?: string | null;
  created_at?: string;
  updated_at?: string;
};

export async function fetchGitHubActivities(opts: {
  accessToken: string;
  allowedRepos: readonly string[];
  accountLogin: string;
  accountLabel?: string | null;
  since?: Date | string | null;
  until?: Date | string | null;
  includeDeploymentsFallback?: boolean;
  fetchImpl?: typeof fetch;
  sleepImpl?: (ms: number) => Promise<void>;
  nowMs?: () => number;
  maxRateLimitRetries?: number;
  maxPagesPerRepo?: number;
}): Promise<ConnectorResult> {
  const repos = normalizeAllowedRepos(opts.allowedRepos);
  if (repos.length === 0) {
    return { activities: [], removedExternalIds: [], nextCursor: null };
  }

  const fetchImpl = opts.fetchImpl ?? fetch;
  const sleepImpl = opts.sleepImpl ?? defaultSleep;
  const nowMs = opts.nowMs ?? Date.now;
  const maxRateLimitRetries =
    opts.maxRateLimitRetries ?? DEFAULT_MAX_RATE_LIMIT_RETRIES;
  const maxPages = Math.max(
    1,
    opts.maxPagesPerRepo ?? DEFAULT_MAX_PAGES_PER_REPO
  );

  const accountLogin = opts.accountLogin.trim();
  if (!accountLogin) throw new Error("Login akun GitHub belum tersedia.");
  const accountLabel = opts.accountLabel?.trim() || `@${accountLogin}`;
  const loginKey = accountLogin.toLowerCase();
  const cursor = new Date(nowMs()).toISOString();
  const sinceIso = opts.since ? new Date(opts.since).toISOString() : null;
  const sinceMs = sinceIso ? Date.parse(sinceIso) : null;
  const untilIso = opts.until ? new Date(opts.until).toISOString() : cursor;
  const boundary = untilIso < cursor ? untilIso : cursor;
  const upperBound = Date.parse(boundary);

  const activities: NormalizedActivity[] = [];

  for (const repo of repos) {
    const [owner, name] = repo.split("/");

    // 1. Commits (metadata-only: no files[].patch or diff)
    const commitsUrl = new URL(
      `${GITHUB_API_ORIGIN}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}/commits`
    );
    commitsUrl.searchParams.set("per_page", "100");
    commitsUrl.searchParams.set("author", accountLogin);
    commitsUrl.searchParams.set("until", boundary);
    if (sinceIso) commitsUrl.searchParams.set("since", sinceIso);

    let nextCommitsUrl: string | null = commitsUrl.toString();
    let commitPages = 0;
    while (nextCommitsUrl && commitPages < maxPages) {
      commitPages += 1;
      const page = await fetchGitHubJsonPage({
        url: nextCommitsUrl,
        accessToken: opts.accessToken,
        fetchImpl,
        sleepImpl,
        nowMs,
        maxRateLimitRetries,
        allowEmptyRepo409: true,
      });

      for (const raw of page.data as RawGitHubCommit[]) {
        if (!raw || typeof raw.sha !== "string" || !raw.sha) continue;
        if (raw.author?.login && raw.author.login.toLowerCase() !== loginKey) continue;
        const dateStr = raw.commit?.author?.date ?? raw.commit?.committer?.date;
        if (!dateStr) continue;
        const occurredAt = new Date(dateStr);
        if (Number.isNaN(occurredAt.getTime())) continue;

        const title = truncateCommitMessage(raw.commit?.message ?? "");
        const externalUrl = typeof raw.html_url === "string" ? raw.html_url : null;
        const metadata: GitHubRawMetadata = {
          kind: "commit",
          repo,
          unit_key: repo.toLowerCase(),
          ref_id: raw.sha,
          html_url: externalUrl,
          account_label: accountLabel,
        };
        activities.push({
          source: "github",
          category: "coding",
          externalId: `commit:${repo}:${raw.sha}`,
          title,
          summary: `Commit pada ${repo}`,
          occurredAt,
          endedAt: null,
          durationMinutes: 0,
          externalUrl,
          metadata,
        });
      }

      nextCommitsUrl = page.nextUrl;
    }

    // 2. Issues & Pull Requests (separated via pull_request key; no body/diff)
    const issuesUrl = new URL(
      `${GITHUB_API_ORIGIN}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}/issues`
    );
    issuesUrl.searchParams.set("state", "all");
    issuesUrl.searchParams.set("per_page", "100");
    issuesUrl.searchParams.set("creator", accountLogin);
    if (sinceIso) issuesUrl.searchParams.set("since", sinceIso);

    let nextIssuesUrl: string | null = issuesUrl.toString();
    let issuePages = 0;
    while (nextIssuesUrl && issuePages < maxPages) {
      issuePages += 1;
      const page = await fetchGitHubJsonPage({
        url: nextIssuesUrl,
        accessToken: opts.accessToken,
        fetchImpl,
        sleepImpl,
        nowMs,
        maxRateLimitRetries,
      });

      for (const raw of page.data as RawGitHubIssueOrPr[]) {
        if (!raw || typeof raw.number !== "number") continue;
        if (raw.user?.login && raw.user.login.toLowerCase() !== loginKey) continue;
        const isPr = Boolean(raw.pull_request);
        const dateStr = raw.updated_at ?? raw.created_at;
        if (!dateStr) continue;
        const occurredAt = new Date(dateStr);
        if (Number.isNaN(occurredAt.getTime()) || occurredAt.getTime() > upperBound) continue;

        const fallbackTitle = `${isPr ? "PR" : "Issue"} #${raw.number}`;
        const title = truncateCommitMessage(raw.title?.trim() ? raw.title : fallbackTitle);
        const externalUrl = typeof raw.html_url === "string" ? raw.html_url : null;
        const metadata: GitHubRawMetadata = {
          kind: isPr ? "pr" : "issue",
          repo,
          unit_key: repo.toLowerCase(),
          ref_id: String(raw.number),
          html_url: externalUrl,
          account_label: accountLabel,
          state: typeof raw.state === "string" ? raw.state : "open",
          merged: Boolean(raw.pull_request?.merged_at),
        };

        activities.push({
          source: "github",
          category: "coding",
          externalId: `${isPr ? "pr" : "issue"}:${repo}#${raw.number}`,
          title,
          summary: `${isPr ? "Pull Request" : "Issue"} #${raw.number} di ${repo}`,
          occurredAt,
          endedAt: null,
          durationMinutes: 0,
          externalUrl,
          metadata,
        });
      }

      nextIssuesUrl = page.nextUrl;
    }

    // 3. Optional Deployments fallback when Vercel is not connected (metadata-only)
    if (opts.includeDeploymentsFallback) {
      try {
        const deploymentsUrl = new URL(
          `${GITHUB_API_ORIGIN}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}/deployments`
        );
        deploymentsUrl.searchParams.set("per_page", "20");

        const deployPage = await fetchGitHubJsonPage({
          url: deploymentsUrl.toString(),
          accessToken: opts.accessToken,
          fetchImpl,
          sleepImpl,
          nowMs,
          maxRateLimitRetries,
        });

        for (const raw of deployPage.data as RawGitHubDeployment[]) {
          if (
            !raw ||
            typeof raw.id !== "number" ||
            !Number.isSafeInteger(raw.id) ||
            raw.id <= 0
          ) {
            continue;
          }
          const deployDateStr = raw.updated_at ?? raw.created_at;
          const deployTime = deployDateStr ? new Date(deployDateStr) : null;
          if (deployTime && !Number.isNaN(deployTime.getTime())) {
            if (sinceMs !== null && deployTime.getTime() < sinceMs) continue;
            if (deployTime.getTime() > upperBound) continue;
          }

          const statusesUrl = new URL(
            `${GITHUB_API_ORIGIN}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}/deployments/${raw.id}/statuses`
          );
          statusesUrl.searchParams.set("per_page", "1");

          let latestStatus: RawGitHubDeploymentStatus | undefined;
          try {
            const statusesPage = await fetchGitHubJsonPage({
              url: statusesUrl.toString(),
              accessToken: opts.accessToken,
              fetchImpl,
              sleepImpl,
              nowMs,
              maxRateLimitRetries,
            });
            latestStatus = (statusesPage.data as RawGitHubDeploymentStatus[])[0];
          } catch (statusErr) {
            if (
              statusErr instanceof GitHubHttpError &&
              (statusErr.status === 403 || statusErr.status === 404)
            ) {
              latestStatus = undefined;
            } else {
              throw statusErr;
            }
          }

          const fallbackDateStr =
            deployDateStr ?? latestStatus?.updated_at ?? latestStatus?.created_at;
          if (!fallbackDateStr) continue;
          const occurredAt = new Date(fallbackDateStr);
          if (
            Number.isNaN(occurredAt.getTime()) ||
            occurredAt.getTime() > upperBound ||
            (sinceMs !== null && occurredAt.getTime() < sinceMs)
          ) {
            continue;
          }

          const environment =
            typeof raw.environment === "string" && raw.environment.trim()
              ? raw.environment.trim()
              : "production";
          const state =
            typeof latestStatus?.state === "string" && latestStatus.state.trim()
              ? latestStatus.state.trim()
              : "pending";
          const externalUrl =
            [
              latestStatus?.environment_url,
              latestStatus?.target_url,
              latestStatus?.log_url,
              raw.html_url,
            ].find(
              (candidate): candidate is string =>
                typeof candidate === "string" && /^https?:\/\//i.test(candidate)
            ) ?? null;
          const refSuffix =
            typeof raw.ref === "string" && raw.ref.trim()
              ? ` (${raw.ref.trim()})`
              : "";
          const title = truncateCommitMessage(`Deploy ${environment}${refSuffix}`);
          const metadata: GitHubRawMetadata = {
            kind: "deployment",
            repo,
            unit_key: repo.toLowerCase(),
            ref_id: String(raw.id),
            html_url: externalUrl,
            account_label: accountLabel,
            environment,
            state,
          };

          activities.push({
            source: "github",
            category: "deployment",
            externalId: `deploy:${repo}:${raw.id}`,
            title,
            summary: `Deployment #${raw.id} (${environment} · ${state}) pada ${repo}`,
            occurredAt,
            endedAt: null,
            durationMinutes: 0,
            externalUrl,
            metadata,
          });
        }
      } catch (deployErr) {
        if (
          !(
            deployErr instanceof GitHubHttpError &&
            (deployErr.status === 403 || deployErr.status === 404)
          )
        ) {
          throw deployErr;
        }
      }
    }
  }

  return {
    activities,
    removedExternalIds: [],
    nextCursor: boundary,
  };
}
