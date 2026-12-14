# Geiger Studio UI Overhaul Design (Non-Landing Pages)

**Date:** 2026-12-14  
**Size:** Project (Full UI overhaul of `AppShell`, all workspace screens, and supporting auth/onboarding/privacy/tokens pages, preserving `/` landing page untouched)  
**Antislop Mode:** Mode 1 (DURING)  
**Design Read:** `Reading this as: workspace produktivitas dan logbook magang untuk mahasiswa, bergaya studio monokrom presisi tinggi (Geiger Studio), dial ENERGY 1 / RHYTHM 2 / MOTION 1.`

---

## 1. Intent & Why

User requested overhauling Prolog's UI to match the visual language and structure of `https://geiger.studio/assets/playground` across the entire application **except** the landing page (`src/app/page.tsx`).

The current workspace UI uses Warm Zinc light-first cards (`#fafaf9` / `#ffffff`), traditional stacked headers, and separate card boxes. The Geiger Studio aesthetic replaces that with a flat, high-craft monochromatic studio workspace: dark-first canvas (`#161616`), stepped tonal surfaces (`#1a1a1a`, `#202020`, `#242424`), crisp `1px` hairline borders (`#333333`) with zero heavy shadows, `Geist` + `Geist Mono` typography, a `56px` sticky topbar with a `Ctrl+K` command palette, a collapsible `256px` / `56px` left navigation rail, inline right-aligned header KPIs, `1px`-divided segmented metric strips, crisp data visualizations, and structured tables/action tiles, while keeping full Light-mode parity.

---

## 2. Goals, Non-Goals, and Anti-Goals

### Goals
- Keep `src/app/page.tsx` (landing page) **100% visually and structurally untouched**, including its existing Warm Zinc Light/Dark palette and `Inter` font.
- Introduce a scoped `.studio-theme` CSS token layer in `src/app/globals.css` using `Geist` + `Geist Mono`, Dark-first default (`#161616`) with full Light-mode parity (`#ffffff`) controlled via the existing `prolog-theme` toggle (`localStorage` + `data-theme`).
- Overhaul `AppShell` (`src/components/app-shell.tsx`) into a Geiger Studio shell:
  - Sticky `56px` topbar with brand mark + workspace label, `Ctrl+K` / `Cmd+K` Command Palette trigger, Sync/Notification status popover, Keyboard Shortcuts Help popover, and Account Avatar menu (with user info, quick links, Light/Dark theme segmented switch, and Sign Out).
  - Collapsible desktop sidebar (`256px` expanded, `56px` icon-only rail with persisted toggle state) and responsive mobile navigation (`< 768px` compact topbar + bottom nav bar).
- Overhaul all 4 workspace screens (`src/app/drafts/today`, `src/app/summary/weekly`, `src/app/reports`, `src/app/settings/internship`) and their skeletons/dialogs using shared studio UI primitives (`StudioPageHeader`, `StudioMetricStrip`, `StudioRingGauge`, `StudioCommandPalette`).
- Overhaul all supporting non-landing pages (`/login`, `/register`, `/forgot-password`, `/onboarding`, `/privacy`, `/dev/tokens`) into the same `.studio-theme` language.
- Pass all existing and updated quality gates: `npm run lint`, `npm run typecheck`, `npm test` (including WCAG AA `>= 4.5:1` contrast verification in `src/lib/__tests__/a11y-contrast.test.ts`), `npm run build`, and `npm run audit:a11y` (or headless Playwright axe-core + overflow/touch-target checks across Light & Dark, Mobile & Desktop).

### Non-Goals
- Do not modify `src/app/page.tsx` (landing page).
- Do not change database schemas, Drizzle queries, OAuth scopes, sync logic, Excel `.xlsx` generation logic, or UN SDG 3 deterministic density scoring rules.
- Do not invent new backend routes or fake analytics metrics. Every number shown in headers, metric strips, rings, and charts must come from real server/API data (`DraftsDayData`, `WeeklySummaryData`, `ReportsScreenData`, `/api/auth/me`, `/api/linked-accounts`, `/api/sync/status`).

