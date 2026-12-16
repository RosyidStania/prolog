import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/db";
import { ensureDemoAccountReady } from "@/db/seed";
import {
  classifyDemoInitError,
  clearSupabaseCookiesOnResponse,
} from "@/lib/auth/demo";
import { redactSensitiveTokens } from "@/lib/crypto";
import {
  buildSessionCookieOptions,
  createSessionToken,
  SESSION_COOKIE_NAME,
} from "@/lib/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function POST(request?: NextRequest) {
  if (process.env.ENABLE_DEMO_LOGIN === "false") {
    return NextResponse.json(
      { error: "Akses akun demo dinonaktifkan." },
      { status: 403 }
    );
  }

  try {
    const supabase = await createSupabaseServerClient();
    if (supabase) {
      await supabase.auth.signOut().catch(() => undefined);
    }

    const db = getDb();
    const { userId: demoUserId, email: demoEmail } =
      await ensureDemoAccountReady({ db });

    const token = createSessionToken(demoUserId);
    const response = NextResponse.json(
      {
        ok: true,
        redirectTo: "/drafts/today",
        email: demoEmail,
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
    clearSupabaseCookiesOnResponse(response, request);
    response.cookies.set(
      SESSION_COOKIE_NAME,
      token,
      buildSessionCookieOptions(undefined, request)
    );
    return response;
  } catch (err) {
    const classified = classifyDemoInitError(err);
    console.error(
      `[auth/demo] failed to initialize demo session (${classified.code}):`,
      classified.redactedDetail ||
        redactSensitiveTokens(
          err instanceof Error ? (err.stack ?? err.message) : String(err)
        )
    );
    return NextResponse.json(
      {
        error: classified.message,
        errorCode: classified.code,
        detail: classified.safeDetail,
      },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
