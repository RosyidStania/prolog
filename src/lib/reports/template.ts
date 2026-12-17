import { z } from "zod";
import type {
  ActivityCategory,
  ActivitySource,
  CustomFieldItem,
  ExportSheetColumn,
  ExportTemplateConfig,
} from "@/db/schema";

export const SYSTEM_TEMPLATE_VARIABLES = [
  "{{tanggal}}",
  "{{jam_mulai}}",
  "{{jam_selesai}}",
  "{{durasi_menit}}",
  "{{kategori}}",
  "{{sumber}}",
  "{{judul}}",
  "{{ringkasan}}",
  "{{dampak}}",
  "{{tautan_bukti}}",
] as const;

export type SystemTemplateVariable = (typeof SYSTEM_TEMPLATE_VARIABLES)[number];

export const CUSTOM_VARIABLE_RE = /^\{\{custom\.([a-z0-9_]{2,32})\}\}$/;
export const CUSTOM_FIELD_KEY_RE = /^[a-z0-9_]{2,32}$/;

export const CUSTOM_FIELD_PRESETS: ReadonlyArray<{
  key: string;
  label: string;
  placeholder: string;
}> = [
  { key: "id_anggota", label: "ID / Kode", placeholder: "USR-0123" },
  { key: "proyek", label: "Proyek / Program", placeholder: "Platform Web" },
  { key: "departemen", label: "Departemen / Unit", placeholder: "Engineering" },
  { key: "tim", label: "Tim", placeholder: "Core Product" },
  {
    key: "penanggung_jawab",
    label: "Penanggung Jawab",
    placeholder: "Nama Koordinator",
  },
];

export const customFieldItemSchema = z.object({
  key: z
    .string()
    .trim()
    .regex(
      CUSTOM_FIELD_KEY_RE,
      "Key variabel hanya boleh huruf kecil, angka, dan underscore (2–32 karakter)."
    ),
  label: z
    .string()
    .trim()
    .min(1, "Label header tidak boleh kosong.")
    .max(64, "Label header maksimal 64 karakter."),
  value: z
    .string()
    .trim()
    .max(200, "Nilai variabel maksimal 200 karakter."),
});

export const customFieldsArraySchema = z
  .array(customFieldItemSchema)
  .max(10, "Maksimal 10 variabel header kustom.")
  .refine(
    (items) => new Set(items.map((item) => item.key)).size === items.length,
    "Setiap key variabel header harus unik."
  );

export function isWhitelistedTemplateVariable(variable: string): boolean {
  if (
    (SYSTEM_TEMPLATE_VARIABLES as readonly string[]).includes(variable)
  ) {
    return true;
  }
  return CUSTOM_VARIABLE_RE.test(variable);
}

export const exportSheetColumnSchema = z.object({
  variable: z
    .string()
    .trim()
    .refine(
      isWhitelistedTemplateVariable,
      "Variabel kolom tidak termasuk dalam daftar resmi (whitelist)."
    ),
  label: z
    .string()
    .trim()
    .min(1, "Label kolom tidak boleh kosong.")
    .max(64, "Label kolom maksimal 64 karakter."),
  visible: z.boolean(),
  order: z.number().int().min(0).max(50),
});

export const exportTemplateSchema = z
  .object({
    header_fields: z
      .array(
        z
          .string()
          .trim()
          .regex(CUSTOM_FIELD_KEY_RE, "Key header field tidak valid.")
      )
      .max(10, "Maksimal 10 header fields aktif."),
    sheet_columns: z
      .array(exportSheetColumnSchema)
      .min(1, "Minimal satu kolom logbook harus tersedia.")
      .max(30, "Maksimal 30 kolom dalam template.")
      .refine(
        (cols) => cols.some((col) => col.visible),
        "Minimal satu kolom harus berstatus tampil (visible)."
      ),
  });

export const DEFAULT_EXPORT_TEMPLATE: ExportTemplateConfig = {
  header_fields: [],
  sheet_columns: [
    { variable: "{{tanggal}}", label: "Tanggal", visible: true, order: 0 },
    { variable: "{{jam_mulai}}", label: "Jam Mulai", visible: true, order: 1 },
    {
      variable: "{{jam_selesai}}",
      label: "Jam Selesai",
      visible: true,
      order: 2,
    },
    { variable: "{{kategori}}", label: "Kategori", visible: true, order: 3 },
    { variable: "{{sumber}}", label: "Sumber", visible: true, order: 4 },
    {
      variable: "{{judul}}",
      label: "Judul Aktivitas",
      visible: true,
      order: 5,
    },
    { variable: "{{ringkasan}}", label: "Ringkasan", visible: true, order: 6 },
    {
      variable: "{{dampak}}",
      label: "Dampak / Hasil",
      visible: true,
      order: 7,
    },
    {
      variable: "{{durasi_menit}}",
      label: "Durasi (Menit)",
      visible: true,
      order: 8,
    },
    {
      variable: "{{tautan_bukti}}",
      label: "Tautan Bukti",
      visible: true,
      order: 9,
    },
  ],
};

