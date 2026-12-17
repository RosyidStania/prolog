# Panduan Deploy Produksi — Vercel (Hobby) + Supabase (Free)

Dokumen ini merangkum langkah deterministik **Tahap 4C** untuk men-deploy **Prolog** ke Vercel (Hobby) dan Supabase (Free Tier) tanpa kelelahan koneksi pooler, kebocoran secret ke client bundle, maupun kegagalan OAuth callback.

---

## 1. Migrasi Database & RLS ke Supabase

1. Di Dashboard Supabase → **Connect** (jangan memakai host langsung `db.<ref>.supabase.co` karena IPv6-only), salin dua connection string:
   - **Transaction Pooler (`:6543`)** → digunakan oleh runtime serverless Vercel (`DATABASE_URL`).
   - **Session Pooler (`:5432`)** → digunakan oleh `drizzle-kit` migrasi & seeding (`DIRECT_DATABASE_URL`).
2. Jalankan migrasi Drizzle terhadap database Supabase produksi menggunakan `DIRECT_DATABASE_URL`:
   ```bash
   DIRECT_DATABASE_URL="postgresql://postgres.<ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres" npm run db:migrate
   ```
3. Buka **Supabase Dashboard → SQL Editor** dan jalankan isi berkas [`supabase/migrations/20261203000000_rls_and_auth_trigger.sql`](../supabase/migrations/20261203000000_rls_and_auth_trigger.sql) untuk mengaktifkan Row Level Security (`owner_isolation`) pada seluruh 8 tabel serta trigger `on_auth_user_created`.
4. *(Opsional untuk demo 90 detik)* Jalankan skenario demo 2 minggu:
   ```bash
   DATABASE_URL="postgresql://postgres.<ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres" npm run db:seed
   ```

---

## 2. Environment Variables Produksi di Vercel (Hobby)

Konfigurasikan variabel berikut di **Vercel → Project Settings → Environment Variables** (pisahkan Environment **Production** vs **Preview**):

| Variabel | Scope | Keterangan Penting |
| :--- | :--- | :--- |
| `NEXT_PUBLIC_APP_URL` | Public + Server | Domain HTTPS produksi Vercel, mis. `https://prolog-app.vercel.app` (tanpa trailing slash). |
| `NEXT_PUBLIC_SUPABASE_URL` | Public + Server | Project URL dari Supabase Settings → API. |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Public + Server | Anon/Publishable Key dari Supabase Settings → API. |
| `SUPABASE_SERVICE_ROLE_KEY` | **Server-Only** | Service Role Key dari Supabase Settings → API (jangan pernah memakai prefix `NEXT_PUBLIC_`). |
| `DATABASE_URL` | **Server-Only** | **Supavisor Transaction Pooler (`:6543`)** dari Supabase Connect. |
| `DIRECT_DATABASE_URL` | **Server-Only / CI** | **Supavisor Session Pooler (`:5432`)** untuk `drizzle-kit migrate`. |
| `AUTH_SECRET` | **Server-Only** | 32-byte hex acak (`node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`). |
| `TOKEN_ENCRYPTION_KEY` | **Server-Only** | 64-char hex (32 byte). **PERINGATAN:** jangan pernah dirotasi di produksi tanpa migrasi re-enkripsi 7 kolom sensitif. |
| `GITHUB_CLIENT_ID` | **Server-Only** | Client ID dari GitHub OAuth App produksi. |
| `GITHUB_CLIENT_SECRET` | **Server-Only** | Client Secret dari GitHub OAuth App produksi. |
| `GITHUB_REDIRECT_URI` | **Server-Only** | `https://<DOMAIN_PRODUKSI_VERCEL>/api/oauth/github/callback` (opsional jika `NEXT_PUBLIC_APP_URL` sudah diset). |
| `NEXT_PUBLIC_GOOGLE_CLIENT_ID` | Public + Server | Client ID Google OAuth Web Application (untuk Google Identity Services & Picker App ID). |
| `NEXT_PUBLIC_GOOGLE_API_KEY` | Public (HTTP Referrer) | API Key Google Cloud yang dibatasi ke *Google Picker API* & *HTTP Referrer* domain produksi. |
| `GOOGLE_CLIENT_ID` | **Server-Only** | Client ID Google OAuth Web Application yang sama. |
| `GOOGLE_CLIENT_SECRET` | **Server-Only** | Client Secret Google OAuth Web Application. |
| `GOOGLE_REDIRECT_URI` | **Server-Only** | `https://<DOMAIN_PRODUKSI_VERCEL>/api/oauth/google/callback` (opsional jika `NEXT_PUBLIC_APP_URL` sudah diset). |
| `CRON_SECRET` | **Server-Only** | Secret acak untuk otorisasi `POST /api/cron/sync` dari Supabase `pg_cron`. |

