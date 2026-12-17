import { createHash, randomBytes } from "node:crypto";
import { and, desc, eq, ne } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getDb, linkedAccounts, type OAuthProvider } from "@/db";
import { getRequestAuthUser } from "@/lib/auth/guard";
import { redactSensitiveTokens } from "@/lib/crypto";
import { generateOAuthState, verifyOAuthState } from "@/lib/oauth/github";
import { TokenNeedsRelinkError } from "@/lib/oauth/token-manager";
import { sanitizeRedirectPath } from "@/lib/redirect";

const STATE_TTL_SECONDS = 60 * 10;
const uuidSchema = z.string().uuid();
const SENSITIVE_ENV_KEYS = [
  "VERCEL_CLIENT_SECRET",
  "SUPABASE_OAUTH_CLIENT_SECRET",
  "JIRA_CLIENT_SECRET",
  "ZOOM_CLIENT_SECRET",
  "ZOOM_WEBHOOK_SECRET_TOKEN",
  "EXTENSION_INGEST_SECRET",
  "GITHUB_CLIENT_SECRET",
  "GOOGLE_CLIENT_SECRET",
  "TOKEN_ENCRYPTION_KEY",
  "AUTH_SECRET",
  "DATABASE_URL",
  "DIRECT_DATABASE_URL",
  "SUPABASE_SERVICE_ROLE_KEY",
  "CRON_SECRET",
] as const;

/**
 * Redacts known token patterns, sensitive server env values, and explicit secret strings
 * from error messages before returning HTTP responses.
 */
export function redactErrorMessage(
  raw: string,
  extraSecrets: readonly (string | null | undefined)[] = []
): string {
  let msg = redactSensitiveTokens(raw);
  for (const key of SENSITIVE_ENV_KEYS) {
    const val = process.env[key]?.trim();
    if (val && val.length >= 6) {
      msg = msg.split(val).join("[REDACTED_SECRET]");
    }
  }
  for (const secret of extraSecrets) {
    if (secret && secret.length >= 4) {
      msg = msg.split(secret).join("[REDACTED_TOKEN]");
    }
  }
  return msg;
}

type StoredStatePayload = {
  state: string;
  userId: string;
  next?: string;
  codeVerifier?: string;
};

function createPkcePair(): {
  codeVerifier: string;
  codeChallenge: string;
} {
  const codeVerifier = randomBytes(32).toString("base64url");
  const codeChallenge = createHash("sha256")
    .update(codeVerifier)
    .digest("base64url");
  return { codeVerifier, codeChallenge };
}

function parseStateCookie(raw: string | undefined): StoredStatePayload | null {
  if (!raw) return null;
  try {
    const decoded = Buffer.from(raw, "base64url").toString("utf8");
    const parsed = JSON.parse(decoded) as Record<string, unknown>;
    if (typeof parsed !== "object" || parsed === null) return null;
    if (
      typeof parsed.state !== "string" ||
      typeof parsed.userId !== "string"
    ) {
      return null;
    }
    return {
      state: parsed.state,
      userId: parsed.userId,
      next: typeof parsed.next === "string" ? parsed.next : undefined,
      codeVerifier:
        typeof parsed.codeVerifier === "string"
          ? parsed.codeVerifier
          : undefined,
    };
  } catch {
    return null;
  }
}

function clearStateCookie(
  response: NextResponse,
  cookieName: string,
  cookiePath: string
) {
  response.cookies.set(cookieName, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: cookiePath,
    maxAge: 0,
  });
}

function appendQueryFlag(
  baseUrl: string,
  path: string,
  provider: string,
  status: string
): URL {
  const target = new URL(sanitizeRedirectPath(path), baseUrl);
  target.searchParams.set(provider, status);
  return target;
}

function isOAuthConfigError(
  err: unknown
): err is Error & { status: number } {
  return (
    err instanceof Error &&
    err.name.endsWith("OAuthConfigError") &&
    typeof (err as { status?: unknown }).status === "number"
  );
}

/**
 * Handles OAuth `/start` requests with user session validation, CSRF state cookie,
 * and optional S256 PKCE generation.
 */