### Anti-Goals
- No em dashes (`—`) anywhere in UI copy (`antislop` R-02).
- No fabricated metrics, fake deltas, or decorative status dots (`antislop` R-17, R-31, R-38).
- No dead controls or placeholder command-palette links that go nowhere (`antislop` R-24, R-26).
- No broken Light mode, low-contrast grey text below 4.5:1 (`#737373` on `#202020` is avoided in favor of contrast-verified `#949494` / `#a3a3a3`), or horizontal overflow on `390px` mobile viewports (`antislop` R-03, R-25, R-32, R-34).

---

## 3. Constraints

- **Next.js 16 App Router**: `cacheComponents: true` (`await connection()`, `Suspense` boundaries with studio-styled skeletons).
- **Automated Contrast Test (`src/lib/__tests__/a11y-contrast.test.ts`)**:
  - Parses `:root` and `:root[data-theme="dark"]` in `src/app/globals.css` and enforces `>= 4.5:1` on 11 semantic pairs.
  - Parses all `.tsx` files in `src/` to forbid `<img>` without `alt`, `<button>` without explicit `type=`, and `text-red-` / `bg-red-` / `lorem ipsum`.
  - We will preserve `:root` and `:root[data-theme="dark"]` for the landing page AND extend `a11y-contrast.test.ts` to validate `.studio-theme` (dark) and `:root[data-theme="light"] .studio-theme` (light) pairs at `>= 4.5:1`.
- **UN SDG 3 Safety Guardrails**: Density warnings continue using warm amber (`--signal-bg`, `--signal-border`, `--signal-fg`), never red, never gamification, never medical diagnosis.
- **Accessibility**: Minimum `44x44px` mobile touch targets, `2px` high-contrast `:focus-visible` ring, keyboard navigation (`Tab`, `Enter`, `Space`, `Escape`), and screen-reader `sr-only` data table for `WeeklyTimelineChart`.

---

## 4. Approaches Considered

1. **Approach A: Scoped `.studio-theme` Token Layer + Full Shell & Screen Overhaul (Chosen)**
   - Keep global `:root` / `:root[data-theme="dark"]` tokens in `src/app/globals.css` intact for `src/app/page.tsx`. Add `.studio-theme` CSS variable scope (Dark-first default, Light override via `:root[data-theme="light"] .studio-theme`) and `Geist` + `Geist Mono` fonts in `src/app/layout.tsx`. Rebuild `AppShell`, workspace screens, and auth/onboarding/privacy/tokens pages around shared studio primitives.
   - *Trade-off:* Maintains a scoped `.studio-theme` variable block alongside the landing page's base variables, in exchange for zero risk of landing-page regression and full freedom to adopt Geiger Studio's Dark-first monochrome design everywhere else.
2. **Approach B: Global Token Replacement + Inline Landing Page Overrides**
   - Overwrite `:root` and `.dark` globally in `globals.css`, then manually override colors inside `src/app/page.tsx`.
   - *Trade-off:* Single token set, but requires heavy edits to `src/app/page.tsx` and risks unintended visual drift on the landing page.
3. **Approach C: Shell-Only Reskin**
   - Change colors and sidebar/topbar only, leaving existing inner page layouts untouched.
   - *Trade-off:* Faster, but does not fulfill the full UI overhaul requested by the user.

---

## 5. Architecture & Detailed UI Specification

### 5.1 Typography, Fonts & Theme Scoping (`src/app/layout.tsx`, `src/app/globals.css`, `src/components/theme-toggle.tsx`)
- **Fonts**: Load `Geist` (`--font-geist-sans`) alongside `Inter` (`--font-inter`) and `Geist_Mono` (`--font-geist-mono`) in `src/app/layout.tsx`.
  - One-line reason (R-06): `Geist` + `Geist Mono` deliver the tight geometric precision and crisp tabular numbers of Geiger Studio while preserving `Inter` for the untouched landing page.
