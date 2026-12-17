import { and, eq, isNull, sql } from "drizzle-orm";
import {
  getDb,
  type GoogleSourceConfig,
  linkedAccounts,
  syncStates,
} from "@/db";
import { decryptToken, encryptToken, redactSensitiveTokens } from "@/lib/crypto";

export const DRIVE_METADATA_SCOPE = "https://www.googleapis.com/auth/drive.metadata.readonly";

export const GOOGLE_INITIAL_SCOPES = [
  "openid",
  "email",
  "profile",
  "https://www.googleapis.com/auth/calendar.readonly",
  "https://www.googleapis.com/auth/drive.file",
] as const;

export const GOOGLE_EXPORT_SCOPES = [...GOOGLE_INITIAL_SCOPES] as const;

/**
 * Extracts the numeric Google Cloud project number used as `appId` by Google Picker
 * from `NEXT_PUBLIC_GOOGLE_CLIENT_ID` or `GOOGLE_CLIENT_ID`.
 */
export function getGooglePickerAppId(clientId?: string): string | null {
  const raw = (
    clientId ??
    process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ??
    process.env.GOOGLE_CLIENT_ID ??
    ""
  ).trim();
  const match = raw.match(/^(\d+)-/);
  return match ? match[1] : null;
}

export const GOOGLE_STATE_COOKIE_NAME = "prolog_oauth_google_state";

const DEFAULT_GOOGLE_SOURCE_CONFIG: GoogleSourceConfig = {
  calendar_enabled: true,
  selected_calendar_ids: ["primary"],
  drive_enabled: false,
  selected_drive_folder_ids: [],
};

const GOOGLE_AUTHORIZE_ENDPOINT = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";
const GOOGLE_USERINFO_ENDPOINT =
  "https://openidconnect.googleapis.com/v1/userinfo";
const REFRESH_BUFFER_MS = 60_000;

export class GoogleOAuthConfigError extends Error {
  readonly status = 503;

  constructor(message = "Konfigurasi Google OAuth belum lengkap di server.") {
    super(message);
    this.name = "GoogleOAuthConfigError";
  }
}

export class GoogleRelinkRequiredError extends Error {
  readonly status = 401;

  constructor(
    message = "Tautan Google telah kedaluwarsa atau dicabut. Perlu taut ulang."
  ) {
    super(redactSensitiveTokens(message));
    this.name = "GoogleRelinkRequiredError";
  }
}

export type GoogleTokenResponse = {
  accessToken: string;
  refreshToken: string | null;
  expiresAt: Date | null;
  scopes: string[];
};

function resolveClientConfig(opts?: {
  clientId?: string;
  clientSecret?: string;
  redirectUri?: string;
  requireSecret?: boolean;
}) {
  const clientId = (opts?.clientId ?? process.env.GOOGLE_CLIENT_ID ?? "").trim();
  const clientSecret = (
    opts?.clientSecret ??
    process.env.GOOGLE_CLIENT_SECRET ??
    ""
  ).trim();
  const appUrl =
    process.env.NEXT_PUBLIC_APP_URL?.trim() || "http://localhost:3000";
  const defaultRedirect = new URL(
    "/api/oauth/google/callback",
    appUrl
  ).toString();
  const redirectUri =
    opts?.redirectUri?.trim() ||
    process.env.GOOGLE_REDIRECT_URI?.trim() ||
    defaultRedirect;

  if (!clientId) {
    throw new GoogleOAuthConfigError("GOOGLE_CLIENT_ID belum dikonfigurasi.");
  }
  if (opts?.requireSecret && !clientSecret) {
    throw new GoogleOAuthConfigError(
      "GOOGLE_CLIENT_SECRET belum dikonfigurasi."
    );
  }

  return { clientId, clientSecret, redirectUri };
}

export function assertGoogleOAuthConfigured(opts?: {
  clientId?: string;
  clientSecret?: string;
}): void {
  resolveClientConfig({
    clientId: opts?.clientId,
    clientSecret: opts?.clientSecret,
    requireSecret: true,
  });
}

