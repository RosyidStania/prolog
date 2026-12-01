# Roadmap Implementasi & Penyelesaian Test Case — Prolog

Panduan kerja bertahap dari `S0-Foundation` sampai `S4-Export` (target deadline **15 Desember 2026**) untuk menuntaskan seluruh **51 test case** pada [docs/test-cases.md](docs/test-cases.md) di codebase Next.js Full-Stack ini.

---

## Ringkasan Timeline & Milestone

| Sprint | Target Tanggal | Fokus Utama | Test Case | Tag Rilis |
|---|---|---|---|---|
| **S0-Foundation** | Sel 1 – Rab 2 Des 2026 | Migrasi DB 8 tabel, kontrak API, token M3, CI | `TC-S0-01` – `TC-S0-06` (6 TC) | `s0-done` |
| **S1-Sync** | Kam 3 – Sab 5 Des 2026 | Auth mahasiswa, isolasi akun, OAuth GitHub & Google, Onboarding, Allowlist | `TC-S1-01` – `TC-S1-12` (12 TC) | `s1-done` |
| **S2-Review** | Min 6 – Sel 8 Des 2026 | Connector GitHub/Calendar/Drive, Sync & Dedup, Draf Hari Ini, Input Manual & Shortcut | `TC-S2-01` – `TC-S2-14` (14 TC) | `s2-done` |
| **S3-Signal** | Rab 9 – Kam 10 Des 2026 | Sinyal kepadatan rule-based, Ringkasan Mingguan & Nudge, Layar Export | `TC-S3-01` – `TC-S3-10` (10 TC) | `s3-done` |
| **S4-Export** | Jum 11 – Min 13 Des 2026 *(Buffer 14 Des)* | Export Google Docs + Sheets, Retensi 90 hari, Audit A11y, Deploy Produksi | `TC-S4-01` – `TC-S4-09` (9 TC) | `s4-done` |

---

## Urutan Ketergantungan (Critical Path)

```mermaid
flowchart LR
  S0["S0: DB Migrate & CI"] --> S1A["S1: Auth & Session"]
  S1A --> S1B["S1: OAuth GitHub & Google"]
  S1B --> S1C["S1: Onboarding & Allowlist"]
  S1C --> S2A["S2: Connectors & Sync Job"]
  S2A --> S2B["S2: Draf Hari Ini & Shortcut"]
  S2B --> S3A["S3: Density Signal & Mingguan"]
  S2B --> S3B["S3: Layar Export & Riwayat"]
  S3B --> S4A["S4: Google Docs + Sheets Export"]
  S4A --> S4B["S4: Prune 90 Hari, Audit A11y & Deploy"]
```

---

## Sprint 0: `S0-Foundation` (Sel 1 – Rab 2 Des 2026)

**Status saat ini:** Scaffolding Next.js, skema Drizzle 8 tabel (`src/db/schema.ts`), token M3 (`/dev/tokens`), helper enkripsi (`src/lib/crypto.ts`), dan CI sudah siap. Tinggal menjalankan migrasi ke PostgreSQL lokal/cloud dan verifikasi visual.

### Checklist Pekerjaan
- [x] Scaffold Next.js App Router + TypeScript + Tailwind v4 + Vitest + CI (`.github/workflows/ci.yml`) → **`TC-S0-04`**
- [x] Definisikan skema 8 tabel inti di `src/db/schema.ts` tanpa tabel `reviews`
- [x] Buat token M3 Expressive (`src/app/globals.css`) & halaman cek kontras `/dev/tokens` → **`TC-S0-05`**, **`TC-S0-06`**
- [x] Salin `.env.example` ke `.env.local`, isi `DATABASE_URL`, `AUTH_SECRET`, dan `TOKEN_ENCRYPTION_KEY`
- [x] Jalankan `npm run db:generate && npm run db:migrate` lalu tulis integration test schema untuk verifikasi 8 tabel, constraint unik `activities(user_id, source, external_id)`, dan enum `source` → **`TC-S0-01`**, **`TC-S0-02`**, **`TC-S0-03`**
- [x] Verifikasi visual `/dev/tokens` dan 5 halaman dasar di mode light & dark (`npm run dev`)

