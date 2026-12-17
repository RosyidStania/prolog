import { and, eq, isNull } from "drizzle-orm";
import { getDb, linkedAccounts, type OAuthProvider } from "@/db";
import { decryptToken, encryptToken, redactSensitiveTokens } from "@/lib/crypto";

export const DEFAULT_REFRESH_BUFFER_MS = 60_000;

export class TokenNeedsRelinkError extends Error {
  readonly status = 401;
  readonly provider: OAuthProvider;

  constructor(provider: OAuthProvider, message?: string) {
    super(
      redactSensitiveTokens(
        message ??
          `Tautan ${provider} telah kedaluwarsa atau dicabut. Perlu taut ulang.`
      )
    );
    this.name = "TokenNeedsRelinkError";
    this.provider = provider;
  }
}

export class OAuthRefreshError extends Error {
  readonly statusCode?: number;
  readonly errorCode?: string;
  readonly permanent: boolean;

  constructor(
    message: string,
    opts?: { statusCode?: number; errorCode?: string; permanent?: boolean }
  ) {
    super(redactSensitiveTokens(message));
    this.name = "OAuthRefreshError";
    this.statusCode = opts?.statusCode;
    this.errorCode = opts?.errorCode;
    this.permanent = opts?.permanent ?? false;
  }
}

export interface RefreshTokenResult {
  accessToken: string;
  refreshToken?: string | null;
  expiresAt: Date | null;
}

export interface OAuthTokenExchangeResult {
  accessToken: string;
  refreshToken: string | null;
  expiresAt: Date | null;
  scopes: string[];
}

type DbInstance = ReturnType<typeof getDb>;

function sanitizeErrorMessage(err: unknown, rawRefreshToken?: string): string {
  const raw = err instanceof Error ? err.message : String(err);
  let redacted = redactSensitiveTokens(raw);
  if (rawRefreshToken && rawRefreshToken.length >= 8) {
    redacted = redacted.split(rawRefreshToken).join("[REDACTED_REFRESH_TOKEN]");
  }
  return redacted;
}

function isPermanentAuthFailure(err: unknown): boolean {
  if (err instanceof TokenNeedsRelinkError) return true;
  if (err instanceof OAuthRefreshError) return err.permanent;
  if (typeof err !== "object" || err === null) return false;

  const record = err as {
    status?: unknown;
    statusCode?: unknown;
    code?: unknown;
    errorCode?: unknown;
    permanent?: unknown;
    message?: unknown;
  };

  if (record.permanent === true) return true;
  if (record.permanent === false) return false;

  const status =
    typeof record.statusCode === "number"
      ? record.statusCode
      : typeof record.status === "number"
        ? record.status
        : undefined;
  const code =
    typeof record.errorCode === "string"
      ? record.errorCode
      : typeof record.code === "string"
        ? record.code
        : undefined;

  if (
    code === "temporarily_unavailable" ||
    code === "invalid_client" ||
    code === "server_error" ||
    code === "rate_limit_exceeded"
  ) {
    return false;
  }

  if (
    status === 408 ||
    status === 429 ||
    (status !== undefined && status >= 500)
  ) {
    return false;
  }

  if (
    code === "invalid_grant" ||
    code === "bad_refresh_token" ||
    code === "unauthorized_client"
  ) {
    return true;
  }

  if (status === 401) {
    return true;
  }

  const msg = typeof record.message === "string" ? record.message : "";
  if (/\b(invalid_grant|bad_refresh_token)\b/i.test(msg)) {
    return true;
  }
  if (
    /\b401\b/.test(msg) &&
    !/\b(invalid_client|temporarily_unavailable)\b/i.test(msg)
  ) {
    return true;
  }

  return false;
}

function isConfigError(err: unknown): boolean {
  return (
    err instanceof Error &&
    err.name.endsWith("OAuthConfigError") &&
    (err as { status?: unknown }).status === 503
  );
}

/**
 * Resolves a valid plaintext access token for `linkedAccountId`, serializing concurrent
 * refreshes with a PostgreSQL `FOR UPDATE` row lock inside `db.transaction` so single-use
 * rotating refresh tokens are never invalidated by parallel workers.
 */
