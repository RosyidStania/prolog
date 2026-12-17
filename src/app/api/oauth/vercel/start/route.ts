import { type NextRequest } from "next/server";
import { handleOAuthStartRequest } from "@/lib/oauth/route-helpers";
import {
  assertVercelOAuthConfigured,
  buildVercelAuthorizeUrl,
  VERCEL_STATE_COOKIE_NAME,
} from "@/lib/oauth/vercel";

export async function GET(request: NextRequest) {
  return handleOAuthStartRequest(request, {
    provider: "vercel",
    cookieName: VERCEL_STATE_COOKIE_NAME,
    assertConfigured: () => assertVercelOAuthConfigured(),
    buildAuthorizeUrl: ({ state }) => buildVercelAuthorizeUrl({ state }),
  });
}
