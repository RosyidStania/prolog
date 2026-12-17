import { z } from "zod";
import { getDb, linkedAccounts } from "@/db";
import { encryptToken } from "@/lib/crypto";
import {
  exchangeOAuthAuthorizationCode,
  resolveOAuthClientConfig,
  safeFetchJson,
} from "./token-manager";

export const ZOOM_STATE_COOKIE = "prolog_oauth_zoom_state";

class ZoomOAuthConfigError extends Error {
  name = "ZoomOAuthConfigError";
  status = 503;
}

export function zoomConfig() {
  if (!process.env.ZOOM_WEBHOOK_SECRET_TOKEN?.trim()) {
    throw new ZoomOAuthConfigError("Webhook Zoom belum dikonfigurasi.");
  }
  return resolveOAuthClientConfig({
    envClientIdKey: "ZOOM_CLIENT_ID",
    envClientSecretKey: "ZOOM_CLIENT_SECRET",
    envRedirectUriKey: "ZOOM_REDIRECT_URI",
    defaultCallbackPath: "/api/oauth/zoom/callback",
    requireSecret: true,
    createConfigError: message => new ZoomOAuthConfigError(message),
  });
}

export function zoomAuthorizeUrl({ state }: { state: string }) {
  const { clientId, redirectUri } = zoomConfig();
  const url = new URL("https://zoom.us/oauth/authorize");
  url.search = new URLSearchParams({
    response_type: "code", client_id: clientId, redirect_uri: redirectUri, state,
  }).toString();
  return url.toString();
}

export async function linkZoomHost({ userId, code }: { userId: string; code: string }) {
  const tokens = await exchangeOAuthAuthorizationCode({
    ...zoomConfig(), providerLabel: "Zoom", code, bodyFormat: "basic_form",
    tokenEndpoint: "https://zoom.us/oauth/token", defaultScopes: [],
  });
  const { response, payload } = await safeFetchJson({
    url: "https://api.zoom.us/v2/users/me",
    init: {
      headers: { authorization: `Bearer ${tokens.accessToken}` },
      redirect: "error", cache: "no-store",
    },
    errorPrefix: "Gagal membaca profil Zoom",
  });
  const profile = z.object({
    id: z.string().trim().min(1), email: z.string().trim().email(),
  }).safeParse(payload);
  if (!response.ok || !profile.success) throw new Error("Profil host Zoom tidak valid.");

  const values = {
    accountLabel: profile.data.email.toLowerCase(),
    accessToken: encryptToken(tokens.accessToken),
    refreshToken: tokens.refreshToken ? encryptToken(tokens.refreshToken) : null,
    scopes: tokens.scopes, expiresAt: tokens.expiresAt,
    status: "connected" as const, updatedAt: new Date(),
  };
  // Zoom delivers events via webhook, so no polling sync_state is created.
  await getDb().insert(linkedAccounts).values({
    userId, provider: "zoom", providerUserId: profile.data.id, ...values,
  }).onConflictDoUpdate({
    target: [linkedAccounts.userId, linkedAccounts.provider, linkedAccounts.providerUserId],
    set: values,
  });
}
