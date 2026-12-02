import { eq } from "drizzle-orm";
import { getDb, internships } from "@/db";
import { redactSensitiveTokens } from "@/lib/crypto";
import { GitHubRelinkRequiredError } from "@/lib/oauth/github";

export type GitHubRepoMetadata = {
  fullName: string;
  name: string;
  owner: string;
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
  dbOverride?: ReturnType<typeof getDb>
): Promise<string[]> {
  const db = dbOverride ?? getDb();
  const [row] = await db
    .select({ allowedRepos: internships.allowedRepos })
    .from(internships)
    .where(eq(internships.userId, userId))
    .limit(1);

  return normalizeAllowedRepos(row?.allowedRepos ?? []);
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
  full_name?: string;
  name?: string;
  owner?: { login?: string };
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
      fullName: item.full_name,
      name:
        typeof item.name === "string"
          ? item.name
          : item.full_name.split("/")[1] ?? item.full_name,
      owner:
        typeof item.owner?.login === "string"
          ? item.owner.login
          : item.full_name.split("/")[0] ?? "",
      isPrivate,
      description:
        typeof item.description === "string" ? item.description : null,
      updatedAt:
        typeof item.updated_at === "string" ? item.updated_at : null,
    });
  }

  return results;
}
