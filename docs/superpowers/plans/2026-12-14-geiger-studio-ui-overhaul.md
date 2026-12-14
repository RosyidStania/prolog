# Geiger Studio UI Overhaul Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Overhaul all non-landing UI surfaces in Prolog (AppShell, 4 workspace routes, auth, onboarding, privacy, and dev tokens) to match the monochromatic Geiger Studio Playground visual system while leaving `src/app/page.tsx` completely untouched.

**Architecture:** Preserve the existing `:root` and `:root[data-theme="dark"]` tokens in `src/app/globals.css` for the landing page, and introduce a scoped `.studio-theme` CSS variable layer (Dark-first default `#161616`, Light override via `:root[data-theme="light"] .studio-theme`) paired with `Geist` + `Geist Mono` fonts. Build shared studio primitives (`StudioPageHeader`, `StudioMetricStrip`, `StudioRingGauge`, `StudioCommandPalette`, `StudioPublicHeader`) and refactor `AppShell` and every non-landing screen around them.

**Tech Stack:** Next.js 16.4.6 (App Router, `cacheComponents: true`), React 19, Tailwind CSS v4 (`@theme inline`), Lucide React, Recharts, Sonner, Motion, Vitest, Playwright + `@axe-core/playwright`.

**Spec:** `docs/superpowers/specs/2026-12-14-geiger-studio-ui-design.md`

## Global Constraints

- Do NOT modify `src/app/page.tsx` (landing page remains 100% visually and structurally untouched).
- Do NOT alter database schemas, Drizzle queries, OAuth scopes, sync orchestration, Excel `.xlsx` generation logic, or UN SDG 3 deterministic density rules.
- `antislop` Mode 1 (DURING) applies across all edits: zero em dashes (`—`) in UI copy (R-02), zero fabricated stats/testimonials/claims (R-17, R-18, R-36, R-38), zero dead links/controls (R-24, R-26), real empty/loading/error states (R-27), `>= 4.5:1` WCAG AA text contrast and `>= 3:1` non-text contrast in both Dark and Light modes (R-25, R-34), full keyboard accessibility with visible focus rings (R-32), and zero horizontal overflow on `390px` mobile with `>= 44x44px` touch targets (R-03).
- `src/lib/__tests__/a11y-contrast.test.ts` constraints: every `<img>` must have `alt=`, every `<button>` must have explicit `type=`, and no `text-red-`, `bg-red-`, or `lorem ipsum` classes/strings may appear in `src/**/*.tsx`.
- UN SDG 3 density signals must use `--signal-bg`, `--signal-border`, and `--signal-fg` (warm amber, never red, never gamification).

## Review Focus

- **First-click ThemeToggle on `.studio-theme` when `localStorage("prolog-theme")` is unset:** Because `.studio-theme` defaults to Dark even when `document.documentElement.dataset.theme` is unset, `ThemeToggle` must detect `.studio-theme` and treat unset theme as `"dark"` so the first click immediately switches to `"light"` instead of staying dark.
- **Tailwind `dark:` media-query mismatch under `data-theme="light"`:** Never use `dark:` utility classes inside `.studio-theme` components for badge or text colors (since OS dark mode would override `data-theme="light"`); drive all semantic pills (`--badge-emerald-*`, `--badge-sky-*`) via `.studio-theme` and `:root[data-theme="light"] .studio-theme` CSS variables.
- **`--text-secondary` contrast on `#202020` / `#242424`:** Keep `--text-secondary` at `#949494` (dark) and `#52525b` (light) rather than `#737373` so micro-labels, uppercase headers, and timestamps pass `>= 4.5:1` under `axe-core`.
- **Command Palette (`Ctrl+K`) focus and keyboard conflicts with `/drafts/today`:** `DraftsTodayClient` registers global keydown listeners (`ArrowUp`/`ArrowDown`/`A`/`E`/`X`); `StudioCommandPalette` must intercept `Ctrl+K` / `Cmd+K`, stop propagation while open, restore focus on `Escape`, and `DraftsTodayClient` must ignore shortcuts when any `[role="dialog"]` is open.
- **Sticky Topbar + Sticky Sidebar + Mobile Bottom Nav overlap:** Desktop sidebar must sit at `top-14 h-[calc(100dvh-3.5rem)]`, `main` on mobile must retain bottom padding (`pb-24`) so the fixed bottom nav never obscures focused inputs or cards, and `StudioCommandPalette` / popovers must fit `390px` viewports without horizontal overflow.

