import { sql } from "drizzle-orm";
import {
  getDb,
  linkedAccounts,
  type SupabaseSourceConfig,
  syncStates,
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

export const SUPABASE_STATE_COOKIE_NAME = "prolog_oauth_supabase_state";

const SUPABASE_AUTHORIZE_ENDPOINT =
  "https://api.supabase.com/v1/oauth/authorize";
const SUPABASE_TOKEN_ENDPOINT = "https://api.supabase.com/v1/oauth/token";
const SUPABASE_ORGANIZATIONS_ENDPOINT =
  "https://api.supabase.com/v1/organizations";

const DEFAULT_SUPABASE_SOURCE_CONFIG: SupabaseSourceConfig = {
  selected_supabase_project_refs: [],
  include_ddl_logs: true,
};

export class SupabaseOAuthConfigError extends Error {
  readonly status = 503;

  constructor(message = "Konfigurasi Supabase OAuth belum lengkap di server.") {
    super(message);
    this.name = "SupabaseOAuthConfigError";
  }
}

export type SupabaseTokenResponse = OAuthTokenExchangeResult;

export type SupabaseOrganization = {
  id: string;
  name: string;
  slug: string | null;
};

function resolveClientConfig(opts?: {
  clientId?: string;
  clientSecret?: string;
  redirectUri?: string;
  requireSecret?: boolean;
}) {
  return resolveOAuthClientConfig({
    ...opts,
    envClientIdKey: "SUPABASE_OAUTH_CLIENT_ID",
    envClientSecretKey: "SUPABASE_OAUTH_CLIENT_SECRET",
    envRedirectUriKey: "SUPABASE_OAUTH_REDIRECT_URI",
    defaultCallbackPath: "/api/oauth/supabase/callback",
    createConfigError: (msg) => new SupabaseOAuthConfigError(msg),
  });
}

export function assertSupabaseOAuthConfigured(opts?: {
  clientId?: string;
  clientSecret?: string;
}): void {
  resolveClientConfig({
    clientId: opts?.clientId,
    clientSecret: opts?.clientSecret,
    requireSecret: true,
  });
}

export function buildSupabaseAuthorizeUrl(params: {
  state: string;
  scopes?: readonly string[];
  clientId?: string;
  redirectUri?: string;
  codeChallenge?: string;
  codeChallengeMethod?: "S256";
}): string {
  const { clientId, redirectUri } = resolveClientConfig({
    clientId: params.clientId,
    redirectUri: params.redirectUri,
  });

  const url = new URL(SUPABASE_AUTHORIZE_ENDPOINT);
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("state", params.state);
  if (params.scopes && params.scopes.length > 0) {
    url.searchParams.set("scope", params.scopes.join(" "));
  }
  if (params.codeChallenge) {
    url.searchParams.set("code_challenge", params.codeChallenge);
    url.searchParams.set(
      "code_challenge_method",
      params.codeChallengeMethod ?? "S256"
    );
  }
  return url.toString();
}

export async function exchangeSupabaseCode(
  code: string,
  opts?: {
    fetchImpl?: typeof fetch;
    clientId?: string;
    clientSecret?: string;
    redirectUri?: string;
    codeVerifier?: string;
    nowMs?: number;
  }
): Promise<SupabaseTokenResponse> {
  const { clientId, clientSecret, redirectUri } = resolveClientConfig({
    clientId: opts?.clientId,
    clientSecret: opts?.clientSecret,
    redirectUri: opts?.redirectUri,
    requireSecret: true,
  });

  return exchangeOAuthAuthorizationCode({
    providerLabel: "Supabase",
    tokenEndpoint: SUPABASE_TOKEN_ENDPOINT,
    bodyFormat: "basic_form",
    clientId,
    clientSecret,
    code,
    redirectUri,
    defaultScopes: [],
    extraParams: opts?.codeVerifier
      ? { code_verifier: opts.codeVerifier }
      : undefined,
    fetchImpl: opts?.fetchImpl,
    nowMs: opts?.nowMs,
  });
}

export async function fetchSupabaseOrganizations(
  accessToken: string,
  opts?: { fetchImpl?: typeof fetch }
): Promise<SupabaseOrganization[]> {
  const { response, payload: rawPayload } = await safeFetchJson({
    fetchImpl: opts?.fetchImpl,
    url: SUPABASE_ORGANIZATIONS_ENDPOINT,
    init: {
      headers: {
        authorization: `Bearer ${accessToken}`,
        accept: "application/json",
      },
    },
    errorPrefix: "Gagal membaca organisasi Supabase",
  });

  const payload = rawPayload as
    | Array<{ id?: string; name?: string; slug?: string }>
    | { message?: string; error?: string; error_description?: string }
    | null;

  if (!response.ok || !Array.isArray(payload)) {
    const errObj =
      payload && !Array.isArray(payload) ? payload : undefined;
    const detail =
      errObj?.error_description ??
      errObj?.message ??
      errObj?.error ??
      `HTTP ${response.status}`;
    throw new Error(
      redactSensitiveTokens(`Gagal membaca organisasi Supabase: ${detail}`)
    );
  }

  return payload
    .filter((org) => typeof org.id === "string" && org.id.length > 0)
    .map((org) => ({
      id: String(org.id),
      name: org.name?.trim() || String(org.id),
      slug: typeof org.slug === "string" ? org.slug : null,
    }));
}

export async function upsertSupabaseLinkedAccount(
  params: {
    userId: string;
    providerUserId: string;
    accountLabel: string;
    accessToken: string;
    refreshToken?: string | null;
    expiresAt?: Date | null;
    scopes?: string[];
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

  const refreshTokenOnConflict = refreshTokenEncrypted
    ? refreshTokenEncrypted
    : params.refreshToken === null && params.expiresAt == null
      ? null
      : sql`COALESCE(${linkedAccounts.refreshToken}, NULL)`;

  const [saved] = await db
    .insert(linkedAccounts)
    .values({
      userId: params.userId,
      provider: "supabase",
      providerUserId: params.providerUserId,
      accountLabel: params.accountLabel,
      scopes,
      sourceConfig: DEFAULT_SUPABASE_SOURCE_CONFIG,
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
        sourceConfig: sql`COALESCE(${linkedAccounts.sourceConfig}, ${JSON.stringify(DEFAULT_SUPABASE_SOURCE_CONFIG)}::jsonb)`,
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
      source: "supabase",
      status: "idle",
      updatedAt: now,
    })
    .onConflictDoNothing({
      target: [syncStates.linkedAccountId, syncStates.source],
    });

  return saved;
}

export async function getValidSupabaseAccessToken(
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
    provider: "supabase",
    providerLabel: "Supabase",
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
        provider: "supabase",
        providerLabel: "Supabase",
        tokenEndpoint: SUPABASE_TOKEN_ENDPOINT,
        bodyFormat: "basic_form",
        clientId,
        clientSecret,
        refreshToken,
        fetchImpl: opts?.fetchImpl,
        nowMs: opts?.nowMs,
      });
    },
  });
}
