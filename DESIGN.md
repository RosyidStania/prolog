# DESIGN.md — Prolog Calm Productivity & Data Dashboard

Selaras dengan [docs/PRD.md](docs/PRD.md) (§5) dan [docs/BRD.md](docs/BRD.md) (§7).

## Identity & Visual Direction
- **Sistem Desain:** *Calm Productivity & Data Dashboard* (`shadcn/ui Base UI` + `Tailwind CSS v4` + pola *calm motion* `Arc UI OSS` + pola dashboard & DataTable `BoardUI OSS`).
- **Palette (Warm Zinc/Slate — Light & Dark Parity):**
  - **Light:** `#fafaf9` (`--background`), `#ffffff` (`--card`), `#f4f4f5` (`--muted` / `--secondary`), `#18181b` (`--foreground` / `--primary`), `#52525b` (`--muted-foreground`), `#e4e4e7` (`--border` hairline `1px`).
  - **Dark:** `#09090b` (`--background`), `#111113` (`--card`), `#18181b` (`--muted`), `#1f1f23` (`--secondary`), `#fafafa` (`--foreground` / `--primary`), `#a1a1aa` (`--muted-foreground`), `#27272a` (`--border` hairline `1px`).
  - **4 Token Status Kartu (WCAG 2.2 AA `>= 4.5:1`):**
    1. `auto`: `--card` + hairline `1px` `--border`.
    2. `manual`: `--secondary` + `--secondary-foreground`.
    3. `flag` (**Opsi 5a**): warm amber `--signal-bg` / `--signal-border` / `--signal-fg` (bukan merah).
    4. `error`: `--destructive` / `--error-bg` / `--error-fg` khusus kegagalan sync / `'Perlu taut ulang'`.
- **Typography:**
  - **UI & Headings:** `Inter` (`--font-sans`).
  - **Numbers, Durations, Dates & Code:** `Geist Mono` (`--font-mono`) dengan `font-variant-numeric: tabular-nums`.
- **Geometry & Motion:**
  - Kartu `12px` (`--radius-card`), dialog/sheet `16px` (`--radius-sheet`), tombol `8px` (`--radius-button`), badge `pill` (`--radius-pill`).
  - Transisi umum `150–200ms ease-out`; tepat **1 momen *tactile spring*** saat menerima kartu draf (`Terima` / `A`); menghormati `prefers-reduced-motion: reduce`; **sound off**.
  - Nol emoji di copy UI, nol gamifikasi (*streak*/skor/*leaderboard*), nol *glassmorphism* atau *gradient* dekoratif.
  - Target sentuh minimum `24×24 px` (rekomendasi `44×44 px` di mobile), fokus `:focus-visible` `2px solid`, kontras WCAG 2.2 AA (`>= 4.5:1`).
