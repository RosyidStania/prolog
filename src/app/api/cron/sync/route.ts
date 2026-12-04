import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { runCronSyncBatch } from "@/lib/sync/orchestrator";

const cronRequestSchema = z
  .object({
    limit: z.number().int().min(1).max(5).optional(),
  })
  .optional();

function verifyBearerCronSecret(authHeader: string | null): boolean {
  const configuredSecret = process.env.CRON_SECRET?.trim();
  if (!configuredSecret || !authHeader) {
    return false;
  }

  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    return false;
  }

  const providedDigest = createHash("sha256").update(match[1].trim()).digest();
  const expectedDigest = createHash("sha256").update(configuredSecret).digest();
  return timingSafeEqual(providedDigest, expectedDigest);
}

export async function POST(request: NextRequest) {
  if (!verifyBearerCronSecret(request.headers.get("authorization"))) {
    return NextResponse.json(
      { error: "Unauthorized cron invocation." },
      { status: 401 }
    );
  }

  let rawBody: unknown = undefined;
  const contentLength = request.headers.get("content-length");
  if (contentLength !== "0") {
    const text = await request.text().catch(() => "");
    if (text.trim()) {
      try {
        rawBody = JSON.parse(text);
      } catch {
        return NextResponse.json(
          { error: "Invalid JSON payload." },
          { status: 400 }
        );
      }
    }
  }

  const parsed = cronRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid cron request parameters.", issues: parsed.error.issues },
      { status: 400 }
    );
  }

  const summary = await runCronSyncBatch({
    limit: parsed.data?.limit,
  });

  return NextResponse.json({
    ok: true,
    ...summary,
  });
}