---

### Task 1: Typography, Scoped `.studio-theme` Tokens, `ThemeToggle`, and Contrast Test

**Files:**
- Modify: `src/app/layout.tsx`
- Modify: `src/app/globals.css`
- Modify: `src/components/theme-toggle.tsx`
- Modify: `src/lib/__tests__/a11y-contrast.test.ts`
- Modify: `DESIGN.md`

**Interfaces:**
- Produces in `src/app/globals.css`: `.studio-theme` (dark-first default) and `:root[data-theme="light"] .studio-theme` CSS variables + `@theme inline` utility mappings (`bg-surface-subtle`, `bg-surface-active`, `bg-surface-hover`, `bg-surface-dialog`, `bg-surface-strong`, `border-border-strong`, `text-text-secondary`, `bg-sidebar`, `text-sidebar-foreground`, `bg-sidebar-accent`, `text-sidebar-accent-foreground`, `border-sidebar-border`, `bg-topbar-bg`, `border-topbar-border`, and `--badge-emerald-*` / `--badge-sky-*`).
- Produces in `src/components/theme-toggle.tsx`: `ThemeToggle({ compact?: boolean; className?: string; studioDefaultDark?: boolean })` preserving radial View Transitions reveal.

- [ ] **Step 1: Extend `src/lib/__tests__/a11y-contrast.test.ts` with `.studio-theme` dark & light contrast assertions**

Add a test in `src/lib/__tests__/a11y-contrast.test.ts` that parses `.studio-theme { ... }` and `:root[data-theme="light"] .studio-theme { ... }` from `src/app/globals.css` and asserts `>= 4.5:1` for `background`/`foreground`, `surface-subtle`/`foreground`, `card`/`card-foreground`, `card`/`text-secondary`, `surface-subtle`/`text-secondary`, `popover`/`popover-foreground`, `primary`/`primary-foreground`, `secondary`/`secondary-foreground`, `muted`/`muted-foreground`, `accent`/`accent-foreground`, `signal-bg`/`signal-fg`, `error-bg`/`error-fg`, `destructive`/`destructive-foreground`, and `card`/`destructive`.

- [ ] **Step 2: Run contrast test to verify it fails before `.studio-theme` exists**

Run: `npx vitest run src/lib/__tests__/a11y-contrast.test.ts`
Expected: FAIL because `.studio-theme` block is not yet defined in `src/app/globals.css`.

- [ ] **Step 3: Load `Geist` in `src/app/layout.tsx` and add `.studio-theme` tokens to `src/app/globals.css`**

In `src/app/layout.tsx`, import `Geist` (`--font-geist-sans`) from `next/font/google` alongside `Inter` and `Geist_Mono`, and include `geistSans.variable` on `<html>`.
In `src/app/globals.css`:
- Keep `:root`, `@media (prefers-color-scheme: dark)`, and `:root[data-theme="dark"]` intact for the landing page.
- Add `:root` fallbacks for studio-specific vars (`--surface-subtle`, `--surface-active`, `--surface-hover`, `--surface-dialog`, `--surface-strong`, `--border-strong`, `--text-secondary`, `--sidebar`, `--sidebar-foreground`, `--sidebar-accent`, `--sidebar-accent-foreground`, `--sidebar-border`, `--topbar-bg`, `--topbar-border`, `--badge-emerald-bg/border/fg`, `--badge-sky-bg/border/fg`) and expose them in `@theme inline`.
- Define `.studio-theme` (Dark-first Geiger Studio `#161616` / `#1a1a1a` / `#202020` / `#242424` / `#2a2a2a` / `#2e2e2e` / `#333333` / `#474747` / `#e7e7e7` / `#a3a3a3` / `#949494`, monochrome `--chart-*`, `--font-sans: var(--font-geist-sans), system-ui, -apple-system, sans-serif`) and `:root[data-theme="light"] .studio-theme` (Light Geiger Studio `#ffffff` / `#fafafa` / `#f9fafb` / `#f4f4f5` / `#e5e7eb` / `#e4e4e7` / `#09090b` / `#52525b`).

