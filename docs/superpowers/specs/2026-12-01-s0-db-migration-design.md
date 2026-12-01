# Desain Migrasi Database S0 (`S0-Foundation`) — Prolog + Supabase

## 1. Intent & Mengapa (Why)
Menuntaskan fondasi database Sprint 0 (`S0-Foundation`) untuk aplikasi logbook magang mahasiswa **Prolog** agar 8 tabel inti beserta enum, constraint, indeks, dan pengamanan Row-Level Security (RLS) terpasang secara terverifikasi di project Supabase **`projectlog`** (`rtsrxaomjxidlkaqiafp`, PostgreSQL 17, `ap-northeast-1`), sekaligus meloloskan integration test schema (`TC-S0-01` s/d `TC-S0-03`) dan CI quality gate (`TC-S0-04`) sebelum masuk ke Sprint 1 (`S1-Sync`).

## 2. Goals, Non-Goals, & Anti-Goals
- **Goals:**
  - Menghasilkan artefak migrasi SQL Drizzle (`./drizzle`) dari `src/db/schema.ts` untuk tepat 8 tabel inti + 8 enum PostgreSQL.
  - Mengaktifkan `.enableRLS()` pada seluruh 8 tabel di schema `public` (standar keamanan Supabase agar Data API publik `anon` terkunci rapat) dan menambahkan indeks FK `draft_entries(activity_id)`.
  - Menyiapkan `.env.local` dan pemuatan env otomatis untuk `drizzle-kit` & `vitest` (`--env-file-if-exists=.env.local`), serta konfigurasi koneksi SSL yang kompatibel baik untuk Supabase Session Pooler maupun PostgreSQL lokal/CI.
  - Menerapkan migrasi ke Supabase `projectlog` dan memverifikasinya lewat MCP Supabase (`list_tables` & `get_advisors`).
  - Menulis integration test `src/db/__tests__/schema.test.ts` untuk `TC-S0-01`, `TC-S0-02`, dan `TC-S0-03`, serta menyiapkan container ephemeral `postgres:16` di `.github/workflows/ci.yml` (`TC-S0-04`).
- **Non-Goals:**
  - Belum mengimplementasikan logika autentikasi, OAuth GitHub/Google, atau seeder isolasi 2 akun (cakupan Sprint 1).
  - Tidak menggunakan Supabase Auth atau `@supabase/supabase-js` di sisi klien — aplikasi tetap memakai arsitektur Next.js App Router + Drizzle ORM server-side sesuai `docs/contract.md`.
- **Anti-Goals (Kegagalan Desain walau Teknis Jalan):**
  - Menyisakan tabel `reviews` atau kolom role mentor/dosen (`TC-S0-01`).
  - Membiarkan tabel di schema `public` Supabase terbuka tanpa RLS terhadap Data API publik.
  - Integration test yang mengotori atau menghapus data mahasiswa/dev di tabel `public` Supabase.
  - Membocorkan kredensial `DATABASE_URL`, `AUTH_SECRET`, atau `TOKEN_ENCRYPTION_KEY` ke repositori git atau log.

## 3. Constraints
- **Koneksi IPv4 Supabase:** Host direct `db.rtsrxaomjxidlkaqiafp.supabase.co` hanya me-resolve IPv6 (`AAAA`); koneksi dari mesin lokal/ISP IPv4 wajib memakai URI **Session Pooler (port `5432`)** dari Supabase Dashboard (`Connect -> Session pooler`).
- **Kontrak Skema (`docs/contract.md` & `docs/test-cases.md`):**
  - Tepat 8 tabel: `users`, `internships`, `linked_accounts`, `sync_states`, `activities`, `draft_entries`, `reports`, `wellbeing_signals`.
  - Unique constraint `activities(user_id, source, external_id)` (`activities_user_source_external_uidx`) mendukung penolakan duplikat & `onConflictDoUpdate`.
  - Enum `activity_source` hanya menerima `github`, `calendar`, `drive`, `manual` (menolak nilai seperti `gmail`).
- **Node & Tooling:** Lokal berjalan di Node >= 22 (`v26.13.1`), CI berjalan di Node `22` (`ubuntu-latest`), sehingga flag native `--env-file-if-exists=.env.local` didukung penuh tanpa paket `dotenv` tambahan.