- **Theme Scoping & Dark-First Studio Default**:
  - `src/app/page.tsx` renders without `.studio-theme`, keeping its existing Warm Stone / Pine Sage Light/Dark behavior.
  - All non-landing UI wraps its outer root in `.studio-theme`, which overrides `--font-sans: var(--font-geist-sans), system-ui, sans-serif` and sets Dark-first Geiger Studio tokens by default.
  - When `document.documentElement.dataset.theme === "light"`, `:root[data-theme="light"] .studio-theme` applies Geiger Studio Light tokens (`#ffffff` / `#fafafa` / `#f9fafb` / `#e4e4e7` / `#09090b`).
  - Register all studio tokens (`--color-surface-subtle`, `--color-surface-active`, `--color-surface-hover`, `--color-surface-dialog`, `--color-surface-strong`, `--color-border-strong`, `--color-text-secondary`, `--color-sidebar`, `--color-sidebar-foreground`, `--color-sidebar-accent`, `--color-sidebar-accent-foreground`, `--color-sidebar-border`, `--color-topbar-bg`, `--color-topbar-border`, plus semantic badge variables) in `@theme inline` inside `src/app/globals.css` with `:root` fallbacks.
  - Use CSS variables for semantic badges (`--badge-emerald-bg/border/fg`, `--badge-sky-bg/border/fg`) inside `.studio-theme` and `:root[data-theme="light"] .studio-theme` instead of Tailwind `dark:` media-query classes so Light/Dark mode obeys `data-theme` deterministically.
  - Update `ThemeToggle` (`src/components/theme-toggle.tsx`) while preserving its radial View Transitions reveal animation: detect when the toggle is rendered inside `.studio-theme` with unset `dataset.theme` and resolve initial state as `"dark"` so toggling switches immediately to `"light"` on first click.
  - Preserve `THEME_INIT_SCRIPT` in `src/app/layout.tsx` so `localStorage("prolog-theme")` works seamlessly across landing and studio pages without flash.

### 5.2 Color Tokens & Contrast Guarantees (`.studio-theme`)
- **One-line reason (R-01, R-29)**: Strictly monochrome surface stepping (`#161616` -> `#1a1a1a` -> `#202020` -> `#242424`) eliminates decorative noise; functional tints are restricted solely to UN SDG 3 amber signals, sync errors, and `emerald`/`sky` status pills.
- **Dark Mode (Default for `.studio-theme`)**:
  - `--background: #161616`, `--foreground: #e7e7e7`
  - `--surface-subtle: #1a1a1a`, `--card: #202020`, `--card-foreground: #e7e7e7`
  - `--popover: #2e2e2e`, `--popover-foreground: #e7e7e7`
  - `--primary: #ffffff`, `--primary-foreground: #161616`
  - `--secondary: #1a1a1a`, `--secondary-foreground: #e7e7e7`
  - `--muted: #1a1a1a`, `--muted-foreground: #a3a3a3`
  - `--text-secondary: #949494` (adjusted from `#737373` so all micro-labels and table headers pass `>= 4.5:1` WCAG AA contrast against `#202020` and `#1a1a1a`)
  - `--accent: #242424`, `--accent-foreground: #e7e7e7`
  - `--surface-active: #242424`, `--surface-hover: #2a2a2a`, `--surface-dialog: #2e2e2e`, `--surface-strong: #333333`
  - `--border: #333333`, `--border-strong: #474747`, `--input: #333333`, `--ring: #a3a3a3`
  - `--sidebar: #1a1a1a`, `--sidebar-foreground: #a3a3a3`, `--sidebar-accent: #2a2a2a`, `--sidebar-accent-foreground: #e7e7e7`, `--sidebar-border: #2a2a2a`
  - `--topbar-bg: rgba(22, 22, 22, 0.85)`, `--topbar-border: #2a2a2a`
  - `--signal-bg: #3b2808`, `--signal-border: #d97706`, `--signal-fg: #fde68a`
  - `--error-bg: #450a0a`, `--error-fg: #fecaca`, `--destructive: #f87171`, `--destructive-foreground: #450a0a`
- **Light Mode (`:root[data-theme="light"] .studio-theme`)**:
  - `--background: #ffffff`, `--foreground: #09090b`
  - `--surface-subtle: #f9fafb`, `--card: #ffffff`, `--card-foreground: #09090b`
  - `--popover: #ffffff`, `--popover-foreground: #09090b`
  - `--primary: #18181b`, `--primary-foreground: #fafafa`
  - `--secondary: #f4f4f5`, `--secondary-foreground: #18181b`
  - `--muted: #f4f4f5`, `--muted-foreground: #52525b`, `--text-secondary: #52525b`
  - `--accent: #f4f4f5`, `--accent-foreground: #18181b`
  - `--surface-active: #e5e7eb`, `--surface-hover: #f3f4f6`, `--surface-dialog: #ffffff`, `--surface-strong: #e5e7eb`
  - `--border: #e4e4e7`, `--border-strong: #d4d4d4`, `--input: #d4d4d8`, `--ring: #18181b`
  - `--sidebar: #fafafa`, `--sidebar-foreground: #3f3f46`, `--sidebar-accent: #e5e7eb`, `--sidebar-accent-foreground: #09090b`, `--sidebar-border: #e4e4e7`
  - `--topbar-bg: rgba(255, 255, 255, 0.88)`, `--topbar-border: #e4e4e7`
  - `--signal-bg: #fef3c7`, `--signal-border: #d97706`, `--signal-fg: #78350f`
  - `--error-bg: #fee2e2`, `--error-fg: #7f1d1d`, `--destructive: #b91c1c`, `--destructive-foreground: #ffffff`

