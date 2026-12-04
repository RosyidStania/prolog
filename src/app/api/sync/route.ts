import { NextResponse } from "next/server";
import { z } from "zod";
import type { SyncSource, SyncTriggerResponse } from "@/types/contracts";

const syncRequestSchema = z.object({
  sources: z
    .array(z.enum(["github", "calendar", "drive"]))
    .min(1)
    .default(["github", "calendar"]),
});

export async function GET() {
  const sources: SyncSource[] = ["github", "calendar"];
  return NextResponse.json({
    syncStates: sources.map((source) => ({
      source,
      status: "idle",
      lastSyncedAt: null,
      errorMessage: null,
    })),
  });
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  const parsed = syncRequestSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid sync request payload", issues: parsed.error.issues },
      { status: 400 }
    );
  }

  const response: SyncTriggerResponse = {
    accepted: false,
    sources: parsed.data.sources,
    syncStates: parsed.data.sources.map((source) => ({
      source,
      status: "idle",
      lastSyncedAt: null,
      errorMessage: null,
    })),
    message:
      "Orchestrator sync (GitHub, Calendar) akan diaktifkan pada Sprint 2B.",
  };

  return NextResponse.json(response, { status: 501 });
}
