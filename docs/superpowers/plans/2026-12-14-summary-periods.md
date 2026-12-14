# Multi-Period Summary Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rename sidebar navigation from "Ringkasan Mingguan" to "Ringkasan" and support Harian, Mingguan, Bulanan, and Tahunan views on `/summary` (and `/summary/weekly`).

**Architecture:** Extract pure period boundary, shifting, formatting, and target calculation helpers into `src/lib/wellbeing/summary-periods.ts`. Extend `src/lib/wellbeing/weekly-summary.ts` with `getPeriodSummaryForUser` while keeping `getWeeklySummaryForUser` backwards-compatible. Update `AppShell`, `/summary`, `/summary/weekly`, `/mingguan`, `WeeklySummaryClient`, and `WeeklyTimelineChart`.

**Tech Stack:** Next.js 16 App Router, TypeScript, Recharts, Drizzle ORM, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-14-summary-periods-design.md`

---

### Task 1: Pure Period Helpers & Unit Tests
- [ ] Write failing unit tests in `src/lib/wellbeing/__tests__/summary-periods.test.ts` covering `parseSummaryPeriod`, `getPeriodBounds`, `shiftPeriodStart`, `countWeekdaysInRange`, `computePeriodTargetHours`, and `formatPeriodHeading`.
- [ ] Run Vitest to confirm failure.
- [ ] Implement `src/lib/wellbeing/summary-periods.ts`.
- [ ] Run Vitest to confirm pass.

### Task 2: Generalized Period Summary Query (`getPeriodSummaryForUser`)
- [ ] Extend `src/lib/wellbeing/weekly-summary.ts` with `PeriodSummaryData`, `SummaryBucket`, and `getPeriodSummaryForUser` (preserving `getWeeklySummaryForUser`).

### Task 3: Routes, Sidebar & Revalidation
- [ ] Update `src/components/app-shell.tsx` (`Ringkasan` -> `/summary`), `src/app/summary/page.tsx`, `src/app/summary/weekly/page.tsx`, `src/app/mingguan/page.tsx`, `src/actions/wellbeing.ts`, `src/actions/drafts.ts`, and `src/components/drafts/drafts-today-client.tsx`.
- [ ] Add `/summary` test coverage in `src/lib/__tests__/proxy.test.ts`.

### Task 4: Summary Client & Chart UI + Final Verification
- [ ] Update `src/components/summary/weekly-summary-client.tsx`, `src/components/summary/weekly-timeline-chart.tsx`, and `src/components/summary/weekly-summary-skeleton.tsx`.
- [ ] Run `npm run typecheck`, `eslint`, and `vitest` after final edits; commit and push to `origin/main`.