### 5.3 App Shell (`src/components/app-shell.tsx` + `src/components/studio/`)
- **Sticky Topbar (`h-14`, `56px`)**:
  - **Left**: `PrologLogo` (`h-5 w-auto`) + vertical divider (`border-l border-border pl-2.5`) + `Prolog` label (linking to `/drafts/today`).
  - **Right**:
    1. **Command Search Button**: `h-8 sm:w-[240px]` (`bg-surface-active border border-border hover:border-border-strong rounded-md`), text `Cari workspace...`, trailing `<kbd>` chip `Ctrl K`. Opens `StudioCommandPalette`.
    2. **Help Popover (`?`)**: `h-8 w-8` icon button (min `44x44` hit box on mobile) opening a crisp popover with Prolog keyboard shortcuts (`J`/`K`, `A`, `E`, `X`, `N`, `Ctrl+K`) and link to `/privacy`.
    3. **Integrations & Sync Popover (Bell / Status)**: `h-8 w-8` icon button showing current linked account statuses (`connectedCount`, `needsRelinkCount`) and direct link to `/settings/internship?tab=integrations`. Renders a small static indicator dot only when `needsRelinkCount > 0` (no pulse animation).
    4. **Account Avatar Button (`AR` / user initial)**: `h-8 w-8 rounded-full border border-border bg-card text-xs font-medium` opening a Geiger Studio account popover (`name`, `email`, navigation items `Profil Magang`, `Integrasi & Repo`, `Onboarding`, `Kebijakan Privasi`, `Keluar`, and segmented `Tema` Light/Dark switcher at bottom).
- **Collapsible Left Sidebar (`md:flex`, sticky below topbar `h-[calc(100dvh-3.5rem)]`)**:
  - Width transitions smoothly between `w-64` (`256px`) and `w-14` (`56px`), state persisted in `localStorage("prolog-sidebar-collapsed")`.
  - Primary nav items (`Draf Hari Ini`, `Ringkasan Mingguan`, `Logbook & Export`, plus expandable or grouped `Pengaturan` with `Profil Magang` & `Integrasi & Repo`).
  - Active item uses Geiger Studio's subtle tonal highlight (`bg-[var(--sidebar-accent)] text-[var(--sidebar-accent-foreground)] font-medium rounded-md`) rather than a stark inverted solid block.
  - Bottom footer: integration health pill (hidden/icon-only when collapsed) + collapse/expand toggle button (`PanelLeft` icon).
- **Mobile Shell (`< 768px`)**:
  - Topbar stays `56px` with logo, compact Search icon (`Ctrl K`), Sync/Integration status icon, Theme toggle, and Account menu.
  - Bottom nav bar (`fixed bottom-0 inset-x-0 z-40 grid grid-cols-4 border-t border-border bg-[var(--topbar-bg)] backdrop-blur-sm pb-[env(safe-area-inset-bottom)]`) with `min-h-[48px]` touch targets.
- **Command Palette (`StudioCommandPalette`)**:
  - Modal (`fixed top-[14vh] left-1/2 -translate-x-1/2 max-w-xl rounded-xl border border-border bg-surface-subtle shadow-2xl`) with filterable groups (`NAVIGASI`, `AKSI CEPAT`), keyboard navigation (`ArrowUp`, `ArrowDown`, `Enter`, `Escape`), and footer key hints (`↑ ↓ Navigasi · ↵ Buka · Esc Tutup`).
  - Actions include: navigate to any workspace page, open `/drafts/today?date=all`, switch theme Light/Dark, and trigger sync (`POST /api/sync`).

