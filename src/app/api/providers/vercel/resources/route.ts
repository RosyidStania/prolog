import { NextResponse, type NextRequest } from "next/server";
import type { VercelSourceConfig } from "@/db";
import { isDemoLinkedAccount } from "@/lib/auth/demo";
import { redactSensitiveTokens } from "@/lib/crypto";
import {
  handleProviderResourceError,
  resolveProviderResourceContext,
  UpstreamUnauthorizedError,
} from "@/lib/oauth/route-helpers";
import { safeFetchJson } from "@/lib/oauth/token-manager";
import { getValidVercelAccessToken } from "@/lib/oauth/vercel";
import { normalizeProviderSourceConfig } from "@/lib/validators/source-config";

const VERCEL_PROJECTS_ENDPOINT = "https://api.vercel.com/v9/projects";

export async function GET(request: NextRequest) {
  const ctx = await resolveProviderResourceContext(request, {
    provider: "vercel",
    providerLabel: "Vercel",
    getValidAccessToken: getValidVercelAccessToken,
  });
  if ("errorResponse" in ctx) {
    return ctx.errorResponse;
  }

  const sourceConfig = normalizeProviderSourceConfig(
    "vercel",
    ctx.account.sourceConfig
  ) as VercelSourceConfig;

  if (
    ctx.account.providerUserId &&
    isDemoLinkedAccount(ctx.account.providerUserId)
  ) {
    return NextResponse.json(
      {
        accountId: ctx.account.id,
        teamId: sourceConfig.team_id ?? null,
        projects: [
          {
            id: "prj_prolog_web",
            name: "prolog-web",
            framework: "nextjs",
            updatedAt: 1796374800000,
          },
          {
            id: "prj_prolog_api",
            name: "prolog-api",
            framework: "nextjs",
            updatedAt: 1796315400000,
          },
        ],
        selectedProjectIds: sourceConfig.selected_vercel_project_ids,
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  }

  const url = new URL(VERCEL_PROJECTS_ENDPOINT);
  const teamId = sourceConfig.team_id?.trim() || null;
  if (teamId) {
    url.searchParams.set("teamId", teamId);
  }

  try {
    const { response, payload: rawPayload } = await safeFetchJson({
      url: url.toString(),
      init: {
        headers: {
          authorization: `Bearer ${ctx.accessToken}`,
          accept: "application/json",
        },
      },
      errorPrefix: "Gagal memuat daftar project Vercel",
    });

    if (response.status === 401) {
      throw new UpstreamUnauthorizedError(
        "Token Vercel tidak valid atau kedaluwarsa. Perlu taut ulang."
      );
    }

    const payload = rawPayload as
      | {
          projects?: Array<{
            id?: string;
            name?: string;
            framework?: string | null;
            updatedAt?: number;
          }>;
          error?: { message?: string } | string;
          message?: string;
        }
      | Array<{
          id?: string;
          name?: string;
          framework?: string | null;
          updatedAt?: number;
        }>
      | null;

    const rawProjects = Array.isArray(payload)
      ? payload
      : Array.isArray(payload?.projects)
        ? payload.projects
        : null;

    if (!response.ok || !rawProjects) {
      const errObj =
        payload && !Array.isArray(payload) ? payload : undefined;
      const errText =
        typeof errObj?.error === "object" && errObj.error !== null
          ? errObj.error.message
          : typeof errObj?.error === "string"
            ? errObj.error
            : errObj?.message;
      throw new Error(
        redactSensitiveTokens(
          `Gagal memuat daftar project Vercel: ${errText ?? `HTTP ${response.status}`}`
        )
      );
    }

    const projects = rawProjects
      .filter((p) => typeof p.id === "string" && p.id.trim().length > 0)
      .map((p) => ({
        id: String(p.id),
        name: p.name?.trim() || String(p.id),
        framework: typeof p.framework === "string" ? p.framework : null,
        updatedAt: typeof p.updatedAt === "number" ? p.updatedAt : null,
      }));

    return NextResponse.json(
      {
        accountId: ctx.account.id,
        teamId,
        projects,
        selectedProjectIds: sourceConfig.selected_vercel_project_ids,
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return handleProviderResourceError(err, {
      db: ctx.db,
      accountId: ctx.account.id,
      providerLabel: "Vercel",
      accessToken: ctx.accessToken,
    });
  }
}