export async function getValidAccessToken(opts: {
  linkedAccountId: string;
  userId: string;
  provider: OAuthProvider;
  db?: DbInstance;
  nowMs?: number;
  refreshBufferMs?: number;
  refreshFn?: (refreshToken: string) => Promise<RefreshTokenResult>;
}): Promise<string> {
  const db = opts.db ?? getDb();
  const nowMs = opts.nowMs ?? Date.now();
  const bufferMs = opts.refreshBufferMs ?? DEFAULT_REFRESH_BUFFER_MS;

  const accountWhere = and(
    eq(linkedAccounts.id, opts.linkedAccountId),
    eq(linkedAccounts.userId, opts.userId),
    eq(linkedAccounts.provider, opts.provider)
  );

  const isExpiredOrMissing = (row: {
    accessToken: string;
    expiresAt: Date | null;
  }) =>
    !row.accessToken ||
    (row.expiresAt !== null && row.expiresAt.getTime() <= nowMs + bufferMs);

  const [initial] = await db
    .select()
    .from(linkedAccounts)
    .where(accountWhere)
    .limit(1);

  if (!initial || initial.status === "disconnected") {
    throw new TokenNeedsRelinkError(
      opts.provider,
      `Akun ${opts.provider} belum ditautkan. Silakan tautkan akun Anda.`
    );
  }

  if (initial.status === "needs_relink") {
    throw new TokenNeedsRelinkError(opts.provider);
  }

  if (!isExpiredOrMissing(initial)) {
    return decryptToken(initial.accessToken);
  }

  // Commit `needs_relink` inside `tx` via return value instead of throwing inside `tx`
  // (throwing inside Drizzle's `db.transaction` would roll back the status update).
  type TxOutcome =
    | { kind: "ok"; accessToken: string }
    | { kind: "relink"; message?: string };

  const outcome: TxOutcome = await db.transaction(async (tx) => {
    const [locked] = await tx
      .select()
      .from(linkedAccounts)
      .where(accountWhere)
      .limit(1)
      .for("update");

    if (!locked || locked.status === "disconnected") {
      return {
        kind: "relink",
        message: `Akun ${opts.provider} belum ditautkan. Silakan tautkan akun Anda.`,
      };
    }

    if (locked.status === "needs_relink") {
      return { kind: "relink" };
    }

    const rotatedByPeer =
      Boolean(locked.accessToken) &&
      locked.accessToken !== initial.accessToken &&
      (locked.expiresAt === null || locked.expiresAt.getTime() > nowMs);

    if (!isExpiredOrMissing(locked) || rotatedByPeer) {
      return { kind: "ok", accessToken: decryptToken(locked.accessToken) };
    }

    if (!locked.refreshToken) {
      await tx
        .update(linkedAccounts)
        .set({ status: "needs_relink", updatedAt: new Date() })
        .where(and(accountWhere, isNull(linkedAccounts.refreshToken)));
      return { kind: "relink" };
    }

    if (!opts.refreshFn) {
      throw new Error(
        `Refresh token handler tidak tersedia untuk ${opts.provider}.`
      );
    }

    const currentRefreshToken = decryptToken(locked.refreshToken);

    let refreshed: RefreshTokenResult;
    try {
      refreshed = await opts.refreshFn(currentRefreshToken);
    } catch (err) {
      if (isConfigError(err)) {
        throw err;
      }

      const safeMessage = sanitizeErrorMessage(err, currentRefreshToken);
      if (isPermanentAuthFailure(err)) {
        await tx
          .update(linkedAccounts)
          .set({ status: "needs_relink", updatedAt: new Date() })
          .where(
            and(
              accountWhere,
              eq(linkedAccounts.refreshToken, locked.refreshToken)
            )
          );
        return { kind: "relink", message: safeMessage };
      }

      throw new Error(safeMessage);
    }

    const nextAccessEncrypted = encryptToken(refreshed.accessToken);
    const nextRefreshEncrypted = refreshed.refreshToken
      ? encryptToken(refreshed.refreshToken)
      : locked.refreshToken;

    await tx
      .update(linkedAccounts)
      .set({
        accessToken: nextAccessEncrypted,
        refreshToken: nextRefreshEncrypted,
        expiresAt: refreshed.expiresAt ?? null,
        status: "connected",
        updatedAt: new Date(),
      })
      .where(accountWhere);

    return { kind: "ok", accessToken: refreshed.accessToken };
  });

  if (outcome.kind === "relink") {
    throw new TokenNeedsRelinkError(opts.provider, outcome.message);
  }

  return outcome.accessToken;
}

/**
 * Shared client ID / secret / redirect URI resolution helper for v2 OAuth providers.
 */