- [ ] **Step 4: Update `ThemeToggle` in `src/components/theme-toggle.tsx` and `DESIGN.md`**

In `src/components/theme-toggle.tsx`, detect `.studio-theme` ancestry via ref or accept `studioDefaultDark?: boolean` so unset `dataset.theme` inside `.studio-theme` resolves as `"dark"` instead of `"light"`, while preserving the View Transitions radial reveal and `prefers-reduced-motion` guard.
Update `DESIGN.md` to document the scoped `.studio-theme` Geiger Studio direction alongside the preserved landing page tokens.

- [ ] **Step 5: Run tests and verify PASS**

Run: `npx vitest run src/lib/__tests__/a11y-contrast.test.ts`
Expected: PASS (all Light & Dark pairs in both `:root` and `.studio-theme` >= 4.5:1).

- [ ] **Step 6: Commit Task 1**

```bash
git add DESIGN.md src/app/layout.tsx src/app/globals.css src/components/theme-toggle.tsx src/lib/__tests__/a11y-contrast.test.ts
git commit -m "feat(ui): add scoped Geiger Studio tokens and Geist typography"
```

---

### Task 2: Shared Studio Primitives & Command Registry

**Files:**
- Create: `src/lib/studio/commands.ts`
- Create: `src/components/studio/studio-page-header.tsx`
- Create: `src/components/studio/studio-metric-strip.tsx`
- Create: `src/components/studio/studio-ring-gauge.tsx`
- Create: `src/components/studio/studio-command-palette.tsx`
- Test: `src/lib/studio/__tests__/commands.test.ts`

**Interfaces:**
- `STUDIO_COMMANDS`: typed list of real routes (`/drafts/today`, `/drafts/today?date=all`, `/summary/weekly`, `/reports`, `/settings/internship`, `/settings/internship?tab=integrations`, `/onboarding`, `/privacy`) and actions (`sync`, `toggle-theme`), plus `filterStudioCommands(query: string)`.
- `StudioPageHeader({ title, badge, subtitle, kpis?, actions?, toolbar? })`
- `StudioMetricStrip({ items: Array<{ label: string; value: string; hint?: string; badge?: { label: string; tone?: "neutral" | "emerald" | "sky" | "amber" } }>, columns?: 2 | 3 | 4 })`
- `StudioRingGauge({ valuePercent: number, centerValue: string, centerLabel: string, footerText?: string, size?: number })`
- `StudioCommandPalette({ open: boolean, onClose: () => void, onTriggerSync?: () => void, onToggleTheme?: () => void })`

- [ ] **Step 1: Write failing unit test for `STUDIO_COMMANDS` and `filterStudioCommands`**