export function normalizeExportTemplate(
  raw: ExportTemplateConfig | null | undefined,
  customFields: readonly CustomFieldItem[] = []
): ExportTemplateConfig {
  const baseCols =
    raw?.sheet_columns && raw.sheet_columns.length > 0
      ? raw.sheet_columns
      : DEFAULT_EXPORT_TEMPLATE.sheet_columns;

  const existingVarSet = new Set(baseCols.map((c) => c.variable));
  const mergedCols: ExportSheetColumn[] = baseCols.map((col, idx) => ({
    ...col,
    order: typeof col.order === "number" ? col.order : idx,
  }));

  // Ensure all active custom fields are available as selectable template columns
  for (const field of customFields) {
    const varName = `{{custom.${field.key}}}`;
    if (!existingVarSet.has(varName)) {
      mergedCols.push({
        variable: varName,
        label: field.label,
        visible: false,
        order: mergedCols.length,
      });
      existingVarSet.add(varName);
    }
  }

  mergedCols.sort((a, b) => a.order - b.order);

  const validFieldKeys = new Set(customFields.map((f) => f.key));
  const headerFields = raw
    ? raw.header_fields.filter((key) => validFieldKeys.has(key))
    : customFields.map((f) => f.key);

  return {
    header_fields: headerFields,
    sheet_columns: mergedCols.map((col, idx) => ({ ...col, order: idx })),
  };
}

export type LogbookGroupingMode = "split" | "grouped";
export type LogbookSortField = "date" | "time" | "duration" | "category" | "title";
export type LogbookSortDir = "asc" | "desc";

export interface LogbookActivityItem {
  id: string;
  title: string;
  timeLabel: string;
  startedAtIso: string;
  source: ActivitySource;
  platformLabel?: string;
  externalUrl: string | null;
}

export interface LogbookEvidenceLink {
  label: string;
  url: string;
}

export interface LogbookEntryRow {
  id: string;
  workDate: string;
  startTime: string;
  endTime: string;
  durationMinutes: number;
  category: ActivityCategory;
  source: ActivitySource;
  platformLabels?: string[];
  title: string;
  summary: string;
  impactNote: string | null;
  evidenceUrl: string | null;
  accountLabels: string[];
  linkedAccountIds: string[];
  itemTitles?: string[];
  startedAtIso?: string | null;
  endedAtIso?: string | null;
  activityItems?: LogbookActivityItem[];
  isWrapped?: boolean;
  categories?: ActivityCategory[];
  sources?: ActivitySource[];
  evidenceUrls?: LogbookEvidenceLink[];
  wrappedEntries?: LogbookEntryRow[];
}

export const CATEGORY_DISPLAY: Record<ActivityCategory, string> = {
  coding: "Coding",
  meeting: "Rapat",
  document: "Dokumen",
  deployment: "Deployment",
  planning: "Perencanaan",
  manual: "Manual",
};

export const SOURCE_DISPLAY: Record<ActivitySource, string> = {
  github: "GitHub",
  calendar: "Calendar",
  drive: "Google Drive",
  vercel: "Vercel",
  supabase: "Supabase",
  jira: "Jira",
  zoom: "Zoom",
  extension: "Extension",
  manual: "Manual",
};

const GOOGLE_DOCS_MIME = "application/vnd.google-apps.document";
const GOOGLE_SHEETS_MIME = "application/vnd.google-apps.spreadsheet";

/**
 * Resolves a human-readable platform label from an activity's source and optional metadata
 * (e.g. `Google Meet` / `Zoom` for Calendar, `Google Docs` / `Google Sheets` for Drive).
 */
export function resolvePlatformDisplayLabel(
  source: ActivitySource,
  rawMetadata?: Record<string, unknown> | null
): string {
  if (source === "github" && rawMetadata?.kind === "deployment") {
    return "GitHub Deploy";
  }

  if (source === "calendar" && rawMetadata) {
    if (rawMetadata.meeting_platform === "google_meet") {
      return "Google Meet";
    }
    if (rawMetadata.meeting_platform === "zoom") {
      return "Zoom";
    }
  }

  if (source === "drive" && rawMetadata) {
    const docKind =
      typeof rawMetadata.doc_kind === "string" ? rawMetadata.doc_kind : "";
    const mimeType =
      typeof rawMetadata.mime_type === "string"
        ? rawMetadata.mime_type
        : typeof rawMetadata.mimeType === "string"
          ? rawMetadata.mimeType
          : "";
    if (docKind === "google_docs" || mimeType === GOOGLE_DOCS_MIME) {
      return "Google Docs";
    }
    if (docKind === "google_sheets" || mimeType === GOOGLE_SHEETS_MIME) {
      return "Google Sheets";
    }
  }

  return SOURCE_DISPLAY[source] ?? source;
}

