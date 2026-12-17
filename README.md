# Prolog (*Project Log*) — SDG Digital Wellbeing Internship Log

**Prolog** adalah aplikasi web *single-role* khusus **Mahasiswa Magang** untuk menyusun logbook magang harian secara otomatis dari **metadata** aktivitas kerja (GitHub, Google Calendar / Meet / Zoom, Google Docs & Sheets via Google Picker, Vercel, Supabase, Jira Cloud, serta input manual cepat) dengan deteksi beban kerja berbasis aturan waktu (*rule-based*) dan ekspor **Excel (`.xlsx`)** siap serah sesuai format program studi.

> **Kompetisi:** TECHCOMFEST 2027 — *Web Application Competition*  
> **Sub-Tema 3:** *Smart Lifestyle & Digital Wellbeing* — *"Web Solutions for Enhancing Productivity and Everyday Quality of Life"* (**UN SDG 3: *Good Health and Well-Being***)  
> **URL Produksi:** `https://prolog-tan.vercel.app`

---

## Mengapa Prolog?

1. **Efisiensi Kerja (Review ≤ 5 Menit/Hari):** Mengumpulkan jejak kerja dari multi-akun GitHub (commit/PR/issue/deployments), Google Calendar (deteksi Meet/Zoom & filter RSVP), Google Drive (`drive.file` + Picker revisi Docs/Sheets milik sendiri), Vercel, Supabase, dan Jira Cloud (*allowlist* & *source routing* per akun) ke dalam 6 kategori (`Coding`, `Rapat`, `Dokumen`, `Deployment`, `Perencanaan`, `Manual`), dengan mode **Agregasi** maupun **Detail 1:1** serta pintasan keyboard (`A` / `E` / `X` / `↑` / `↓`).
2. **Keseimbangan Hidup Digital & Pengelolaan Stres (UN SDG 3):** Modul `DensitySignal` mengevaluasi 5 aturan *timestamp* secara deterministik di TypeScript murni (skor `0–3`, tanpa AI/LLM dan tanpa diagnosis medis) untuk menandai aktivitas lewat pukul `22:00`, akhir pekan, rapat beruntun, jeda istirahat sempit, dan kelebihan jam harian—tanpa *streak*, *leaderboard*, atau skor produktivitas yang menekan mental.
3. **Privasi Terjaga (*Privacy by Design* & *Zero-Trust DB*):**
   - Hanya mengambil **metadata** (pesan commit dipotong maks. 140 karakter tanpa `files[].patch`/diff; tanpa mengunduh isi file Google Drive; **0 scope `gmail.*`**).
   - Seluruh token OAuth dan kolom teks aktivitas sensitif dienkripsi **AES-256-GCM** di lapis aplikasi (`TOKEN_ENCRYPTION_KEY`) sebelum disimpan ke PostgreSQL.
   - Isolasi data ketat per mahasiswa menggunakan **PostgreSQL Row Level Security (RLS)** di 8 tabel + verifikasi server `requireAuthUser()`.
4. **Logbook DataTable & Ekspor `.xlsx` Format Prodi:** Mahasiswa dapat menyaring dan mencari log `accepted` pasca-dekripsi, menyesuaikan variabel kop (*NIM, Prodi, Fakultas, Divisi*) serta urutan/label kolom, lalu mengunduh file **Excel (`.xlsx`)** via **ExcelJS** tanpa mewajibkan dosen/mentor membuat akun.

---

## Akses Cepat Dewan Juri (Demo Tanpa Registrasi Rumit)

- Buka halaman utama `/` atau `/login`, lalu klik **`Coba Akun Demo`** (`/api/auth/demo`) untuk langsung masuk menggunakan data skenario magang **2 minggu** (*seeder* `src/db/seed.ts`) yang mencakup aktivitas GitHub, Google Calendar, input manual, sinyal kepadatan, dan riwayat laporan.
- Untuk menguji alur pengguna baru dari awal, daftar/masuk melalui `/login` untuk langsung diarahkan ke wizard **`/onboarding`**.

---

## Stack Teknologi & Arsitektur

- **Framework:** Next.js 16 (App Router, TypeScript Strict) · React 19
- **Styling & UI:** Tailwind CSS v4 · komponen primitif kustom (*Calm Productivity & Data Dashboard*) · `lucide-react` · `motion` · `sonner` · `recharts`
- **Database & Auth:** Supabase (PostgreSQL + Auth `@supabase/ssr` + RLS + `pg_cron`/`pg_net`) · Drizzle ORM (`pg`)
- **Ekspor & Pengujian:** `exceljs` · `zod` · Vitest · Playwright + `@axe-core/playwright`
- **Hosting:** Vercel (Hobby) + GitHub Actions CI & Keep-Alive

### Atribusi Aset & Pustaka *Open-Source*
Aplikasi ini dibangun mandiri tanpa template situs siap pakai (*no website builder / prebuilt site template*). Seluruh tipografi, ikon, dan pustaka berikut digunakan sesuai lisensi *open-source* masing-masing:
- **Font:** `Inter` & `Geist Mono` (`next/font/google`, SIL Open Font License)
- **Ikon & Visualisasi:** `lucide-react` (ISC), `recharts` (MIT), serta logo SVG kustom (`src/components/prolog-logo.tsx`)
- **Utilitas Inti:** Next.js, React, Tailwind CSS, Drizzle ORM, ExcelJS, Zod, Motion, Sonner (MIT / Apache-2.0)

---

## Menjalankan Secara Lokal

1. Salin berkas environment:
   ```bash
   cp .env.example .env.local
   ```
2. Isi variabel wajib di `.env.local`:
   - `NEXT_PUBLIC_APP_URL` (`http://localhost:3000`)
   - `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`
   - `DATABASE_URL` & `DIRECT_DATABASE_URL` (PostgreSQL / Supabase Pooler)
   - `AUTH_SECRET` & `TOKEN_ENCRYPTION_KEY` (64 karakter hex / 32 byte)
   - Kredensial OAuth / integrasi opsional untuk sinkronisasi live: `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `NEXT_PUBLIC_GOOGLE_CLIENT_ID`, `NEXT_PUBLIC_GOOGLE_API_KEY`, `VERCEL_CLIENT_ID`/`SECRET`, `SUPABASE_OAUTH_CLIENT_ID`/`SECRET`, `JIRA_CLIENT_ID`/`SECRET`, `EXTENSION_INGEST_SECRET`, dan `CRON_SECRET`
3. Jalankan migrasi skema & (opsional) seed demo:
   ```bash
   npm ci
   npm run db:migrate
   npm run db:seed
   ```
4. Jalankan server pengembangan:
   ```bash
   npm run dev
   ```

## Perintah Verifikasi

```bash
npm run typecheck
npm run lint
npm run test
npm run build
```

## Kebijakan Keamanan & Produksi

- **Dilarang merotasi `TOKEN_ENCRYPTION_KEY`** di produksi tanpa menjalankan migrasi dekripsi–enkripsi ulang pada token OAuth dan kolom teks terenkripsi.
- Panduan lengkap deployment produksi (Vercel Env, Supabase RLS, `pg_cron`, dan OAuth callback) tersedia pada [docs/DEPLOY.md](docs/DEPLOY.md).
