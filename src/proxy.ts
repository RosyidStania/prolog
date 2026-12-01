import { NextResponse, type NextRequest } from "next/server";
import {
  buildSessionCookieOptions,
  SESSION_COOKIE_NAME,
  verifySessionToken,
} from "@/lib/session-token";

const AUTH_PAGES = new Set(["/login", "/register"]);

function isPublicPath(pathname: string): boolean {
  if (AUTH_PAGES.has(pathname)) return true;
  if (pathname === "/dev/tokens" || pathname.startsWith("/dev/tokens/")) {
    return true;
  }
  if (pathname === "/api/health" || pathname.startsWith("/api/auth/")) {
    return true;
  }
  return false;
}

export function proxy(request: NextRequest): NextResponse {
  const { pathname, search, searchParams } = request.nextUrl;
  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const session = verifySessionToken(token);

  if (AUTH_PAGES.has(pathname)) {
    if (pathname === "/login" && searchParams.get("reason") === "expired") {
      const res = NextResponse.next();
      if (token) {
        res.cookies.set(SESSION_COOKIE_NAME, "", buildSessionCookieOptions(0));
      }
      return res;
    }
    if (session) {
      return NextResponse.redirect(new URL("/", request.url));
    }
    return NextResponse.next();
  }

  if (isPublicPath(pathname)) {
    return NextResponse.next();
  }

  // API routes return JSON 401 from their own handlers rather than HTML redirects
  if (pathname.startsWith("/api/")) {
    return NextResponse.next();
  }

  if (!session) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("next", `${pathname}${search}`);
    const response = NextResponse.redirect(loginUrl);
    if (token) {
      response.cookies.set(SESSION_COOKIE_NAME, "", buildSessionCookieOptions(0));
    }
    return response;
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|icon.svg|.*\\.(?:svg|png|jpg|jpeg|webp|ico)$).*)",
  ],
};
