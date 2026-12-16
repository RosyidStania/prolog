import { and, eq, ne } from "drizzle-orm";
import { getDb, linkedAccounts, type AllowlistedRepoItem } from "@/db";
import { redactSensitiveTokens } from "@/lib/crypto";
import { GitHubRelinkRequiredError } from "@/lib/oauth/github";

export type GitHubRepoMetadata = {
  id: number;
  fullName: string;
  name: string;
  owner: string;
  ownerType: "User" | "Organization";
  isPrivate: boolean;
  description: string | null;
  updatedAt: string | null;
};

const OWNER_RE = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/;
const REPO_RE = /^[A-Za-z0-9_.-]{1,100}$/;

export function isValidRepoFullName(value: string): boolean {
  const trimmed = value.trim();
  const parts = trimmed.split("/");
  if (parts.length !== 2) return false;
  const [owner, repo] = parts;
  if (!OWNER_RE.test(owner) || !REPO_RE.test(repo)) return false;
  if (repo === "." || repo === "..") return false;
  return true;
}

export function normalizeAllowedRepos(repos: readonly string[]): string[] {
  const seen = new Set<string>();
  const normalized: string[] = [];

  for (const raw of repos) {
    const trimmed = raw.trim();
    if (!isValidRepoFullName(trimmed)) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    normalized.push(trimmed);
  }

  return normalized;
}

export async function resolveAllowedReposForUser(
  userId: string,
  dbOverride?: ReturnType<typeof getDb>,
  linkedAccountId?: string
): Promise<string[]> {
  const db = dbOverride ?? getDb();
  const rows = await db
    .select({
      id: linkedAccounts.id,
      allowlistedRepos: linkedAccounts.allowlistedRepos,
    })
    .from(linkedAccounts)
    .where(
      linkedAccountId
        ? and(
            eq(linkedAccounts.id, linkedAccountId),
            eq(linkedAccounts.userId, userId),
            eq(linkedAccounts.provider, "github")
          )
        : and(
            eq(linkedAccounts.userId, userId),
            eq(linkedAccounts.provider, "github"),
            ne(linkedAccounts.status, "disconnected")
          )
    );

  const collected: string[] = [];
  for (const row of rows) {
    for (const repo of row.allowlistedRepos?.repos ?? []) {
      collected.push(repo.full_name);
    }
  }

  return normalizeAllowedRepos(collected);
}

export function filterReposByAllowlist(
  candidateRepos: readonly string[],
  allowedRepos: readonly string[]
): string[] {
  const allowedSet = new Set(
    normalizeAllowedRepos(allowedRepos).map((r) => r.toLowerCase())
  );
  if (allowedSet.size === 0) return [];
  return candidateRepos.filter((repo) =>
    allowedSet.has(repo.trim().toLowerCase())
  );
}

export function hasGitHubPrivateRepoScope(scopes: readonly string[]): boolean {
  return scopes.some((scope) => scope.trim() === "repo");
}

type RawGitHubRepo = {
  id?: number;
  full_name?: string;
  name?: string;
  owner?: { login?: string; type?: string };
  private?: boolean;
  description?: string | null;
  updated_at?: string | null;
};

export async function fetchGitHubUserRepos(opts: {
  accessToken: string;
  includePrivate: boolean;
  fetchImpl?: typeof fetch;
}): Promise<GitHubRepoMetadata[]> {
  const fetchFn = opts.fetchImpl ?? fetch;
  const visibility = opts.includePrivate ? "all" : "public";
  const url = `https://api.github.com/user/repos?sort=updated&per_page=100&visibility=${visibility}`;

  const response = await fetchFn(url, {
    headers: {
      authorization: `Bearer ${opts.accessToken}`,
      accept: "application/vnd.github+json",
      "x-github-api-version": "2022-11-28",
      "user-agent": "Prolog-Internship-Logbook",
    },
  });

  if (response.status === 401) {
    throw new GitHubRelinkRequiredError(
      "Token GitHub ditolak atau telah dicabut. Perlu taut ulang."
    );
  }

  if (!response.ok) {
    const text = await response.text().catch(() => "");
    throw new Error(
      redactSensitiveTokens(
        `Gagal membaca daftar repository GitHub (HTTP ${response.status}): ${text.slice(0, 160)}`
      )
    );
  }

  const rawList = (await response.json()) as unknown;
  if (!Array.isArray(rawList)) {
    return [];
  }

  const results: GitHubRepoMetadata[] = [];
  for (const item of rawList as RawGitHubRepo[]) {
    if (!item || typeof item.full_name !== "string") continue;
    const isPrivate = Boolean(item.private);
    if (isPrivate && !opts.includePrivate) continue;

    results.push({
      id: typeof item.id === "number" ? item.id : 0,
      fullName: item.full_name,
      name:
        typeof item.name === "string"
          ? item.name
          : item.full_name.split("/")[1] ?? item.full_name,
      owner:
        typeof item.owner?.login === "string"
          ? item.owner.login
          : item.full_name.split("/")[0] ?? "",
      ownerType:
        item.owner?.type === "Organization" ? "Organization" : "User",
      isPrivate,
      description:
        typeof item.description === "string" ? item.description : null,
      updatedAt:
        typeof item.updated_at === "string" ? item.updated_at : null,
    });
  }

  return results;
}

const DEFAULT_DEMO_REPOS: GitHubRepoMetadata[] = [
  {
    id: 990001,
    fullName: "pt-prolog/prolog-web",
    name: "prolog-web",
    owner: "pt-prolog",
    ownerType: "Organization",
    isPrivate: true,
    description: "Aplikasi logbook & analitik magang Prolog (demo)",
    updatedAt: "2026-12-04T09:00:00.000Z",
  },
  {
    id: 990002,
    fullName: "demo-magang/kampus-notes",
    name: "kampus-notes",
    owner: "demo-magang",
    ownerType: "User",
    isPrivate: false,
    description: "Repository publik latihan selama magang (demo)",
    updatedAt: "2026-12-03T16:30:00.000Z",
  },
];

export function buildDemoGitHubRepos(opts: {
  allowlistedRepos?: readonly AllowlistedRepoItem[];
  includePrivate: boolean;
}): GitHubRepoMetadata[] {
  const byFullName = new Map<string, GitHubRepoMetadata>();

  for (const item of opts.allowlistedRepos ?? []) {
    if (item.is_private && !opts.includePrivate) continue;
    const [owner = "", ...rest] = item.full_name.split("/");
    const name = rest.join("/") || item.full_name;
    byFullName.set(item.full_name.toLowerCase(), {
      id: item.id,
      fullName: item.full_name,
      name,
      owner,
      ownerType: item.owner_type,
      isPrivate: item.is_private,
      description: "Repository demo magang",
      updatedAt: "2026-12-04T09:00:00.000Z",
    });
  }

  for (const sample of DEFAULT_DEMO_REPOS) {
    if (sample.isPrivate && !opts.includePrivate) continue;
    const key = sample.fullName.toLowerCase();
    if (!byFullName.has(key)) {
      byFullName.set(key, sample);
    }
  }

  return Array.from(byFullName.values());
}
