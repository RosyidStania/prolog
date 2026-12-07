# Dedicated Sinyal Kepadatan Page & Cleanup Design

**Date:** 2026-12-07  
**Size:** Small change (UI route, navigation, and component relocation reusing existing database and service layers)  
**Design Read:** `Reading this as: calm wellbeing monitoring page for student interns, in a Calm Productivity & Data Dashboard (Warm Zinc/Slate + warm amber signal tokens) style, dial ENERGY 1 / RHYTHM 2 / MOTION 1.`

## Intent & Why

Density signal indicators currently appear across multiple core workspace pages:

- `/summary/weekly` embeds the `Hari dengan Sinyal Kepadatan` metric card, the `Sinyal Kepadatan` amber panel (`Skor puncak`, `Pengingat Istirahat Ringan`, triggered rules with date chips), and a `Skor Kepadatan` column in the chart's screen-reader table.
- `/drafts/today` embeds the `Ritme Kerja Hari Ini · UN SDG 3` progress banner and amber highlight/pill badges on individual `DraftCard` items.

Users asked to stop showing these density indicators across existing pages and instead move them into a single dedicated page so `/drafts/today` stays focused on reviewing/accepting drafts and `/summary/weekly` stays focused on internship hours and timeline distribution.

## Goals, Non-Goals, and Anti-Goals

### Goals
- Create a dedicated authenticated page at `/sinyal-kepadatan` wrapped in `AppShell` containing:
  - Week navigation bar (`Minggu sebelumnya`, date range, `Minggu berikutnya`, `Minggu ini`, `Sync sekarang`, and timezone display).
  - 3 summary cards: `Hari dengan Sinyal` (`X dari 7 hari`), `Skor Puncak Pekan Ini` (`X/3`), and `Batas Sehat Harian` (`X jam / hari`, derived from `targetHoursPerWeek`).
  - The main `Sinyal Kepadatan` panel (warm amber when `peakScore >= 1`, neutral card when `0/3`), including qualitative score label, `Pengingat Istirahat Ringan` with `Tutup pengingat` (`dismissNudgeAction`), and triggered rules with date chips linking to `/drafts/today?date=...`.
  - A 7-day daily breakdown (`Rincian Harian`) showing each day's date, tracked duration, score (`X/3`), and triggered rule badges or calm status, plus a concise reference of the 5 evaluated density rules.
- Add `Sinyal Kepadatan` (short label `Kepadatan` on mobile) as the 5th destination in `AppShell` (`NAV_ITEMS`), updating mobile bottom nav to `grid-cols-5` while keeping `min-h-[48px]` touch targets and preserving the existing sticky sidebar and `max-w-6xl` uncommitted edits in `src/components/app-shell.tsx`.
- Clean `/summary/weekly` so it shows only the week navigation, total repository history strip, 2 metric cards (`Total Durasi Pekan Ini` and `Status Tinjauan Draf`), and `Timeline 7 Hari` (removing the `Skor Kepadatan` column from the `sr-only` table).
- Clean `/drafts/today` so it removes the `Ritme Kerja Hari Ini · UN SDG 3` banner and removes amber `hasDensityFlag` styling and `densityFlagReasons` pills from `DraftCard` (cards render strictly by `auto` vs `manual` status).
- Revalidate `/sinyal-kepadatan` alongside `/summary/weekly` in `src/actions/wellbeing.ts` and `src/actions/drafts.ts`, and include `/sinyal-kepadatan` in `scripts/a11y-audit.ts`.

### Non-Goals
- No database schema migrations (`wellbeing_signals`, `draft_entries.has_density_flag`, and `density_flag_reasons` stay intact).
- No changes to deterministic rule evaluation (`evaluateDailyDensitySignal`, `recomputeDensitySignalsForUser`) or existing backend unit tests (`density-signal.test.ts`, `weekly-summary.test.ts`, `drafts-service.test.ts`).
- No edits to public marketing, auth, onboarding, or settings pages (`/`, `/login`, `/onboarding`, `/settings/internship`, `/dev/tokens`).

### Anti-Goals
- No dead links, placeholder metrics, decorative gradients, glassmorphism, gamification, medical claims, or em dash characters in UI copy.
- No missing loading, empty, or error states on `/sinyal-kepadatan`.

## Constraints

