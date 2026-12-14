# DESIGN.md — Prolog Calm Productivity & Data Dashboard

Selaras dengan [docs/PRD.md](docs/PRD.md) (§5) dan [docs/BRD.md](docs/BRD.md) (§7).

## Identity & Visual Direction
- **Sistem Desain:** *Calm Productivity & Data Dashboard* (`shadcn/ui Base UI` + `Tailwind CSS v4` + pola *calm motion* `Arc UI OSS` + pola dashboard & DataTable `BoardUI OSS`), dioptimalkan dengan prinsip **RYUX (`RX-UI-01..33`, `RX-RD-01..04`)**.
- **Palette Roles (*Warm Stone + Deep Pine Sage* — Light & Dark Parity):**
  - **Light:** `#fafaf8` (`--background`), `#ffffff` (`--card`), `#f3f3ef` (`--muted` / `--secondary`), `#18181b` (`--foreground`), `#52525b` (`--muted-foreground`), `#e5e5e0` (`--border` hairline `1px`), `#164e3b` (`--primary` *Deep Pine Sage*), `#ecfdf5` (`--primary-soft` untuk indikator nav aktif).
  - **Dark:** `#0b0d0c` (`--background`), `#121514` (`--card`), `#181b1a` (`--muted`), `#1d211f` (`--secondary`), `#f4f4f1` (`--foreground`), `#a1a1aa` (`--muted-foreground`), `#252a28` (`--border` hairline `1px`), `#86efac` (`--primary` *Soft Sage Mint* di atas `#052e16`), `#11291f` (`--primary-soft`).
  - **4 Token Status Kartu (WCAG 2.2 AA `>= 4.5:1`):**
    1. `auto`: `--card` + hairline `1px` `--border`.
    2. `manual`: `--secondary` + `--secondary-foreground`.
    3. `flag` (**Opsi 5a**): warm amber `--signal-bg` / `--signal-border` / `--signal-fg` (bukan merah).
    4. `error`: `--destructive` / `--error-bg` / `--error-fg` khusus kegagalan sync / `'Perlu taut ulang'`.
- **Layout Web-First & Anti Box-in-Box:**
  - Desktop (`>= 1024px`) mengutamakan komposisi 2 kolom asimetris (area aksi/daftar utama di kiri, panel konteks & metrik sticky di kanan) serta *ledger* metrik berpemisah garis tipis untuk menghindari kartu bersarang berlapis.
  - Responsif penuh mulai lebar minimum `320px` hingga `1440px+` tanpa *horizontal page overflow*.
- **Typography:**
  - **UI & Headings:** `Inter` (`--font-sans`).
  - **Numbers, Durations, Dates & Code:** `Geist Mono` (`--font-mono`) dengan `font-variant-numeric: tabular-nums`.
- **Geometry & Motion:**
  - Kartu `12px` (`--radius-card`), dialog/sheet `16px` (`--radius-sheet`), tombol `8px` (`--radius-button`), badge `pill` (`--radius-pill`).
  - Transisi umum `150–200ms ease-out`; tepat **1 momen *tactile spring*** saat menerima kartu draf (`Terima` / `A`); menghormati `prefers-reduced-motion: reduce`; **sound off**.
  - Nol emoji di copy UI, nol gamifikasi (*streak*/skor/*leaderboard*), nol *glassmorphism* atau *gradient* dekoratif.
  - Target sentuh minimum `24×24 px` (rekomendasi `44×44 px` di mobile), fokus `:focus-visible` `2px solid`, kontras WCAG 2.2 AA (`>= 4.5:1`).

## Scoped Workspace Theme (`.studio-theme`, Geiger Studio)
Seluruh halaman non-landing (`/drafts/today`, `/summary/*`, `/reports`, `/settings/internship`, `/login`, `/register`, `/forgot-password`, `/onboarding`, `/privacy`, `/dev/tokens`) dibungkus dalam scope `.studio-theme` dengan default Dark-first dan paritas Light penuh, sementara landing page (`/`) tetap menggunakan token Warm Stone + Deep Pine Sage (`:root` / `:root[data-theme="dark"]`) dan font `Inter`.

- **Typography:**
  - **UI & Headings (`.studio-theme`):** `Geist` (`--font-geist-sans`) via `--app-font-sans`.
  - **Numbers, Badges & Code:** `Geist Mono` (`--font-geist-mono`) dengan `tabular-nums`.
- **Monochrome Surface Stepping (`.studio-theme` Dark Default):**
  - `--background: #161616`, `--surface-subtle: #1a1a1a`, `--card: #202020`, `--surface-active: #242424`, `--surface-hover: #2a2a2a`, `--popover / --surface-dialog: #2e2e2e`, `--surface-strong: #333333`.
  - `--foreground: #e7e7e7`, `--muted-foreground: #a3a3a3`, `--text-secondary: #949494`, `--border: #333333`, `--border-strong: #474747`.
  - `--primary: #ffffff` di atas `--primary-foreground: #161616`.
  - `--sidebar: #1a1a1a`, `--sidebar-foreground: #a3a3a3`, `--sidebar-accent: #2a2a2a`, `--sidebar-accent-foreground: #e7e7e7`, `--sidebar-border: #2a2a2a`.
  - `--topbar-bg: rgba(22, 22, 22, 0.85)`, `--topbar-border: #2a2a2a`.
- **Light Mode Parity (`:root[data-theme="light"] .studio-theme`):**
  - `--background: #ffffff`, `--surface-subtle: #f9fafb`, `--card: #ffffff`, `--secondary / --muted / --accent: #f4f4f5`, `--surface-active / --surface-strong: #e5e7eb`, `--surface-hover: #f3f4f6`.
  - `--foreground: #09090b`, `--muted-foreground / --text-secondary: #52525b`, `--border: #e4e4e7`, `--border-strong: #d4d4d4`.
  - `--primary: #18181b` di atas `--primary-foreground: #fafafa`.
  - `--sidebar: #fafafa`, `--sidebar-foreground: #3f3f46`, `--sidebar-accent: #e5e7eb`, `--sidebar-accent-foreground: #09090b`, `--sidebar-border: #e4e4e7`.
  - `--topbar-bg: rgba(255, 255, 255, 0.88)`, `--topbar-border: #e4e4e7`.
- **Chart & Semantic Status Tokens:**
  - Grafik timeline menggunakan palet monokrom/tonal ber-kontras tinggi (`--chart-github`, `--chart-calendar`, `--chart-drive`, `--chart-manual`).
  - Pill status terhubung & otomatis memakai `--badge-emerald-*` dan `--badge-sky-*` yang mengikuti `data-theme`, sedangkan sinyal kepadatan UN SDG 3 tetap memakai warm amber (`--signal-*`) dan kegagalan sync memakai `--error-*` / `--destructive`.