export function buildGoogleAuthorizeUrl(params: {
  state: string;
  includeExportScopes?: boolean;
  requestDriveMetadata?: boolean;
  clientId?: string;
  redirectUri?: string;
}): string {
  const { clientId, redirectUri } = resolveClientConfig({
    clientId: params.clientId,
    redirectUri: params.redirectUri,
  });

  const scopes = params.includeExportScopes
    ? GOOGLE_EXPORT_SCOPES
    : GOOGLE_INITIAL_SCOPES;

  const url = new URL(GOOGLE_AUTHORIZE_ENDPOINT);
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("access_type", "offline");
  url.searchParams.set("prompt", "consent");
  url.searchParams.set("include_granted_scopes", "true");
  const requestedScopes = params.requestDriveMetadata
    ? [...scopes.filter((scope) => !scope.endsWith("/drive.file")), DRIVE_METADATA_SCOPE]
    : scopes;
  url.searchParams.set("scope", requestedScopes.join(" "));
  url.searchParams.set("state", params.state);
  return url.toString();
}

export async function exchangeGoogleCode(
  code: string,
  opts?: {
    fetchImpl?: typeof fetch;
    clientId?: string;
    clientSecret?: string;
    redirectUri?: string;
    nowMs?: number;
  }
): Promise<GoogleTokenResponse> {
  const { clientId, clientSecret, redirectUri } = resolveClientConfig({
    clientId: opts?.clientId,
    clientSecret: opts?.clientSecret,
    redirectUri: opts?.redirectUri,
    requireSecret: true,
  });

  const fetchFn = opts?.fetchImpl ?? fetch;
  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    code,
    redirect_uri: redirectUri,
    grant_type: "authorization_code",
  });

  const response = await fetchFn(GOOGLE_TOKEN_ENDPOINT, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: body.toString(),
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
    const detail =
      payload.error_description ?? payload.error ?? `HTTP ${response.status}`;
    throw new Error(
      redactSensitiveTokens(`Google token exchange gagal: ${detail}`)
    );
  }

  const nowMs = opts?.nowMs ?? Date.now();
  const expiresAt =
    typeof payload.expires_in === "number" && payload.expires_in > 0
      ? new Date(nowMs + payload.expires_in * 1000)
      : null;

  const scopes = payload.scope
    ? payload.scope
        .split(/\s+/)
        .map((s) => s.trim())
        .filter((s) => Boolean(s) && !s.toLowerCase().includes("gmail"))
    : [...GOOGLE_INITIAL_SCOPES];

  return {
    accessToken: payload.access_token,
    refreshToken: payload.refresh_token ?? null,
    expiresAt,
    scopes,
  };
}

export async function fetchGoogleUserInfo(
  accessToken: string,
  opts?: { fetchImpl?: typeof fetch }
): Promise<{ sub: string; email: string }> {
  const fetchFn = opts?.fetchImpl ?? fetch;
  const response = await fetchFn(GOOGLE_USERINFO_ENDPOINT, {
    headers: {
      authorization: `Bearer ${accessToken}`,
      accept: "application/json",
    },
  });

  const payload = (await response.json().catch(() => ({}))) as {
    sub?: string;
    email?: string;
    error_description?: string;
    error?: string;
  };

  if (!response.ok || !payload.sub || !payload.email) {
    const detail =
      payload.error_description ?? payload.error ?? `HTTP ${response.status}`;
    throw new Error(
      redactSensitiveTokens(`Gagal membaca profil Google: ${detail}`)
    );
  }

  return { sub: payload.sub, email: payload.email };
}

export async function upsertGoogleLinkedAccount(
  params: {
    userId: string;
    providerUserId: string;
    accountLabel: string;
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
      provider: "google",
      providerUserId: params.providerUserId,
      accountLabel: params.accountLabel,
      scopes: params.scopes,
      sourceConfig: DEFAULT_GOOGLE_SOURCE_CONFIG,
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
        scopes: params.scopes,
        accessToken: accessTokenEncrypted,
        refreshToken: refreshTokenEncrypted
          ? refreshTokenEncrypted
          : sql`COALESCE(${linkedAccounts.refreshToken}, NULL)`,
        sourceConfig: sql`COALESCE(${linkedAccounts.sourceConfig}, ${JSON.stringify(DEFAULT_GOOGLE_SOURCE_CONFIG)}::jsonb)`,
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
      source: "calendar",
      status: "idle",
      updatedAt: now,
    })
    .onConflictDoNothing({
      target: [syncStates.linkedAccountId, syncStates.source],
    });

  return saved;
}

