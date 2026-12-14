"use server";

import { revalidatePath } from "next/cache";
import { requireAuthUser, UnauthorizedError } from "@/lib/auth/guard";
import {
  dismissNudgeForUser,
  dismissNudgeSchema,
} from "@/lib/wellbeing/weekly-summary";
import type { ActionResult } from "@/types/contracts";

function safeRevalidateWeekly() {
  try {
    revalidatePath("/summary");
    revalidatePath("/summary/weekly");
  } catch {
    // Ignore outside Next.js request context (e.g. Vitest)
  }
}

export async function dismissNudgeAction(input: {
  signalDates: string[];
}): Promise<ActionResult<{ dismissedAt: string; signalDates: string[] }>> {
  const parsed = dismissNudgeSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Tanggal pengingat tidak valid.",
    };
  }

  try {
    const user = await requireAuthUser();
    const res = await dismissNudgeForUser(user.id, parsed.data.signalDates);
    safeRevalidateWeekly();
    return { ok: true, data: res };
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return { ok: false, error: "Sesi berakhir. Silakan masuk kembali." };
    }
    return {
      ok: false,
      error:
        err instanceof Error && err.message
          ? err.message
          : "Gagal menutup pengingat.",
    };
  }
}
