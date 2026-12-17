import type { NextRequest } from "next/server";
import { handleOAuthStartRequest } from "@/lib/oauth/route-helpers";
import { zoomConfig, zoomAuthorizeUrl, ZOOM_STATE_COOKIE } from "@/lib/oauth/zoom";

export async function GET(request: NextRequest) {
  return handleOAuthStartRequest(request, {
    provider: "zoom", cookieName: ZOOM_STATE_COOKIE,
    assertConfigured: zoomConfig, buildAuthorizeUrl: zoomAuthorizeUrl,
  });
}