export function resolveOAuthClientConfig<TError extends Error>(opts: {
  clientId?: string;
  clientSecret?: string;
  redirectUri?: string;
  requireSecret?: boolean;
  envClientIdKey: string;
  envClientSecretKey: string;
  envRedirectUriKey: string;
  defaultCallbackPath: string;
  createConfigError: (message: string) => TError;
}): { clientId: string; clientSecret: string; redirectUri: string } {
  const clientId = (
    opts.clientId ??
    process.env[opts.envClientIdKey] ??
    ""
  ).trim();
  const clientSecret = (
    opts.clientSecret ??
    process.env[opts.envClientSecretKey] ??
    ""
  ).trim();
  const appUrl =
    process.env.NEXT_PUBLIC_APP_URL?.trim() || "http://localhost:3000";
  const defaultRedirect = new URL(opts.defaultCallbackPath, appUrl).toString();
  const redirectUri =
    opts.redirectUri?.trim() ||
    process.env[opts.envRedirectUriKey]?.trim() ||
    defaultRedirect;

  if (!clientId) {
    throw opts.createConfigError(
      `${opts.envClientIdKey} belum dikonfigurasi.`
    );
  }
  if (opts.requireSecret && !clientSecret) {
    throw opts.createConfigError(
      `${opts.envClientSecretKey} belum dikonfigurasi.`
    );
  }

  return { clientId, clientSecret, redirectUri };
}

export async function safeFetchJson(opts: {
  fetchImpl?: typeof fetch;
  url: string;
  init?: RequestInit;
  errorPrefix: string;
  wrapNetworkError?: (message: string) => Error;
}): Promise<{ response: Response; payload: unknown }> {
  const fetchFn = opts.fetchImpl ?? fetch;
  let response: Response;
  try {
    response = await fetchFn(opts.url, opts.init);
  } catch (err) {
    const raw = err instanceof Error ? err.message : "kesalahan jaringan";
    const msg = redactSensitiveTokens(`${opts.errorPrefix}: ${raw}`);
    throw opts.wrapNetworkError ? opts.wrapNetworkError(msg) : new Error(msg);
  }
  const payload = await response.json().catch(() => null);
  return { response, payload };
}

export type TokenEndpointBodyFormat = "form" | "json" | "basic_form";

function buildTokenEndpointRequestInit(
  bodyFormat: TokenEndpointBodyFormat,
  params: Record<string, string>,
  basicCredentials?: { clientId: string; clientSecret: string }
): RequestInit {
  const isJson = bodyFormat === "json";
  const headers: Record<string, string> = {
    accept: "application/json",
    "content-type": isJson
      ? "application/json"
      : "application/x-www-form-urlencoded",
  };

  if (bodyFormat === "basic_form" && basicCredentials) {
    const encoded = Buffer.from(
      `${basicCredentials.clientId}:${basicCredentials.clientSecret}`
    ).toString("base64");
    headers.authorization = `Basic ${encoded}`;
  }

  return {
    method: "POST",
    headers,
    body: isJson
      ? JSON.stringify(params)
      : new URLSearchParams(params).toString(),
  };
}

function asTokenPayloadObject(raw: unknown) {
  return (
    raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {}
  ) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    scope?: string;
    error?: string;
    error_description?: string;
    message?: string;
  };
}

/**
 * Shared OAuth authorization code exchange helper supporting form-urlencoded, HTTP Basic form-urlencoded, and JSON token endpoints.
 */
export async function exchangeOAuthAuthorizationCode(opts: {
  providerLabel: string;
  tokenEndpoint: string;
  bodyFormat: TokenEndpointBodyFormat;
  clientId: string;
  clientSecret: string;
  code: string;
  redirectUri: string;
  defaultScopes: readonly string[];
  extraParams?: Record<string, string>;
  fetchImpl?: typeof fetch;
  nowMs?: number;
}): Promise<OAuthTokenExchangeResult> {
  const useBasicHeader = opts.bodyFormat === "basic_form";
  const payloadParams: Record<string, string> = {
    grant_type: "authorization_code",
    ...(useBasicHeader
      ? {}
      : { client_id: opts.clientId, client_secret: opts.clientSecret }),
    code: opts.code,
    redirect_uri: opts.redirectUri,
    ...opts.extraParams,
  };

  const { response, payload: rawPayload } = await safeFetchJson({
    fetchImpl: opts.fetchImpl,
    url: opts.tokenEndpoint,
    init: buildTokenEndpointRequestInit(opts.bodyFormat, payloadParams, {
      clientId: opts.clientId,
      clientSecret: opts.clientSecret,
    }),
    errorPrefix: `${opts.providerLabel} token exchange gagal`,
  });

  const payload = asTokenPayloadObject(rawPayload);

  if (!response.ok || payload.error || !payload.access_token) {
    const detail =
      payload.error_description ??
      payload.error ??
      payload.message ??
      `HTTP ${response.status}`;
    throw new Error(
      redactSensitiveTokens(
        `${opts.providerLabel} token exchange gagal: ${detail}`
      )
    );
  }

  const nowMs = opts.nowMs ?? Date.now();
  const expiresAt =
    typeof payload.expires_in === "number" && payload.expires_in > 0
      ? new Date(nowMs + payload.expires_in * 1000)
      : null;

  const scopes = payload.scope
    ? payload.scope
        .split(/[,\s]+/)
        .map((s) => s.trim())
        .filter(Boolean)
    : [...opts.defaultScopes];

  return {
    accessToken: payload.access_token,
    refreshToken: payload.refresh_token ?? null,
    expiresAt,
    scopes,
  };
}

