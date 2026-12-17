import { type NextRequest } from "next/server";
import { handleOAuthCallbackRequest } from "@/lib/oauth/route-helpers";
import {
  exchangeVercelCode,
  fetchVercelUser,
  upsertVercelLinkedAccount,
  VERCEL_STATE_COOKIE_NAME,
} from "@/lib/oauth/vercel";

export async function GET(request: NextRequest) {
  return handleOAuthCallbackRequest(request, {
    provider: "vercel",
    providerLabel: "Vercel",
    cookieName: VERCEL_STATE_COOKIE_NAME,
    onExchangeCode: async ({ userId, code }) => {
      const tokenData = await exchangeVercelCode(code);
      const vercelUser = await fetchVercelUser(tokenData.accessToken);
      await upsertVercelLinkedAccount({
        userId,
        providerUserId: vercelUser.id,
        accountLabel: vercelUser.username,
        accessToken: tokenData.accessToken,
        refreshToken: tokenData.refreshToken,
        expiresAt: tokenData.expiresAt,
        scopes: tokenData.scopes,
        ...(vercelUser.defaultTeamId
          ? { teamId: vercelUser.defaultTeamId }
          : {}),
      });
    },
  });
}
