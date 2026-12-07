"use server";

import { revalidatePath } from "next/cache";
import type { CustomFieldItem, ExportTemplateConfig } from "@/db/schema";
import { requireAuthUser, UnauthorizedError } from "@/lib/auth/guard";
import {
  resetExportTemplateForUser,
  saveCustomFieldsForUser,
  saveExportTemplateForUser,
  saveProdiFormatForUser,
} from "@/lib/reports/service";
import type { ActionResult } from "@/types/contracts";

function safeRevalidateReportsAndSettings() {
  try {
    revalidatePath("/reports");
    revalidatePath("/settings/internship");
  } catch {
    // Ignore outside Next.js request context (e.g. Vitest)
  }
}

function handleActionError<T>(err: unknown, fallback: string): ActionResult<T> {
  if (err instanceof UnauthorizedError) {
    return { ok: false, error: "Sesi berakhir. Silakan masuk kembali." };
  }
  return {
    ok: false,
    error: err instanceof Error && err.message ? err.message : fallback,
  };
}

export async function saveExportTemplateAction(input: {
  template: ExportTemplateConfig;
}): Promise<ActionResult<ExportTemplateConfig>> {
  try {
    const user = await requireAuthUser();
    const saved = await saveExportTemplateForUser(user.id, input.template);
    safeRevalidateReportsAndSettings();
    return { ok: true, data: saved };
  } catch (err) {
    return handleActionError(err, "Gagal menyimpan format laporan prodi.");
  }
}

export async function resetExportTemplateAction(): Promise<
  ActionResult<ExportTemplateConfig>
> {
  try {
    const user = await requireAuthUser();
    const reset = await resetExportTemplateForUser(user.id);
    safeRevalidateReportsAndSettings();
    return { ok: true, data: reset };
  } catch (err) {
    return handleActionError(err, "Gagal mereset format laporan prodi.");
  }
}

export async function saveCustomFieldsAction(input: {
  customFields: CustomFieldItem[];
}): Promise<ActionResult<CustomFieldItem[]>> {
  try {
    const user = await requireAuthUser();
    const saved = await saveCustomFieldsForUser(user.id, input.customFields);
    safeRevalidateReportsAndSettings();
    return { ok: true, data: saved };
  } catch (err) {
    return handleActionError(
      err,
      "Gagal menyimpan informasi header program studi."
    );
  }
}

export async function saveProdiFormatAction(input: {
  customFields: CustomFieldItem[];
  template: ExportTemplateConfig;
}): Promise<
  ActionResult<{
    customFields: CustomFieldItem[];
    exportTemplate: ExportTemplateConfig;
  }>
> {
  try {
    const user = await requireAuthUser();
    const saved = await saveProdiFormatForUser(user.id, input);
    safeRevalidateReportsAndSettings();
    return { ok: true, data: saved };
  } catch (err) {
    return handleActionError(err, "Gagal menyimpan format laporan prodi.");
  }
}