const SYSTEM_RESOLVER_MAP = new Map<
  SystemTemplateVariable,
  (entry: LogbookEntryRow) => string
>([
  ["{{tanggal}}", (e) => e.workDate],
  ["{{jam_mulai}}", (e) => e.startTime || "—"],
  ["{{jam_selesai}}", (e) => e.endTime || "—"],
  ["{{durasi_menit}}", (e) => String(e.durationMinutes)],
  [
    "{{kategori}}",
    (e) =>
      e.categories && e.categories.length > 1
        ? e.categories.map((c) => CATEGORY_DISPLAY[c] ?? c).join(", ")
        : (CATEGORY_DISPLAY[e.category] ?? e.category),
  ],
  [
    "{{sumber}}",
    (e) =>
      e.platformLabels && e.platformLabels.length > 0
        ? e.platformLabels.join(", ")
        : e.sources && e.sources.length > 1
          ? e.sources.map((s) => SOURCE_DISPLAY[s] ?? s).join(", ")
          : (SOURCE_DISPLAY[e.source] ?? e.source),
  ],
  ["{{judul}}", (e) => e.title],
  [
    "{{ringkasan}}",
    (e) => {
      if (e.isWrapped) {
        return e.summary;
      }
      if (
        e.itemTitles &&
        e.itemTitles.length > 1 &&
        !e.summary.includes(e.itemTitles[0])
      ) {
        return `${e.summary}: ${e.itemTitles.join("; ")}`;
      }
      return e.summary;
    },
  ],
  ["{{dampak}}", (e) => e.impactNote ?? "—"],
  ["{{tautan_bukti}}", (e) => e.evidenceUrl ?? ""],
]);

/**
 * Validates that a candidate external URL strictly uses `http:` or `https:`.
 */
export function sanitizeHttpUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "http:" || parsed.protocol === "https:"
      ? parsed.toString()
      : null;
  } catch {
    return null;
  }
}

/**
 * Deterministic whitelist resolver (zero eval) for both DataTable and ExcelJS.
 */
export function resolveTemplateCellValue(
  variable: string,
  entry: LogbookEntryRow,
  customFieldsMap: ReadonlyMap<string, string>
): string {
  const sysResolver = SYSTEM_RESOLVER_MAP.get(variable as SystemTemplateVariable);
  if (sysResolver) {
    return sysResolver(entry);
  }

  const customMatch = variable.match(CUSTOM_VARIABLE_RE);
  if (customMatch) {
    return customFieldsMap.get(customMatch[1]) ?? "";
  }

  return "";
}

/**
 * Generates a unique, schema-safe custom field key (`[a-z0-9_]{2,32}`) from a human label.
 */
export function slugifyCustomFieldKey(
  label: string,
  existingKeys?: ReadonlySet<string>,
  fallbackIndex = 1
): string {
  const baseSlug = label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 28)
    .replace(/_+$/g, "");

  const base =
    baseSlug.length >= 2 ? baseSlug : `info_${Math.max(1, fallbackIndex)}`;

  if (!existingKeys || !existingKeys.has(base)) {
    return base;
  }

  let suffix = 2;
  while (suffix < 100) {
    const suffixStr = `_${suffix}`;
    const candidate = `${base.slice(0, 32 - suffixStr.length)}${suffixStr}`;
    if (!existingKeys.has(candidate)) {
      return candidate;
    }
    suffix += 1;
  }
  return `info_${Date.now().toString(36).slice(-6)}`;
}

const VARIABLE_DESCRIPTION_MAP: Record<SystemTemplateVariable, string> = {
  "{{tanggal}}": "Tanggal otomatis",
  "{{jam_mulai}}": "Jam mulai",
  "{{jam_selesai}}": "Jam selesai",
  "{{durasi_menit}}": "Angka durasi (menit)",
  "{{kategori}}": "Kategori aktivitas",
  "{{sumber}}": "Sumber pencatatan",
  "{{judul}}": "Judul aktivitas",
  "{{ringkasan}}": "Ringkasan aktivitas",
  "{{dampak}}": "Catatan dampak/hasil",
  "{{tautan_bukti}}": "Tautan bukti (URL)",
};

/**
 * Returns a student-friendly Indonesian label for a template column variable.
 */
export function describeTemplateVariable(
  variable: string,
  customFields: readonly CustomFieldItem[] = []
): string {
  const sys = VARIABLE_DESCRIPTION_MAP[variable as SystemTemplateVariable];
  if (sys) return sys;

  const customMatch = variable.match(CUSTOM_VARIABLE_RE);
  if (customMatch) {
    const found = customFields.find((f) => f.key === customMatch[1]);
    return found?.label ? `Info Header: ${found.label}` : "Info Header";
  }

  return "Kolom laporan";
}
