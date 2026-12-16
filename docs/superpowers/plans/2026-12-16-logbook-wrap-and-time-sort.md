# Logbook Date-Wrapping & Time-Sorting Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add `Pisah | Gabung Tanggal` date-wrapping and `Jam` clock-time display/sorting to `/reports` (**Log & Export**) and `POST /api/reports/export` (`.xlsx`) with 100% parity between web view and exported spreadsheet.

**Architecture:** Extract pure deterministic grouping and sorting functions in `src/lib/reports/grouping.ts` shared across `src/lib/reports/service.ts`, `src/components/reports/reports-client.tsx`, and `src/app/api/reports/export/route.ts`. Keep `draft_entries` and `activities` DB rows untouched so toggling `Pisah <-> Gabung Tanggal` is lossless, reversible, and preserves per-entry Edit/Return-to-Draft/Dismiss actions.

**Tech Stack:** Next.js 16 App Router, React 19, TypeScript, Zod, Drizzle ORM, ExcelJS, Tailwind CSS v4 (`.studio-theme`), Vitest.

**Spec:** `docs/superpowers/specs/2026-12-16-logbook-wrap-and-time-sort-design.md`

## Global Constraints
- Zero new pages or DB migrations; work strictly inside existing `/reports` and `/api/reports/export`.
- Preserve all 10 `SYSTEM_TEMPLATE_VARIABLES` whitelist rules (`{{tanggal}}`, `{{jam_mulai}}`, `{{jam_selesai}}`, etc.) without `eval`.
- Preserve `DESIGN.md` `.studio-theme` tokens, `tabular-nums`, `min-h-[44px]` touch targets, `focus-visible` rings, zero decorative emoji, and zero em-dashes (`—`) in new UI copy.
- Backward-compatible defaults on `getReportsScreenDataForUser` (`groupingMode = "split"`) and `POST /api/reports/export` (`groupingMode = "split"`, `sortBy = "date"`, `sortDir = "asc"`).

## Review Focus
- Mixed-category/mixed-source entries on the same `workDate` (e.g., GitHub Coding + Calendar Meeting) must render all unique categories/sources clearly in both web UI and Excel.
- Entries missing `startTime` (`""`) or marked `"Sepanjang hari"` must never break `sortBy = "time"` ordering or throw invalid date/NaN errors during min/max time calculation.
- Keyword filtering in `grouped` mode must filter underlying sub-entries *before* wrapping by date so matched durations/titles only reflect matching items.
- Users with an older saved `exportTemplate` in DB where `{{jam_mulai}}`/`{{jam_selesai}}` are `visible: false` must still see clock times in the web table/cards when sorting by `Jam`.
- Wrapped rows with `>1` evidence URLs must allow clicking every link in web UI and preserve a valid hyperlink + all URLs in Excel without breaking single-URL tests.

---

### Task 1: Template Types, Default Time Columns, and Pure Grouping/Sorting Helpers

**Files:**
- Modify: `src/lib/reports/template.ts`
- Create: `src/lib/reports/grouping.ts`
- Create: `src/lib/reports/__tests__/grouping.test.ts`

**Interfaces:**
- Produces in `src/lib/reports/template.ts`:
  - `export type LogbookGroupingMode = "split" | "grouped";`
  - `export type LogbookSortField = "date" | "time" | "duration" | "category" | "title";`
  - `export type LogbookSortDir = "asc" | "desc";`
  - Extended optional fields on `LogbookEntryRow`: `startedAtIso`, `endedAtIso`, `activityItems`, `isWrapped`, `categories`, `sources`, `evidenceUrls`, `wrappedEntries`.
  - Updated `DEFAULT_EXPORT_TEMPLATE` with `{{jam_mulai}}` (`order: 1`, `visible: true`) and `{{jam_selesai}}` (`order: 2`, `visible: true`).
- Produces in `src/lib/reports/grouping.ts`:
  - `export function unwrapLogbookEntries(entries: readonly LogbookEntryRow[]): LogbookEntryRow[]`
  - `export function filterLogbookEntriesByKeyword(entries: readonly LogbookEntryRow[], keyword: string): LogbookEntryRow[]`
  - `export function wrapLogbookEntriesByDate(entries: readonly LogbookEntryRow[]): LogbookEntryRow[]`
  - `export function sortLogbookEntries(entries: readonly LogbookEntryRow[], sortBy: LogbookSortField, sortDir: LogbookSortDir): LogbookEntryRow[]`

- [ ] **Step 1: Write failing unit tests in `src/lib/reports/__tests__/grouping.test.ts`**
  Cover: wrapping multiple entries on `2026-11-09` (chronological sub-ordering, summed duration, earliest `startTime`, latest `endTime`, combined `evidenceUrls`, `categories`/`sources`), single-entry date passthrough, mixed `"Sepanjang hari"` / empty time handling, `sortLogbookEntries` for `"time"` (`asc` & `desc`, missing/all-day last), keyword filtering before wrapping, and `resolveTemplateCellValue` for multi-category/multi-source wrapped rows + `DEFAULT_EXPORT_TEMPLATE` time column visibility.
