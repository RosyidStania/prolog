import { sql } from "drizzle-orm";
import {
  getDb,
  linkedAccounts,
  syncStates,
  type VercelSourceConfig,
} from "@/db";
import { encryptToken, redactSensitiveTokens } from "@/lib/crypto";
import {
  exchangeOAuthAuthorizationCode,
  getValidProviderAccessToken,
  type OAuthTokenExchangeResult,
  refreshOAuthTokenWithEndpoint,
  resolveOAuthClientConfig,
  safeFetchJson,
} from "@/lib/oauth/token-manager";

export const VERCEL_DEFAULT_SCOPES = [
  "openid",
  "email",
  "profile",
  "offline_access",
] as const;

export const VERCEL_STATE_COOKIE_NAME = "prolog_oauth_vercel_state";

const VERCEL_AUTHORIZE_ENDPOINT = "https://vercel.com/oauth/authorize";
const VERCEL_TOKEN_ENDPOINT = "https://api.vercel.com/login/oauth/token";
const VERCEL_USER_ENDPOINT = "https://api.vercel.com/v2/user";

export class VercelOAuthConfigError extends Error {
  readonly status = 503;

  constructor(message = "Konfigurasi Vercel OAuth belum lengkap di server.") {
    super(message);
    this.name = "VercelOAuthConfigError";
  }
}

export type VercelTokenResponse = OAuthTokenExchangeResult;

export type VercelUserProfile = {
  id: string;
  username: string;
  email: string | null;
  name: string | null;
  defaultTeamId: string | null;
};

function resolveClientConfig(opts?: {
  clientId?: string;
  clientSecret?: string;
  redirectUri?: string;
  requireSecret?: boolean;
}) {
  return resolveOAuthClientConfig({
    ...opts,
    envClientIdKey: "VERCEL_CLIENT_ID",
    envClientSecretKey: "VERCEL_CLIENT_SECRET",
    envRedirectUriKey: "VERCEL_REDIRECT_URI",
    defaultCallbackPath: "/api/oauth/vercel/callback",
    createConfigError: (msg) => new VercelOAuthConfigError(msg),
  });
}

export function assertVercelOAuthConfigured(opts?: {
  clientId?: string;
  clientSecret?: string;
}): void {
  resolveClientConfig({
    clientId: opts?.clientId,
    clientSecret: opts?.clientSecret,
    requireSecret: true,
  });
}

export function buildVercelAuthorizeUrl(params: {
  state: string;
  scopes?: readonly string[];
  clientId?: string;
  redirectUri?: string;
}): string {
  const { clientId, redirectUri } = resolveClientConfig({
    clientId: params.clientId,
    redirectUri: params.redirectUri,
  });

  const scopes = params.scopes ?? VERCEL_DEFAULT_SCOPES;
  const url = new URL(VERCEL_AUTHORIZE_ENDPOINT);
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", scopes.join(" "));
  url.searchParams.set("state", params.state);
  return url.toString();
}

export async function exchangeVercelCode(
  code: string,
  opts?: {
    fetchImpl?: typeof fetch;
    clientId?: string;
    clientSecret?: string;
    redirectUri?: string;
    nowMs?: number;
  }
): Promise<VercelTokenResponse> {
  const { clientId, clientSecret, redirectUri } = resolveClientConfig({
    clientId: opts?.clientId,
    clientSecret: opts?.clientSecret,
    redirectUri: opts?.redirectUri,
    requireSecret: true,
  });

  return exchangeOAuthAuthorizationCode({
    providerLabel: "Vercel",
    tokenEndpoint: VERCEL_TOKEN_ENDPOINT,
    bodyFormat: "form",
    clientId,
    clientSecret,
    code,
    redirectUri,
    defaultScopes: VERCEL_DEFAULT_SCOPES,
    fetchImpl: opts?.fetchImpl,
    nowMs: opts?.nowMs,
  });
}

export async function fetchVercelUser(
  accessToken: string,
  opts?: { fetchImpl?: typeof fetch }
): Promise<VercelUserProfile> {
  const { response, payload: rawPayload } = await safeFetchJson({
    fetchImpl: opts?.fetchImpl,
    url: VERCEL_USER_ENDPOINT,
    init: {
      headers: {
        authorization: `Bearer ${accessToken}`,
        accept: "application/json",
      },
    },
    errorPrefix: "Gagal membaca profil Vercel",
  });

  const payload = (
    rawPayload && typeof rawPayload === "object" && !Array.isArray(rawPayload)
      ? rawPayload
      : {}
  ) as {
    user?: {
      id?: string;
      uid?: string;
      username?: string;
      email?: string;
      name?: string;
      defaultTeamId?: string | null;
    };
    id?: string;
    uid?: string;
    username?: string;
    email?: string;
    name?: string;
    defaultTeamId?: string | null;
    error?: { message?: string } | string;
    message?: string;
  };

  const rawUser = payload.user ?? payload;
  const userId = rawUser.id ?? rawUser.uid;

  if (!response.ok || !userId) {
    const errorObj =
      typeof payload.error === "object" && payload.error !== null
        ? payload.error.message
        : typeof payload.error === "string"
          ? payload.error
          : undefined;
    const detail = errorObj ?? payload.message ?? `HTTP ${response.status}`;
    throw new Error(
      redactSensitiveTokens(`Gagal membaca profil Vercel: ${detail}`)
    );
  }

  return {
    id: String(userId),
    username:
      rawUser.username?.trim() ||
      rawUser.name?.trim() ||
      rawUser.email?.trim() ||
      String(userId),
    email: rawUser.email ?? null,
    name: rawUser.name ?? null,
    defaultTeamId: rawUser.defaultTeamId ?? null,
  };
}