async function markGoogleNeedsRelink(
  db: ReturnType<typeof getDb>,
  accountId: string,
  expectedRefreshTokenEncrypted: string | null
): Promise<void> {
  const condition = expectedRefreshTokenEncrypted
    ? and(
        eq(linkedAccounts.id, accountId),
        eq(linkedAccounts.refreshToken, expectedRefreshTokenEncrypted)
      )
    : and(
        eq(linkedAccounts.id, accountId),
        isNull(linkedAccounts.refreshToken)
      );

  await db
    .update(linkedAccounts)
    .set({ status: "needs_relink", updatedAt: new Date() })
    .where(condition);
}

export async function getValidGoogleAccessToken(
  userId: string,
  opts?: {
    db?: ReturnType<typeof getDb>;
    fetchImpl?: typeof fetch;
    nowMs?: number;
    clientId?: string;
    clientSecret?: string;
    linkedAccountId?: string;
  }
): Promise<string> {
  const db = opts?.db ?? getDb();
  const whereClause = opts?.linkedAccountId
    ? and(
        eq(linkedAccounts.id, opts.linkedAccountId),
        eq(linkedAccounts.userId, userId),
        eq(linkedAccounts.provider, "google")
      )
    : and(
        eq(linkedAccounts.userId, userId),
        eq(linkedAccounts.provider, "google")
      );

  const [account] = await db
    .select()
    .from(linkedAccounts)
    .where(whereClause)
    .limit(1);

  if (!account || account.status === "disconnected") {
    throw new GoogleRelinkRequiredError(
      "Akun Google belum ditautkan. Silakan tautkan akun Google Anda."
    );
  }

  if (account.status === "needs_relink") {
    throw new GoogleRelinkRequiredError();
  }

  const nowMs = opts?.nowMs ?? Date.now();
  const isExpired =
    account.expiresAt !== null &&
    account.expiresAt.getTime() <= nowMs + REFRESH_BUFFER_MS;

  if (!isExpired && account.status === "connected") {
    return decryptToken(account.accessToken);
  }

  if (!account.refreshToken) {
    await markGoogleNeedsRelink(db, account.id, null);
    throw new GoogleRelinkRequiredError();
  }

  const { clientId, clientSecret } = resolveClientConfig({
    clientId: opts?.clientId,
    clientSecret: opts?.clientSecret,
    requireSecret: true,
  });

  const refreshToken = decryptToken(account.refreshToken);
  const fetchFn = opts?.fetchImpl ?? fetch;

  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    grant_type: "refresh_token",
    refresh_token: refreshToken,
  });

  let response: Response;
  try {
    response = await fetchFn(GOOGLE_TOKEN_ENDPOINT, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: body.toString(),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "kesalahan jaringan";
    throw new Error(
      redactSensitiveTokens(`Refresh token Google gagal sementara: ${msg}`)
    );
  }

  if (
    response.status === 408 ||
    response.status === 429 ||
    response.status >= 500
  ) {
    throw new Error(
      `Refresh token Google gagal sementara: HTTP ${response.status}`
    );
  }

  const payload = (await response.json().catch(() => ({}))) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    error?: string;
    error_description?: string;
  };

  if (
    payload.error === "temporarily_unavailable" ||
    payload.error === "invalid_client"
  ) {
    const detail = payload.error_description ?? payload.error;
    throw new Error(
      redactSensitiveTokens(`Refresh token Google gagal sementara: ${detail}`)
    );
  }

  if (!response.ok || payload.error || !payload.access_token) {
    await markGoogleNeedsRelink(db, account.id, account.refreshToken);
    const detail =
      payload.error_description ?? payload.error ?? `HTTP ${response.status}`;
    throw new GoogleRelinkRequiredError(
      `Refresh token Google gagal (${detail}). Perlu taut ulang.`
    );
  }

  const nextExpiresAt =
    typeof payload.expires_in === "number" && payload.expires_in > 0
      ? new Date(nowMs + payload.expires_in * 1000)
      : null;

  await db
    .update(linkedAccounts)
    .set({
      accessToken: encryptToken(payload.access_token),
      refreshToken: payload.refresh_token
        ? encryptToken(payload.refresh_token)
        : account.refreshToken,
      expiresAt: nextExpiresAt,
      status: "connected",
      updatedAt: new Date(),
    })
    .where(eq(linkedAccounts.id, account.id));

  return payload.access_token;
}
