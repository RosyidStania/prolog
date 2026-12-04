# Roadmap Implementasi — Prolog (*Project Log*)

Panduan kerja bertahap dari `S0-Foundation` sampai `S4-Export` menuju rilis **`v1.0.0` (Deadline: Selasa, 15 Desember 2026)** untuk kompetisi **TECHCOMFEST 2027 (UN SDG 3 — *Good Health and Well-Being*)**.

Dokumen ini diselaraskan dengan spesifikasi final Amru dan prioritas **Lean Scope (Opsi B)** di [GitHub Project #8](https://github.com/users/amrudzr/projects/8):
- [docs/BRD.md](docs/BRD.md) *(Final v3.0)*
- [docs/PRD.md](docs/PRD.md) *(Final v1.0)*
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) *(Final v1.0)*

> **Prinsip Penguncian Scope (Anti-Scope Guardrails):**
> - **Single-role `Mahasiswa` saja** (tanpa login dosen/mentor, tanpa tabel `reviews`).
> - **Export memakai Excel (`.xlsx`) via ExcelJS** (tanpa export Google Docs/Sheets di MVP).
> - **Metadata-only & Zero-Trust DB**: tanpa `files[].patch`/diff, tanpa isi dokumen Drive, **0 scope `gmail.*`**, enkripsi **AES-256-GCM pada 7 kolom sensitif (Opsi 7a)**.
> - **100% Deterministik**: tanpa AI/ML/LLM, tanpa gamifikasi (*streak*/skor produktivitas/*leaderboard*), tanpa efek suara, tanpa komponen UI Pro berbayar.

---

## Ringkasan Timeline & Milestone (Lean Scope Opsi B)

| Sprint | Target Tanggal | Fokus Utama (Teknis — `Rosyid` / `Both`) | Fokus Non-Teknis (`Amru`) | Tag Rilis |
|---|---|---|---|---|
| **S0-Foundation** | Kam 3 – Jum 4 Des 2026 | Kunci kontrak skema DB & API, migrasi 8 tabel + RLS, Design System *Calm Dashboard* & App Shell | Setup Supabase/Vercel/OAuth, Wireframe 5 layar & contoh format Excel prodi | `s0-done` |
| **S1-Sync** | Sab 5 – Sen 7 Des 2026 | Migrasi **Supabase Auth (Opsi A)** + RLS, OAuth GitHub & Google Calendar (Lean: 1 akun) + enkripsi 7 kolom, Onboarding & Allowlist | Skenario data demo 2 minggu (`seed.ts`), Draft Proposal TECHCOMFEST 2027 | `s1-done` |
| **S2-Review** | Sen 7 – Rab 9 Des 2026 | Connector GitHub & Calendar, Scheduler `pg_cron` batch + Estimasi Durasi (**Opsi 3b**), Layar `/drafts/today` (Agregasi/1:1, Flag **5a**, `A`/`E`/`X`) & `+ Aktivitas` | Checklist QA per layar (PRD AC) & uji Vercel Preview, Pitch Deck | `s2-done` |
| **S3-Signal** | Kam 10 – Jum 11 Des 2026 | Engine `DensitySignal` (5 aturan murni TS), `/summary/weekly` (Recharts + `sr-only` + nudge), `/reports` (Logbook DataTable & panel `Sesuaikan Format Prodi`) | Skrip Demo 90 Detik, Bank Q&A Juri, Audit Aksesibilitas (`axe DevTools`) | `s3-done` |
| **S4-Export** | Sab 12 – Min 13 Des 2026 *(Buffer 14 Des)* | Export 1-klik **Excel (`.xlsx`)** via ExcelJS, `seed.ts` & polish UI/a11y, Deploy produksi Vercel + Supabase + `pg_cron` + `keep-alive` | Rekam Video Demo 90 Detik, Screenshot Light/Dark & Gladi Bersih Final | `s4-done` / `v1.0.0` |
| **Stretch (P2)** | Min 13 – Sen 14 Des 2026 *(Opsional pasca-MVP)* | Retensi 90 hari (`pg_cron` SQL), Multi-Akun GitHub/Google & Opt-in Repo Privat Org, Connector Google Drive Metadata (`9route`) | — | — |

---

## Urutan Ketergantungan (Critical Path)

```mermaid
flowchart LR
  S0["S0: Schema 8 Tabel + RLS & Calm UI"] --> S1A["S1: Supabase Auth (Opsi A) & RLS"]
  S1A --> S1B["S1: OAuth GitHub & Calendar + AES-256-GCM (7 Kolom)"]
  S1B --> S1C["S1: Onboarding & Allowlist Repo"]
  S1C --> S2A["S2: Connectors, pg_cron Batch & Estimasi Durasi (3b)"]
  S2A --> S2B["S2: /drafts/today (Agregasi/1:1, Flag 5a, A/E/X)"]
  S2B --> S3A["S3: DensitySignal (5 Aturan) & /summary/weekly"]
  S2B --> S3B["S3: /reports Logbook DataTable & Format Prodi"]
  S3B --> S4A["S4: Export Excel (.xlsx) ExcelJS & Riwayat"]
  S4A --> S4B["S4: seed.ts, Audit A11y & Deploy Vercel+Supabase"]
  S4B -.-> STR["Stretch (P2): Retensi 90 Hari, Multi-Akun, Drive"]
```

---

## Sprint 0: `S0-Foundation` (3 – 4 Des 2026)

**Tujuan:** Menyelaraskan fondasi codebase Next.js 16 + Drizzle + Tailwind v4 ke kontrak final `ARCHITECTURE.md` (8 tabel + RLS + Supavisor `:6543`) dan sistem desain *Calm Productivity & Data Dashboard*.

### Checklist Pekerjaan
- [x] Scaffold Next.js 16 App Router + TypeScript + Tailwind v4 + Drizzle ORM + Vitest + CI (`.github/workflows/ci.yml`)
- [x] **Kunci kontrak skema DB & API (`Both`)**: selaraskan `docs/contract.md` dan `src/db/schema.ts` dengan `docs/ARCHITECTURE.md` (migrasi `drizzle/0001_smooth_pet_avengers.sql` sudah diterapkan; `DIRECT_DATABASE_URL` aktif di `drizzle.config.ts`):
  - Tambah kolom `users.draft_grouping_mode` (`aggregated` | `individual`) & `users.last_manual_sync_at` (`password_hash` nullable untuk Opsi A)
  - Tambah `internships.custom_fields` & `internships.export_template` (JSONB)
  - Tambah `linked_accounts.account_label`, `allowlisted_repos`, `source_config` (`9route`)
  - Tambah `sync_states.linked_account_id`, `locked_until`, index `sync_states_cron_idx`; `activities.linked_account_id`, `draft_entry_id` (`ON DELETE SET NULL`), `is_duration_estimated`
  - Tambah `draft_entries.summary`, `is_duration_estimated`, `source_item_count`, `has_density_flag`, `density_flag_reasons` (Opsi 5a), `reports.filename`, dan `wellbeing_signals.reasons`
- [x] **Kebijakan RLS & Trigger Supabase**: SQL migrasi idempoten [supabase/migrations/20261203000000_rls_and_auth_trigger.sql](supabase/migrations/20261203000000_rls_and_auth_trigger.sql) untuk policy `auth.uid() = id/user_id` pada 8 tabel + trigger `on_auth_user_created` siap dijalankan di Supabase SQL Editor / `supabase db push`
- [x] **Design System *Calm Dashboard* & App Shell**:
  - Konfigurasi `Inter` + `Geist Mono` (`tabular-nums`), palet netral *warm zinc* Light/Dark, 4 token status kartu (`auto`, `manual`, `flag` amber `--signal-*`, `error` `--destructive`), skala sudut `12px`/`16px`/`8px`/`pill` di `src/app/globals.css`, `src/app/layout.tsx`, & `DESIGN.md`
  - Bangun App Shell responsif (`md:` sidebar rail `≥ 768px`, bottom nav `< 768px`) dan petakan 5 route inti: `/onboarding`, `/drafts/today`, `/summary/weekly`, `/reports`, `/settings/internship` (dengan redirect kompatibel dari route lama)
  - Perbarui `/dev/tokens` untuk verifikasi kontras WCAG 2.2 AA (`≥ 4.5:1`) Light/Dark & 4 status kartu

**Gate selesai S0:** `npm run typecheck && npm run lint && npm run test && npm run build` lulus, migrasi 8 tabel + RLS sukses, tag `s0-done`.

---

## Sprint 1: `S1-Sync` (5 – 7 Des 2026) — *MVP-Lean (Opsi B)*

**Tujuan:** Mahasiswa login 1-klik lewat Supabase Auth (terpisah dari integrasi data), isolasi data ketat (RLS + server guard), menautkan 1 akun GitHub (publik/personal) & 1 akun Google Calendar (tanpa Gmail) dengan enkripsi AES-256-GCM pada 7 kolom.

### Tahap 1A — Migrasi ke Supabase Auth (Opsi A) & Isolasi Data
- [x] Pasang `@supabase/ssr` & `@supabase/supabase-js`; buat client browser/server (`src/lib/supabase/*`) dan perbarui `src/proxy.ts` untuk refresh sesi Supabase + proteksi route `(app)`
- [x] Buat helper `requireAuthUser()` (`src/lib/auth/guard.ts`) menggunakan `supabase.auth.getUser()` (bukan `getSession()`) + sinkronisasi idempoten `public.users` + filter eksplisit `eq(table.userId, user.id)`
- [x] Bangun `/login`, `/register`, `/forgot-password` (tombol 1-klik **Lanjutkan dengan Google** via **Google Identity Services + `signInWithIdToken` + SHA-256 nonce** agar tampil *"Login ke Prolog"* & **Lanjutkan dengan GitHub** scope identitas dasar Opsi A + fallback email/password), `/auth/callback`, dan `POST /api/auth/sync-profile` *(terverifikasi live di Supabase Auth)*
- [x] Verifikasi isolasi lintas akun (Mahasiswa A tidak bisa mengakses/mutasi data Mahasiswa B → `403`/`404`) & unit test guard (`src/lib/auth/__tests__/guard.test.ts`)

### Tahap 1B — Enkripsi 7 Kolom (Opsi 7a) & OAuth GitHub (Lean: 1 Akun)
- [x] Modul enkripsi AES-256-GCM (`src/lib/crypto.ts`) + unit test & redaksi secret (`gho_`, `ghu_`, `ya29.`, `1//`, `Bearer`)
- [x] Terapkan format `v1:<iv>:<tag>:<cipher>` + helper **Opsi 7a** (`encryptSensitiveText`/`decryptSensitiveText`/`encryptNullableText`/`decryptNullableText`) siap dipakai 7 kolom sensitif (`linked_accounts.access_token`, `linked_accounts.refresh_token`, `activities.title`, `draft_entries.title/summary/impact_note`, `reports.title`), dengan backward-compatibility dekripsi format lama
- [x] Selaraskan seluruh 10 route API S1 (`/api/auth/me`, `/api/internship*`, `/api/linked-accounts*`, `/api/github/repos`, `/api/oauth/*`) ke `getRequestAuthUser(request)` (mendukung penuh sesi Supabase Auth Opsi A) + tambah alias `/api/oauth/github/connect` & `/api/oauth/google/connect`

### Tahap 1C — OAuth Google Calendar (Lean: 1 Akun, Tanpa Gmail)
- [x] Alur OAuth Google dasar & penanganan `invalid_grant` → `needs_relink` sudah ada — selaraskan endpoint ke `/api/oauth/google/{connect,callback}` (`access_type=offline`, `prompt=select_account consent`, `include_granted_scopes=true`, scope `openid email profile calendar.readonly`, **0 scope `gmail.*`**)

### Tahap 1D — Onboarding Wizard & Allowlist Repo GitHub
- [x] Wizard 3 langkah di `/onboarding` (profil `internships` → tautan GitHub → tautan Google, tombol `'Lewati dulu'`, putus tautan *toast undo* 5 detik `sonner` tanpa memutus sesi login) — selaraskan dengan Supabase Auth & Server Actions (`saveInternshipAction`, `unlinkAccountAction`)
- [x] Pengambilan daftar repo & simpan allowlist sudah ada — selaraskan UI & `updateAllowlistAction` di `/settings/internship` (Lean: repo publik & personal)

**Gate selesai S1:** Auth Supabase 1-klik + fallback email lulus, isolasi 2 akun terbukti, token & teks terenkripsi AES-256-GCM tanpa bocor ke log, CI hijau, tag `s1-done`.

---

## Sprint 2: `S2-Review` (7 – 9 Des 2026) — *MVP-Lean (Opsi B)*

**Tujuan:** Metadata GitHub & Google Calendar tersinkronisasi terjadwal (`pg_cron`) maupun manual (throttle 1×/mnt), durasi terestimasi deterministik, dan mahasiswa dapat meninjau draf harian dalam ≤ 5 menit.

### Tahap 2A — Connectors Metadata-Only
- [x] `src/lib/connectors/github.ts`: hanya repo allowlist, commits (`≤ 140` karakter, tanpa `files[].patch`/diff), PR vs Issue (`pull_request`), pagination `Link`, backoff `403`/`429` + unit test — selaraskan output `raw_metadata` & enkripsi `title`
- [x] `src/lib/connectors/calendar.ts`: `events.list` (`singleEvents=true`, `orderBy=startTime`), tangani *all-day event* & `status=cancelled` + unit test — selaraskan dengan `source_config` & enkripsi `title`
  *(Catatan: `src/lib/connectors/drive.ts` sudah tersedia sebagai fondasi; integrasi penuh diaktifkan di item Stretch #30.)*

### Tahap 2B — Scheduler `pg_cron` Batching, Estimasi Durasi (Opsi 3b) & Upsert
- [x] Buat `src/lib/sync/duration-estimator.ts` (**Opsi 3b**): klaster sesi GitHub (repo & `work_date` sama, jeda `≤ 30` mnt → `min(120, span + 15)` mnt; item tunggal `15` mnt; `is_duration_estimated = true`), Calendar memakai durasi aktual (`is_duration_estimated = false`)
- [x] Buat `src/lib/sync/draft-materializer.ts`: mode **Agregasi (default)** per repo & `work_date` pada draf `pending` (tidak pernah memutasi draf `accepted`/`dismissed`) vs mode **Detail 1:1** (`users.draft_grouping_mode`)
- [x] Buat `src/lib/sync/orchestrator.ts` & `POST /api/cron/sync` (`Authorization: Bearer <CRON_SECRET>`, batch maks. **5 akun** `ORDER BY last_synced_at ASC NULLS FIRST LIMIT 5`, atomic lock `sync_states.locked_until` 60 mnt, retry eksponensial maks. 3×, overlap 5 mnt, idempotent upsert `unique(user_id, source, external_id)`)
- [x] Buat `POST /api/sync` (cek atomik `users.last_manual_sync_at` → `429` jika `< 60` detik, eksekusi non-blocking via Next.js `after()`) & `GET /api/sync/status` (lightweight polling)

### Tahap 2C — Layar `/drafts/today`, Input Manual Cepat & Pintasan Keyboard
- [x] Buat Server Actions (`src/actions/drafts.ts`): `acceptDraftAction`, `updateDraftAction` (`impact_note` + opsional koreksi durasi → re-run `DensitySignal`), `dismissDraftAction`, `restoreDraftAction`, `createManualActivityAction`, `toggleDraftGroupingModeAction`
- [x] Bangun `/drafts/today`: 4 grup (`Coding`, `Rapat`, `Dokumen`, `Manual`), toggle `Ringkas / Agregasi` vs `Detail 1:1`, cooldown client 60 detik pada `'Sync sekarang'`, kartu status `auto`/`manual`/`flag` amber (**Opsi 5a**)/`error`, 1 momen *tactile spring* (`motion`) saat Terima (`prefers-reduced-motion` aware), *optimistic UI* + *toast undo* 5 dtk (`sonner`) + rollback saat Buang, dan empty state persis **`'Tidak ada aktivitas tercatat. Tidak apa-apa.'`**
- [x] Bangun dialog/sheet `+ Aktivitas` (Base UI, radius `14–16px`, maks. 3 field: `judul`, `durasi`, `dampak/hasil`, `source=manual`) + pintasan keyboard `↑`/`↓`, `A`, `E`, `X`, `Esc` (otomatis nonaktif saat fokus di `<input>`/`<textarea>`/`<select>`)

**Gate selesai S2:** Sync terjadwal & manual idempoten, estimasi durasi & agregasi teruji Vitest, review `/drafts/today` lancar ≤ 5 menit, CI hijau, tag `s2-done`.

---

## Sprint 3: `S3-Signal` (10 – 11 Des 2026)

**Tujuan:** Evaluasi kepadatan kerja *rule-based* murni TypeScript (SDG 3), Ringkasan Mingguan aksesibel, serta Logbook DataTable & kustomisasi format prodi (Level 1).

### Tahap 3A — Engine `DensitySignal` & Pemetaan Flag Kartu (Opsi 5a)
- [x] Buat fungsi murni `src/lib/wellbeing/density-signal.ts` (tanpa ML/LLM) untuk **5 aturan deterministik** sesuai `users.timezone`:
  1. `daily_duration_exceeded` (`> min(480, round((target_hours_per_week / 5) * 60))` menit)
  2. `back_to_back_meetings` (`≥ 2` rapat berjeda `< 5` mnt berakumulasi `≥ 120` mnt, atau `≥ 3` rapat beruntun)
  3. `short_break_gaps` (`0 < gap < 15` menit antar-aktivitas berjadwal)
  4. `after_hours_activity` (`22:00`–`04:59` waktu lokal)
  5. `weekend_activity` (Sabtu/Minggu waktu lokal)
- [x] Hitung `score = min(3, triggered_rules.length)`, upsert `wellbeing_signals`, dan perbarui `draft_entries.has_density_flag` + `density_flag_reasons` (**Opsi 5a**) + unit test boundary case (`21:59` vs `22:00`, `14` vs `15` mnt, akhir pekan)

### Tahap 3B — Layar `/summary/weekly` & Nudge Tanpa Penalti
- [x] Bangun `/summary/weekly` + `dismissNudgeAction`: header `'Ringkasan Minggu Ini'` (`tabular-nums`), grafik timeline 7 hari (**Recharts** + tabel HTML `sr-only`), panel **Sinyal Kepadatan** *amber* hangat (1 kalimat netral per pemicu, tanpa diagnosis medis), banner *nudge* istirahat (*calm motion* Arc UI, dapat ditutup tanpa penalti), dan CTA `'Buka Logbook & Export'` ke `/reports?start=...&end=...`

### Tahap 3C — Layar `/reports` (Logbook DataTable & Panel `Sesuaikan Format Prodi`)
- [x] Tambahkan manajemen **Variabel Header Custom Prodi** (`internships.custom_fields`, maks. 10 item: `nim`, `prodi`, `fakultas`, `divisi`, dll.) di `/settings/internship`
- [x] Bangun `/reports`: **Logbook DataTable** hanya untuk draf `accepted`, filter SQL (rentang tanggal, kategori, sumber, akun) + **keyword search & sorting pasca-dekripsi AES-256-GCM**
- [x] Bangun panel **`Sesuaikan Format Prodi`** (`saveExportTemplateAction` + validasi Zod whitelist 10 variabel sistem `{{tanggal}}`..`{{tautan_bukti}}` & `{{custom.<key>}}`, tanpa `eval`, pratinjau langsung pada DataTable, tombol `'Reset ke Default'`)

**Gate selesai S3:** Unit test `DensitySignal` & whitelist template lulus, 0 gamifikasi/diagnosis medis, DataTable search pasca-dekripsi berjalan mulus, CI hijau, tag `s3-done`.

---

## Sprint 4: `S4-Export` (12 – 13 Des 2026 · Buffer 14 Des · Deadline 15 Des)

**Tujuan:** Export 1-klik Excel (`.xlsx`) via ExcelJS, data demo realistis 2 minggu, audit aksesibilitas WCAG 2.2 AA, dan deploy produksi HTTPS di Vercel + Supabase.

### Tahap 4A — Export Excel (`.xlsx`) via ExcelJS & Riwayat Laporan
- [x] Pasang `exceljs` & buat `src/lib/export/excel-builder.ts` (whitelist resolver deterministik tanpa `eval`): Sheet 1 `Logbook Magang` berisi blok header profil + `custom_fields`, tabel logbook terformat (auto-width, wrapText, hyperlink bukti), dan baris total durasi
- [x] Buat `POST /api/reports/export` (nama file `logbook-magang-<period_start>-sd-<period_end>.xlsx`, catat riwayat di `reports` dengan `title` terenkripsi AES-256-GCM, dukung `'Unduh Ulang .xlsx'`) + unit test payload bersih (tanpa diff/isi file)

### Tahap 4B — `seed.ts`, Polish UI & Audit Aksesibilitas
- [x] Implementasikan `src/db/seed.ts` (skenario data demo realistis 2 minggu dari Amru: GitHub, Calendar, Manual, 1–2 hari sinyal kepadatan, riwayat export) untuk demo 90 detik
- [x] Polish UI Light/Dark, jalankan audit **axe DevTools** (`@axe-core/playwright` WCAG 2.0/2.1/2.2 AA via `npm run audit:a11y` pada Chromium) pada seluruh 5 layar (mobile `< 768px` & desktop `≥ 768px`) → pastikan **0 critical/serious violations**, **0 horizontal overflow**, dan kontras `≥ 4.5:1` (`src/lib/__tests__/a11y-contrast.test.ts`)

### Tahap 4C — Deploy Produksi Vercel (Hobby) + Supabase (Free) (`Both`)
- [ ] Konfigurasi Environment Variables produksi di Vercel (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `DATABASE_URL` Supavisor `:6543`, `DIRECT_DATABASE_URL`, `TOKEN_ENCRYPTION_KEY`, `GITHUB_CLIENT_*`, `GOOGLE_CLIENT_*`, `CRON_SECRET`, `NEXT_PUBLIC_APP_URL`) — *panduan & preflight siap di `docs/DEPLOY.md` & `npm run deploy:check`*
- [ ] Daftarkan production OAuth `redirect_uri` di GitHub OAuth App & Google Cloud Console (pastikan akun demo juri masuk *Test Users* Google)
- [ ] Aktifkan jadwal `pg_cron` + `pg_net` untuk `POST /api/cron/sync` (`supabase/setup_pg_cron.sql` sudah dibuat; tinggal jalankan di Supabase SQL Editor) & verifikasi `.github/workflows/keep-alive.yml` (sudah dibuat untuk ping `GET /api/health` setiap 3 hari)
- [ ] Uji end-to-end alur demo 90 detik di domain produksi HTTPS Vercel tanpa error di Function Logs (`npm run deploy:check -- --url https://<domain>`)

**Gate selesai S4:** Demo 90 detik lulus di HTTPS produksi, export `.xlsx` rapi di Excel/LibreOffice, 0 pelanggaran a11y kritis/serius, tag `s4-done` & `v1.0.0`.

---

## Stretch Goals (P2 — 13–14 Des 2026, Setelah MVP-Lean Selesai)

Sesuai pemisahan prioritas **Lean Scope (Opsi B)** di [GitHub Project #8](https://github.com/users/amrudzr/projects/8):
- [ ] **`[S4][Stretch]` Retensi 90 Hari**: jadwalkan `pg_cron` SQL harian (`prune-expired-activities` pukul `02:00 UTC`) untuk menghapus baris `activities` dengan `draft_entries.accepted_at <= NOW() - INTERVAL '90 days'` tanpa merusak `draft_entries` & `reports` + test simulasi hari ke-89 vs ke-91
- [ ] **`[Stretch]` Multi-Akun GitHub/Google & Opt-in Repo Privat Organisasi**: dukung `unique(user_id, provider, provider_user_id)` dengan `account_label` per akun + tombol *re-consent* opt-in scope `repo` + banner panduan persetujuan *Organization Owner*
- [ ] **`[Stretch]` Connector Google Drive Metadata (`9route`)**: aktifkan scope `drive.metadata.readonly`, toggle `drive_enabled` + `selected_drive_folder_ids` di `linked_accounts.source_config`, dan sambungkan `src/lib/connectors/drive.ts` (`changes.list`) ke orchestrator sync

---

## Rutinitas Quality Gate Sebelum Setiap PR

```bash
npm run typecheck
npm run lint
npm run test
npm run build
```

> **Konvensi Git:** branch `feat/<sprint>-<slug>`, commit bergaya Conventional Commits (`feat:`, `fix:`, `test:`, `docs:`, `chore:`), dan tandai setiap akhir sprint dengan tag `s0-done` sampai `s4-done`.
> **Peringatan Keamanan:** jangan pernah merotasi `TOKEN_ENCRYPTION_KEY` di produksi tanpa migrasi dekripsi–enkripsi ulang seluruh 7 kolom terenkripsi.