Create `src/lib/studio/__tests__/commands.test.ts` asserting that all navigation commands point to real Prolog routes (no `#` or dead routes), that `filterStudioCommands("excel")` matches `/reports`, and `filterStudioCommands("sync")` matches the sync action.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/lib/studio/__tests__/commands.test.ts`
Expected: FAIL with module not found.

- [ ] **Step 3: Implement `src/lib/studio/commands.ts` and the 4 primitives in `src/components/studio/`**

Implement `src/lib/studio/commands.ts`, `studio-page-header.tsx` (h1 + mono uppercase tag badge + right inline KPIs with vertical `divide-x`), `studio-metric-strip.tsx` (`rounded-xl border border-border bg-surface-subtle divide-x`), `studio-ring-gauge.tsx` (crisp monochrome SVG arc), and `studio-command-palette.tsx` (accessible `role="dialog"`, `aria-modal="true"`, `ArrowUp`/`ArrowDown`/`Enter`/`Escape` keyboard navigation, footer key hints, and `<button type="button">` on all rows).

- [ ] **Step 4: Run tests and typecheck**

Run: `npx vitest run src/lib/studio/__tests__/commands.test.ts src/lib/__tests__/a11y-contrast.test.ts && npm run typecheck`
Expected: PASS.

- [ ] **Step 5: Commit Task 2**

```bash
git add src/lib/studio/ src/components/studio/
git commit -m "feat(ui): add shared Geiger Studio primitives and command palette"
```

---

### Task 3: Overhaul `AppShell` (Sticky Topbar, Collapsible Rail, Command Palette, Mobile Nav)

**Files:**
- Modify: `src/components/app-shell.tsx`

**Interfaces:**
- Consumes: `StudioCommandPalette` (`src/components/studio/studio-command-palette.tsx`), `ThemeToggle` (`src/components/theme-toggle.tsx`), `/api/auth/me`, `/api/linked-accounts`, `/api/sync`, `/api/auth/logout`.
- Produces: `AppShell({ children: ReactNode })` wrapping content in `.studio-theme`.

- [ ] **Step 1: Refactor `src/components/app-shell.tsx` to the Geiger Studio shell**

- Wrap the root layout container in `studio-theme min-h-screen flex flex-col bg-background text-foreground`.
- Add the sticky `h-14` (`56px`) topbar (`border-b border-[var(--topbar-border)] bg-[var(--topbar-bg)] backdrop-blur-sm`):
  - Left: `PrologLogo` (`h-5 w-auto`) + vertical hairline (`border-l border-border pl-2.5`) + `Prolog` label linking to `/drafts/today`.
  - Right: Command Search trigger (`Cari workspace...` + `Ctrl K` chip, `min-h-[32px]` desktop / `min-h-[40px]` mobile), Keyboard Shortcuts Help popover (`?`), Integration/Sync status popover (static indicator dot ONLY when `needsRelinkCount > 0`), and Account Avatar menu (`name`, `email`, `Profil Magang`, `Integrasi & Repo`, `Onboarding`, `Kebijakan Privasi`, segmented `Tema` Light/Dark switch, `Keluar`).
- Add collapsible desktop sidebar below topbar (`md:sticky md:top-14 md:h-[calc(100dvh-3.5rem)]`, `w-64` expanded vs `w-14` icon-only rail, persisted in `localStorage("prolog-sidebar-collapsed")`), grouped nav (`Workspace`: `Draf Hari Ini`, `Ringkasan Mingguan`, `Logbook & Export`; `Konfigurasi`: `Pengaturan` with expandable `Profil Magang` / `Integrasi & Repo` when expanded), integration status badge, and bottom collapse toggle button.
- Update mobile bottom nav (`md:hidden fixed bottom-0 inset-x-0 z-40 grid grid-cols-4`, `min-h-[48px]` touch targets, `pb-[env(safe-area-inset-bottom)]`) and `<main className="flex-1 min-w-0 w-full px-3 sm:px-6 md:px-8 py-5 sm:py-8 pb-24 md:pb-10"><div className="mx-auto w-full max-w-6xl">{children}</div></main>`.
- Wire `Ctrl+K` / `Cmd+K` global shortcut to open `StudioCommandPalette`, with `onTriggerSync` calling `POST /api/sync` and `onToggleTheme` toggling Light/Dark.
- Close all popovers cleanly on `Escape` and outside click; ensure every `<button>` has `type="button"`.

- [ ] **Step 2: Run typecheck, lint, and contrast test**

Run: `npm run typecheck && npm run lint && npx vitest run src/lib/__tests__/a11y-contrast.test.ts`
Expected: PASS with 0 errors.

- [ ] **Step 3: Commit Task 3**

```bash
git add src/components/app-shell.tsx
git commit -m "feat(ui): overhaul AppShell with topbar, command palette, and collapsible sidebar"
```

---

### Task 4: Overhaul `/drafts/today` (`DraftsTodayClient`, `DraftCard`, `ManualActivityDialog`, `DraftsTodaySkeleton`)

**Files:**
- Modify: `src/components/drafts/drafts-today-client.tsx`
- Modify: `src/components/drafts/draft-card.tsx`
- Modify: `src/components/drafts/manual-activity-dialog.tsx`
- Modify: `src/components/drafts/drafts-today-skeleton.tsx`

**Interfaces:**
- Consumes: `StudioPageHeader`, `StudioMetricStrip`, `resolveDraftKeyboardCommand`.
- Preserves: `DraftsTodayClientProps`, `DraftCardProps`, `ManualActivityDialogProps`, keyboard shortcuts (`ArrowUp`/`ArrowDown`/`A`/`E`/`X`/`Escape`, ignoring when `[role="dialog"]` is open), and `.motion-card-accept`.

- [ ] **Step 1: Redesign `DraftsTodaySkeleton` and `ManualActivityDialog`**

Update `DraftsTodaySkeleton` to mirror the `StudioPageHeader` + 4-cell `StudioMetricStrip` + studio draft rows.
Update `ManualActivityDialog` to match Geiger Studio's dark/light dialog (`rounded-xl border border-border bg-surface-subtle shadow-2xl`, crisp header with close button, `bg-background` / `bg-surface-active` inputs, `Esc` dismiss).

- [ ] **Step 2: Redesign `DraftCard` (`src/components/drafts/draft-card.tsx`)**

Restyle cards in Geiger Studio style (`rounded-xl border border-border bg-surface-subtle hover:bg-surface-card transition-colors`), with a `40x40` `rounded-lg border border-border bg-card` source icon box, semantic badge tokens (`var(--badge-sky-*)` for GitHub/auto, neutral for manual, warm amber `--signal-*` only when `hasDensityFlag`), mono time/duration, expandable item list, inline editor with studio inputs, and crisp action buttons (`Terima`, `Edit`, `Abaikan` / `Ke Draf`) preserving `.motion-card-accept`.

- [ ] **Step 3: Redesign `DraftsTodayClient` (`src/components/drafts/drafts-today-client.tsx`)**

- Replace top header with `StudioPageHeader` (`Draf Hari Ini` + `DAILY WORKSPACE` badge + right inline KPIs `MENUNGGU`, `DITERIMA`, `DURASI HARI` + `Sync sekarang` & `Tambah Aktivitas`).
- Add 4-column `StudioMetricStrip` (`Menunggu Tinjauan`, `Diterima`, `Durasi Hari Ini` vs healthy limit, `Ritme Kerja UN SDG 3` linking to `/summary`).
- Restyle date stepper, `Ringkas / Detail` segmented control, search input, `Perlu Ditinjau` / `Sudah Masuk Logbook` tablist, cross-date pending backlog panel, empty/relink states, and keyboard shortcuts legend footer using `.studio-theme` tokens (removing any em dashes).
- Ensure `keydown` listener skips draft shortcuts whenever a `[role="dialog"]` (such as `StudioCommandPalette` or `ManualActivityDialog`) is open.

- [ ] **Step 4: Run tests, typecheck, and lint**

Run: `npm run typecheck && npm run lint && npx vitest run src/lib/drafts/__tests__/keyboard.test.ts src/lib/drafts/__tests__/drafts-service.test.ts src/lib/__tests__/a11y-contrast.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit Task 4**

