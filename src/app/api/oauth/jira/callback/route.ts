import { type NextRequest } from "next/server";
import { handleOAuthCallbackRequest } from "@/lib/oauth/route-helpers";
import {
  exchangeJiraCode,
  fetchJiraAccessibleResources,
  fetchJiraMyself,
  JIRA_STATE_COOKIE_NAME,
  upsertJiraLinkedAccount,
} from "@/lib/oauth/jira";

export async function GET(request: NextRequest) {
  return handleOAuthCallbackRequest(request, {
    provider: "jira",
    providerLabel: "Jira",
    cookieName: JIRA_STATE_COOKIE_NAME,
    onExchangeCode: async ({ userId, code }) => {
      const tokenData = await exchangeJiraCode(code);
      const resources = await fetchJiraAccessibleResources(tokenData.accessToken);
      const primaryResource = resources[0];
      if (!primaryResource) {
        throw new Error(
          "Tidak ada workspace Jira yang dapat diakses oleh akun ini."
        );
      }

      const myself = await fetchJiraMyself(
        tokenData.accessToken,
        primaryResource.cloud_id
      );

      await upsertJiraLinkedAccount({
        userId,
        providerUserId: myself.accountId,
        accountLabel: myself.emailAddress || myself.displayName,
        accessToken: tokenData.accessToken,
        refreshToken: tokenData.refreshToken,
        expiresAt: tokenData.expiresAt,
        scopes: tokenData.scopes,
        accessibleResources: resources,
      });
    },
  });
}