---

## 3. Registrasi OAuth & Auth Callback Produksi

1. **Supabase Auth (`Authentication → URL Configuration`)**
   - **Site URL**: `https://<DOMAIN_PRODUKSI_VERCEL>`
   - **Redirect URLs**: tambahkan `https://<DOMAIN_PRODUKSI_VERCEL>/auth/callback`
2. **GitHub OAuth App (`Settings → Developer settings → OAuth Apps`)**
   - **Homepage URL**: `https://<DOMAIN_PRODUKSI_VERCEL>`
   - **Authorization callback URL**: `https://<DOMAIN_PRODUKSI_VERCEL>/api/oauth/github/callback`
3. **Google Cloud Console (`APIs & Services → Credentials`)**
   - **Authorized JavaScript origins**: `https://<DOMAIN_PRODUKSI_VERCEL>`
   - **Authorized redirect URIs**:
     - `https://<DOMAIN_PRODUKSI_VERCEL>/api/oauth/google/callback` (sinkronisasi Calendar)
     - `https://<PROJECT_REF>.supabase.co/auth/v1/callback` (jika memakai Google login via Supabase OAuth)
   - **OAuth Consent Screen → Audience / Test Users**: pastikan akun Google mahasiswa & akun demo juri terdaftar selama status masih *Testing*.

---

## 4. Aktivasi `pg_cron` + `pg_net` & GitHub Actions Keep-Alive

1. **Sinkronisasi Terjadwal (`pg_cron` + `pg_net`)**:
   - Buka [`supabase/setup_pg_cron.sql`](../supabase/setup_pg_cron.sql).
   - Ganti `<DOMAIN_PRODUKSI_VERCEL>` dan `<CRON_SECRET>` sesuai deployment Vercel, lalu jalankan di **Supabase Dashboard → SQL Editor**.
   - Verifikasi job `sync-activities-batch` (`*/30 * * * *`) aktif di `cron.job`.
2. **Anti-Pause Supabase 7 Hari (`.github/workflows/keep-alive.yml`)**:
   - Di repository GitHub **Settings → Secrets and variables → Actions → Variables**, tambahkan variabel:
     - `PRODUCTION_URL` = `https://<DOMAIN_PRODUKSI_VERCEL>`
   - Workflow [`.github/workflows/keep-alive.yml`](../.github/workflows/keep-alive.yml) berjalan otomatis tiap 3 hari (`0 3 */3 * *`) dan dapat dipicu manual lewat **Actions → Keep-Alive Health Ping → Run workflow** untuk memeriksa `GET /api/health` (`SELECT 1` ke Supabase).

---

## 5. Verifikasi Pasca-Deploy & Demo 90 Detik

1. Jalankan pemeriksaan HTTP otomatis ke domain produksi:
   ```bash
   npm run deploy:check -- --url https://<DOMAIN_PRODUKSI_VERCEL>
   ```
2. Uji alur demo 90 detik di domain HTTPS produksi:
   - Login / masuk sesi mahasiswa → buka `/onboarding` & hubungkan GitHub + Google Calendar.
   - Buka `/drafts/today`, jalankan *Sync Sekarang*, terima/edit/buang draf + tambah aktivitas manual.
   - Buka `/summary/weekly` untuk memverifikasi grafik 7 hari & kartu sinyal kepadatan kerja.
   - Buka `/reports`, uji pencarian & export `.xlsx` (`logbook-magang-<awal>-sd-<akhir>.xlsx`), lalu buka ulang file di Excel/LibreOffice.
   - Periksa **Vercel → Logs** untuk memastikan **0 error 500** dan tidak ada token `gho_`/`ya29.` tercetak di log.