### 5.4 Shared Studio Primitives (`src/components/studio/`)
- `studio-page-header.tsx`: Renders page `h1` (`text-2xl font-bold tracking-tight`), uppercase mono tag (`rounded border border-border bg-surface-subtle px-1.5 font-mono text-[9px] tracking-widest text-[var(--text-secondary)]`), `text-sm text-muted-foreground` subtitle, optional right-aligned inline KPI counters (`divide-x` vertical hairlines, uppercase `11px` label over `24px font-bold tabular-nums` numeral), and action buttons.
- `studio-metric-strip.tsx`: Renders a single `rounded-xl border border-border bg-surface-subtle overflow-hidden` container divided cleanly into 2, 3, or 4 cells via `divide-y sm:divide-y-0 sm:divide-x divide-border`.
- `studio-ring-gauge.tsx`: Monochrome SVG circular gauge (`stroke="var(--foreground)"` over `stroke="var(--surface-active)"`, centered `tabular-nums` percentage + caption).
- `studio-command-palette.tsx`: Searchable command dialog with backdrop and keyboard bindings (`Ctrl+K` / `Cmd+K`).

### 5.5 Screen-by-Screen Overhaul

1. **`/drafts/today` (`DraftsTodayClient`, `DraftCard`, `ManualActivityDialog`, `DraftsTodaySkeleton`)**:
   - **Header**: `Draf Hari Ini` + `DAILY WORKSPACE` badge + right inline KPIs (`MENUNGGU`, `DITERIMA`, `DURASI HARI`) + `Sync sekarang` & `Tambah Aktivitas` buttons.
   - **Controls Bar**: Date stepper (`<`, date picker pill, `>`, `Hari ini`, `Semua Tanggal`), `Ringkas / Detail` segmented toggle, search input, and `Terima Semua`.
   - **4-Column Segmented Metric Strip**: `Menunggu Tinjauan`, `Diterima`, `Durasi Hari Ini` (with healthy limit), `Ritme Kerja UN SDG 3` (links to `/summary/weekly`, amber flag pill only when triggered).
   - **Draft List / Cards**: Structured `rounded-xl border border-border bg-surface-subtle` panel with `Menunggu` / `Diterima` segmented tabs, clean rows/cards with `40x40` `rounded-lg border border-border bg-card` source icon box, category/source/account pills (`sky` for auto/GitHub, neutral for manual), mono duration/time, expandable commit list, inline editor (`surface-active` inputs), and `Terima (A)` / `Edit (E)` / `Abaikan (X)` actions preserving the tactile accept micro-spring (`motion-card-accept`) and keyboard navigation (`J`/`K`/`A`/`E`/`X`/`N`).
   - **Manual Activity Dialog**: Studio modal (`rounded-xl border border-border bg-surface-subtle shadow-2xl`), clean `Esc` & backdrop dismiss.
   - **States**: Empty onboarding/relink callouts, studio skeleton, and error banners preserved cleanly.

2. **`/summary` & `/summary/weekly` (`SummaryPageView`, `WeeklySummaryClient`, `WeeklyTimelineChart`, `WeeklySummarySkeleton`)**:
   - **Header**: Dynamic period title (`Ringkasan Harian` / `Mingguan` / `Bulanan` / `Tahunan`) + `WELLBEING` mono badge + right inline KPIs (`DURASI`, `TARGET`, `SKOR PUNCAK`), segmented period switcher (`Harian | Mingguan | Bulanan | Tahunan`), period stepper (`<`, range, `>`, current button) & `Sync sekarang`.
   - **4-Column Segmented Metric Strip**: `Total Durasi Periode`, `Target Periode` (`%` progress), `Status Tinjauan Draf` (`accepted` / `pending`), `Hari Dengan Sinyal` (`X hari` aktif).
   - **Charts Row (`grid-cols-1 lg:grid-cols-3 gap-4`)**:
     - Left 2 columns (`lg:col-span-2`): Timeline card (`rounded-xl border border-border bg-surface-subtle p-5`) with high-contrast monochrome/tonal stacked bars (`--chart-github`, `--chart-calendar`, `--chart-drive`, `--chart-manual` adapted in `.studio-theme` so both Light and Dark keep `>= 3:1` contrast), dashed horizontal gridlines, dark/light popover tooltip, and `sr-only` accessible table.
     - Right 1 column: `Target & Riwayat` card featuring `StudioRingGauge` (`%` of `targetHoursForPeriod`), plus total all-time recorded commits/hours and quick link to `/drafts/today` or latest active period.
   - **Sinyal Kepadatan Panel**: Structured `rounded-xl` card (`border-[var(--signal-border)] bg-[var(--signal-bg)]` when `peakScore >= 1`, `border-border bg-surface-subtle` when `0/3`), `Pengingat Istirahat Ringan` dismissible row, and `Workflow Attention`-style rule tiles (`40x40` icon boxes + clickable mono date pills linking to `/drafts/today?date=...`).