export async function upsertVercelLinkedAccount(
  params: {
    userId: string;
    providerUserId: string;
    accountLabel: string;
    accessToken: string;
    refreshToken?: string | null;
    expiresAt?: Date | null;
    scopes?: string[];
    teamId?: string | null;
  },
  dbOverride?: ReturnType<typeof getDb>
) {
  const db = dbOverride ?? getDb();
  const accessTokenEncrypted = encryptToken(params.accessToken);
  const refreshTokenEncrypted = params.refreshToken
    ? encryptToken(params.refreshToken)
    : null;
  const now = new Date();
  const scopes = params.scopes ?? [];
  const defaultSourceConfig: VercelSourceConfig = {
    selected_vercel_project_ids: [],
    team_id: params.teamId ?? null,
    include_setup_events: true,
  };

  // Explicit PAT mode (`refreshToken === null && expiresAt === null`) clears stale OAuth refresh tokens.
  const refreshTokenOnConflict = refreshTokenEncrypted
    ? refreshTokenEncrypted
    : params.refreshToken === null && params.expiresAt == null
      ? null
      : sql`COALESCE(${linkedAccounts.refreshToken}, NULL)`;

  const sourceConfigOnConflict =
    params.teamId !== undefined
      ? sql`jsonb_set(COALESCE(${linkedAccounts.sourceConfig}, ${JSON.stringify(defaultSourceConfig)}::jsonb), '{team_id}', ${JSON.stringify(params.teamId)}::jsonb, true)`
      : sql`COALESCE(${linkedAccounts.sourceConfig}, ${JSON.stringify(defaultSourceConfig)}::jsonb)`;

  const [saved] = await db
    .insert(linkedAccounts)
    .values({
      userId: params.userId,
      provider: "vercel",
      providerUserId: params.providerUserId,
      accountLabel: params.accountLabel,
      scopes,
      sourceConfig: defaultSourceConfig,
      accessToken: accessTokenEncrypted,
      refreshToken: refreshTokenEncrypted,
      expiresAt: params.expiresAt ?? null,
      status: "connected",
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: [
        linkedAccounts.userId,
        linkedAccounts.provider,
        linkedAccounts.providerUserId,
      ],
      set: {
        accountLabel: params.accountLabel,
        scopes,
        accessToken: accessTokenEncrypted,
        refreshToken: refreshTokenOnConflict,
        sourceConfig: sourceConfigOnConflict,
        expiresAt: params.expiresAt ?? null,
        status: "connected",
        updatedAt: now,
      },
    })
    .returning({
      id: linkedAccounts.id,
      userId: linkedAccounts.userId,
      provider: linkedAccounts.provider,
      providerUserId: linkedAccounts.providerUserId,
      accountLabel: linkedAccounts.accountLabel,
      status: linkedAccounts.status,
      scopes: linkedAccounts.scopes,
      sourceConfig: linkedAccounts.sourceConfig,
    });

  await db
    .insert(syncStates)
    .values({
      userId: params.userId,
      linkedAccountId: saved.id,
      source: "vercel",
      status: "idle",
      updatedAt: now,
    })
    .onConflictDoNothing({
      target: [syncStates.linkedAccountId, syncStates.source],
    });

  return saved;
}

export async function getValidVercelAccessToken(
  userId: string,
  opts?: {
    db?: ReturnType<typeof getDb>;
    fetchImpl?: typeof fetch;
    nowMs?: number;
    clientId?: string;
    clientSecret?: string;
    linkedAccountId?: string;
    refreshBufferMs?: number;
  }
): Promise<string> {
  return getValidProviderAccessToken({
    userId,
    provider: "vercel",
    providerLabel: "Vercel",
    db: opts?.db,
    linkedAccountId: opts?.linkedAccountId,
    nowMs: opts?.nowMs,
    refreshBufferMs: opts?.refreshBufferMs,
    refreshFn: async (refreshToken) => {
      const { clientId, clientSecret } = resolveClientConfig({
        clientId: opts?.clientId,
        clientSecret: opts?.clientSecret,
        requireSecret: true,
      });
      return refreshOAuthTokenWithEndpoint({
        provider: "vercel",
        providerLabel: "Vercel",
        tokenEndpoint: VERCEL_TOKEN_ENDPOINT,
        bodyFormat: "form",
        clientId,
        clientSecret,
        refreshToken,
        fetchImpl: opts?.fetchImpl,
        nowMs: opts?.nowMs,
      });
    },
  });
}
