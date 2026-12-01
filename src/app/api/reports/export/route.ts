import { NextResponse } from "next/server";
import { z } from "zod";

const exportRequestSchema = z
  .object({
    periodStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    periodEnd: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    title: z.string().min(1).max(140).optional(),
  })
  .refine((data) => data.periodStart <= data.periodEnd, {
    message: "periodStart must be on or before periodEnd",
    path: ["periodEnd"],
  });

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const parsed = exportRequestSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid export payload", issues: parsed.error.issues },
      { status: 400 }
    );
  }

  return NextResponse.json(
    {
      error:
        "Google Docs + Sheets export job akan diaktifkan pada Sprint 4 dengan incremental scope consent.",
      requestedRange: {
        periodStart: parsed.data.periodStart,
        periodEnd: parsed.data.periodEnd,
      },
    },
    { status: 501 }
  );
}