**Gate selesai S0:** `npm run typecheck && npm run lint && npm run test && npm run build` lulus, migrasi DB sukses, tag `s0-done`.

---

## Sprint 1: `S1-Sync` (Kam 3 – Sab 5 Des 2026)

**Tujuan:** Mahasiswa bisa register/login dengan isolasi data ketat, menautkan GitHub & Google OAuth secara aman (token terenkripsi), menyelesaikan onboarding, dan mengatur allowlist repo.

### Tahap 1A — Auth Mahasiswa & Isolasi Data
- [x] Buat modul auth & session cookie terenkripsi (`src/lib/auth.ts`, password hashing `scrypt`/`argon2`, helper `requireUser()`)
- [x] Buat Route Handlers `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me` + halaman `/login` & `/register` → **`TC-S1-01`**
- [x] Buat guard kepemilikan data (`assertOwnedByUser`) dan seeder 2 akun mahasiswa (`src/db/seed-isolation.ts`) lalu uji akses lintas akun pada semua 6 entitas → **`TC-S1-02`**

### Tahap 1B — OAuth GitHub & Enkripsi Token
- [x] Unit test enkripsi AES-256-GCM & redaksi log (`src/lib/__tests__/crypto.test.ts`) → **`TC-S1-05`** *(unit dasar lulus; tambahkan cek DB/log integrasi)*
- [ ] Buat `GET /api/oauth/github/start` (CSRF `state` di HTTP-only cookie, scope `read:user public_repo`) & `GET /api/oauth/github/callback` → **`TC-S1-03`**, **`TC-S1-04`**
- [ ] Implementasikan helper refresh token GitHub & fallback `needs_relink` saat expired → **`TC-S1-06`**

### Tahap 1C — OAuth Google (Tanpa Gmail)
- [ ] Buat `GET /api/oauth/google/start` (`access_type=offline`, `prompt=consent`, `include_granted_scopes=true`, scope `openid email profile calendar.readonly drive.metadata.readonly`) & `GET /api/oauth/google/callback` → **`TC-S1-07`**
- [ ] Tangani `invalid_grant` / token expired dengan mengubah `linked_accounts.status` ke `needs_relink` (`'Perlu taut ulang'`) → **`TC-S1-08`**

### Tahap 1D — Onboarding Wizard & Allowlist Repo
- [ ] Bangun wizard 3 langkah di `/onboarding` (profil `internships` + target jam mingguan → tautan GitHub → tautan Google, tombol `Lewati dulu`) → **`TC-S1-09`**
- [ ] Tambahkan aksi unlink dengan 5 detik `sonner` undo toast (tanpa modal blokir) dan navigasi keyboard penuh → **`TC-S1-10`**
- [ ] Buat `GET /api/github/repos`, `PATCH /api/internship/allowlist`, dan re-consent opt-in scope `repo` privat + UI di `/pengaturan` → **`TC-S1-11`**, **`TC-S1-12`**

**Gate selesai S1:** Semua 12 TC S1 lulus (termasuk test isolasi 2 akun), CI hijau, tag `s1-done`.

---

## Sprint 2: `S2-Review` (Min 6 – Sel 8 Des 2026)

**Tujuan:** Metadata aktivitas dari GitHub, Calendar, dan Drive tersinkronisasi idempoten dan bisa direview mahasiswa dalam ≤5 menit/hari.

### Tahap 2A — Connectors Metadata-Only
- [ ] Buat `src/lib/connectors/github.ts`: baca hanya repo di `allowedRepos`, pisahkan PR vs Issue via key `pull_request`, potong pesan commit ≤140 karakter, buang `files[].patch`, tangani `Link` pagination & backoff `403`/`429` + unit test `fetch` mock → **`TC-S2-01`**, **`TC-S2-02`**, **`TC-S2-03`**
- [ ] Buat `src/lib/connectors/calendar.ts`: `events.list` (`singleEvents=true`), tangani all-day event & `status=cancelled` + unit test → **`TC-S2-04`**
- [ ] Buat `src/lib/connectors/drive.ts`: `changes.list` metadata-only (`id,name,mimeType,modifiedTime,webViewLink`), simpan `newStartPageToken` ke `sync_states.cursor_token` + unit test → **`TC-S2-05`**

