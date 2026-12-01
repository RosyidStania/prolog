import { NextResponse, type NextRequest } from "next/server";
import { getSessionUser, SESSION_COOKIE_NAME } from "@/lib/auth";
import { redactSensitiveTokens } from "@/lib/crypto";
import { verifyOAuthState } from "@/lib/oauth/github";
import {
  exchangeGoogleCode,
  fetchGoogleUserInfo,
  GOOGLE_STATE_COOKIE_NAME,
  GoogleOAuthConfigError,
  upsertGoogleLinkedAccount,
} from "@/lib/oauth/google";
import { sanitizeRedirectPath } from "@/lib/redirect";

type StoredStatePayload = {
  state?: string;
  next?: string;
  userId?: string;
};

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
    };
  } catch {
    return null;
  }
}

function clearStateCookie(response: NextResponse) {
  response.cookies.set(GOOGLE_STATE_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/api/oauth/google",
    maxAge: 0,
  });
}

function appendQueryFlag(baseUrl: string, path: string, status: string): URL {
  const target = new URL(sanitizeRedirectPath(path), baseUrl);
  target.searchParams.set("google", status);
  return target;
}

export async function GET(request: NextRequest) {
  const sessionToken = request.cookies.get(SESSION_COOKIE_NAME)?.value ?? "";
  const user = await getSessionUser(sessionToken);
  if (!user) {
    return NextResponse.json(
      { error: "Sesi tidak valid atau telah berakhir." },
      { status: 401 }
    );
  }

  const queryState = request.nextUrl.searchParams.get("state");
  if (!queryState) {
    const res = NextResponse.json(
      { error: "Parameter state OAuth Google tidak ditemukan." },
      { status: 400 }
    );
    clearStateCookie(res);
    return res;
  }

  const stored = parseStateCookie(
    request.cookies.get(GOOGLE_STATE_COOKIE_NAME)?.value
  );
  if (
    !stored ||
    stored.userId !== user.id ||
    !verifyOAuthState(stored.state, queryState)
  ) {
    const res = NextResponse.json(
      { error: "State OAuth Google tidak valid atau kedaluwarsa." },
      { status: 403 }
    );
    clearStateCookie(res);
    return res;
  }

  const nextPath = stored.next
    ? sanitizeRedirectPath(stored.next)
    : "/onboarding";
  const oauthError = request.nextUrl.searchParams.get("error");
  if (oauthError) {
    const statusFlag = oauthError === "access_denied" ? "denied" : "error";
    const res = NextResponse.redirect(
      appendQueryFlag(request.url, nextPath, statusFlag),
      { status: 302 }
    );
    clearStateCookie(res);
    return res;
  }

  const code = request.nextUrl.searchParams.get("code");
  if (!code) {
    const res = NextResponse.json(
      { error: "Kode otorisasi Google tidak ditemukan." },
      { status: 400 }
    );
    clearStateCookie(res);
    return res;
  }

  try {
    const tokenData = await exchangeGoogleCode(code);
    const googleUser = await fetchGoogleUserInfo(tokenData.accessToken);

    await upsertGoogleLinkedAccount({
      userId: user.id,
      providerAccountId: googleUser.sub,
      providerUsername: googleUser.email,
      accessToken: tokenData.accessToken,
      refreshToken: tokenData.refreshToken,
      expiresAt: tokenData.expiresAt,
      scopes: tokenData.scopes,
    });

    const res = NextResponse.redirect(
      appendQueryFlag(request.url, nextPath, "connected"),
      { status: 302 }
    );
    clearStateCookie(res);
    return res;
  } catch (err) {
    if (err instanceof GoogleOAuthConfigError) {
      const res = NextResponse.json({ error: err.message }, { status: err.status });
      clearStateCookie(res);
      return res;
    }
    const safeMsg = redactSensitiveTokens(
      err instanceof Error ? err.message : "OAuth Google gagal."
    );
    const res = NextResponse.json({ error: safeMsg }, { status: 502 });
    clearStateCookie(res);
    return res;
  }
}
