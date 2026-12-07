import { eq } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { getDb, internships } from "@/db";
import { buildSessionCookieOptions, SESSION_COOKIE_NAME } from "@/lib/auth";
import { syncPublicUserFromSupabase } from "@/lib/auth/guard";
import { sanitizeRedirectPath } from "@/lib/redirect";
import { createSupabaseServerClient } from "@/lib/supabase/server";

function redirectWithError(
  origin: string,
  code: string,
  detail?: string | null
) {
  const url = new URL("/login", origin);
  url.searchParams.set("error", code);
  if (detail) {
    url.searchParams.set("detail", detail.slice(0, 200));
  }
  return NextResponse.redirect(url);
}

export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  const nextParam = searchParams.get("next");
  const oauthError = searchParams.get("error");
  const oauthErrorDesc = searchParams.get("error_description");

  if (oauthError) {
    return redirectWithError(
      origin,
      oauthError,
      oauthErrorDesc ?? oauthError
    );
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase || !code) {
    return redirectWithError(
      origin,
      "auth_callback_failed",
      !supabase
        ? "Supabase Auth belum dikonfigurasi."
        : "Kode OAuth tidak diterima pada callback."
    );
  }

  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  if (error || !data.user) {
    return redirectWithError(
      origin,
      "auth_callback_failed",
      error?.message ?? "Gagal menukar kode OAuth."
    );
  }

  let publicUser;
  try {
    publicUser = await syncPublicUserFromSupabase(data.user);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Gagal menyinkronkan profil.";
    return redirectWithError(origin, "auth_profile_sync_failed", message);
  }

  if (!publicUser) {
    return redirectWithError(
      origin,
      "auth_profile_sync_failed",
      "Email akun tidak ditemukan dari provider OAuth."
    );
  }

  // Check if student already completed internship profile before routing.
  const db = getDb();
  const [profile] = await db
    .select({ id: internships.id })
    .from(internships)
    .where(eq(internships.userId, publicUser.id))
    .limit(1);

  const isDefaultNext =
    !nextParam || nextParam === "/" || nextParam === "/drafts/today";

  let destination: string;
  if (!profile && isDefaultNext) {
    destination = "/onboarding";
  } else if (nextParam && nextParam !== "/") {
    destination = sanitizeRedirectPath(nextParam);
  } else {
    destination = profile ? "/drafts/today" : "/onboarding";
  }

  const response = NextResponse.redirect(new URL(destination, origin));
  response.cookies.set(SESSION_COOKIE_NAME, "", buildSessionCookieOptions(0));
  return response;
}
