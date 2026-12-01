import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/lib/auth";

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
  const { pathname, search } = request.nextUrl;
  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const session = verifySessionToken(token);

  if (AUTH_PAGES.has(pathname)) {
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
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