```bash
git add src/components/drafts/
git commit -m "feat(ui): overhaul /drafts/today with Geiger Studio layout and cards"
```

---

### Task 5: Overhaul `/summary` & `/summary/weekly` (`WeeklySummaryClient`, `WeeklyTimelineChart`, `WeeklySummarySkeleton`)

**Files:**
- Modify: `src/components/summary/weekly-summary-client.tsx`
- Modify: `src/components/summary/weekly-timeline-chart.tsx`
- Modify: `src/components/summary/weekly-summary-skeleton.tsx`

**Interfaces:**
- Consumes: `StudioPageHeader`, `StudioMetricStrip`, `StudioRingGauge`, `PeriodSummaryData`.
- Preserves: 4-period segmented switcher (`Harian`, `Mingguan`, `Bulanan`, `Tahunan`), `sr-only` accessible table in `WeeklyTimelineChart`, `dismissNudgeAction`, and warm amber `--signal-*` UN SDG 3 panel.

- [ ] **Step 1: Update `WeeklySummarySkeleton` and `WeeklyTimelineChart`**

Restyle `WeeklySummarySkeleton` to match the studio header + 4-cell strip + 2/3 chart + 1/3 ring layout.
Update `WeeklyTimelineChart` to use clean dashed horizontal gridlines (`stroke="var(--border)"`), monochrome/tonal studio bar colors from `--chart-*` tokens (overridden in `.studio-theme` for high contrast in Dark & Light), dark/light studio tooltip (`bg-popover border-border rounded-lg`), and preserve the complete `sr-only` data table.

