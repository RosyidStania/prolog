"use server";

import { revalidatePath } from "next/cache";
import { requireAuthUser, UnauthorizedError } from "@/lib/auth/guard";
import {
  acceptAllPendingDraftsForDate,
  acceptAllPendingDraftsForUser,
  acceptDraftForUser,
  createManualActivityForUser,
  createManualActivitySchema,
  draftIdSchema,
  groupingModeSchema,
  setDraftStatusForUser,
  toggleDraftGroupingModeForUser,
  updateDraftForUser,
  updateDraftSchema,
  workDateSchema,
  type RichDraftEntryDTO,
} from "@/lib/drafts/service";
import type {
  ActionResult,
  ActivityCategory,
  DraftEntryDTO,
  DraftGroupingMode,
} from "@/types/contracts";

function safeRevalidateDraftRoutes() {
  try {
    revalidatePath("/drafts/today");
    revalidatePath("/summary");
    revalidatePath("/summary/weekly");
    revalidatePath("/reports");
  } catch {
    // Ignore when executed outside Next.js request context (e.g. Vitest)
  }
}

function handleActionError<T>(err: unknown, fallbackMessage: string): ActionResult<T> {
  if (err instanceof UnauthorizedError) {
    return { ok: false, error: "Sesi berakhir. Silakan masuk kembali." };
  }
  return {
    ok: false,
    error: err instanceof Error && err.message ? err.message : fallbackMessage,
  };
}

export async function acceptDraftAction(input: {
  draftId: string;
}): Promise<ActionResult<DraftEntryDTO>> {
  const parsed = draftIdSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "ID draf tidak valid.",
    };
  }

  try {
    const user = await requireAuthUser();
    const updated = await acceptDraftForUser(user.id, parsed.data.draftId);
    if (!updated) {
      return { ok: false, error: "Draf tidak ditemukan." };
    }
    safeRevalidateDraftRoutes();
    return { ok: true, data: updated };
  } catch (err) {
    return handleActionError(err, "Gagal menerima draf.");
  }
}

export async function acceptAllDraftsAction(input: {
  workDate: string;
}): Promise<ActionResult<{ acceptedIds: string[]; count: number }>> {
  const parsed = workDateSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Tanggal kerja tidak valid.",
    };
  }

  try {
    const user = await requireAuthUser();
    const data = await acceptAllPendingDraftsForDate(
      user.id,
      parsed.data.workDate
    );
    safeRevalidateDraftRoutes();
    return { ok: true, data };
  } catch (err) {
    return handleActionError(err, "Gagal menerima semua draf.");
  }
}

export async function acceptAllHistoryDraftsAction(): Promise<
  ActionResult<{ acceptedIds: string[]; count: number; dateCount: number }>
> {
  try {
    const user = await requireAuthUser();
    const data = await acceptAllPendingDraftsForUser(user.id);
    safeRevalidateDraftRoutes();
    return { ok: true, data };
  } catch (err) {
    return handleActionError(err, "Gagal menerima semua draf riwayat.");
  }
}

export async function updateDraftAction(input: {
  draftId: string;
  title?: string;
  summary?: string;
  impactNote?: string | null;
  durationMinutes?: number;
}): Promise<ActionResult<DraftEntryDTO>> {
  const parsed = updateDraftSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Data pembaruan tidak valid.",
    };
  }

  try {
    const user = await requireAuthUser();
    const updated = await updateDraftForUser(user.id, parsed.data);
    if (!updated) {
      return { ok: false, error: "Draf tidak ditemukan." };
    }
    safeRevalidateDraftRoutes();
    return { ok: true, data: updated };
  } catch (err) {
    return handleActionError(err, "Gagal menyimpan perubahan draf.");
  }
}

export async function dismissDraftAction(input: {
  draftId: string;
}): Promise<ActionResult<DraftEntryDTO>> {
  const parsed = draftIdSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "ID draf tidak valid.",
    };
  }

  try {
    const user = await requireAuthUser();
    const updated = await setDraftStatusForUser(
      user.id,
      parsed.data.draftId,
      "dismissed"
    );
    if (!updated) {
      return { ok: false, error: "Draf tidak ditemukan." };
    }
    safeRevalidateDraftRoutes();
    return { ok: true, data: updated };
  } catch (err) {
    return handleActionError(err, "Gagal membuang draf.");
  }
}

export async function restoreDraftAction(input: {
  draftId: string;
}): Promise<ActionResult<DraftEntryDTO>> {
  const parsed = draftIdSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "ID draf tidak valid.",
    };
  }

  try {
    const user = await requireAuthUser();
    const updated = await setDraftStatusForUser(
      user.id,
      parsed.data.draftId,
      "pending"
    );
    if (!updated) {
      return { ok: false, error: "Draf tidak ditemukan." };
    }
    safeRevalidateDraftRoutes();
    return { ok: true, data: updated };
  } catch (err) {
    return handleActionError(err, "Gagal mengembalikan draf.");
  }
}

export async function createManualActivityAction(input: {
  title: string;
  durationMinutes: number;
  category?: ActivityCategory;
  status?: "pending" | "accepted";
  startTime?: string;
  endTime?: string;
  impactNote?: string | null;
  workDate?: string;
}): Promise<ActionResult<RichDraftEntryDTO>> {
  const parsed = createManualActivitySchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Input aktivitas tidak valid.",
    };
  }

  try {
    const user = await requireAuthUser();
    const created = await createManualActivityForUser(user.id, parsed.data);
    safeRevalidateDraftRoutes();
    return { ok: true, data: created };
  } catch (err) {
    return handleActionError(err, "Gagal menambahkan aktivitas manual.");
  }
}

export async function toggleDraftGroupingModeAction(input: {
  mode: DraftGroupingMode;
}): Promise<ActionResult<{ mode: DraftGroupingMode }>> {
  const parsed = groupingModeSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Mode pengelompokan tidak valid.",
    };
  }

  try {
    const user = await requireAuthUser();
    const res = await toggleDraftGroupingModeForUser(user.id, parsed.data.mode);
    safeRevalidateDraftRoutes();
    return { ok: true, data: res };
  } catch (err) {
    return handleActionError(err, "Gagal mengubah mode pengelompokan.");
  }
}