export async function handleOAuthStartRequest(
  request: NextRequest,
  opts: {
    provider: OAuthProvider;
    cookieName: string;
    usePkce?: boolean;
    assertConfigured: () => void;
    buildAuthorizeUrl: (params: {
      state: string;
      codeChallenge?: string;
      codeChallengeMethod?: "S256";
    }) => string;
  }
): Promise<NextResponse> {
  const user = await getRequestAuthUser(request);
  if (!user) {
    return NextResponse.json(
      { error: "Sesi tidak valid atau telah berakhir." },
      { status: 401 }
    );
  }

  const nextParam = request.nextUrl.searchParams.get("next");
  const nextPath = nextParam ? sanitizeRedirectPath(nextParam) : "/onboarding";
  const state = generateOAuthState();
  const pkce = opts.usePkce ? createPkcePair() : null;

  let authorizeUrl: string;
  try {
    opts.assertConfigured();
    authorizeUrl = opts.buildAuthorizeUrl({
      state,
      ...(pkce
        ? {
            codeChallenge: pkce.codeChallenge,
            codeChallengeMethod: "S256" as const,
          }
        : {}),
    });
  } catch (err) {
    if (isOAuthConfigError(err)) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    throw err;
  }

  const stateCookiePayload = Buffer.from(
    JSON.stringify({
      state,
      next: nextPath,
      userId: user.id,
      ...(pkce ? { codeVerifier: pkce.codeVerifier } : {}),
    }),
    "utf8"
  ).toString("base64url");

  const response = NextResponse.redirect(authorizeUrl, { status: 302 });
  response.cookies.set(opts.cookieName, stateCookiePayload, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: `/api/oauth/${opts.provider}`,
    maxAge: STATE_TTL_SECONDS,
  });

  return response;
}

/**
 * Handles OAuth `/callback` requests with CSRF state/user verification, optional
 * PKCE verifier checks, error/denial redirects, and code-exchange execution.
 */
export async function handleOAuthCallbackRequest(
  request: NextRequest,
  opts: {
    provider: OAuthProvider;
    providerLabel: string;
    cookieName: string;
    requirePkce?: boolean;
    onExchangeCode: (params: {
      userId: string;
      code: string;
      codeVerifier?: string;
    }) => Promise<void>;
  }
): Promise<NextResponse> {
  const user = await getRequestAuthUser(request);
  if (!user) {
    return NextResponse.json(
      { error: "Sesi tidak valid atau telah berakhir." },
      { status: 401 }
    );
  }

  const cookiePath = `/api/oauth/${opts.provider}`;
  const queryState = request.nextUrl.searchParams.get("state");
  if (!queryState) {
    const res = NextResponse.json(
      { error: `Parameter state OAuth ${opts.providerLabel} tidak ditemukan.` },
      { status: 400 }
    );
    clearStateCookie(res, opts.cookieName, cookiePath);
    return res;
  }

  const stored = parseStateCookie(
    request.cookies.get(opts.cookieName)?.value
  );
  if (
    !stored ||
    stored.userId !== user.id ||
    !verifyOAuthState(stored.state, queryState) ||
    (opts.requirePkce && !stored.codeVerifier)
  ) {
    const res = NextResponse.json(
      { error: `State OAuth ${opts.providerLabel} tidak valid atau kedaluwarsa.` },
      { status: 403 }
    );
    clearStateCookie(res, opts.cookieName, cookiePath);
    return res;
  }

  const nextPath = stored.next
    ? sanitizeRedirectPath(stored.next)
    : "/onboarding";
  const oauthError = request.nextUrl.searchParams.get("error");
  if (oauthError) {
    const statusFlag = oauthError === "access_denied" ? "denied" : "error";
    const res = NextResponse.redirect(
      appendQueryFlag(request.url, nextPath, opts.provider, statusFlag),
      { status: 302 }
    );
    clearStateCookie(res, opts.cookieName, cookiePath);
    return res;
  }

  const code = request.nextUrl.searchParams.get("code");
  if (!code) {
    const res = NextResponse.json(
      { error: `Kode otorisasi ${opts.providerLabel} tidak ditemukan.` },
      { status: 400 }
    );
    clearStateCookie(res, opts.cookieName, cookiePath);
    return res;
  }

  try {
    await opts.onExchangeCode({
      userId: user.id,
      code,
      codeVerifier: stored.codeVerifier,
    });

    const res = NextResponse.redirect(
      appendQueryFlag(request.url, nextPath, opts.provider, "connected"),
      { status: 302 }
    );
    clearStateCookie(res, opts.cookieName, cookiePath);
    return res;
  } catch (err) {
    if (isOAuthConfigError(err)) {
      const res = NextResponse.json({ error: err.message }, { status: err.status });
      clearStateCookie(res, opts.cookieName, cookiePath);
      return res;
    }
    const safeMsg = redactErrorMessage(
      err instanceof Error ? err.message : `OAuth ${opts.providerLabel} gagal.`
    );
    const res = NextResponse.json({ error: safeMsg }, { status: 502 });
    clearStateCookie(res, opts.cookieName, cookiePath);
    return res;
  }
}