- [ ] **Step 2: Redesign `WeeklySummaryClient` (`src/components/summary/weekly-summary-client.tsx`)**

- Render `StudioPageHeader` with dynamic `copy.title`, `WELLBEING` mono badge, right inline KPIs (`DURASI`, `TARGET`, `PUNCAK SINYAL`), segmented `Harian | Mingguan | Bulanan | Tahunan` switcher, period stepper, and `Sync sekarang`.
- Render 4-column `StudioMetricStrip` (`copy.durationLabel`, `Target Periode`, `Status Tinjauan Draf`, `Hari dengan Sinyal`).
- Render 2-column chart row (`lg:grid-cols-3 gap-4`): `lg:col-span-2` timeline card (`rounded-xl border border-border bg-surface-subtle p-5`) + 1-col `Target & Riwayat` card with `StudioRingGauge` (`%` of `targetHoursForPeriod`), all-time totals, and `Tinjau Draf` / `Lihat Periode Terakhir` CTA.
- Redesign `Sinyal Kepadatan` card in Geiger Studio's `Workflow Attention` style (`rounded-xl`, warm amber `--signal-border` / `--signal-bg` when `peakScore >= 1`, neutral `bg-surface-subtle` when `0/3`), replace the em dash in `Pengingat Istirahat Ringan` with a semicolon/comma (R-02), and render triggered rule rows with `40x40` icon boxes and clickable mono date pills (`/drafts/today?date=...`).

- [ ] **Step 3: Run tests, typecheck, and lint**

Run: `npm run typecheck && npm run lint && npx vitest run src/lib/wellbeing/__tests__/weekly-summary.test.ts src/lib/wellbeing/__tests__/density-signal.test.ts src/lib/__tests__/a11y-contrast.test.ts`
Expected: PASS.

- [ ] **Step 4: Commit Task 5**

```bash
git add src/components/summary/
git commit -m "feat(ui): overhaul /summary with studio gauges, charts, and workflow attention tiles"
```

---

### Task 6: Overhaul `/reports` (`ReportsClient`, `ReportsSkeleton`)

**Files:**
- Modify: `src/components/reports/reports-client.tsx`
- Modify: `src/components/reports/reports-skeleton.tsx`

**Interfaces:**
- Consumes: `StudioPageHeader`, `StudioMetricStrip`, `ReportsScreenData`.
- Preserves: all Prodi format editor controls, custom header fields, `Tabel` / `Kartu` view switcher, date range + SQL filters + sorting, inline edit modal, and `.xlsx` export + export history.

- [ ] **Step 1: Redesign `ReportsSkeleton` and `ReportsClient`**

- Update `ReportsSkeleton` to match studio header + metric strip + DataTable skeleton.
- Replace top header in `ReportsClient` with `StudioPageHeader` (`Logbook & Export` + `PRODI EXPORT` badge + inline KPIs `ENTRI DITERIMA`, `TOTAL DURASI`, `PERIODE` + `Sesuaikan Format Prodi` & `Export Excel (.xlsx)`).
- Add a 3-column `StudioMetricStrip` summarizing active filter entries, total duration, and internship/format status.
- Restyle the `Sesuaikan Format Prodi` panel and live preview in `.studio-theme` (`rounded-xl border border-border bg-surface-subtle`, `bg-card` inner blocks).
- Restyle the filter toolbar (`bg-surface-subtle border-border`) and the accepted logbook DataTable in Geiger Studio's `Top Collections` aesthetic (`rounded-xl border border-border bg-surface-subtle overflow-hidden`, uppercase `11px` tracked headers, `divide-y divide-border` rows with `hover:bg-surface-card`, semantic category/source pills, and responsive `Kartu` view).
- Restyle `Riwayat Export (.xlsx)` list (`bg-surface-subtle`, `emerald`/`error` status pills) and the `Edit Entri Logbook` modal (`bg-surface-subtle border-border shadow-2xl`, `Esc` dismiss).
- Replace em dashes (`—`) used as empty table cell placeholders with `"-"` or `"Kosong"` where appropriate while preserving data integrity.

