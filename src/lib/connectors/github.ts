import { redactSensitiveTokens } from "@/lib/crypto";
import { normalizeAllowedRepos } from "@/lib/github/repos";
import { GitHubRelinkRequiredError } from "@/lib/oauth/github";
import {
  ConnectorRateLimitError,
  defaultSleep,
  type ConnectorResult,
  type NormalizedActivity,
} from "./types";

const MAX_COMMIT_TITLE_LENGTH = 140;
const MAX_PAGES_PER_ENDPOINT = 10;
const DEFAULT_MAX_RATE_LIMIT_RETRIES = 2;
const BASE_BACKOFF_MS = 1_000;
const MAX_WAIT_MS = 60_000;
const GITHUB_API_ORIGIN = "https://api.github.com";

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
      if (parsed.origin === GITHUB_API_ORIGIN) {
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
    if (Number.isFinite(seconds) && seconds > 0) {
      return Math.round(seconds * 1_000);
    }
  }

  const resetHeader = response.headers.get("x-ratelimit-reset");
  if (resetHeader) {
    const resetEpochSec = Number(resetHeader);
    if (Number.isFinite(resetEpochSec) && resetEpochSec > 0) {
      const deltaMs = resetEpochSec * 1_000 - nowMs;
      if (deltaMs > 0) {
        return deltaMs;
      }
    }
  }

  return Math.min(BASE_BACKOFF_MS * 2 ** attempt, MAX_WAIT_MS);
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
      throw new Error(
        redactSensitiveTokens(
          `GitHub API gagal (HTTP ${response.status}): ${detail.slice(0, 160)}`
        )
      );
    }

    const payload = (await response.json().catch(() => [])) as unknown;
    const data = Array.isArray(payload) ? payload : [];
    const nextUrl = parseGitHubNextLink(response.headers.get("link"));
    return { data, nextUrl };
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
  pull_request?: {
    url?: string;
    merged_at?: string | null;
  };
};

export async function fetchGitHubActivities(opts: {
  accessToken: string;
  allowedRepos: readonly string[];
  since?: Date | string | null;
  fetchImpl?: typeof fetch;
  sleepImpl?: (ms: number) => Promise<void>;
  nowMs?: () => number;
  maxRateLimitRetries?: number;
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

  const sinceIso =
    opts.since instanceof Date
      ? opts.since.toISOString()
      : typeof opts.since === "string" && opts.since.trim()
        ? opts.since.trim()
        : null;

  const activities: NormalizedActivity[] = [];

  for (const repo of repos) {
    const [owner, name] = repo.split("/");

    // 1. Commits (metadata-only: no files[].patch or diff)
    const commitsUrl = new URL(
      `${GITHUB_API_ORIGIN}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}/commits`
    );
    commitsUrl.searchParams.set("per_page", "100");
    if (sinceIso) commitsUrl.searchParams.set("since", sinceIso);

    let nextCommitsUrl: string | null = commitsUrl.toString();
    let commitPages = 0;
    while (nextCommitsUrl && commitPages < MAX_PAGES_PER_ENDPOINT) {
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
        const dateStr =
          raw.commit?.author?.date ?? raw.commit?.committer?.date ?? null;
        const occurredAt = dateStr ? new Date(dateStr) : new Date(nowMs());
        if (Number.isNaN(occurredAt.getTime())) continue;

        const title = truncateCommitMessage(raw.commit?.message ?? "");
        activities.push({
          source: "github",
          category: "coding",
          externalId: `commit:${repo}:${raw.sha}`,
          title,
          summary: `Commit pada ${repo}`,
          occurredAt,
          endedAt: null,
          durationMinutes: 0,
          externalUrl: typeof raw.html_url === "string" ? raw.html_url : null,
          metadata: {
            kind: "commit",
            repo,
            sha: raw.sha,
            authorLogin: raw.author?.login ?? null,
          },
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
    if (sinceIso) issuesUrl.searchParams.set("since", sinceIso);

    let nextIssuesUrl: string | null = issuesUrl.toString();
    let issuePages = 0;
    while (nextIssuesUrl && issuePages < MAX_PAGES_PER_ENDPOINT) {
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
        const isPr = Boolean(raw.pull_request);
        const dateStr = raw.updated_at ?? raw.created_at ?? null;
        const occurredAt = dateStr ? new Date(dateStr) : new Date(nowMs());
        if (Number.isNaN(occurredAt.getTime())) continue;

        const fallbackTitle = `${isPr ? "PR" : "Issue"} #${raw.number}`;
        const title = truncateCommitMessage(
          raw.title?.trim() ? raw.title : fallbackTitle
        );

        activities.push({
          source: "github",
          category: "coding",
          externalId: `${isPr ? "pr" : "issue"}:${repo}#${raw.number}`,
          title,
          summary: `${isPr ? "Pull Request" : "Issue"} #${raw.number} di ${repo}`,
          occurredAt,
          endedAt: null,
          durationMinutes: 0,
          externalUrl: typeof raw.html_url === "string" ? raw.html_url : null,
          metadata: {
            kind: isPr ? "pr" : "issue",
            repo,
            number: raw.number,
            state: typeof raw.state === "string" ? raw.state : "open",
            merged: Boolean(raw.pull_request?.merged_at),
          },
        });
      }

      nextIssuesUrl = page.nextUrl;
    }
  }

  return {
    activities,
    removedExternalIds: [],
    nextCursor: new Date(nowMs()).toISOString(),
  };
}
