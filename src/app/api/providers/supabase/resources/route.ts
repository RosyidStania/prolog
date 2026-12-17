import { NextResponse, type NextRequest } from "next/server";
import type { SupabaseSourceConfig } from "@/db";
import { redactSensitiveTokens } from "@/lib/crypto";
import {
  handleProviderResourceError,
  resolveProviderResourceContext,
  UpstreamUnauthorizedError,
} from "@/lib/oauth/route-helpers";
import { getValidSupabaseAccessToken } from "@/lib/oauth/supabase";
import { safeFetchJson } from "@/lib/oauth/token-manager";
import { normalizeProviderSourceConfig } from "@/lib/validators/source-config";

const SUPABASE_PROJECTS_ENDPOINT = "https://api.supabase.com/v1/projects";

export async function GET(request: NextRequest) {
  const ctx = await resolveProviderResourceContext(request, {
    provider: "supabase",
    providerLabel: "Supabase",
    getValidAccessToken: getValidSupabaseAccessToken,
  });
  if ("errorResponse" in ctx) {
    return ctx.errorResponse;
  }

  const sourceConfig = normalizeProviderSourceConfig(
    "supabase",
    ctx.account.sourceConfig
  ) as SupabaseSourceConfig;

  try {
    const { response, payload: rawPayload } = await safeFetchJson({
      url: SUPABASE_PROJECTS_ENDPOINT,
      init: {
        headers: {
          authorization: `Bearer ${ctx.accessToken}`,
          accept: "application/json",
        },
      },
      errorPrefix: "Gagal memuat daftar project Supabase",
    });

    if (response.status === 401) {
      throw new UpstreamUnauthorizedError(
        "Token Supabase tidak valid atau kedaluwarsa. Perlu taut ulang."
      );
    }

    const payload = rawPayload as
      | Array<{
          id?: string;
          ref?: string;
          name?: string;
          organization_id?: string;
          status?: string;
        }>
      | { message?: string; error?: string; error_description?: string }
      | null;

    if (!response.ok || !Array.isArray(payload)) {
      const errObj =
        payload && !Array.isArray(payload) ? payload : undefined;
      const detail =
        errObj?.error_description ??
        errObj?.message ??
        errObj?.error ??
        `HTTP ${response.status}`;
      throw new Error(
        redactSensitiveTokens(
          `Gagal memuat daftar project Supabase: ${detail}`
        )
      );
    }

    const projects = payload
      .map((item) => {
        const ref = (item.ref ?? item.id ?? "").trim();
        if (!ref) return null;
        const status =
          typeof item.status === "string" && item.status.trim()
            ? item.status.trim()
            : "UNKNOWN";
        const upper = status.toUpperCase();
        const isPaused =
          upper.includes("INACTIVE") || upper.includes("PAUSED");
        return {
          ref,
          name: item.name?.trim() || ref,
          organizationId:
            typeof item.organization_id === "string"
              ? item.organization_id
              : null,
          status,
          isPaused,
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);

    return NextResponse.json(
      {
        accountId: ctx.account.id,
        projects,
        selectedProjectRefs: sourceConfig.selected_supabase_project_refs,
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return handleProviderResourceError(err, {
      db: ctx.db,
      accountId: ctx.account.id,
      providerLabel: "Supabase",
      accessToken: ctx.accessToken,
    });
  }
}