- [ ] **Step 2: Run tests, typecheck, and lint**

Run: `npm run typecheck && npm run lint && npx vitest run src/lib/reports/__tests__/reports.test.ts src/lib/export/__tests__/excel-export.test.ts src/lib/__tests__/a11y-contrast.test.ts`
Expected: PASS.

- [ ] **Step 3: Commit Task 6**

```bash
git add src/components/reports/
git commit -m "feat(ui): overhaul /reports DataTable, format editor, and export history"
```

---

### Task 7: Overhaul `/settings/internship` and `GoogleSourceRoutingPanel`

**Files:**
- Modify: `src/app/settings/internship/page.tsx`
- Modify: `src/components/google-source-routing-panel.tsx`

**Interfaces:**
- Consumes: `StudioPageHeader`, `GoogleSourceRoutingPanel`.
- Preserves: `Profil Magang` form submission, `Integrasi & Repo` GitHub allowlist + private repo opt-in, Google Calendar/Drive routing, and undoable unlink flow.

- [ ] **Step 1: Redesign `GoogleSourceRoutingPanel` and `SettingsPage`**

- Update `SettingsPage` header to `StudioPageHeader` (`Pengaturan` + `CONFIGURATION` badge) and restyle the `Profil Magang` / `Integrasi & Repo` segmented tab bar (`bg-surface-subtle border-border`).
- Restyle the `Profil Magang` form card (`rounded-xl border border-border bg-surface-subtle p-6`) with studio inputs (`bg-background border-border focus-visible:ring-2`).
- Restyle connected GitHub/Google account cards (`rounded-xl border border-border bg-surface-subtle`), semantic status pills (`var(--badge-emerald-*)` for `Terhubung`, `error-container` for `Perlu taut ulang`), searchable repository allowlist rows, and `GoogleSourceRoutingPanel` controls.

- [ ] **Step 2: Run typecheck, lint, and contrast test**

Run: `npm run typecheck && npm run lint && npx vitest run src/lib/__tests__/a11y-contrast.test.ts`
Expected: PASS.

- [ ] **Step 3: Commit Task 7**

```bash
git add src/app/settings/internship/page.tsx src/components/google-source-routing-panel.tsx
git commit -m "feat(ui): overhaul /settings/internship and Google routing panel"
```

---

### Task 8: Overhaul Auth, Onboarding, Privacy, and Dev Tokens Pages

**Files:**
- Create: `src/components/studio/studio-public-header.tsx`
- Modify: `src/components/auth-frame.tsx`
- Modify: `src/components/auth-loading-status.tsx`
- Modify: `src/components/oauth-login-buttons.tsx`
- Modify: `src/components/demo-login-button.tsx`
- Modify: `src/app/login/page.tsx`
- Modify: `src/app/register/page.tsx`
- Modify: `src/app/forgot-password/page.tsx`
- Modify: `src/app/onboarding/page.tsx`
- Modify: `src/app/privacy/page.tsx`
- Modify: `src/app/dev/tokens/page.tsx`

**Interfaces:**
- `StudioPublicHeader({ backHref?: string; backLabel?: string; rightActions?: ReactNode })`: shared `56px` `.studio-theme` topbar for non-AppShell pages.
- Note: `DemoLoginButton` is ALSO used on `src/app/page.tsx` (landing page). Keep `DemoLoginButton`'s existing variant props compatible with both landing page CSS tokens and `.studio-theme` CSS tokens (because both use `bg-primary`, `text-primary-foreground`, `border-border`, `bg-background`, `text-foreground`, `hover:bg-muted`).

- [ ] **Step 1: Create `StudioPublicHeader` and overhaul `AuthFrame` & auth pages**

- Build `StudioPublicHeader` (`h-14 border-b border-[var(--topbar-border)] bg-[var(--topbar-bg)] backdrop-blur-sm`) with `PrologLogo`, vertical hairline, `Prolog`, `ThemeToggle`, and optional right action link.
- Update `AuthFrame` (`src/components/auth-frame.tsx`) to wrap in `.studio-theme`, replace the old `Sparkles` pill badge with a clean mono tag (`UN SDG 3 · WORKSPACE`), use `StudioPublicHeader`, and style the auth card as `rounded-xl border border-border bg-surface-subtle p-6 sm:p-8`.
- Update inputs/banners in `/login`, `/register`, `/forgot-password`, `AuthLoadingStatus`, and `OAuthLoginButtons` to use crisp studio surface tokens (`bg-background` / `bg-surface-active`, `border-border`) and no em dashes.