- Follow `DESIGN.md`: Warm Zinc/Slate light & dark parity, warm amber (`--signal-bg`, `--signal-border`, `--signal-fg`) used exclusively on `/sinyal-kepadatan` active signals, `Inter` (`--font-sans`), `Geist Mono` (`--font-mono`, `tabular-nums`), card radius `12px`, button `8px`, pill `9999px`, `150-200ms ease-out`, WCAG 2.2 AA (`>= 4.5:1` text, `>= 3:1` non-text), keyboard accessible with visible focus rings, and `>= 44px` mobile touch targets.
- Follow Next.js 16 App Router conventions (`await connection()`, `searchParams: Promise<{ start?: string }>`, `Suspense` with skeleton fallback).
- Apply `antislop` rules (Mode 1: DURING) across layout, copy, human accessibility, and mobile reflow.

## Approaches Considered

1. **Approach 1: Full dedicated `/sinyal-kepadatan` page in `AppShell` primary navigation (Chosen)**
   - Adds `/sinyal-kepadatan` as the 5th item in `AppShell`, renders the week selector, 3 concise metrics, `Sinyal Kepadatan` panel, 7-day daily breakdown, and 5-rule reference, while removing all density UI from `/summary/weekly` and `/drafts/today`.
   - *Trade-off:* Mobile bottom navigation shifts from 4 to 5 columns (slightly tighter horizontally, still `min-h-[48px]`), in exchange for 1-click discoverability and a complete standalone page that still reads cleanly even on calm `0/3` weeks.
2. **Approach 2: Minimalist page in primary navigation (panel only)**
   - Same 5-item nav and cleanup, but `/sinyal-kepadatan` renders only the week bar and the `Sinyal Kepadatan` panel.
   - *Trade-off:* Matches the screenshot almost verbatim, but looks barren when `peakScore === 0` and omits per-day scores and rule explanations.
3. **Approach 3: Hidden page outside primary navigation**
   - Keeps `AppShell` at 4 items and links `/sinyal-kepadatan` only from Settings or Summary.
   - *Trade-off:* Preserves 4-column bottom nav, but buries the page or reintroduces density links on other pages.

## Parts of the How (Decided Structure)

- **Server & Data (`src/lib/wellbeing/weekly-summary.ts`, `src/app/sinyal-kepadatan/page.tsx`):**
  - Extend `WeeklySummaryData` with `dailyHealthyLimitMinutes: number` (computed via `computeDailyDurationLimitMinutes(targetHoursPerWeek)`).
  - Add `/sinyal-kepadatan/page.tsx` protected by `getAuthenticatedUser()`, loading `getWeeklySummaryForUser({ userId: user.id, startDate })` inside `<Suspense fallback={<DensitySignalSkeleton />}>`.
- **New UI Components (`src/components/wellbeing/density-signal-client.tsx`, `src/components/wellbeing/density-signal-skeleton.tsx`):**
  - Reuse week navigation + `Sync sekarang` polling + `dismissNudgeAction` flow from `WeeklySummaryClient` (shared week-sync hook or clean component structure without duplicating heavy sync logic if extractable).
  - Render clear empty state when `allTimeSummary.totalDrafts === 0` (directing to `Sync sekarang` or `/settings/internship?tab=integrations`) and week-empty state with `Lihat Pekan Beraktivitas Terakhir` when appropriate.
  - Replace the em dash in `Pengingat Istirahat Ringan` copy with a comma/semicolon (`"Beberapa sesi pekan ini tercatat berdekatan atau di luar jam normal. Sisihkan jeda singkat; menutup pengingat ini tidak memengaruhi catatan atau skor Anda."`).
- **Existing Pages Cleanup:**
  - `src/components/summary/weekly-summary-client.tsx`, `weekly-summary-skeleton.tsx`, `weekly-timeline-chart.tsx`: remove density card, density panel, unused nudge state/imports, and `Skor Kepadatan` table column; switch metric grid to `sm:grid-cols-2`.
  - `src/components/drafts/drafts-today-client.tsx`, `src/components/drafts/draft-card.tsx`: remove `Ritme Kerja Hari Ini · UN SDG 3` section and amber `isFlagged` card/badge rendering.
  - `src/components/app-shell.tsx`: add `{ href: "/sinyal-kepadatan", label: "Sinyal Kepadatan", shortLabel: "Kepadatan", icon: Activity }` to `NAV_ITEMS` and update mobile bottom nav `grid-cols-5`.

## Left to the Builder

- Extract a small shared helper/hook for weekly sync & date formatting if appropriate to avoid duplicating logic between `WeeklySummaryClient` and `DensitySignalClient`.
- Verify `lint`, `typecheck`, `test`, `build`, and `audit:a11y` (including `/sinyal-kepadatan`) plus interactive click-through in Light/Dark and Mobile/Desktop.