### Tahap 2B — Orchestrator Sync, Dedup & Cron
- [ ] Buat `src/lib/sync/runner.ts`: lock anti-overlap via `sync_states.status`, 3x retry + exponential backoff, 5-menit cursor overlap, idempotent upsert pada `unique(user_id, source, external_id)`, dan generator `draft_entries` → **`TC-S2-06`**, **`TC-S2-07`**
- [ ] Lengkapi `POST /api/sync` dengan rate-limit `1x/menit/mahasiswa` (`429`) → **`TC-S2-08`**
- [ ] Buat `POST /api/cron/sync` dengan validasi header `Authorization: Bearer <CRON_SECRET>` (`401` jika tidak valid) → **`TC-S2-09`**

### Tahap 2C — Layar Draf Hari Ini, Input Manual & Shortcut
- [ ] Buat `GET /api/drafts`, `POST /api/drafts`, `PATCH /api/drafts/[id]` (aksi `accept`, `edit impact`, `discard`, `restore`)
- [ ] Bangun UI Draf Hari Ini di `src/app/page.tsx`: 4 grup (`Coding`, `Rapat`, `Dokumen`, `Manual`), inline edit hanya `dampak/hasil`, optimistic Discard + `sonner` undo toast & rollback saat gagal, polling status sync, empty state persis `'Tidak ada aktivitas tercatat. Tidak apa-apa.'`, dan `prefers-reduced-motion` → **`TC-S2-10`**, **`TC-S2-11`**, **`TC-S2-12`**, **`TC-S2-13`**
- [ ] Bangun modal/sheet `+ Aktivitas` (radius `28px`, maks 3 field: `judul`, `durasi`, `dampak/hasil`, `source=manual`, `secondary-container`) + keyboard shortcut `ArrowUp`/`ArrowDown` & `A`/`E`/`X` yang nonaktif di dalam `<input>`/`<textarea>` → **`TC-S2-14`**

**Gate selesai S2:** Semua 14 TC S2 lulus, review harian terasa lancar ≤5 menit, CI hijau, tag `s2-done`.

---

## Sprint 3: `S3-Signal` (Rab 9 – Kam 10 Des 2026)

**Tujuan:** Evaluasi kepadatan kerja rule-based yang netral + tampilan ringkasan mingguan dan layar persiapan export laporan.

### Tahap 3A — Engine Sinyal Kepadatan (Rule-Based)
- [ ] Buat fungsi murni `src/lib/wellbeing/density-signal.ts` (tanpa ML/LLM) untuk 5 aturan dalam `users.timezone`: durasi harian tinggi, rapat back-to-back, jeda `<15 menit`, after-hours `>=22:00`, dan aktivitas akhir pekan → skor `0..3` + 1 kalimat netral per aturan
- [ ] Tulis unit test lengkap termasuk semua boundary case (`21:59` vs `22:00`, jeda `14` vs `15` menit, Jumat malam vs Sabtu/Minggu) dan upsert ke `wellbeing_signals` → **`TC-S3-01`**, **`TC-S3-02`**, **`TC-S3-03`**, **`TC-S3-04`**

### Tahap 3B — Layar Ringkasan Mingguan & Nudge
- [ ] Buat `GET /api/weekly` & `PATCH /api/wellbeing/[date]/dismiss`
- [ ] Bangun `/mingguan`: grafik timeline 7 hari + tabel `sr-only`, panel sinyal kepadatan warna hangat `tertiary-container` (istilah `'sinyal kepadatan'`, bukan diagnosis), banner nudge istirahat dismissible tanpa penalti, dan tombol `Siapkan draft laporan` ke `/export?from=...&to=...` → **`TC-S3-05`**, **`TC-S3-06`**, **`TC-S3-07`**