- [ ] **Step 2: Overhaul `/onboarding`, `/privacy`, and `/dev/tokens`**

- Wrap `/onboarding/page.tsx` in `.studio-theme` with `StudioPublicHeader` + `StudioPageHeader` (`Setup Magang` + `ONBOARDING` badge), Geiger Studio 3-step segmented stepper (`1. Profil Magang`, `2. Tautan GitHub`, `3. Tautan Google`), and studio form/integration cards.
- Wrap `/privacy/page.tsx` in `.studio-theme` with `StudioPublicHeader` + `StudioPageHeader` (`Kebijakan Privasi` + `PRIVACY` badge) + `rounded-xl border border-border bg-surface-subtle divide-y divide-border` ledger, removing em dashes (`—`).
- Wrap `/dev/tokens/page.tsx` in `.studio-theme` and display both `.studio-theme` Geiger Studio Light/Dark tokens and the preserved Landing Page Warm Stone tokens with verified contrast ratios.

- [ ] **Step 3: Verify `src/app/page.tsx` was not modified and run tests**

Run: `git diff --name-only src/app/page.tsx && npm run typecheck && npm run lint && npx vitest run src/lib/__tests__/a11y-contrast.test.ts`
Expected: `src/app/page.tsx` has no new changes from our overhaul, and all checks PASS.

- [ ] **Step 4: Commit Task 8**

```bash
git add src/components/studio/studio-public-header.tsx src/components/auth-frame.tsx src/components/auth-loading-status.tsx src/components/oauth-login-buttons.tsx src/components/demo-login-button.tsx src/app/login/page.tsx src/app/register/page.tsx src/app/forgot-password/page.tsx src/app/onboarding/page.tsx src/app/privacy/page.tsx src/app/dev/tokens/page.tsx
git commit -m "feat(ui): overhaul auth, onboarding, privacy, and dev tokens to studio theme"
```

---

### Task 9: Full Verification, Headless A11y Audit, Interactive Click-Through & Antislop Delivery Gate

**Files:**
- Verify only (fix any issues discovered inline before completing).

- [ ] **Step 1: Run full static & unit test suite**

Run: `npm run lint && npm run typecheck && npm test`
Expected: All lint checks, TypeScript checks, and Vitest suites PASS.

- [ ] **Step 2: Run production build & headless Playwright a11y/overflow audit**

Run: `npm run build && npm run audit:a11y`
Expected: Production build succeeds and `audit:a11y` reports `0 critical/serious violations and 0 horizontal overflows` across Light & Dark themes and Mobile (`390x844`) & Desktop (`1280x800`) viewports on `/login`, `/dev/tokens`, `/onboarding`, `/drafts/today`, `/summary/weekly`, `/reports`, and `/settings/internship`.

- [ ] **Step 3: Interactive click-through & landing-page preservation verification**

Verify via Playwright / headless browser against the built app:
- Landing page (`/`) retains its untouched Warm Stone / Pine Sage UI and `Inter` typography.
- Non-landing pages render Dark-first `.studio-theme` (`#161616`), and toggling Light/Dark updates immediately across `AppShell` and auth pages.
- Sidebar collapse/expand toggle, `Ctrl+K` Command Palette (`Search`, `ArrowUp`/`ArrowDown`, `Enter`, `Escape`), Help popover, Sync status popover, Account menu, `/drafts/today` tabs/date stepper/manual modal, `/summary/weekly` period switcher/nudge dismiss, `/reports` table/card toggle & format panel, and `/settings/internship` tabs all work with zero console errors.

- [ ] **Step 4: Complete the mandatory `antislop` Delivery Gate PASS/FAIL report**

Verify every Hard Gate, Purpose-Gate, Liveliness, and Craftsmanship/Quality Lock item and include the complete PASS/FAIL report with concrete evidence in the final response.
