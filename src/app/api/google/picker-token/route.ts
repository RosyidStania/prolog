import { NextResponse, type NextRequest } from "next/server";
import {
  getGooglePickerAppId,
  getValidGoogleAccessToken,
} from "@/lib/oauth/google";
import { resolveProviderResourceContext } from "@/lib/oauth/route-helpers";

/**
 * Returns a short-lived Google OAuth access token for opening Google Picker in the browser.
 * Never returns `refreshToken` or server client credentials.
 */
export async function GET(request: NextRequest) {
  const ctx = await resolveProviderResourceContext(request, {
    provider: "google",
    providerLabel: "Google",
    getValidAccessToken: getValidGoogleAccessToken,
  });
  if ("errorResponse" in ctx) {
    return ctx.errorResponse;
  }

  return NextResponse.json(
    {
      accessToken: ctx.accessToken,
      appId: getGooglePickerAppId(),
    },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}
