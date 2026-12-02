import { NextResponse, type NextRequest } from "next/server";
import { getSessionUser, SESSION_COOKIE_NAME } from "@/lib/auth";
import { sanitizeRedirectPath } from "@/lib/redirect";
import {
  assertGitHubOAuthConfigured,
  buildGitHubAuthorizeUrl,
  generateOAuthState,
  GITHUB_STATE_COOKIE_NAME,
  GitHubOAuthConfigError,
} from "@/lib/oauth/github";

const STATE_TTL_SECONDS = 60 * 10;

export async function GET(request: NextRequest) {
  const sessionToken = request.cookies.get(SESSION_COOKIE_NAME)?.value ?? "";
  const user = await getSessionUser(sessionToken);
  if (!user) {
    return NextResponse.json(
      { error: "Sesi tidak valid atau telah berakhir." },
      { status: 401 }
    );
  }

  const nextParam = request.nextUrl.searchParams.get("next");
  const nextPath = nextParam ? sanitizeRedirectPath(nextParam) : "/onboarding";
  const includePrivateRepos =
    request.nextUrl.searchParams.get("private") === "true" ||
    request.nextUrl.searchParams.get("scope") === "private";

  const state = generateOAuthState();

  let authorizeUrl: string;
  try {
    assertGitHubOAuthConfigured();
    authorizeUrl = buildGitHubAuthorizeUrl({
      state,
      includePrivateRepos,
    });
  } catch (err) {
    if (err instanceof GitHubOAuthConfigError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    throw err;
  }

  const stateCookiePayload = Buffer.from(
    JSON.stringify({ state, next: nextPath, userId: user.id }),
    "utf8"
  ).toString("base64url");

  const response = NextResponse.redirect(authorizeUrl, { status: 302 });
  response.cookies.set(GITHUB_STATE_COOKIE_NAME, stateCookiePayload, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/api/oauth/github",
    maxAge: STATE_TTL_SECONDS,
  });

  return response;
}
