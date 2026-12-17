import { type NextRequest } from "next/server";
import { handleOAuthStartRequest } from "@/lib/oauth/route-helpers";
import {
  assertSupabaseOAuthConfigured,
  buildSupabaseAuthorizeUrl,
  SUPABASE_STATE_COOKIE_NAME,
} from "@/lib/oauth/supabase";

export async function GET(request: NextRequest) {
  return handleOAuthStartRequest(request, {
    provider: "supabase",
    cookieName: SUPABASE_STATE_COOKIE_NAME,
    usePkce: true,
    assertConfigured: () => assertSupabaseOAuthConfigured(),
    buildAuthorizeUrl: ({ state, codeChallenge, codeChallengeMethod }) =>
      buildSupabaseAuthorizeUrl({
        state,
        codeChallenge,
        codeChallengeMethod,
      }),
  });
}
