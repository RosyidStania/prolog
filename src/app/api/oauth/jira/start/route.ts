import { type NextRequest } from "next/server";
import { handleOAuthStartRequest } from "@/lib/oauth/route-helpers";
import {
  assertJiraOAuthConfigured,
  buildJiraAuthorizeUrl,
  JIRA_STATE_COOKIE_NAME,
} from "@/lib/oauth/jira";

export async function GET(request: NextRequest) {
  return handleOAuthStartRequest(request, {
    provider: "jira",
    cookieName: JIRA_STATE_COOKIE_NAME,
    assertConfigured: () => assertJiraOAuthConfigured(),
    buildAuthorizeUrl: ({ state }) => buildJiraAuthorizeUrl({ state }),
  });
}
