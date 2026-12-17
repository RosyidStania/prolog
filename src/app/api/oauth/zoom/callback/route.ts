import type { NextRequest } from "next/server";
import { handleOAuthCallbackRequest } from "@/lib/oauth/route-helpers";
import { linkZoomHost, ZOOM_STATE_COOKIE } from "@/lib/oauth/zoom";

export async function GET(request: NextRequest) {
  return handleOAuthCallbackRequest(request, {
    provider: "zoom", providerLabel: "Zoom", cookieName: ZOOM_STATE_COOKIE,
    onExchangeCode: linkZoomHost,
  });
}