## Retensi dan migrasi setelah audit

1. Hitung kandidat duplikasi dengan `SELECT count(*) FROM public.activities WHERE source = 'drive' AND raw_metadata ? 'name';`. Setelah meninjau hasil dan cadangan, terapkan [migrasi nama Drive](../supabase/migrations/20261217010000_remove_drive_metadata_name.sql). Jalankan ulang hitungan dan pastikan hasilnya nol. Skrip ini dijalankan terpisah dari migrasi Drizzle.
2. Jalankan [setup cron](../supabase/setup_pg_cron.sql) sesuai bagian 4. Periksa zona waktu cron UTC dan dua job aktif. Job sinkronisasi berjalan setiap 30 menit. Job `prune-expired-activities` dijadwalkan pada `0 2 * * *`.
3. Periksa hasil eksekusi di `cron.job_run_details`. Hanya aktivitas dengan draf diterima lebih dari 90 hari lalu yang diproses. Kolom `pruned_at` menandai baris yang sudah dibersihkan. Metadata yang tersisa hanya penanda platform, deployment GitHub dan agenda seharian. Tautan bukti mentah pada ekspor lama dapat hilang. Judul terenkripsi, draf, durasi dan laporan tetap tersedia.
4. Pantau jeda antar-sinkronisasi Supabase. Setiap siklus memproses maksimal lima proyek per akun. Respons yang menyatakan hasil terpotong memicu kegagalan tanpa memajukan cursor. Periksa volume log dan jeda aktual sebelum mengandalkan jendela DDL 24 jam.

## Integrasi opsional v2.1

### Zoom Host

1. Daftarkan aplikasi OAuth pengelolaan pengguna dengan callback HTTPS `/api/oauth/zoom/callback`. Izinkan pembacaan profil pengguna sendiri untuk memetakan ID host. Atur `ZOOM_CLIENT_ID`, `ZOOM_CLIENT_SECRET`, `ZOOM_REDIRECT_URI` dan `ZOOM_WEBHOOK_SECRET_TOKEN` di server.
2. Daftarkan URL HTTPS `/api/webhooks/zoom`, validasi endpoint, lalu aktifkan `meeting.ended`, `meeting.participant_joined` dan `meeting.participant_left`.
3. Pilih Pengaturan → Integrasi → Zoom → Tautkan akun Zoom. Setelah memberi izin, selenggarakan rapat uji dan periksa apakah pembaruan durasi masuk ke draf yang sama. Uji juga pembatalan izin dan pemutusan akun.

### Ekstensi Chromium

1. Jalankan `npm run build:extension -- https://domain-prolog-anda`. Tanpa argumen, proses menggunakan `NEXT_PUBLIC_APP_URL` dari lingkungan shell atau `http://localhost:3000`. Periksa tujuan dalam `build/prolog-extension/origin.mjs` sebelum memuat paket.
2. Di halaman ekstensi Chromium, aktifkan mode pengembang dan muat folder `build/prolog-extension` melalui **Load unpacked**. Masuk ke Prolog pada domain yang sama. Ekstensi menggunakan sesi pengguna tanpa menyertakan secret server.
3. Klik ikon untuk mulai merekam. Penanda ON berarti aktif. Buka tab Meet, Zoom, Docs atau Sheets selama minimal 30 detik, lalu pindah tab atau klik ikon lagi untuk berhenti. Periksa draf. Waktu tab aktif merupakan perkiraan penggunaan, tanpa verifikasi kehadiran.
4. Penanda tanda seru berarti perlu memeriksa koneksi atau login. Antrean yang belum terkirim hanya disimpan selama sesi browser. Jika akun berubah, kembali ke akun semula untuk mengirim antrean. Hindari menyalakan beberapa sumber pencatatan untuk rapat yang sama jika ingin mencegah duplikasi.
5. Untuk menguji registrasi worker di profil sementara, jalankan `npm run test:extension` dengan Chromium Playwright terpasang atau set `CHROMIUM_PATH` ke biner Chromium. Perintah ini membangun ulang paket untuk alamat dari variabel lingkungan atau localhost.
