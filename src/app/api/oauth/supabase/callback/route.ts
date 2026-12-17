import { type NextRequest } from "next/server";
import { handleOAuthCallbackRequest } from "@/lib/oauth/route-helpers";
import {
  exchangeSupabaseCode,
  fetchSupabaseOrganizations,
  SUPABASE_STATE_COOKIE_NAME,
  upsertSupabaseLinkedAccount,
} from "@/lib/oauth/supabase";

export async function GET(request: NextRequest) {
  return handleOAuthCallbackRequest(request, {
    provider: "supabase",
    providerLabel: "Supabase",
    cookieName: SUPABASE_STATE_COOKIE_NAME,
    requirePkce: true,
    onExchangeCode: async ({ userId, code, codeVerifier }) => {
      const tokenData = await exchangeSupabaseCode(code, { codeVerifier });
      const orgs = await fetchSupabaseOrganizations(tokenData.accessToken);
      const primaryOrg = orgs[0];
      await upsertSupabaseLinkedAccount({
        userId,
        providerUserId: primaryOrg?.id ?? `supabase-${userId.slice(0, 8)}`,
        accountLabel: primaryOrg?.name ?? "Supabase Account",
        accessToken: tokenData.accessToken,
        refreshToken: tokenData.refreshToken,
        expiresAt: tokenData.expiresAt,
        scopes: tokenData.scopes,
      });
    },
  });
}
