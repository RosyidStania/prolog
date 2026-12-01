import { randomBytes, timingSafeEqual } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { getDb, linkedAccounts } from "@/db";
import { decryptToken, encryptToken, redactSensitiveTokens } from "@/lib/crypto";

export const GITHUB_INITIAL_SCOPES = ["read:user", "public_repo"] as const;
export const GITHUB_PRIVATE_SCOPES = ["read:user", "repo"] as const;
export const GITHUB_STATE_COOKIE_NAME = "prolog_oauth_github_state";

const GITHUB_AUTHORIZE_ENDPOINT = "https://github.com/login/oauth/authorize";
const GITHUB_TOKEN_ENDPOINT = "https://github.com/login/oauth/access_token";
const GITHUB_USER_ENDPOINT = "https://api.github.com/user";
const REFRESH_BUFFER_MS = 60_000;

export class GitHubOAuthConfigError extends Error {
  readonly status = 503;

  constructor(message = "Konfigurasi GitHub OAuth belum lengkap di server.") {
    super(message);
    this.name = "GitHubOAuthConfigError";
  }
}

export class GitHubRelinkRequiredError extends Error {
  readonly status = 401;

  constructor(
    message = "Tautan GitHub telah kedaluwarsa. Perlu taut ulang."
  ) {
    super(redactSensitiveTokens(message));
    this.name = "GitHubRelinkRequiredError";
  }
}

export type GitHubTokenResponse = {
  accessToken: string;
  refreshToken: string | null;
  expiresAt: Date | null;
  scopes: string[];
};

export function generateOAuthState(): string {
  return randomBytes(32).toString("hex");
}

export function verifyOAuthState(
  expected: string | undefined,
  actual: string | null | undefined
): boolean {
  if (!expected || !actual) return false;
  const expectedBuf = Buffer.from(expected, "utf8");
  const actualBuf = Buffer.from(actual, "utf8");
  if (expectedBuf.length === 0 || expectedBuf.length !== actualBuf.length) {
    return false;
  }
  return timingSafeEqual(expectedBuf, actualBuf);
}

function resolveClientConfig(opts?: {
  clientId?: string;
  clientSecret?: string;
  redirectUri?: string;
  requireSecret?: boolean;
}) {
  const clientId = (opts?.clientId ?? process.env.GITHUB_CLIENT_ID ?? "").trim();
  const clientSecret = (
    opts?.clientSecret ??
    process.env.GITHUB_CLIENT_SECRET ??
    ""
  ).trim();
  const redirectUri = (
    opts?.redirectUri ??
    process.env.GITHUB_REDIRECT_URI ??
    `${process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"}/api/oauth/github/callback`
  ).trim();

  if (!clientId) {
    throw new GitHubOAuthConfigError("GITHUB_CLIENT_ID belum dikonfigurasi.");
  }
  if (opts?.requireSecret && !clientSecret) {
    throw new GitHubOAuthConfigError(
      "GITHUB_CLIENT_SECRET belum dikonfigurasi."
    );
  }

  return { clientId, clientSecret, redirectUri };
}

export function assertGitHubOAuthConfigured(opts?: {
  clientId?: string;
  clientSecret?: string;
}): void {
  resolveClientConfig({
    clientId: opts?.clientId,
    clientSecret: opts?.clientSecret,
    requireSecret: true,
  });
}

export function buildGitHubAuthorizeUrl(params: {
  state: string;
  includePrivateRepos?: boolean;
  clientId?: string;
  redirectUri?: string;
}): string {
  const { clientId, redirectUri } = resolveClientConfig({
    clientId: params.clientId,
    redirectUri: params.redirectUri,
  });

  const scopes = params.includePrivateRepos
    ? GITHUB_PRIVATE_SCOPES
    : GITHUB_INITIAL_SCOPES;

  const url = new URL(GITHUB_AUTHORIZE_ENDPOINT);
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("scope", scopes.join(" "));
  url.searchParams.set("state", params.state);
  return url.toString();
}

