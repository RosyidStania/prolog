import { createHash } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getRequestAuthUser } from "@/lib/auth/guard";
import { redactErrorMessage } from "@/lib/oauth/route-helpers";
import { upsertSupabaseLinkedAccount } from "@/lib/oauth/supabase";
import { safeFetchJson } from "@/lib/oauth/token-manager";
import {
  fetchVercelUser,
  upsertVercelLinkedAccount,
} from "@/lib/oauth/vercel";
import { pathSafeIdSchema } from "@/lib/validators/source-config";

const SUPABASE_PROJECTS_ENDPOINT = "https://api.supabase.com/v1/projects";

const connectTokenSchema = z.object({
  provider: z.enum(["vercel", "supabase"]),
  token: z
    .string()
    .trim()
    .min(8, "Token minimal 8 karakter.")
    .max(512, "Token maksimal 512 karakter."),
  accountLabel: z.string().trim().min(1).max(120).optional(),
  teamId: pathSafeIdSchema.nullable().optional(),
});

function redactTokenMessage(raw: string, submittedToken: string): string {
  return redactErrorMessage(raw, [submittedToken]);
}

export async function POST(request: NextRequest) {
  const user = await getRequestAuthUser(request);
  if (!user) {
    return NextResponse.json(
      { error: "Sesi tidak valid atau telah berakhir." },
      { status: 401 }
    );
  }

  const rawBody = await request.json().catch(() => null);
  const parsed = connectTokenSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          parsed.error.issues[0]?.message ?? "Payload token tidak valid.",
      },
      { status: 400 }
    );
  }

  const { provider, token, accountLabel, teamId } = parsed.data;

  if (provider === "vercel") {
    let vercelUser: Awaited<ReturnType<typeof fetchVercelUser>>;
    try {
      vercelUser = await fetchVercelUser(token);
    } catch (err) {
      const rawMsg =
        err instanceof Error ? err.message : "Token Vercel tidak valid.";
      return NextResponse.json(
        { error: redactTokenMessage(rawMsg, token) },
        { status: 401, headers: { "Cache-Control": "no-store" } }
      );
    }

    const saved = await upsertVercelLinkedAccount({
      userId: user.id,
      providerUserId: vercelUser.id,
      accountLabel: accountLabel ?? vercelUser.username,
      accessToken: token,
      refreshToken: null,
      expiresAt: null,
      scopes: [],
      teamId: teamId !== undefined ? teamId : vercelUser.defaultTeamId,
    });

    return NextResponse.json(
      { account: saved },
      { status: 201, headers: { "Cache-Control": "no-store" } }
    );
  }

  try {
    const { response, payload: rawPayload } = await safeFetchJson({
      url: SUPABASE_PROJECTS_ENDPOINT,
      init: {
        headers: {
          authorization: `Bearer ${token}`,
          accept: "application/json",
        },
      },
      errorPrefix: "Gagal memvalidasi token Supabase",
    });

    const payload = rawPayload as
      | Array<{
          id?: string;
          ref?: string;
          organization_id?: string;
          name?: string;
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
      const status =
        response.status === 401 || response.status === 403 ? 401 : 400;
      return NextResponse.json(
        {
          error: redactTokenMessage(
            `Token Supabase ditolak: ${detail}`,
            token
          ),
        },
        { status, headers: { "Cache-Control": "no-store" } }
      );
    }

    const orgId = payload
      .find(
        (item) =>
          typeof item.organization_id === "string" &&
          item.organization_id.trim().length > 0
      )
      ?.organization_id?.trim();
    const firstProjectName = payload
      .find(
        (item) => typeof item.name === "string" && item.name.trim().length > 0
      )
      ?.name?.trim();
    const tokenFingerprint = createHash("sha256")
      .update(token)
      .digest("hex")
      .slice(0, 16);

    const saved = await upsertSupabaseLinkedAccount({
      userId: user.id,
      providerUserId: orgId ?? `pat-${tokenFingerprint}`,
      accountLabel:
        accountLabel ??
        (firstProjectName
          ? `Supabase (${firstProjectName})`
          : "Supabase Personal Token"),
      accessToken: token,
      refreshToken: null,
      expiresAt: null,
      scopes: [],
    });

    return NextResponse.json(
      { account: saved },
      { status: 201, headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    const rawMsg =
      err instanceof Error ? err.message : "Gagal memvalidasi token Supabase.";
    return NextResponse.json(
      { error: redactTokenMessage(rawMsg, token) },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }
}
