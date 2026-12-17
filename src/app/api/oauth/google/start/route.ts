import { NextResponse, type NextRequest } from "next/server";
import { getRequestAuthUser } from "@/lib/auth/guard";
import { generateOAuthState } from "@/lib/oauth/github";
import {
  assertGoogleOAuthConfigured,
  buildGoogleAuthorizeUrl,
  GOOGLE_STATE_COOKIE_NAME,
  GoogleOAuthConfigError,
} from "@/lib/oauth/google";
import { sanitizeRedirectPath } from "@/lib/redirect";

const STATE_TTL_SECONDS = 60 * 10;

export async function GET(request: NextRequest) {
  const user = await getRequestAuthUser(request);
  if (!user) {
    return NextResponse.json(
      { error: "Sesi tidak valid atau telah berakhir." },
      { status: 401 }
    );
  }

  const nextParam = request.nextUrl.searchParams.get("next");
  const nextPath = nextParam ? sanitizeRedirectPath(nextParam) : "/onboarding";
  const includeExportScopes =
    request.nextUrl.searchParams.get("scope") === "export";

  const state = generateOAuthState();

  let authorizeUrl: string;
  try {
    assertGoogleOAuthConfigured();
    authorizeUrl = buildGoogleAuthorizeUrl({
      state,
      includeExportScopes,
      requestDriveMetadata:
        process.env.NODE_ENV === "development" &&
        request.nextUrl.searchParams.get("scope") === "drive-metadata",
    });
  } catch (err) {
    if (err instanceof GoogleOAuthConfigError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    throw err;
  }

  const stateCookiePayload = Buffer.from(
    JSON.stringify({ state, next: nextPath, userId: user.id }),
    "utf8"
  ).toString("base64url");

  const response = NextResponse.redirect(authorizeUrl, { status: 302 });
  response.cookies.set(GOOGLE_STATE_COOKIE_NAME, stateCookiePayload, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/api/oauth/google",
    maxAge: STATE_TTL_SECONDS,
  });

  return response;
}