3. **`/reports` (`ReportsClient`, `ReportsSkeleton`)**:
   - **Header**: `Logbook & Export` + `PRODI EXPORT` badge + right inline KPIs (`ENTRI DITERIMA`, `TOTAL DURASI`, `PERIODE`) + `Sesuaikan Format Prodi` & `Export Excel (.xlsx)`.
   - **Collapsible Format Prodi Panel**: Studio panel (`rounded-xl border border-border bg-surface-subtle`) for header fields, custom fields, column visibility/labels/reordering, and live kop/column preview.
   - **Filter & View Bar**: Search input, `Tabel / Kartu` segmented toggle, `Dari` / `Sampai` date controls, quick range pills (`Semua Riwayat`, `30 Hari Terakhir`), and expandable `Filter` panel (`Kategori`, `Sumber`, `Akun tertaut`, `Urutkan`).
   - **Accepted Logbook DataTable (`Top Collections` aesthetic)**: `rounded-xl border border-border bg-surface-subtle overflow-hidden`, uppercase `11px` tracked table header (`TANGGAL`, `AKTIVITAS`, `KATEGORI`, `SUMBER`, `DURASI`, `AKSI`), crisp `1px` row dividers (`hover:bg-surface-card`), semantic status pills (`emerald`/`sky`/neutral), inline edit/unaccept/dismiss, and responsive `Kartu` view.

4. **`/settings/internship` (`SettingsPage`)**:
   - **Header**: `Pengaturan` + `SETTINGS` badge + segmented `Profil Magang` / `Integrasi & Repo` tabs.
   - **Profil Magang**: Studio form card (`rounded-xl border border-border bg-surface-subtle`) with clean 2-column grid inputs (`bg-background` / `bg-surface-active`, `border-border`, `focus-visible:ring-2`).
   - **Integrasi & Repo**: Connected GitHub & Google account rows with `emerald` Connected / error Relink pills, undoable unlink toast/banner, GitHub repo allowlist search + checkbox list + private opt-in, and `GoogleSourceRoutingPanel` styled in studio tokens.

5. **Auth, Onboarding, Privacy & Dev Tokens (`/login`, `/register`, `/forgot-password`, `/onboarding`, `/privacy`, `/dev/tokens`)**:
   - Shared `StudioPublicHeader` (`56px` bar with `PrologLogo`, `Prolog`, `ThemeToggle`, and contextual link such as `Landing Page` / `Masuk`).
   - `/login`, `/register`, `/forgot-password`: `.studio-theme` dark-first centered `max-w-md` `rounded-xl border border-border bg-surface-subtle p-6 sm:p-8` card, crisp studio inputs, OAuth buttons, and `DemoLoginButton` styled to match studio contrast.
   - `/onboarding`: `.studio-theme` `max-w-4xl` layout with `StudioPageHeader` (`Setup Magang` + `ONBOARDING` badge), 3-step segmented horizontal stepper (`1. Profil Magang`, `2. Tautan GitHub`, `3. Tautan Google`), and studio form/integration panels.
   - `/privacy`: `.studio-theme` `max-w-4xl` ledger (`rounded-xl border border-border bg-surface-subtle divide-y divide-border`) with mono `01`..`06` section indices.
   - `/dev/tokens`: Updated to showcase both Landing tokens (preserved) and `.studio-theme` Geiger Studio Light & Dark tokens with verified contrast ratios.

---

## 6. Left to the Builder

- Exact component file breakdown and incremental implementation order across shared tokens/primitives, `AppShell`, workspace screens, and auth/onboarding/privacy/tokens pages.
- Preserving all existing DOM semantics, `aria-*` attributes, keyboard shortcuts (`J`/`K`/`A`/`E`/`X`/`N`), and server action wiring.
- Running full verification (`npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `npm run audit:a11y`, plus interactive browser click-through in Light/Dark and Mobile/Desktop) and outputting the `antislop` Delivery Gate PASS/FAIL report.