export class UpstreamUnauthorizedError extends Error {
  constructor(message: string) {
    super(redactSensitiveTokens(message));
    this.name = "UpstreamUnauthorizedError";
  }
}

/**
 * Resolves the authenticated user's linked account for a resource discovery endpoint
 * and validates its connection status before obtaining a fresh access token.
 */
export async function resolveProviderResourceContext(
  request: NextRequest,
  opts: {
    provider: OAuthProvider;
    providerLabel: string;
    getValidAccessToken: (
      userId: string,
      opts: { db: ReturnType<typeof getDb>; linkedAccountId: string }
    ) => Promise<string>;
  }
): Promise<
  | { errorResponse: NextResponse }
  | {
      userId: string;
      db: ReturnType<typeof getDb>;
      account: {
        id: string;
        providerUserId: string;
        status: string;
        sourceConfig: unknown;
        scopes: string[];
      };
      accessToken: string;
    }
> {
  const user = await getRequestAuthUser(request);
  if (!user) {
    return {
      errorResponse: NextResponse.json(
        { error: "Sesi tidak valid atau telah berakhir." },
        { status: 401 }
      ),
    };
  }

  const requestedAccountId =
    request.nextUrl.searchParams.get("accountId")?.trim() || null;

  if (requestedAccountId && !uuidSchema.safeParse(requestedAccountId).success) {
    return {
      errorResponse: NextResponse.json(
        { error: `ID akun ${opts.providerLabel} tidak valid.` },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      ),
    };
  }

  const db = getDb();
  const [account] = await db
    .select({
      id: linkedAccounts.id,
      providerUserId: linkedAccounts.providerUserId,
      status: linkedAccounts.status,
      sourceConfig: linkedAccounts.sourceConfig,
      scopes: linkedAccounts.scopes,
    })
    .from(linkedAccounts)
    .where(
      requestedAccountId
        ? and(
            eq(linkedAccounts.id, requestedAccountId),
            eq(linkedAccounts.userId, user.id),
            eq(linkedAccounts.provider, opts.provider)
          )
        : and(
            eq(linkedAccounts.userId, user.id),
            eq(linkedAccounts.provider, opts.provider),
            ne(linkedAccounts.status, "disconnected")
          )
    )
    .orderBy(desc(linkedAccounts.updatedAt))
    .limit(1);

  if (!account || account.status === "disconnected") {
    return {
      errorResponse: NextResponse.json(
        { error: `Akun ${opts.providerLabel} belum ditautkan.` },
        { status: 404, headers: { "Cache-Control": "no-store" } }
      ),
    };
  }

  if (account.status === "needs_relink") {
    return {
      errorResponse: NextResponse.json(
        {
          error: `Tautan ${opts.providerLabel} kedaluwarsa. Perlu taut ulang.`,
        },
        { status: 401, headers: { "Cache-Control": "no-store" } }
      ),
    };
  }

  try {
    const accessToken = await opts.getValidAccessToken(user.id, {
      db,
      linkedAccountId: account.id,
    });
    return { userId: user.id, db, account, accessToken };
  } catch (err) {
    return {
      errorResponse: await handleProviderResourceError(err, {
        db,
        accountId: account.id,
        providerLabel: opts.providerLabel,
      }),
    };
  }
}

/**
 * Normalizes resource-fetch errors into redacted HTTP responses, marking the
 * account `needs_relink` on 401 upstream or token failures.
 */
export async function handleProviderResourceError(
  err: unknown,
  opts: {
    db: ReturnType<typeof getDb>;
    accountId: string;
    providerLabel: string;
    accessToken?: string;
  }
): Promise<NextResponse> {
  if (
    err instanceof TokenNeedsRelinkError ||
    err instanceof UpstreamUnauthorizedError ||
    (err instanceof Error && err.name === "GoogleRelinkRequiredError")
  ) {
    await opts.db
      .update(linkedAccounts)
      .set({ status: "needs_relink", updatedAt: new Date() })
      .where(eq(linkedAccounts.id, opts.accountId));
    return NextResponse.json(
      { error: redactErrorMessage(err.message, [opts.accessToken]) },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }

  if (isOAuthConfigError(err)) {
    return NextResponse.json(
      { error: redactErrorMessage(err.message, [opts.accessToken]) },
      { status: err.status, headers: { "Cache-Control": "no-store" } }
    );
  }

  const safeMsg = redactErrorMessage(
    err instanceof Error
      ? err.message
      : `Gagal memuat resource ${opts.providerLabel}.`,
    [opts.accessToken]
  );
  return NextResponse.json(
    { error: safeMsg },
    { status: 502, headers: { "Cache-Control": "no-store" } }
  );
}
