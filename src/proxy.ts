import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import {
  buildSessionCookieOptions,
  SESSION_COOKIE_NAME,
  verifySessionToken,
} from "@/lib/session-token";
import { getSupabasePublicEnv } from "@/lib/supabase/config";

const AUTH_PAGES = new Set(["/login", "/register", "/forgot-password"]);

function isPublicPath(pathname: string): boolean {
  if (pathname === "/") return true;
  if (pathname === "/privacy" || pathname.startsWith("/privacy/")) return true;
  if (AUTH_PAGES.has(pathname)) return true;
  if (pathname === "/auth/callback") return true;
  if (pathname === "/dev/tokens" || pathname.startsWith("/dev/tokens/")) {
    return true;
  }
  if (pathname === "/api/health" || pathname.startsWith("/api/auth/")) {
    return true;
  }
  return false;
}

export async function proxy(request: NextRequest): Promise<NextResponse> {
  const { pathname, search, searchParams } = request.nextUrl;

  // API routes return JSON 401 from their own handlers rather than HTML redirects
  if (pathname.startsWith("/api/")) {
    return NextResponse.next({ request });
  }

  // Public non-auth routes do not depend on session state for redirects
  if (isPublicPath(pathname) && !AUTH_PAGES.has(pathname)) {
    return NextResponse.next({ request });
  }

  let response = NextResponse.next({ request });
  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;

  if (pathname === "/login" && searchParams.get("reason") === "expired") {
    if (token) {
      response.cookies.set(
        SESSION_COOKIE_NAME,
        "",
        buildSessionCookieOptions(0, request)
      );
    }
    return response;
  }

  const localSession = verifySessionToken(token);
  let hasSupabaseUser = false;

  if (!localSession) {
    const supabaseEnv = getSupabasePublicEnv();
    const hasSupabaseCookie = request.cookies
      .getAll()
      .some((cookie) => cookie.name.startsWith("sb-"));

    if (supabaseEnv && hasSupabaseCookie) {
      const supabase = createServerClient(supabaseEnv.url, supabaseEnv.anonKey, {
        cookies: {
          getAll() {
            return request.cookies.getAll();
          },
          setAll(cookiesToSet) {
            for (const { name, value } of cookiesToSet) {
              request.cookies.set(name, value);
            }
            response = NextResponse.next({ request });
            for (const { name, value, options } of cookiesToSet) {
              response.cookies.set(name, value, options);
            }
          },
        },
      });

      const { data, error } = await supabase.auth.getClaims();
      hasSupabaseUser = Boolean(!error && data?.claims?.sub);
    }
  }

  const isAuthenticated = Boolean(localSession) || hasSupabaseUser;

  if (AUTH_PAGES.has(pathname)) {
    if (isAuthenticated) {
      return NextResponse.redirect(new URL("/drafts/today", request.url));
    }
    return response;
  }

  if (!isAuthenticated) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("next", `${pathname}${search}`);
    const redirectResponse = NextResponse.redirect(loginUrl);
    if (token) {
      redirectResponse.cookies.set(
        SESSION_COOKIE_NAME,
        "",
        buildSessionCookieOptions(0, request)
      );
    }
    return redirectResponse;
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|icon.svg|.*\\.(?:svg|png|jpg|jpeg|webp|ico)$).*)",
  ],
};
