# DESIGN.md — Prolog Editorial Monochrome Direction

## Identity & Visual Direction
- **Referensi Pengguna:** Hitam putih minimalis, bersih, dan editorial (terinspirasi gaya *DSGN* — permukaan putih murni, ruang kosong lega, garis *hairline* `1px`, tipografi serif elegan untuk judul utama, dan tombol persegi tegas berkontras tinggi).
- **Palette (Monochrome Ink & Paper):**
  - **Light:** `#ffffff` (canvas utama), `#f6f6f6` (permukaan blok halus), `#efefef` (container), `#0a0a0a` (tinta utama & tombol CTA), `#525252` (teks pendukung), `#e5e5e5` (border *hairline*).
  - **Dark:** `#0a0a0a` (canvas utama), `#121212` (permukaan blok), `#1c1c1c` (container), `#f5f5f5` (tinta utama & tombol CTA), `#a8a8a8` (teks pendukung), `#262626` (border *hairline*).
  - **Semantic Exceptions (Kontrak SDG 3 / `TC-S0-06`):** `tertiary-container` amber hangat khusus sinyal kepadatan kerja, dan `error-container` khusus kegagalan sync / `'Perlu taut ulang'`.
- **Typography (Ketat: Maksimal 2 Font):**
  - **Font 1 — Display / Headings:** `Playfair Display` (`--font-serif`) untuk `h1`, judul layar utama, dan wordmark `PROLOG`.
  - **Font 2 — Body, UI & Kode:** `Roboto Flex` (`--font-sans`) untuk seluruh teks isi, navigasi, tombol, angka (`tabular-nums`), dan tag `<code>` (`--font-mono` dipetakan ke `--font-sans` agar tidak pernah memuat font ke-3).
- **Geometry & Rhythm:**
  - Sudut tajam & arsitektural: tombol & input `0px` (`rounded-none`), kartu `2px` (`--radius-card: 2px`), sheet/dialog tetap `28px` sesuai spesifikasi `TC-S2-14`.
  - Tanpa *drop-shadow* berlebihan, tanpa gradasi warna-warni, tanpa gamifikasi.
  - Target sentuh minimum `44px`, fokus `:focus-visible` tegas `2px solid`, kontras WCAG 2.2 AA (`>= 4.5:1`).
