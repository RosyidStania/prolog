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