## 4. Approaches yang Dipertimbangkan
1. **Pendekatan A (Dipilih) — Supabase `projectlog` untuk App/Dev + Isolasi Test (`TEST_DATABASE_URL` / Cleanup Cascade) + Ephemeral `postgres:16` di GitHub Actions CI**
   - *Cara kerja:* `.env.local` mengarahkan `DATABASE_URL` ke Supabase `projectlog` untuk `db:migrate` dan `next dev`. Integration test `vitest` memprioritaskan `TEST_DATABASE_URL` (fallback ke `DATABASE_URL` dengan migrasi idempoten & penghapusan baris uji ber-prefix unik via `ON DELETE CASCADE`). Di GitHub Actions CI, service container `postgres:16` menjalankan migrasi dari nol pada DB `prolog_test`.
   - *Trade-off:* Cukup 1 project Supabase gratis, data dev di Supabase aman, dan CI langsung hijau tanpa bergantung pada jaringan eksternal atau GitHub Secret di tahap awal.
2. **Pendekatan B — Full Supabase Cloud untuk Lokal maupun GitHub Actions CI**
   - *Cara kerja:* Lokal dan GitHub Actions sama-sama menembak ke Supabase Cloud melalui GitHub Secret `DATABASE_URL`.
   - *Trade-off:* Menguji instance cloud langsung dari CI, namun rawan konflik konkuren antar-run CI kecuali membuat project Supabase ke-2 khusus test serta mewajibkan setup GitHub Secret sejak S0.

**Alasan memilih Pendekatan A:** Paling ringkas (1 project Supabase `projectlog`), menjaga kebersihan data dev di tabel `public`, sekaligus menguji migrasi Drizzle dari nol secara deterministik di setiap run CI.

## 5. Keputusan Pengguna
- Menggunakan **Supabase** (project `projectlog` / `rtsrxaomjxidlkaqiafp` di `ap-northeast-1`) sebagai database cloud utama di `.env.local`.
- Memasang & menghubungkan plugin resmi **Supabase MCP** di Antigravity untuk inspeksi project, verifikasi tabel, dan security/performance advisor.
- Memilih **Pendekatan A** untuk pembagian beban Supabase (dev/prod) vs integration test & GitHub Actions CI (`postgres:16`).

## 6. Keputusan Teknis Builder (Builder Calls)
- **RLS Default-Deny untuk Data API Publik:** Menambahkan `.enableRLS()` pada semua 8 definisi `pgTable` di `src/db/schema.ts` tanpa membuat policy `anon`/`authenticated`. Role `postgres` (yang dipakai Drizzle server-side) memiliki `bypassrls`, sehingga aplikasi Next.js berjalan tanpa hambatan sementara akses publik ke PostgREST Data API tertutup rapat.
- **Indeks Foreign Key Lengkap:** Menambahkan `index("draft_entries_activity_id_idx").on(table.activityId)` pada `draft_entries` di `src/db/schema.ts`.
- **Helper Koneksi DB & SSL (`src/db/index.ts`):** Mengekspor helper `createPool(connectionString)` dan `getDb()` yang otomatis mengaktifkan `ssl: { rejectUnauthorized: false }` untuk host `.supabase.com` / `.supabase.co` (mencegah error sertifikat pooler di `node-postgres`) dan `ssl: false` untuk `localhost` / `127.0.0.1` (CI & Postgres lokal).
- **Script Env Otomatis (`package.json`):** Memperbarui script `db:generate`, `db:migrate`, `db:push`, `db:studio`, dan `test` agar memuat `.env.local` secara otomatis bila tersedia (`NODE_OPTIONS='--env-file-if-exists=.env.local'` atau argumen setara).
- **Verifikasi Ganda Migrasi:** Menjalankan migrasi SQL yang dihasilkan Drizzle ke Supabase `projectlog` dan memvalidasi hasilnya menggunakan `supabase_mcp` (`list_tables` + `get_advisors` tipe `security` & `performance`) serta Vitest (`TC-S0-01` s/d `TC-S0-04`).
