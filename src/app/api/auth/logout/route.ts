import { NextResponse } from "next/server";
import { buildSessionCookieOptions, SESSION_COOKIE_NAME } from "@/lib/auth";
import { clearSupabaseCookiesOnResponse } from "@/lib/auth/demo";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function POST(request?: Request) {
  const supabase = await createSupabaseServerClient();
  if (supabase) {
    await supabase.auth.signOut();
  }

  const response = NextResponse.json({ ok: true }, { status: 200 });
  clearSupabaseCookiesOnResponse(response, request);
  response.cookies.set(SESSION_COOKIE_NAME, "", buildSessionCookieOptions(0, request));
  return response;
}