export async function exchangeGitHubCode(
  code: string,
  opts?: {
    fetchImpl?: typeof fetch;
    clientId?: string;
    clientSecret?: string;
    redirectUri?: string;
    nowMs?: number;
  }
): Promise<GitHubTokenResponse> {
  const { clientId, clientSecret, redirectUri } = resolveClientConfig({
    clientId: opts?.clientId,
    clientSecret: opts?.clientSecret,
    redirectUri: opts?.redirectUri,
    requireSecret: true,
  });

  const fetchFn = opts?.fetchImpl ?? fetch;
  const response = await fetchFn(GITHUB_TOKEN_ENDPOINT, {
    method: "POST",
    headers: {
      accept: "application/json",
      "content-type": "application/json",
    },
    body: JSON.stringify({
      client_id: clientId,
      client_secret: clientSecret,
      code,
      redirect_uri: redirectUri,
    }),
  });

  const payload = (await response.json().catch(() => ({}))) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    scope?: string;
    error?: string;
    error_description?: string;
  };

  if (!response.ok || payload.error || !payload.access_token) {
    const detail = payload.error_description ?? payload.error ?? `HTTP ${response.status}`;
    throw new Error(
      redactSensitiveTokens(`GitHub token exchange gagal: ${detail}`)
    );
  }

  const nowMs = opts?.nowMs ?? Date.now();
  const expiresAt =
    typeof payload.expires_in === "number" && payload.expires_in > 0
      ? new Date(nowMs + payload.expires_in * 1000)
      : null;

  const scopes = payload.scope
    ? payload.scope
        .split(/[,\s]+/)
        .map((s) => s.trim())
        .filter(Boolean)
    : [...GITHUB_INITIAL_SCOPES];

  return {
    accessToken: payload.access_token,
    refreshToken: payload.refresh_token ?? null,
    expiresAt,
    scopes,
  };
}

export async function fetchGitHubUser(
  accessToken: string,
  opts?: { fetchImpl?: typeof fetch }
): Promise<{ id: string; login: string }> {
  const fetchFn = opts?.fetchImpl ?? fetch;
  const response = await fetchFn(GITHUB_USER_ENDPOINT, {
    headers: {
      accept: "application/vnd.github+json",
      authorization: `Bearer ${accessToken}`,
      "user-agent": "prolog-internship-log",
    },
  });

  const payload = (await response.json().catch(() => ({}))) as {
    id?: number | string;
    login?: string;
    message?: string;
  };

  if (!response.ok || payload.id === undefined || !payload.login) {
    throw new Error(
      redactSensitiveTokens(
        `Gagal membaca profil GitHub: ${payload.message ?? `HTTP ${response.status}`}`
      )
    );
  }

  return { id: String(payload.id), login: payload.login };
}

export async function upsertGitHubLinkedAccount(
  params: {
    userId: string;
    providerAccountId: string;
    providerUsername: string;
    accessToken: string;
    refreshToken?: string | null;
    expiresAt?: Date | null;
    scopes: string[];
  },
  dbOverride?: ReturnType<typeof getDb>
) {
  const db = dbOverride ?? getDb();
  const accessTokenEncrypted = encryptToken(params.accessToken);
  const refreshTokenEncrypted = params.refreshToken
    ? encryptToken(params.refreshToken)
    : null;
  const now = new Date();

  const [saved] = await db
    .insert(linkedAccounts)
    .values({
      userId: params.userId,
      provider: "github",
      providerAccountId: params.providerAccountId,
      providerUsername: params.providerUsername,
      scopes: params.scopes,
      accessTokenEncrypted,
      refreshTokenEncrypted,
      expiresAt: params.expiresAt ?? null,
      status: "connected",
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: [linkedAccounts.userId, linkedAccounts.provider],
      set: {
        providerAccountId: params.providerAccountId,
        providerUsername: params.providerUsername,
        scopes: params.scopes,
        accessTokenEncrypted,
        refreshTokenEncrypted,
        expiresAt: params.expiresAt ?? null,
        status: "connected",
        updatedAt: now,
      },
    })
    .returning({
      id: linkedAccounts.id,
      userId: linkedAccounts.userId,
      provider: linkedAccounts.provider,
      providerUsername: linkedAccounts.providerUsername,
      status: linkedAccounts.status,
      scopes: linkedAccounts.scopes,
    });

  return saved;
}

