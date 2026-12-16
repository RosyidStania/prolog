import ExcelJS from "exceljs";
import type { CustomFieldItem, ExportTemplateConfig } from "@/db/schema";
import { getSanitizedEvidenceLinks } from "@/lib/reports/grouping";
import {
  isWhitelistedTemplateVariable,
  normalizeExportTemplate,
  resolveTemplateCellValue,
  type LogbookEntryRow,
} from "@/lib/reports/template";

export interface ExcelInternshipHeader {
  studentName: string;
  companyName: string;
  position: string;
  supervisorName: string | null;
  startDate: string;
  endDate: string;
}

export interface BuildLogbookWorkbookInput {
  reportTitle: string;
  periodStart: string;
  periodEnd: string;
  internship: ExcelInternshipHeader | null;
  customFields: readonly CustomFieldItem[];
  exportTemplate: ExportTemplateConfig | null | undefined;
  entries: readonly LogbookEntryRow[];
}

/**
 * Deterministically builds an `.xlsx` workbook via ExcelJS using a strict
 * variable whitelist (zero `eval`, zero raw code diff or document contents).
 */
export async function buildInternshipLogbookWorkbook(
  input: BuildLogbookWorkbookInput
): Promise<Buffer> {
  const template = normalizeExportTemplate(
    input.exportTemplate,
    input.customFields
  );

  const visibleColumns = [...template.sheet_columns]
    .sort((a, b) => a.order - b.order)
    .filter((col) => col.visible);

  if (visibleColumns.length === 0) {
    throw new Error("Minimal satu kolom harus berstatus tampil.");
  }

  for (const col of visibleColumns) {
    if (!isWhitelistedTemplateVariable(col.variable)) {
      throw new Error(
        `Variabel kolom "${col.variable}" tidak termasuk whitelist resmi.`
      );
    }
  }

  const customFieldsMap = new Map<string, string>();
  const customFieldByKey = new Map<string, CustomFieldItem>();
  for (const field of input.customFields) {
    customFieldsMap.set(field.key, field.value);
    customFieldByKey.set(field.key, field);
  }

  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Prolog — Internship Activity Log";
  workbook.created = new Date();

  const sheet = workbook.addWorksheet("Logbook Magang", {
    views: [{ state: "frozen", ySplit: 0 }],
  });

  // 1. Profile & Custom Header Block
  const titleRow = sheet.addRow([input.reportTitle]);
  titleRow.font = { bold: true, size: 14, color: { argb: "FF18181B" } };
  titleRow.height = 24;

  const headerPairs: Array<[string, string]> = [
    ["Nama Mahasiswa", input.internship?.studentName ?? "-"],
    ["Instansi / Perusahaan", input.internship?.companyName ?? "-"],
    ["Posisi Magang", input.internship?.position ?? "-"],
    [
      "Periode Magang",
      input.internship
        ? `${input.internship.startDate} s/d ${input.internship.endDate}`
        : "-",
    ],
    ["Pembimbing", input.internship?.supervisorName ?? "-"],
    ["Periode Laporan", `${input.periodStart} s/d ${input.periodEnd}`],
  ];

  for (const key of template.header_fields) {
    const field = customFieldByKey.get(key);
    if (field) {
      headerPairs.push([field.label, field.value || "-"]);
    }
  }

  for (const [label, value] of headerPairs) {
    const row = sheet.addRow([label, value]);
    row.getCell(1).font = { bold: true, size: 10, color: { argb: "FF52525B" } };
    row.getCell(2).font = { size: 10, color: { argb: "FF18181B" } };
  }

  // Blank separator row
  sheet.addRow([]);

  // 2. Logbook Table Header
  const tableHeaderRow = sheet.addRow(visibleColumns.map((col) => col.label));
  tableHeaderRow.height = 22;
  tableHeaderRow.eachCell((cell) => {
    cell.font = { bold: true, size: 10, color: { argb: "FF18181B" } };
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FFF4F4F5" },
    };
    cell.border = {
      top: { style: "thin", color: { argb: "FFD4D4D8" } },
      bottom: { style: "thin", color: { argb: "FFD4D4D8" } },
      left: { style: "thin", color: { argb: "FFE4E4E7" } },
      right: { style: "thin", color: { argb: "FFE4E4E7" } },
    };
    cell.alignment = { vertical: "middle", horizontal: "left", wrapText: true };
  });

  // Track max text width per column (clamped 12..50)
  const colMaxLengths = visibleColumns.map((col) => col.label.length);

  // 3. Logbook Data Rows (Accepted drafts only)
  for (const entry of input.entries) {
    const rowValues = visibleColumns.map((col, idx) => {
      if (col.variable === "{{durasi_menit}}") {
        colMaxLengths[idx] = Math.max(
          colMaxLengths[idx],
          String(entry.durationMinutes).length
        );
        return Number(entry.durationMinutes);
      }

      const textVal = resolveTemplateCellValue(
        col.variable,
        entry,
        customFieldsMap
      );
      const validLinks = getSanitizedEvidenceLinks(entry);
      const evidenceLabelLen =
        validLinks.length > 1
          ? `Buka Bukti (${validLinks.length})`.length
          : "Buka Bukti".length;
      colMaxLengths[idx] = Math.max(
        colMaxLengths[idx],
        col.variable === "{{tautan_bukti}}" && validLinks.length > 0
          ? evidenceLabelLen
          : textVal.length
      );
      return textVal;
    });

    const dataRow = sheet.addRow(rowValues);

    visibleColumns.forEach((col, colIdx) => {
      const cell = dataRow.getCell(colIdx + 1);
      cell.border = {
        bottom: { style: "thin", color: { argb: "FFE4E4E7" } },
        left: { style: "thin", color: { argb: "FFF4F4F5" } },
        right: { style: "thin", color: { argb: "FFF4F4F5" } },
      };

      if (col.variable === "{{durasi_menit}}") {
        cell.numFmt = "0";
        cell.alignment = { vertical: "top", horizontal: "right" };
      } else if (col.variable === "{{tautan_bukti}}") {
        const validLinks = getSanitizedEvidenceLinks(entry);
        const primaryUrl = validLinks[0]?.url ?? null;

        if (primaryUrl) {
          cell.value = {
            text:
              validLinks.length > 1
                ? `Buka Bukti (${validLinks.length})`
                : "Buka Bukti",
            hyperlink: primaryUrl,
          };
          if (validLinks.length > 1) {
            cell.note = validLinks
              .map((link) => `${link.label}: ${link.url}`)
              .join("\n");
          }
          cell.font = {
            size: 10,
            color: { argb: "FF2563EB" },
            underline: true,
          };
        } else {
          cell.value = "-";
        }
        cell.alignment = { vertical: "top", horizontal: "left" };
      } else {
        cell.font = { size: 10, color: { argb: "FF18181B" } };
        cell.alignment = {
          vertical: "top",
          horizontal: "left",
          wrapText: true,
        };
      }
    });
  }

  // 4. Bottom Summary Row (Total Entries & Total Duration)
  sheet.addRow([]);
  const totalMinutes = input.entries.reduce(
    (sum, entry) => sum + entry.durationMinutes,
    0
  );
  const totalHoursDecimal = (totalMinutes / 60).toFixed(1);
  const summaryValues = new Array(visibleColumns.length).fill("");
  summaryValues[0] = `Total Entri: ${input.entries.length}`;
  const durationColIdx = visibleColumns.findIndex(
    (c) => c.variable === "{{durasi_menit}}"
  );
  if (durationColIdx >= 0) {
    summaryValues[durationColIdx] = `${totalMinutes} mnt (${totalHoursDecimal} jam)`;
  } else if (summaryValues.length > 1) {
    summaryValues[1] = `Total Durasi: ${totalMinutes} menit (${totalHoursDecimal} jam)`;
  }

  const summaryRow = sheet.addRow(summaryValues);
  summaryRow.eachCell((cell) => {
    cell.font = { bold: true, size: 10, color: { argb: "FF18181B" } };
    cell.border = {
      top: { style: "thin", color: { argb: "FF18181B" } },
    };
  });

  // 5. Auto-width clamped to [12, 50]
  visibleColumns.forEach((col, idx) => {
    const column = sheet.getColumn(idx + 1);
    const computed = Math.max(12, Math.min(50, colMaxLengths[idx] + 4));
    column.width =
      col.variable === "{{judul}}" ||
      col.variable === "{{ringkasan}}" ||
      col.variable === "{{dampak}}"
        ? Math.max(24, computed)
        : computed;
  });

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}