/**
 * Shared OAuth refresh_token HTTP request helper classifying transient vs permanent errors.
 */
export async function refreshOAuthTokenWithEndpoint(opts: {
  provider: OAuthProvider;
  providerLabel: string;
  tokenEndpoint: string;
  bodyFormat: TokenEndpointBodyFormat;
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  fetchImpl?: typeof fetch;
  nowMs?: number;
}): Promise<RefreshTokenResult> {
  const useBasicHeader = opts.bodyFormat === "basic_form";
  const payloadParams: Record<string, string> = {
    grant_type: "refresh_token",
    ...(useBasicHeader
      ? {}
      : { client_id: opts.clientId, client_secret: opts.clientSecret }),
    refresh_token: opts.refreshToken,
  };

  const { response, payload: rawPayload } = await safeFetchJson({
    fetchImpl: opts.fetchImpl,
    url: opts.tokenEndpoint,
    init: buildTokenEndpointRequestInit(opts.bodyFormat, payloadParams, {
      clientId: opts.clientId,
      clientSecret: opts.clientSecret,
    }),
    errorPrefix: `Refresh token ${opts.providerLabel} gagal sementara`,
    wrapNetworkError: (msg) =>
      new OAuthRefreshError(msg, { permanent: false }),
  });

  if (
    response.status === 408 ||
    response.status === 429 ||
    response.status >= 500
  ) {
    throw new OAuthRefreshError(
      `Refresh token ${opts.providerLabel} gagal sementara: HTTP ${response.status}`,
      { statusCode: response.status, permanent: false }
    );
  }

  const payload = asTokenPayloadObject(rawPayload);

  if (
    payload.error === "temporarily_unavailable" ||
    payload.error === "invalid_client"
  ) {
    const detail = payload.error_description ?? payload.error;
    throw new OAuthRefreshError(
      `Refresh token ${opts.providerLabel} gagal sementara: ${detail}`,
      {
        statusCode: response.status,
        errorCode: payload.error,
        permanent: false,
      }
    );
  }

  if (!response.ok || payload.error || !payload.access_token) {
    const detail =
      payload.error_description ??
      payload.error ??
      payload.message ??
      `HTTP ${response.status}`;
    throw new OAuthRefreshError(
      `Refresh token ${opts.providerLabel} gagal (${detail}). Perlu taut ulang.`,
      {
        statusCode: response.status,
        errorCode: payload.error,
        permanent: true,
      }
    );
  }

  const nowMs = opts.nowMs ?? Date.now();
  const expiresAt =
    typeof payload.expires_in === "number" && payload.expires_in > 0
      ? new Date(nowMs + payload.expires_in * 1000)
      : null;

  return {
    accessToken: payload.access_token,
    refreshToken: payload.refresh_token ?? null,
    expiresAt,
  };
}

/**
 * Resolves the target `linked_accounts` row for `(userId, provider, linkedAccountId?)`
 * and delegates token retrieval/refresh to `getValidAccessToken`.
 */
export async function getValidProviderAccessToken(opts: {
  userId: string;
  provider: OAuthProvider;
  providerLabel: string;
  db?: DbInstance;
  linkedAccountId?: string;
  nowMs?: number;
  refreshBufferMs?: number;
  refreshFn: (refreshToken: string) => Promise<RefreshTokenResult>;
}): Promise<string> {
  const db = opts.db ?? getDb();
  let linkedAccountId = opts.linkedAccountId;

  if (!linkedAccountId) {
    const [account] = await db
      .select({ id: linkedAccounts.id })
      .from(linkedAccounts)
      .where(
        and(
          eq(linkedAccounts.userId, opts.userId),
          eq(linkedAccounts.provider, opts.provider)
        )
      )
      .limit(1);

    if (!account) {
      throw new TokenNeedsRelinkError(
        opts.provider,
        `Akun ${opts.providerLabel} belum ditautkan. Silakan tautkan akun Anda.`
      );
    }
    linkedAccountId = account.id;
  }

  return getValidAccessToken({
    linkedAccountId,
    userId: opts.userId,
    provider: opts.provider,
    db,
    nowMs: opts.nowMs,
    refreshBufferMs: opts.refreshBufferMs,
    refreshFn: opts.refreshFn,
  });
}