async function markGitHubNeedsRelink(
  db: ReturnType<typeof getDb>,
  accountId: string,
  expectedRefreshTokenEncrypted: string | null
): Promise<void> {
  const condition = expectedRefreshTokenEncrypted
    ? and(
        eq(linkedAccounts.id, accountId),
        eq(linkedAccounts.refreshTokenEncrypted, expectedRefreshTokenEncrypted)
      )
    : eq(linkedAccounts.id, accountId);

  await db
    .update(linkedAccounts)
    .set({ status: "needs_relink", updatedAt: new Date() })
    .where(condition);
}

export async function getValidGitHubAccessToken(
  userId: string,
  opts?: {
    db?: ReturnType<typeof getDb>;
    fetchImpl?: typeof fetch;
    nowMs?: number;
    clientId?: string;
    clientSecret?: string;
  }
): Promise<string> {
  const db = opts?.db ?? getDb();
  const [account] = await db
    .select()
    .from(linkedAccounts)
    .where(
      and(
        eq(linkedAccounts.userId, userId),
        eq(linkedAccounts.provider, "github")
      )
    )
    .limit(1);

  if (!account || account.status === "disconnected") {
    throw new GitHubRelinkRequiredError(
      "Akun GitHub belum ditautkan. Silakan tautkan akun GitHub Anda."
    );
  }

  if (account.status === "needs_relink") {
    throw new GitHubRelinkRequiredError();
  }

  const nowMs = opts?.nowMs ?? Date.now();
  const isExpired =
    account.expiresAt !== null &&
    account.expiresAt.getTime() <= nowMs + REFRESH_BUFFER_MS;

  if (!isExpired && account.status === "connected") {
    return decryptToken(account.accessTokenEncrypted);
  }

  if (!account.refreshTokenEncrypted) {
    await markGitHubNeedsRelink(db, account.id, null);
    throw new GitHubRelinkRequiredError();
  }

  const { clientId, clientSecret } = resolveClientConfig({
    clientId: opts?.clientId,
    clientSecret: opts?.clientSecret,
    requireSecret: true,
  });

  const refreshToken = decryptToken(account.refreshTokenEncrypted);
  const fetchFn = opts?.fetchImpl ?? fetch;

  let response: Response;
  try {
    response = await fetchFn(GITHUB_TOKEN_ENDPOINT, {
      method: "POST",
      headers: {
        accept: "application/json",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        client_id: clientId,
        client_secret: clientSecret,
        grant_type: "refresh_token",
        refresh_token: refreshToken,
      }),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "kesalahan jaringan";
    throw new Error(
      redactSensitiveTokens(`Refresh token GitHub gagal sementara: ${msg}`)
    );
  }

  if (response.status >= 500) {
    throw new Error(
      `Refresh token GitHub gagal sementara: HTTP ${response.status}`
    );
  }

  const payload = (await response.json().catch(() => ({}))) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    error?: string;
    error_description?: string;
  };

  if (!response.ok || payload.error || !payload.access_token) {
    await markGitHubNeedsRelink(db, account.id, account.refreshTokenEncrypted);
    const detail =
      payload.error_description ?? payload.error ?? `HTTP ${response.status}`;
    throw new GitHubRelinkRequiredError(
      `Refresh token GitHub gagal (${detail}). Perlu taut ulang.`
    );
  }

  const nextExpiresAt =
    typeof payload.expires_in === "number" && payload.expires_in > 0
      ? new Date(nowMs + payload.expires_in * 1000)
      : null;
  const nextRefreshToken = payload.refresh_token ?? refreshToken;

  await db
    .update(linkedAccounts)
    .set({
      accessTokenEncrypted: encryptToken(payload.access_token),
      refreshTokenEncrypted: encryptToken(nextRefreshToken),
      expiresAt: nextExpiresAt,
      status: "connected",
      updatedAt: new Date(),
    })
    .where(eq(linkedAccounts.id, account.id));

  return payload.access_token;
}
