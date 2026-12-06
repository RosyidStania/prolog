# UX Simplification (Opsi B) — Design Spec

**Date:** 2026-12-06  
**Scope:** `AppShell`, `Onboarding`, `Draf Hari Ini`, `Ringkasan Mingguan`, `Logbook & Export`, `Pengaturan`

## Intent & Problem Statement

Users encountered unnecessary friction across Prolog because multiple buttons and links across different screens pointed to the same destinations, onboarding remained permanently visible inside the main navigation, settings stacked four separate forms on one long page, and Prodi export header configuration was split between `/reports` and `/settings/internship`.

## Approaches Considered

1. **Opsi A — Trim Redundancy Only:** Remove duplicate links/buttons and isolate onboarding while keeping the existing page layouts and split Prodi/Settings structure. Rejected because Settings would stay overly long and Prodi header configuration would still require switching pages.
2. **Opsi B — Workflow Restructuring & Feature Consolidation (Chosen):** Remove all duplicate navigation/action paths, isolate Onboarding to first-run only, add bulk-accept (`Terima Semua`) for daily drafts, merge redundant wellbeing banners, streamline report filters with a collapsible drawer, embed Prodi header variable management directly inside `/reports` → *Sesuaikan Format Prodi*, and organize `/settings/internship` into two focused tabs (`Profil Magang` and `Integrasi & Repo`).
3. **Opsi C — Merge into 3 Main Menu Items:** Combine `Ringkasan Mingguan` and `Logbook & Export` into a single tabbed `Laporan` route. Rejected because it mixes wellbeing reflection with logbook export workflows and changes primary URLs.

## Screen-by-Screen Design

1. **Navigasi Utama (`src/components/app-shell.tsx`) & Onboarding (`src/app/onboarding/page.tsx`)**
   - Remove `Onboarding & Akun` from the sidebar footer so the navigation focuses strictly on the 4 core destinations (`Draf Hari Ini`, `Ringkasan Mingguan`, `Logbook & Export`, `Pengaturan`).
   - Remove `AppShell` from `/onboarding` and use a calm centered layout (matching `/login`) for first-run setup; remove redundant bottom links (`Atur allowlist...`, `Ke Draf Hari Ini`).

2. **Draf Hari Ini (`src/components/drafts/drafts-today-client.tsx`, `src/lib/drafts/service.ts`, `src/actions/drafts.ts`)**
   - Add `acceptAllPendingDraftsForDate` + `acceptAllDraftsAction` to accept all pending drafts for a given `workDate` in one click via `Terima Semua (N)` when 2+ pending drafts exist.
   - Fix `+ + Aktivitas` copy to `Tambah Aktivitas`.
   - Avoid duplicating `Tambah Aktivitas` and `Sync sekarang` in both the header and empty state when there are no drafts.
   - Move the `Ringkas / Detail` grouping toggle into the secondary toolbar alongside the date picker when drafts exist.
   - Point the relink banner link directly to `/settings/internship?tab=integrations`.

3. **Ringkasan Mingguan (`src/components/summary/weekly-summary-client.tsx`)**
   - Remove the header CTA `Buka Logbook & Export` (already in sidebar) and the inline `Draf Hari Ini` link in the draft status card.
   - Merge the `Pengingat Istirahat Ringan` banner into the `Sinyal Kepadatan` panel so users see one cohesive wellbeing section with a `Tutup pengingat` action.

4. **Logbook & Export (`src/components/reports/reports-client.tsx`)**
   - Keep Search + Date Range + `Filter` toggle button (with active filter count badge) on the primary bar, collapsing Kategori, Sumber, Akun tertaut, and Urutkan into a toggleable filter panel with `Reset filter`.
   - Embed the `Variabel Header Prodi` editor (`saveCustomFieldsAction`) directly inside `Sesuaikan Format Prodi` so live table preview updates immediately without leaving `/reports`.
   - Remove redundant `/settings/internship` links inside the format panel.

5. **Pengaturan (`src/app/settings/internship/page.tsx`)**
   - Organize Settings into 2 accessible tabs (`role="tablist"` / `role="tab"`): `Profil Magang` and `Integrasi & Repo` (supporting `?tab=integrations` and OAuth callback notices).
   - Unify GitHub connection status/actions and GitHub Repository Allowlist into a single GitHub card (removing the duplicate GitHub action buttons).
   - Remove the `Variabel Header Custom Prodi` form (moved to `/reports`) and the `Buka Wizard Onboarding` link.

## Non-Goals / Preserved Behavior

- All existing routes (`/drafts/today`, `/summary/weekly`, `/reports`, `/settings/internship`, `/onboarding`, `/mingguan`, `/export`, `/pengaturan`) remain intact.
- Keyboard shortcuts (`↑`, `↓`, `A`, `E`, `X`, `Esc`), optimistic updates, undo dismiss, and Excel `.xlsx` generation remain unchanged.