- [ ] **Step 2: Run tests to verify RED**
  Run: `npx vitest run src/lib/reports/__tests__/grouping.test.ts`
- [ ] **Step 3: Implement `template.ts` extensions and `src/lib/reports/grouping.ts`**
- [ ] **Step 4: Run tests to verify GREEN**
  Run: `npx vitest run src/lib/reports/__tests__/grouping.test.ts src/lib/reports/__tests__/reports.test.ts`

---

### Task 2: Integrate Grouping & Time Sorting in `reports/service.ts` and `reports/page.tsx`

**Files:**
- Modify: `src/lib/reports/service.ts`
- Modify: `src/app/(workspace)/reports/page.tsx`
- Modify: `src/lib/reports/__tests__/reports.test.ts` (add DB integration test cases for `groupingMode: "grouped"` and `sortBy: "time"`)

**Interfaces:**
- Consumes: `LogbookGroupingMode`, `LogbookSortField`, `LogbookSortDir`, `filterLogbookEntriesByKeyword`, `wrapLogbookEntriesByDate`, `sortLogbookEntries`.
- Produces: `AcceptedLogbookQuery.groupingMode?: LogbookGroupingMode`, `ReportsScreenData.filters.groupingMode: LogbookGroupingMode`, `activityItems` on `LogbookEntryRow`, URL param `?group=split|grouped` and `?sortBy=date|time|...` in `src/app/(workspace)/reports/page.tsx`.

- [ ] **Step 1: Add failing integration tests for `groupingMode: "grouped"` and `sortBy: "time"`**
- [ ] **Step 2: Run tests to verify RED**
- [ ] **Step 3: Update `src/lib/reports/service.ts` and `src/app/(workspace)/reports/page.tsx`**
- [ ] **Step 4: Run tests to verify GREEN**

---

### Task 3: Sync Excel Export API (`POST /api/reports/export`) & `excel-builder.ts`

**Files:**
- Modify: `src/app/api/reports/export/route.ts`
- Modify: `src/lib/export/excel-builder.ts`
- Modify: `src/lib/export/__tests__/excel-export.test.ts`

**Interfaces:**
- Consumes: `getReportsScreenDataForUser` (`groupingMode`, `sortBy`, `sortDir`) and `LogbookEntryRow.evidenceUrls`.
- Produces: `POST /api/reports/export` accepting optional `groupingMode`, `sortBy`, `sortDir` in both `exportByRangeSchema` and `exportByReportIdSchema`; multi-link Excel handling (`Buka Bukti (N)` + `cell.note`).

- [ ] **Step 1: Add failing tests in `src/lib/export/__tests__/excel-export.test.ts`**
  Cover multi-link `evidenceUrls` workbook generation and `POST /api/reports/export` with `groupingMode: "grouped"` and `sortBy: "time"`, verifying workbook rows wrap same-day entries and record accurate `entryCount`.
- [ ] **Step 2: Run tests to verify RED**
- [ ] **Step 3: Update `src/lib/export/excel-builder.ts` and `src/app/api/reports/export/route.ts`**
- [ ] **Step 4: Run tests to verify GREEN**

---

### Task 4: Update `ReportsClient` UI (`src/components/reports/reports-client.tsx`)

**Files:**
- Modify: `src/components/reports/reports-client.tsx`

**Interfaces:**
- Consumes: `unwrapLogbookEntries`, `filterLogbookEntriesByKeyword`, `wrapLogbookEntriesByDate`, `sortLogbookEntries` from `@/lib/reports/grouping`.
- UI Additions:
  - Segmented toggle **`Pisah | Gabung Tanggal`** (`aria-label="Mode pengelompokan catatan"`) right beside `Tabel | Kartu`.
  - Accessible **`Urutkan`** bar with **`Tanggal`**, **`Jam`**, **`Durasi`**, **`Kategori`**, **`Judul`** (with directional arrow indicator `ArrowUp` / `ArrowDown` on active sort).
  - Subtle fallback time display in table `Tanggal` cell when template hides both `{{jam_mulai}}` and `{{jam_selesai}}`, and time pill in `Kartu` view.
  - Multi-item wrapped row rendering in both Table and Card views: chronological sub-entry list with clock time badge, category/source badges, evidence link, and per-sub-entry `Edit`, `Ke Draf`, `Hapus` buttons (`min-h-[44px]` or accessible icon buttons), plus optimistic updates across `wrappedEntries`.
  - `handleExportExcel` passes active `groupingMode`, `sortBy`, `sortDir` to `/api/reports/export`.

- [ ] **Step 1: Implement `ReportsClient` updates cleanly**
- [ ] **Step 2: Run `npm run typecheck`, `npm run lint`, `npm run build`, and Vitest suites**
- [ ] **Step 3: Perform self-review against spec & Review Focus**
