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

  let response = NextResponse.next({ request });
  let hasSupabaseUser = false;

  const supabaseEnv = getSupabasePublicEnv();
  if (supabaseEnv) {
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

    const { data } = await supabase.auth.getUser();
    hasSupabaseUser = Boolean(data.user);
  }

  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const localSession = verifySessionToken(token);
  const isAuthenticated = hasSupabaseUser || Boolean(localSession);

  if (AUTH_PAGES.has(pathname)) {
    if (pathname === "/login" && searchParams.get("reason") === "expired") {
      if (token) {
        response.cookies.set(
          SESSION_COOKIE_NAME,
          "",
          buildSessionCookieOptions(0)
        );
      }
      return response;
    }
    if (isAuthenticated) {
      return NextResponse.redirect(new URL("/drafts/today", request.url));
    }
    return response;
  }

  if (isPublicPath(pathname)) {
    return response;
  }

  // API routes return JSON 401 from their own handlers rather than HTML redirects
  if (pathname.startsWith("/api/")) {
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
        buildSessionCookieOptions(0)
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