### Tahap 3C — Layar Export & Riwayat Laporan
- [ ] Buat `GET /api/reports` & preview draf `accepted` berdasarkan rentang tanggal
- [ ] Bangun `/export`: date-range picker & preview hanya draf `accepted`, banner izin inkremental jika scope Docs/Sheets belum aktif, polling progres export tanpa WebSocket, daftar riwayat laporan + tombol `Salin tautan` (toast konfirmasi), serta error state `'Perlu taut ulang'` + tombol coba lagi → **`TC-S3-08`**, **`TC-S3-09`**, **`TC-S3-10`**

**Gate selesai S3:** Semua 10 TC S3 lulus, zero streak/gamifikasi, zero layar mentor, CI hijau, tag `s3-done`.

---

## Sprint 4: `S4-Export` (Jum 11 – Min 13 Des 2026 · Buffer 14 Des · Deadline 15 Des)

**Tujuan:** Export nyata ke Google Docs & Sheets, pembersihan metadata 90 hari, seeder demo 2 minggu, audit aksesibilitas final, dan deploy produksi HTTPS.

### Tahap 4A — Export Google Docs + Sheets
- [ ] Tambahkan alur re-consent inkremental Google untuk `https://www.googleapis.com/auth/documents` dan `https://www.googleapis.com/auth/spreadsheets` → **`TC-S4-01`**
- [ ] Implementasikan `src/lib/export/google-reports.ts` & aktifkan `POST /api/reports/export` (buat Google Doc naratif dengan header `internships` + ringkasan draf `accepted`, serta Google Sheet terstruktur; simpan URL di `reports`) + test mock payload bersih tanpa diff/isi file → **`TC-S4-02`**
- [ ] Tangani error API / `invalid_grant` (tandai `reports.status = failed`, redaksi token di `error_message`, update `linked_accounts.status = needs_relink`) → **`TC-S4-03`**

### Tahap 4B — Retensi 90 Hari & Prune Metadata Mentah
- [ ] Buat `src/lib/retention/prune-metadata.ts` & `POST /api/cron/prune` (kosongkan `activities.metadata` dan isi `metadata_pruned_at` untuk aktivitas yang drafnya `accepted` >90 hari lalu; pertahankan token terenkripsi, `draft_entries`, dan `reports`)
- [ ] Tulis test simulasi hari ke-89 vs hari ke-91 → **`TC-S4-04`**, **`TC-S4-05`**

### Tahap 4C — Seeder Demo, Audit A11y & Deploy Produksi
- [ ] Buat seeder realistis 2 minggu (`src/db/seed-demo.ts`: GitHub, Calendar, Drive, Manual, 1–2 hari sinyal kepadatan, 1 riwayat report) + tulis skrip demo 90 detik → **`TC-S4-06`**
- [ ] Jalankan audit axe DevTools pada seluruh 5 layar (Light & Dark, mobile `<600px` & desktop `>=1024px`) dan pastikan `0` critical/serious violations → **`TC-S4-07`**
- [ ] Deploy ke target produksi HTTPS (Vercel + Neon/Supabase atau VPS), daftarkan production OAuth redirect URI di GitHub & Google Cloud Console (tambahkan akun demo juri ke Google Test Users) → **`TC-S4-08`**
- [ ] Konfigurasi scheduled cron (`/api/cron/sync` & `/api/cron/prune`) dengan `CRON_SECRET`, uji end-to-end di domain produksi HTTPS, dan pastikan zero error di log → **`TC-S4-09`**

**Gate selesai S4:** Seluruh 51/51 TC lulus, demo 90 detik berjalan mulus di HTTPS produksi, tag `s4-done`.

---

## Rutinitas Quality Gate Sebelum Setiap PR

```bash
npm run typecheck
npm run lint
npm run test
npm run build
```

> **Konvensi Git:** branch `feat/<sprint>-<slug>`, commit bergaya Conventional Commits (`feat:`, `fix:`, `test:`, `docs:`, `chore:`), dan tandai setiap akhir sprint dengan tag `s0-done` sampai `s4-done`.
