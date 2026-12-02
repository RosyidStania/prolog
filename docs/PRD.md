# Product Requirements Document (PRD)
## Prolog (*Project Log*) — SDG Digital Wellbeing Internship Log

| Atribut Dokumen | Detail |
| :--- | :--- |
| **Nama Produk** | **Prolog** (*Project Log*) — SDG Digital Wellbeing Internship Log |
| **Nama Repositori** | `prolog` |
| **Dokumen Referensi** | [BRD.md](file:///c:/Users/Amru/OneDrive/文档/Projects/Competition/TECHCOMFEST2027/docs/BRD.md) (**Final v3.0**) · [ARCHITECTURE.md](file:///c:/Users/Amru/OneDrive/文档/Projects/Competition/TECHCOMFEST2027/docs/ARCHITECTURE.md) |
| **Konteks Kompetisi** | TECHCOMFEST 2027 — UN SDG 3 (*Good Health and Well-Being*) |
| **Target Rilis** | `v1.0.0` — **Selasa, 15 Desember 2026** (Sprint S0–S4: 3–13 Des 2026 · Buffer: 14 Des 2026) |
| **Platform & Stack** | Next.js 16 Fullstack (App Router, TypeScript) · Vercel (Hobby) · Supabase (PostgreSQL, Auth, RLS, `pg_cron`/`pg_net`) · Drizzle ORM · ExcelJS (`.xlsx`) |
| **Sistem Desain** | *Calm Productivity & Data Dashboard* (`shadcn/ui Base UI` + `Tailwind CSS v4` + `Arc UI OSS` + `BoardUI OSS`) |
| **Status Dokumen** | **Final v1.0** — Tersinkronisasi 100% dengan BRD Final v3.0 |

---

## 1. Visi Produk, Masalah Pengguna & Tujuan Terukur

### 1.1 Visi Produk
Menyediakan ruang kerja logbook magang yang **tenang, cepat ditinjau (≤ 5 menit/hari), dan menjaga privasi (*metadata-only* + enkripsi AES-256-GCM)** bagi mahasiswa magang, sekaligus memantau beban jam kerja secara objektif melalui **Deteksi Sinyal Kepadatan** selaras **UN SDG 3 (*Good Health and Well-Being*)** tanpa tekanan gamifikasi maupun akses invasif.

### 1.2 Pemetaan Tujuan Bisnis ke Kapabilitas Produk & KPI

| Kode BRD | Tujuan Bisnis | Kapabilitas Produk Utama | Indikator Keberhasilan (KPI Terukur) |
| :--- | :--- | :--- | :--- |
| **BO-01** | **Efisiensi Review Log Harian** | Mode default **Agregasi** (per repo/file per hari) + switch ke **Detail 1:1**, estimasi durasi deterministik, aksi cepat **Terima / Edit / Buang**, input manual ≤ 3 field, pintasan `A`/`E`/`X` & `↑`/`↓`. | Waktu review & persetujuan draf harian mahasiswa **≤ 5 menit/hari**. |
| **BO-02** | **Kesejahteraan Digital Selaras SDG 3** | Evaluasi 5 aturan *timestamp* murni TypeScript (`DensitySignal`, skor `0–3`), penanda kartu *amber* lembut (**Opsi 5a**), Ringkasan Mingguan 7 hari, *nudge* istirahat ringan tanpa penalti. | **0 elemen gamifikasi toksik** (tanpa streak, skor produktivitas, leaderboard, atau penalti); **0 klaim diagnosis medis**. |
| **BO-03** | **Privasi & Keamanan Data (*Privacy by Design*)** | Login 1-klik terpisah dari `linked_accounts` (**Opsi A**), metadata saja (commit ≤ 140 char tanpa diff/patch, Drive metadata tanpa unduh isi, **0 scope `gmail.*`**), enkripsi **AES-256-GCM** (**Opsi 7a**) pada 7 kolom sensitif, retensi 90 hari. | **0 kebocoran** token plaintext (`gho_`/`ghu_`), teks aktivitas plaintext, diff kode, atau isi dokumen; **0 scope `gmail.*`**. |
| **BO-04** | **Visualisasi & Ekspor Logbook Sesuai Format Prodi** | **Logbook DataTable** interaktif (filter + search pasca-dekripsi), variabel header custom prodi (`custom_fields`), panel **`Sesuaikan Format Prodi`** (`export_template`), ekspor 1-klik **Excel (`.xlsx`)** via ExcelJS. | Mahasiswa dapat mengunduh `.xlsx` terformat sesuai kebutuhan prodi dalam **1 klik** tanpa mewajibkan login dosen/mentor. |
| **BO-05** | **Kesiapan Produksi Infrastruktur Serverless Gratis** | Next.js 16 + Supavisor `:6543`, penjadwalan `pg_cron`+`pg_net` batch maks. 5 akun/eksekusi, throttle manual 1×/mnt (`last_manual_sync_at`), retensi `pg_cron` harian, keep-alive `/api/health` 3 harian. | Berjalan **100% di Vercel Hobby & Supabase Free** tanpa VPS/paket berbayar; bebas timeout & *7-day inactivity pause*. |

### 1.3 Batasan Produk & Anti-Scope Guardrails (Tegas Dilarang)
Seluruh perancangan UI, API, dan skema database wajib mematuhi batasan *Out-of-Scope* berikut:
1. **Hanya 1 Peran In-App (`Mahasiswa`)**: Dilarang menambah login dosen/mentor, tabel `reviews`, *dashboard approval*/revisi, atau pengiriman email/notifikasi otomatis ke pembimbing.
2. **Tanpa Export Google Docs/Sheets di MVP**: Dilarang meminta scope Google `documents` atau `spreadsheets` di MVP 15 Des; ekspor menggunakan **Excel (`.xlsx`)** lokal di server tanpa kolom tanda tangan statis atau kolom kosong manual di luar kolom aktivitas/header.
3. **Tanpa Pengambilan Konten Sensitif**: Dilarang mengambil/menyimpan *source code*, `files[].patch`/diff GitHub, komentar review PR panjang, isi dokumen Google Drive, serta dilarang keras meminta scope **`gmail.*`**.
4. **Tanpa Sinkronisasi Tanpa Filter**: Dilarang menyinkronkan repo GitHub di luar *allowlist* akun terkait atau layanan/kalender/folder Google yang dinonaktifkan pada `source_config`.
5. **Tanpa AI / ML / LLM / Diagnosis Medis**: Dilarang memanggil API LLM, memakai model ML, menyisipkan UI *AI agent/chat/trace* (seperti modul agentic `affectUI` atau `BoardUI`), atau menampilkan label diagnosis kesehatan mental/klinis.
6. **Tanpa Gamifikasi, Suara & Visual AI Slop**: Dilarang menyertakan *streak*, skor produktivitas, *leaderboard*, *badge* pencapaian, grafik perbandingan antar-mahasiswa, efek suara (seperti pada referensi Kobra/Bencho), *confetti*, *gradient* dekoratif, *glassmorphism*, ilustrasi AI, atau emoji pada copy UI.
7. **Tanpa Ketergantungan Berbayar & Over-Engineering Template**: Dilarang memakai komponen Pro berbayar (Arc Pro, BoardUI Pro, Kobra Pro, Bencho Pro, affectUI Pro), *custom field per entri harian* (Level 2), *multi-preset template* (Level 3), atau *template engine* pengeksekusi kode (`eval`).

---

## 2. Persona Pengguna & Konteks Pemakaian

### 2.1 Persona Utama (Pengguna In-App): Mahasiswa Magang
- **Profil**: Mahasiswa semester akhir yang menjalani magang teknis/non-teknis (Software Engineering, Product, Data, UI/UX, atau Riset) selama 3–6 bulan dan wajib menyetor logbook harian/mingguan ke kampus/mentor industri.
- **Lingkungan Kerja Nyata**:
  - Sering memiliki **lebih dari 1 akun GitHub** (akun pribadi + akun organisasi kantor/kampus) dan **lebih dari 1 akun Google** (email pribadi + Google Workspace instansi magang).
  - Aktivitas terpecah antara *commit/PR/issue* GitHub, rapat Google Calendar, penyuntingan dokumen kerja di Google Drive, serta pekerjaan luring/diskusi lapangan.
- **Pain Points**:
  1. Rekonstruksi aktivitas di akhir hari/minggu melelahkan dan sering terlewat.
  2. Khawatir aplikasi pencatat logbook meminta akses terlalu dalam ke *source code* atau isi dokumen rahasia perusahaan.
  3. Agenda rapat pribadi/kuliah atau repositori pribadi bercampur dengan log magang jika integrasi tidak bisa disaring per akun.
  4. Rapat beruntun dan kerja lewat pukul 22:00 atau akhir pekan sering terjadi tanpa disadari, sementara aplikasi produktivitas lain memberi tekanan psikologis lewat *streak*.
  5. Format kolom dan header laporan tiap program studi berbeda-beda.
- **Tujuan**: Meninjau draf log harian dalam **≤ 5 menit**, memahami pola kepadatan kerja secara tenang, dan mengekspor laporan `.xlsx` rapi sesuai format prodi.

### 2.2 Pemangku Kepentingan Eksternal (Non-User)
1. **Dosen Pembimbing & Mentor Industri**: Tidak memiliki akun aplikasi. Menerima file **`.xlsx`** yang diunduh dan diserahkan langsung oleh mahasiswa melalui LMS kampus atau email.
2. **Dewan Juri TECHCOMFEST 2027**: Menguji produk langsung pada domain produksi HTTPS **Vercel** menggunakan **akun demo *pre-configured*** (dengan seluruh email Google demo terdaftar sebagai *Test Users* di Google Cloud Console) melalui skenario demo **90 detik**.

---

## 3. Arsitektur Informasi, Peta Route & Aturan Navigasi

### 3.1 Diagram Alur Navigasi & Penjaga Sesi (Route Flow)

```mermaid
flowchart TD
    U["Pengguna Mengakses Aplikasi"] --> AUTH{"Sesi Supabase Auth Valid?"}
    AUTH -- "Tidak" --> LOGIN["/login atau /register /forgot-password"]
    LOGIN --> OAUTH_CB["/auth/callback (Opsi A: Scope Identitas Dasar)"]
    OAUTH_CB --> ONB_CHK{"Profil Magang Sudah Ada?"}
    AUTH -- "Ya" --> ONB_CHK
    ONB_CHK -- "Belum (Belum Onboarding)" --> ONB["1. /onboarding (Stepper 3 Langkah)"]
    ONB -- "Selesai / Lewati dulu" --> DRAFTS["2. /drafts/today (Draf Hari Ini)"]
    ONB_CHK -- "Sudah" --> DRAFTS
    DRAFTS <--> SUMMARY["3. /summary/weekly (Ringkasan Mingguan)"]
    DRAFTS <--> REPORTS["4. /reports (Logbook DataTable & Export .xlsx)"]
    SUMMARY -- "CTA Buka Logbook & Export" --> REPORTS
    DRAFTS <--> SETTINGS["5. /settings/internship (Profil, Routing & Allowlist)"]
    REPORTS <--> SETTINGS
```

### 3.2 Daftar Lengkap Route Aplikasi

| Kategori | Route | Akses | Deskripsi Singkat |
| :--- | :--- | :--- | :--- |
| **Autentikasi Publik** | `/login`, `/register`, `/forgot-password` | Publik (redirect ke `/drafts/today` jika sudah login) | Halaman masuk/daftar 1-klik Google/GitHub (scope dasar) + email/password cadangan dan reset kata sandi. |
| **Auth Callback** | `/auth/callback` | Publik (Supabase Auth) | Menukar kode PKCE/OAuth Supabase Auth untuk membuat/memulihkan sesi mahasiswa. |
| **Layar Inti #1** | `/onboarding` | Terautentikasi (`(app)` shell) | Wizard 3 langkah: profil magang (`internships`), multi-akun GitHub + allowlist, multi-akun Google + `9route` source routing. |
| **Layar Inti #2** | `/drafts/today` | Terautentikasi (`(app)` shell) | Layar utama harian: daftar draf aktivitas (Agregasi / 1:1), penanda kepadatan *amber* (Opsi 5a), aksi `A`/`E`/`X`, input manual `+ Aktivitas`. |
| **Layar Inti #3** | `/summary/weekly` | Terautentikasi (`(app)` shell) | Grafik timeline 7 hari (Recharts + `sr-only`), panel Sinyal Kepadatan (skor `0–3`), *nudge* istirahat ringan tanpa penalti. |
| **Layar Inti #4** | `/reports` | Terautentikasi (`(app)` shell) | Logbook DataTable (`accepted`), filter & search pasca-dekripsi, panel **`Sesuaikan Format Prodi`**, export 1-klik `.xlsx`, riwayat export. |
| **Layar Inti #5** | `/settings/internship` | Terautentikasi (`(app)` shell) | Form profil magang + variabel header `custom_fields`, manajemen multi-akun GitHub & allowlist repo, manajemen multi-akun Google & `source_config`. |
| **QA Internal** | `/dev/tokens` | Internal Dev/QA | Halaman verifikasi palet Light/Dark, rasio kontras WCAG 2.2 AA (`≥ 4.5:1`), dan komponen status kartu. |

### 3.3 Pola Navigasi App Shell Responsif
- **Desktop / Tablet (`≥ 768px`)**: *Slim sidebar navigation rail* (terinspirasi BoardUI & Kobra) memuat 4 menu utama (*Draf Hari Ini*, *Ringkasan Mingguan*, *Logbook & Export*, *Pengaturan*) + indikator ringkas status akun tertaut dan tombol keluar (*sign out*).
- **Mobile (`< 768px`)**: *Bottom navigation bar* tetap dengan 4 menu utama dan *safe-area padding*, memastikan target sentuh minimal **24×24 px** (rekomendasi `44×44 px` di mobile) serta elemen terfokus keyboard tidak pernah tertutup *bottom navigation* (WCAG 2.2 SC 2.4.11).

---

## 4. Spesifikasi Fungsional Mendalam, User Stories & Acceptance Criteria

### Epic 1 — Autentikasi Mahasiswa 1-Klik (Opsi A) & Isolasi Data (`FR-02`)

#### User Stories
- **US-1.1**: Sebagai mahasiswa, saya ingin mendaftar dan masuk dalam 1 klik memakai akun Google atau GitHub (atau email/password sebagai cadangan) tanpa aplikasi meminta izin baca kode/dokumen saat login awal, agar proses daftar cepat dan aman.
- **US-1.2**: Sebagai mahasiswa, saya ingin memastikan data aktivitas, draf, dan laporan magang saya terisolasi penuh sehingga tidak pernah dapat diakses oleh akun mahasiswa lain.

#### Aturan Bisnis & Validasi
- Login Google (`openid email profile`) dan GitHub (`read:user user:email`) via Supabase Auth **hanya** digunakan untuk identitas sesi (`auth.users` → sinkron ke `public.users`) dan **tidak** membuat baris pada `linked_accounts`.
- Memutus tautan akun integrasi di `linked_accounts` **tidak** memutus sesi login mahasiswa.
- Penegakan kepemilikan ganda (*Defense in Depth*): PostgreSQL RLS (`auth.uid() = user_id`) di seluruh 8 tabel + `requireAuthUser()` (`supabase.auth.getUser()`) & filter `eq(table.userId, user.id)` di server.

#### Acceptance Criteria (Given / When / Then)
- **AC-1.1 (Login 1-Klik Scope Dasar)**: *Given* mahasiswa berada di `/login`, *When* menekan **Lanjutkan dengan Google** atau **Lanjutkan dengan GitHub**, *Then* layar persetujuan OAuth hanya meminta scope identitas dasar (`email/profil`), sesi dibuat via `/auth/callback`, baris `public.users` tersedia, dan mahasiswa diarahkan ke `/onboarding` (jika belum punya `internships`) atau `/drafts/today`.
- **AC-1.2 (Fallback Email/Password)**: *Given* mahasiswa memilih login/daftar email, *When* mengisi email valid dan kata sandi (min. 8 karakter), *Then* alur daftar, masuk, keluar, dan reset kata sandi berjalan melalui Supabase Auth dengan pesan error non-teknis yang jelas bila kredensial salah.
- **AC-1.3 (Isolasi Lintas Akun)**: *Given* Mahasiswa A terautentikasi, *When* Mahasiswa A mencoba memanggil Server Action atau `POST /api/reports/export` menggunakan ID `draft_entry`, `linked_account`, atau `report` milik Mahasiswa B, *Then* sistem menolak permintaan dengan HTTP `403` atau `404` tanpa membocorkan keberadaan data Mahasiswa B.

---

### Epic 2 — Onboarding 3 Langkah, Multi-Akun OAuth & Source Routing (`FR-03`, `FR-04`, `FR-05`)

#### User Stories
- **US-2.1**: Sebagai mahasiswa, saya ingin mengisi profil magang dan menautkan lebih dari satu akun GitHub (personal & organisasi) serta lebih dari satu akun Google (pribadi & kantor) dalam wizard 3 langkah, atau melewatinya sementara.
- **US-2.2**: Sebagai mahasiswa, saya ingin memilih secara spesifik repository GitHub, kalender Google, dan folder Google Drive mana saja yang boleh ditarik per akun agar aktivitas pribadi/kuliah tidak tercampur.

#### Aturan Bisnis & Validasi
- **Langkah 1 — Profil Magang (`internships`)**:
  - `company_name` (wajib, 2–120 karakter), `position` (wajib, 2–100 karakter), `start_date` & `end_date` (wajib, `end_date >= start_date`), `target_hours_per_week` (wajib, integer `1..80`, default `40`), `supervisor_name` (opsional, maks. 100 karakter), `timezone` (default `'Asia/Jakarta'`, pilihan IANA valid).
- **Langkah 2 — Multi-Akun GitHub & Allowlist (`linked_accounts`)**:
  - Menautkan akun ke-1, ke-2, dst. melalui `/api/oauth/github/connect?mode=add` (`state` CSRF `HttpOnly`).
  - Scope default: **`read:user public_repo read:org`**.
  - Mengambil daftar repo via `/user/repos?affiliation=owner,collaborator,organization_member`. Repo publik (personal & organisasi) langsung tersedia untuk dipilih di allowlist.
  - Repo privat (personal & organisasi) membutuhkan tombol *opt-in* eksplisit (`?mode=upgrade&accountId=...`, menambah scope `repo`). UI menampilkan banner penjelasan bahwa repo privat organisasi dapat memerlukan persetujuan *Organization Owner* di GitHub.
  - Token OAuth App GitHub bersifat *non-expiring* (`refresh_token = null`, `expires_at = null`), disimpan terenkripsi **AES-256-GCM**.
- **Langkah 3 — Multi-Akun Google & Source Routing (`9route`)**:
  - Menautkan akun ke-1, ke-2, dst. melalui `/api/oauth/google/connect?mode=add` dengan `access_type=offline`, `prompt=select_account consent`, `include_granted_scopes=true`.
  - Scope ketat hanya: `openid`, `email`, `profile`, `https://www.googleapis.com/auth/calendar.readonly`, `https://www.googleapis.com/auth/drive.metadata.readonly`. **0 scope `gmail.*`**.
  - Per akun Google tersimpan `source_config`:
    - `calendar_enabled` (`boolean`, default `true`) + `selected_calendar_ids` (`string[]`, default `['primary']`).
    - `drive_enabled` (`boolean`, default `true`) + `selected_drive_folder_ids` (`string[]`, kosong berarti seluruh perubahan Drive yang diizinkan saat `drive_enabled = true`, atau terfilter khusus folder terpilih bila diisi).
- **Putus Tautan & Status Akun**:
  - Setiap kartu akun menampilkan `account_label` (`@username` / alamat email), status (`Connected`, `Perlu taut ulang` dengan token `--destructive`, atau `Belum ditaut`), dan aksi putus tautan.
  - Memutus tautan akun menggunakan *toast undo* 5 detik (`sonner`) tanpa dialog modal konfirmasi dan tanpa memutus sesi login aplikasi.

#### Acceptance Criteria (Given / When / Then)
- **AC-2.1 (Multi-Akun & Allowlist GitHub)**: *Given* mahasiswa sudah menautkan akun GitHub personal `@amru`, *When* mahasiswa menekan `+ Tambah akun GitHub` dan mengotorisasi akun lain (atau menyetujui akses organisasi), *Then* kedua akun tersimpan sebagai baris terpisah di `linked_accounts` berdasarkan `unique(user_id, provider, provider_user_id)` dengan `access_token` terenkripsi AES-256-GCM, label berbeda di UI, dan daftar allowlist repo masing-masing.
- **AC-2.2 (Source Routing Google `9route` & Zero Gmail)**: *Given* mahasiswa menautkan 2 akun Google (`pribadi@gmail.com` dan `magang@kantor.id`), *When* mahasiswa mematikan Drive pada akun pribadi dan hanya mengaktifkan kalender proyek pada akun kantor, *Then* `source_config` tersimpan per akun dan layar persetujuan Google tidak pernah mencantumkan scope `gmail.*`.
- **AC-2.3 (Lewati & Putus Tautan Undo)**: *Given* mahasiswa di `/onboarding` mengisi profil magang namun belum menautkan akun apa pun, *When* menekan `'Lewati dulu'`, *Then* mahasiswa masuk ke `/drafts/today`. Dan *When* mahasiswa memutus tautan sebuah akun di onboarding/pengaturan, *Then* muncul *toast undo* 5 detik (`sonner`); jika `Urungkan` diklik dalam 5 detik, tautan dipulihkan tanpa harus OAuth ulang.

---

### Epic 3 — Sinkronisasi Metadata Terjadwal, Manual & Estimasi Durasi Deterministik (`FR-06`, `FR-07`, `FR-08`)

#### User Stories
- **US-3.1**: Sebagai mahasiswa, saya ingin aktivitas GitHub, Google Calendar, dan Google Drive saya ditarik secara otomatis setiap 30–60 menit maupun saat saya menekan tombol `'Sync sekarang'` agar draf harian selalu mutakhir.
- **US-3.2**: Sebagai mahasiswa, saya ingin agar commit GitHub dan perubahan file Drive yang tidak memiliki durasi eksplisit mendapat estimasi durasi yang masuk akal dan transparan, serta bisa saya koreksi.

#### Aturan Bisnis & Spesifikasi Perhitungan
1. **Batasan Privasi Pengambilan Metadata**:
   - **GitHub (`GitHubConnector`)**: hanya memanggil repository dalam `allowlisted_repos`. Mengambil commits (`since/until`, `author`), issues, dan PR (dipisahkan lewat keberadaan key `pull_request`). Pesan commit dipotong maksimal **140 karakter**. Field `files[].patch` / *diff* maupun komentar panjang PR **tidak pernah diambil atau disimpan**.
   - **Google Calendar (`CalendarConnector`)**: hanya memanggil `events.list` pada `selected_calendar_ids[]` bila `calendar_enabled === true` dengan `singleEvents=true`, `orderBy=startTime`. Event *all-day* (`start.date` tanpa `dateTime`) ditandai khusus agar tidak merusak perhitungan kepadatan jam kerja; event `status === 'cancelled'` dilewati atau ditandai dibatalkan tanpa duplikasi.
   - **Google Drive (`DriveConnector`)**: hanya memanggil `changes.list` bila `drive_enabled === true` dengan `fields=nextPageToken,newStartPageToken,changes(file(id,name,mimeType,modifiedTime,webViewLink,parents))` dan memfilter hasil sesuai `selected_drive_folder_ids[]` (jika terisi). Konten dokumen tidak pernah di-fetch.
2. **Rumus Estimasi Durasi Deterministik (Opsi 3b)**:
   - **Google Calendar**: `duration_minutes = max(1, round((ended_at - started_at) / 60000))`, `is_duration_estimated = false` (untuk event *all-day* yang ditandai khusus, `duration_minutes = 0` pada kalkulasi sinyal jam kerja kecuali diubah manual).
   - **Manual**: sesuai input mahasiswa (`1..720` menit), `is_duration_estimated = false`.
   - **GitHub & Google Drive (Titik Waktu)**:
     - Kelompokkan aktivitas pada **hari kalender lokal yang sama** (`users.timezone`) dan **identitas unit yang sama** (GitHub: `repository.full_name`; Drive: `file.id`).
     - Urutkan berdasarkan `started_at` menaik. Dua aktivitas berurutan digabung ke dalam 1 sesi kerja jika selisih waktunya **`≤ 30 menit`**.
     - Untuk tiap sesi kerja: `durasi_sesi = min(120, round((last_timestamp - first_timestamp) / 60000) + 15)`.
     - Untuk item tunggal tanpa tetangga dalam jeda `≤ 30 menit`: `durasi = 15 menit`.
     - Seluruh aktivitas GitHub/Drive hasil estimasi wajib memiliki `is_duration_estimated = true` dan UI menampilkan indikator halus `"Estimasi"` agar mahasiswa dapat mengoreksinya saat review.
3. **Penjadwalan, Anti-Spam & Penanganan Token Kedaluwarsa**:
   - **Terjadwal**: Supabase `pg_cron` + `pg_net` mengeksekusi `POST /api/cron/sync` tiap 30–60 menit, memproses **maks. 5 akun paling lama belum di-sync** per eksekusi dengan *atomic lock* `sync_states.locked_until` (60 menit) dan retry eksponensial maks. 3×.
   - **Manual**: tombol `'Sync sekarang'` menerapkan **cooldown client 60 detik** dan pengecekan atomik server `users.last_manual_sync_at` (**1×/menit per mahasiswa**), berjalan non-blocking via `after()` dan dipantau via polling `GET /api/sync/status`.
   - **Error Auth Eksternal**: GitHub `401` atau Google `invalid_grant` otomatis mengubah `linked_accounts.status` menjadi `needs_relink` (`'Perlu taut ulang'`) tanpa menghentikan sinkronisasi akun lain yang sehat. Rate limit GitHub (`403`/`429`) menerapkan *backoff* berdasar `X-RateLimit-Reset`.

#### Acceptance Criteria (Given / When / Then)
- **AC-3.1 (Estimasi Sesi GitHub/Drive)**: *Given* mahasiswa melakukan 3 commit ke repo `acme/web` pada pukul `09:00`, `09:18`, dan `09:40` (jeda antar-commit ≤ 30 menit) serta 1 commit terpisah pukul `14:00`, *When* sinkronisasi selesai, *Then* 3 commit pagi dihitung sebagai 1 sesi berdurasi `(09:40 - 09:00) + 15 = 55 menit`, dan commit pukul `14:00` berdurasi `15 menit`, keduanya berlabel `is_duration_estimated = true`.
- **AC-3.2 (Throttle Manual Sync)**: *Given* mahasiswa baru saja menekan `'Sync sekarang'`, *When* mahasiswa mencoba memicu sync manual lagi sebelum 60 detik (baik lewat UI maupun hit langsung `POST /api/sync`), *Then* tombol UI nonaktif dengan penghitung sisa detik, dan API mengembalikan `429` dengan pesan ramah *"Sinkronisasi baru saja dijalankan. Tunggu sebentar sebelum mencoba lagi."*
- **AC-3.3 (Idempotensi & Zero Patch/Content)**: *Given* endpoint `/api/cron/sync` atau `/api/sync` dijalankan dua kali berurutan pada rentang waktu sama, *When* proses selesai, *Then* tidak ada baris duplikat di `activities` (karena `unique(user_id, source, external_id)`), pesan commit di `raw_metadata`/dekripsi maks. 140 karakter, dan tidak ada key `patch`/`diff` ataupun isi file Drive.

---

### Epic 4 — Layar "Draf Hari Ini", Mode Agregasi vs 1:1 & Input Manual Cepat (`FR-09`, `FR-10`)

#### User Stories
- **US-4.1**: Sebagai mahasiswa, saya ingin melihat draf aktivitas harian terkelompok rapi (default mode **Agregasi** agar tidak dibanjiri puluhan kartu commit) beserta penanda lembut apabila suatu aktivitas memicu sinyal kepadatan, lalu menyetujui, mengedit dampak, atau membuangnya dalam hitungan detik.
- **US-4.2**: Sebagai mahasiswa, saya ingin mencatat pekerjaan non-sistem (mis. diskusi luring atau instalasi perangkat) lewat form cepat ≤ 3 field agar seluruh aktivitas masuk ke logbook dan evaluasi kepadatan.

#### Aturan Bisnis & Perilaku Layar `/drafts/today`
1. **Pengelompokan 4 Kategori**: `Coding` (`coding`), `Rapat` (`meeting`), `Dokumen` (`document`), dan `Manual` (`manual`).
2. **Mode Agregasi (Default) vs Mode Detail 1:1**:
   - Dikontrol melalui toggle **`Ringkas / Agregasi`** vs **`Detail 1:1`** di header layar dan disimpan pada `users.draft_grouping_mode`.
   - **Mode Agregasi**: seluruh `activities` GitHub pada **repo & `work_date` yang sama** atau Google Drive pada **file & `work_date` yang sama** yang masih berstatus `pending` digabung ke **1 kartu `draft_entries`** (`source_item_count >= 1`, `activities.draft_entry_id` merujuk ke draf tersebut). Draf yang sudah berstatus `accepted` atau `dismissed` **tidak pernah dimutasi ulang** jika ada aktivitas baru di hari yang sama (aktivitas baru membentuk draf `pending` baru). Calendar & Manual selalu 1:1.
   - **Mode Detail 1:1**: setiap `activity` memetakan ke 1 kartu `draft_entry` terpisah.
3. **Anatomi Kartu Draf & Token Status**:
   - Menampilkan: judul ringkas, 1 baris ringkasan, badge sumber (`GitHub`, `Calendar`, `Drive`, `Manual`) + `account_label` jika pengguna menautkan > 1 akun pada provider tersebut, jam mulai–selesai & durasi dalam **`tabular-nums`** (plus indikator halus `"Estimasi"` bila `is_duration_estimated = true`), dan indikator jumlah item bila teragregasi (mis. `"4 commit"`).
   - **4 Token Status Visual**:
     - `auto`: permukaan `--card` netral + hairline border `1px`.
     - `manual`: tint sekunder lembut (`--secondary`) + badge `Manual`.
     - `flag` (**Opsi 5a**): tint **amber hangat lembut** (`--signal-bg`, `--signal-border`, `--signal-fg`, bukan merah) + badge pemicu spesifik (*"Lewat 22:00"*, *"Rapat beruntun"*, *"Jeda singkat"*, *"Durasi harian"*, atau *"Akhir pekan"*).
     - `error`: token `--destructive` bila ada status error operasional/relink.
4. **Aksi Review & Optimistic UI**:
   - **Terima (`A`)**: memanggil `acceptDraftAction` (`status = 'accepted'`, `accepted_at = NOW()`). Memicu **1 momen *tactile spring*** terkalibrasi ala **Bencho** via `motion` (dinonaktifkan bila `prefers-reduced-motion: reduce`).
   - **Edit (`E`)**: membuka mode penyuntingan inline berfokus pada field **`dampak/hasil`** (`impact_note`, maks. 500 karakter) dan opsional koreksi **`durasi_menit`** (`1..720`). Menyimpan via `updateDraftAction` dan memicu evaluasi ulang `DensitySignal` bila durasi berubah.
   - **Buang (`X`)**: menerapkan *optimistic update* (`useOptimistic`) untuk menyembunyikan kartu (`dismissDraftAction`, `status = 'dismissed'`), memunculkan *toast undo* 5 detik (`sonner`) yang memanggil `restoreDraftAction` jika diklik, dan melakukan *rollback* otomatis jika Server Action gagal.
5. **Input Manual Cepat (`+ Aktivitas`)**:
   - Membuka dialog/sheet Base UI (`radius 16px`) dengan maksimal **3 field**:
     1. `Judul aktivitas` (wajib, teks 3–140 karakter)
     2. `Durasi (menit)` (wajib, integer `1..720`)
     3. `Dampak / hasil` (opsional/disarankan, teks maks. 500 karakter)
   - Disimpan serentak ke `activities` (`source = 'manual'`, `category = 'manual'`, `external_id = UUID`) dan `draft_entries` (`status = 'pending'`, `title/summary/impact_note` terenkripsi AES-256-GCM), serta langsung menjalankan `DensitySignal`.
6. **Pintasan Keyboard**:
   - `↑` / `↓`: berpindah fokus antar-kartu draf.
   - `A`: Terima kartu terfokus.
   - `E`: Buka/fokus Edit inline kartu terfokus.
   - `X`: Buang kartu terfokus (+ toast undo).
   - `Esc`: Batalkan edit inline atau tutup dialog `+ Aktivitas`.
   - **Guard Wajib**: pintasan `A`/`E`/`X`/`↑`/`↓` otomatis nonaktif ketika fokus berada di dalam `<input>`, `<textarea>`, `<select>`, atau elemen `contentEditable`. Petunjuk pintasan tampil ringkas di footer.
7. **Empty State Wajib**:
   - Jika belum ada aktivitas pada hari aktif, layar wajib menampilkan teks persis: **`'Tidak ada aktivitas tercatat. Tidak apa-apa.'`**

#### Acceptance Criteria (Given / When / Then)
- **AC-4.1 (Mode Agregasi vs 1:1)**: *Given* ada 5 commit pada repo yang sama hari ini, *When* mahasiswa membuka `/drafts/today` dalam mode default `Ringkas / Agregasi`, *Then* tampil 1 kartu draf berlabel `"5 commit"` dengan total durasi sesi gabungan; *When* mahasiswa beralih ke `Detail 1:1`, *Then* preferensi tersimpan di `users.draft_grouping_mode` dan draf `pending` ditampilkan per item.
- **AC-4.2 (Aksi Keyboard & Guard Input)**: *Given* fokus keyboard berada pada kartu draf ke-1, *When* mahasiswa menekan `E`, mengetik `"Menyelesaikan endpoint login"` di textarea `impact_note` yang berisi huruf `a`, `e`, `x`, lalu menekan `Enter`/Simpan dan menekan `A`, *Then* saat mengetik di textarea pintasan `A`/`E`/`X` tidak terpicu, perubahan `impact_note` tersimpan terenkripsi, dan tombol `A` menerima kartu dengan animasi *tactile spring*.
- **AC-4.3 (Rollback Optimistic Buang)**: *Given* mahasiswa menekan `X` pada kartu draf, *When* jaringan/Server Action gagal, *Then* kartu kembali muncul di daftar disertai pesan error non-destruktif; *When* berhasil dan mahasiswa menekan `Urungkan` pada toast dalam 5 detik, *Then* status kembali ke `pending`.

---

### Epic 5 — Deteksi Sinyal Kepadatan (`DensitySignal`) & Ringkasan Mingguan SDG 3 (`FR-11`, `FR-12`)

#### User Stories
- **US-5.1**: Sebagai mahasiswa, saya ingin sistem memberi tahu secara tenang ketika pola waktu kerja saya padat (jam kerja panjang, rapat beruntun, jeda singkat, kerja larut malam, atau akhir pekan) tanpa menghakimi atau memberi diagnosis medis.
- **US-5.2**: Sebagai mahasiswa, saya ingin melihat grafik distribusi jam aktivitas 7 hari terakhir agar bisa mengevaluasi keseimbangan ritme magang sebelum mengunduh laporan.

#### Aturan Bisnis & Spesifikasi Mesin Aturan `DensitySignal`
Modul **TypeScript murni** (`src/lib/wellbeing/density-signal.ts`, tanpa ML/LLM) mengevaluasi seluruh `activities` non-dismissed pada setiap `work_date` (berdasarkan `users.timezone`) terhadap **5 aturan deterministik**:

| ID Aturan | Nama Aturan | Kondisi Pemicu Eksak (Timezone Mahasiswa) | Label Badge Kartu (Opsi 5a) | Copy Panel 1 Kalimat Netral (Bahasa Indonesia) |
| :--- | :--- | :--- | :--- | :--- |
| `daily_duration_exceeded` | **Durasi Total Harian** | Total `duration_minutes` dalam 1 hari melampaui `min(480, Math.round((target_hours_per_week / 5) * 60))` menit (default 480 menit / 8 jam bila target ≥ 40 jam/minggu). | `Durasi harian` | `Total durasi tercatat hari ini melampaui batas harian yang Anda tetapkan.` |
| `back_to_back_meetings` | **Rapat Beruntun** | Terdapat `≥ 2` aktivitas `meeting` (non-*all-day*) berurutan dengan jeda `< 5 menit` (atau tumpang tindih) berakumulasi `≥ 120 menit`, **atau** `≥ 3` rapat beruntun dengan jeda `< 5 menit`. | `Rapat beruntun` | `Terdapat rangkaian rapat beruntun tanpa jeda yang cukup di sela jadwal.` |
| `short_break_gaps` | **Jeda Singkat** | Terdapat transisi antar-aktivitas berjadwal pada hari sama dengan selisih `0 < (started_at_next - ended_at_prev) < 15 menit`. | `Jeda singkat` | `Beberapa aktivitas terjadwal memiliki jeda kurang dari 15 menit di antaranya.` |
| `after_hours_activity` | **Aktivitas Larut Malam** | Terdapat aktivitas non-*all-day* dengan `started_at` atau `ended_at` berada pada pukul **`22:00`–`04:59`** waktu lokal mahasiswa. | `Lewat 22:00` | `Ada aktivitas tercatat pada jam istirahat malam (22:00–04:59).` |
| `weekend_activity` | **Aktivitas Akhir Pekan** | Terdapat aktivitas tercatat pada hari **Sabtu** atau **Minggu** menurut `users.timezone`. | `Akhir pekan` | `Terdapat aktivitas kerja yang tercatat pada akhir pekan.` |

- **Formula Skor**: `score = Math.min(3, triggered_rules.length)` (nilai `0`, `1`, `2`, atau `3`).
- **Pemetaan Kartu (Opsi 5a)**: Setiap kartu `draft_entries` yang menjadi penyebab langsung aturan terpicu diperbarui kolom `has_density_flag = true` dan `density_flag_reasons` berisi array label badge terkait.
- **Tampilan `/summary/weekly`**:
  - Header `'Ringkasan Minggu Ini'` + rentang tanggal `tabular-nums`.
  - Grafik batang/timeline 7 hari menggunakan **Recharts** (akumulasi per sumber: `github`, `calendar`, `drive`, `manual` dengan palet warna tenang) + **tabel HTML `sr-only`** agar sepenuhnya terbaca oleh *screen reader*.
  - Panel **Sinyal Kepadatan** menggunakan container *amber* hangat lembut (bukan merah), menampilkan skor kualitatif tenang (mis. *"Pola waktu pekan ini cukup padat"* untuk skor ≥ 2) beserta alasan 1 kalimat netral per pemicu.
  - Banner **Nudge Istirahat Ringan** (*calm motion* Arc UI) dengan tombol `'Tutup pengingat'` (`dismissNudgeAction`) yang dapat diabaikan tanpa pengurangan skor atau penalti apa pun.
  - Tombol CTA **`'Buka Logbook & Export'`** menuju `/reports?start=...&end=...`.

#### Acceptance Criteria (Given / When / Then)
- **AC-5.1 (Evaluasi Deterministik & Penanda Kartu)**: *Given* mahasiswa memiliki commit pada pukul `22:35` dan 3 rapat beruntun berjeda 0 menit di hari kerja dalam batas 7 jam total, *When* `DensitySignal` dijalankan, *Then* `wellbeing_signals` mencatat `score = 2` (`after_hours_activity`, `back_to_back_meetings`), kartu commit malam mendapat badge `Lewat 22:00`, dan kartu rapat terkait mendapat badge `Rapat beruntun` dengan tint *amber* lembut.
- **AC-5.2 (Nudge Tanpa Penalti & Aksesibilitas Grafik)**: *Given* mahasiswa berada di `/summary/weekly` saat `score >= 1`, *When* mahasiswa menekan `'Tutup pengingat'`, *Then* `nudge_dismissed_at` tercatat dan banner menghilang dengan transisi tenang tanpa mengubah data logbook maupun skor; dan *screen reader* dapat membaca seluruh angka 7 hari dari tabel `sr-only`.

---

### Epic 6 — Logbook DataTable, Custom Format Prodi (Level 1) & Export Excel `.xlsx` (`FR-13`, `FR-14`)

#### User Stories
- **US-6.1**: Sebagai mahasiswa, saya ingin menelusuri seluruh logbook `accepted` pada tabel yang bersih, menyaring berdasarkan tanggal/kategori/sumber/akun, dan mencari kata kunci tertentu.
- **US-6.2**: Sebagai mahasiswa, saya ingin mengatur kolom tabel serta menambahkan variabel header kampus (NIM, Prodi, Divisi) agar file Excel `.xlsx` yang saya unduh langsung sesuai format program studi.

#### Aturan Bisnis & Spesifikasi Template
1. **Logbook DataTable (`/reports`)**:
   - Hanya menampilkan draf dengan `status = 'accepted'`.
   - Filter sisi server (SQL terindeks): rentang tanggal (`period_start`–`period_end`, default 7 atau 30 hari terakhir), `category`, `source`, dan `linked_account_id`.
   - Pencarian kata kunci (*keyword search*) dan pengurutan (*sorting* tanggal, durasi, kategori) berjalan di server/memori **setelah dekripsi AES-256-GCM** atas `title`, `summary`, dan `impact_note`.
2. **Variabel Header Custom Prodi & Panel `Sesuaikan Format Prodi` (Level 1)**:
   - Variabel Header Custom Prodi dikelola di `/settings/internship` (`internships.custom_fields`, maks. 10 item: `[{ key, label, value }]`, mis. `nim`, `prodi`, `fakultas`, `divisi`, `dosen_pembimbing`).
   - Panel **`Sesuaikan Format Prodi`** di `/reports` menyimpan `internships.export_template` (`{ header_fields: string[], sheet_columns: [{ variable, label, visible, order }] }`) via `saveExportTemplateAction` (validasi Zod).
   - **Whitelist Variabel Resmi (Tanpa `eval`)**:
     - Variabel Sistem (10): `{{tanggal}}`, `{{jam_mulai}}`, `{{jam_selesai}}`, `{{durasi_menit}}`, `{{kategori}}`, `{{sumber}}`, `{{judul}}`, `{{ringkasan}}`, `{{dampak}}`, `{{tautan_bukti}}`.
     - Variabel Header Custom: `{{custom.<key>}}` yang cocok dengan `internships.custom_fields`.
     - Variabel yang tidak berada dalam *whitelist* ditolak oleh Zod dan `excel-builder.ts`.
   - Menyediakan template default siap pakai (Tanggal, Kategori, Sumber, Judul Aktivitas, Ringkasan, Dampak/Hasil, Durasi (Menit), Tautan Bukti) serta tombol `'Reset ke Default'`.
3. **Spesifikasi File Excel (`.xlsx`) via ExcelJS (`POST /api/reports/export`)**:
   - **Sheet 1 (`Logbook Magang`)**:
     - **Blok Header Profil** (baris atas, styling rapi & tebal): Judul laporan, Nama Mahasiswa, Instansi, Posisi, Periode Magang, Nama Pembimbing, Periode Laporan, serta seluruh baris variabel `custom_fields` yang aktif.
     - **Tabel Logbook**: Header kolom tebal berlatar netral lembut, *auto-width* terukur (`min 12`, `max 50`, *wrapText* aktif untuk judul/ringkasan/dampak), format angka `0` untuk durasi, serta *hyperlink* rapi untuk `{{tautan_bukti}}` bila tersedia.
     - **Baris Ringkasan Bawah**: Total Entri & Total Durasi (menit + konversi jam desimal `0.0 jam`).
   - **Nama File**: `logbook-magang-<period_start>-sd-<period_end>.xlsx`.
   - **Riwayat Export (`reports`)**: mencatat `title` (terenkripsi AES-256-GCM), `period_start`, `period_end`, `entry_count`, `filename`, `status` (`completed` / `failed`), dan mendukung `'Unduh Ulang .xlsx'` berdasarkan parameter periode pada entri riwayat tersebut.

#### Acceptance Criteria (Given / When / Then)
- **AC-6.1 (Search Pasca-Dekripsi & Kustomisasi Kolom)**: *Given* mahasiswa memiliki 15 draf `accepted` yang tersimpan terenkripsi di database, *When* mahasiswa mengetik kata kunci `"autentikasi"` pada kotak pencarian di `/reports` dan mengubah urutan kolom `{{dampak}}` di panel `Sesuaikan Format Prodi`, *Then* DataTable menyaring baris berdasarkan teks terdekripsi dan langsung memperbarui pratinjau urutan/label kolom tanpa reload halaman.
- **AC-6.2 (Export 1-Klik `.xlsx` & Riwayat)**: *Given* terdapat minimal 1 draf `accepted` pada rentang tanggal terpilih, *When* mahasiswa menekan `'Export Excel (.xlsx)'`, *Then* server mengirim stream biner `.xlsx` (`200 OK`), baris baru tercatat di tabel `reports`, dan file terbuka rapi di Excel/LibreOffice dengan blok header custom prodi serta kolom sesuai `export_template` tanpa kode diff ataupun isi dokumen Drive.

---

### Epic 7 — Pengaturan Profil Magang, Allowlist, Routing & Retensi 90 Hari (`FR-05`, `FR-13`, `FR-15`)

#### User Stories
- **US-7.1**: Sebagai mahasiswa, saya ingin memperbarui data magang, variabel header prodi, preferensi mode draf, allowlist repo GitHub, dan routing Google kapan saja dari halaman `/settings/internship`.
- **US-7.2**: Sebagai mahasiswa, saya ingin memastikan metadata mentah aktivitas saya dihapus otomatis setelah 90 hari sementara logbook dan riwayat ekspor saya tetap utuh.

#### Aturan Bisnis
- Halaman `/settings/internship` terdiri atas 3 bagian terstruktur:
  1. **Profil Magang & Variabel Header Prodi**: form `internships` + `users.timezone` + `users.draft_grouping_mode` + daftar dinamis `custom_fields` (maks. 10 variabel).
  2. **Multi-Akun GitHub & Allowlist Repo**: daftar akun tertaut, tombol `+ Tambah akun GitHub`, tombol `Aktifkan Repo Privat` (opt-in `repo`), banner informasi persetujuan *Org Owner*, pencarian repo terpaginasi, dan *Switch toggle* allowlist per repo.
  3. **Multi-Akun Google & Source Routing (`9route`)**: daftar akun tertaut, tombol `+ Tambah akun Google`, toggle `Calendar ON/OFF` + daftar checkbox kalender akun terkait, serta toggle `Drive ON/OFF` + pemilihan folder Drive spesifik.
- **Retensi 90 Hari (`FR-15`)**:
  - Setiap hari pada pukul `02:00 UTC` (`09:00 WIB`), job SQL `pg_cron` (`prune-expired-activities`) menghapus baris pada `activities` yang terhubung dengan `draft_entries` berstatus `accepted` dan `accepted_at <= NOW() - INTERVAL '90 days'`.
  - Karena FK berada di `activities.draft_entry_id` (`ON DELETE SET NULL`), seluruh data `draft_entries` dan `reports` tetap utuh 100%.

#### Acceptance Criteria (Given / When / Then)
- **AC-7.1 (Isolasi Retensi 90 Hari)**: *Given* terdapat aktivitas di `activities` yang drafnya (`draft_entries`) diterima (`accepted_at`) 91 hari yang lalu dan aktivitas lain yang diterima 10 hari lalu, *When* job retensi 90 hari dijalankan, *Then* baris `activities` berusia > 90 hari terhapus, baris 10 hari tetap ada, dan seluruh baris pada `draft_entries` serta `reports` tetap utuh tanpa error FK.

---

## 5. Spesifikasi Sistem Desain, Microcopy & Aksesibilitas

### 5.1 Arsitektur Desain: *Calm Productivity & Data Dashboard*
Mengacu pada hasil evaluasi komparatif 5 referensi UI di BRD v3.0:
- **Fondasi Primitif**: **shadcn/ui (Base UI)** + **Tailwind CSS v4** (`@theme inline`) — 100% open-source.
- **Adopsi Utama #1 — Arc UI (OSS)**: filosofi *calm motion* (`150–200ms`, *ease-out*), stepper onboarding, transisi banner *nudge* & badge status.
- **Adopsi Utama #2 — BoardUI (OSS)**: tata letak dashboard padat namun rapi, *hairline border* `1px`, **Logbook DataTable**, grafik timeline 7 hari, dan penanda kartu `flag` *amber* (Opsi 5a). *(Modul AI/agentic BoardUI ditolak total).*
- **Standar Arsitektur — Kobra Systems**: disiplin paritas *light/dark*, navigasi keyboard DataTable/sidebar, dan fokus ring konsisten *(tanpa efek suara & tanpa Kobra Pro)*.
- **Kalibrasi 1 Momen — Bencho**: tepat **1 momen *tactile spring*** via `motion` ketika mahasiswa menerima kartu draf (`Terima` / `A`). *(Tanpa Bencho Pro & tanpa animasi berlebihan di komponen lain).*
- **Prinsip Kode — affectUI**: hanya meniru kerapian komponen `.tsx` mandiri & pola kartu *human review* (`Terima`/`Edit`/`Buang`) *(seluruh modul AI agent/trace/autonomy dial ditolak total)*.

### 5.2 Token Desain, Tipografi & Geometri

| Kategori Token | Spesifikasi Wajib |
| :--- | :--- |
| **Warna Permukaan (Light / Dark)** | Latar netral tenang (*warm zinc/slate*), pemisahan kartu menggunakan *hairline border* `1px` (`--border`) dan kontras halus (`--background` vs `--card` vs `--muted`), 1 warna aksen primer terukur. |
| **Token Status Kartu** | `auto` (`--card` + hairline border), `manual` (`--secondary` tint lembut), `flag` Opsi 5a (`--signal-bg` / `--signal-border` / `--signal-fg` *amber* hangat lembut, bukan merah), `error` (`--destructive`). |
| **Tipografi** | **Inter** atau **Geist Sans** (teks UI & tabel via `next/font/google`) + **Geist Mono** dengan `font-variant-numeric: tabular-nums` untuk seluruh angka durasi, jam, tanggal, dan kolom angka grafik/tabel. |
| **Geometri & Ikon** | Kartu `10px–12px`, dialog/sheet `14px–16px`, tombol `8px`, badge `pill`; seluruh ikon seragam menggunakan **`lucide-react`**. |
| **Motion** | Transisi umum `150–200ms ease-out`; hanya **1 *tactile spring*** (`motion`) saat aksi **Terima**; menghormati `prefers-reduced-motion: reduce`; **sound off**. |

### 5.3 Panduan UX Microcopy & Daftar Anti-Slop
- **Nada Bahasa**: Bahasa Indonesia profesional, tenang, empatik, dan non-menghakimi.
- **Frasa Wajib**:
  - Empty state Draf Hari Ini: **`Tidak ada aktivitas tercatat. Tidak apa-apa.`**
  - Status akun bermasalah: **`Perlu taut ulang`**
  - Tombol aksi utama: **`Sync sekarang`**, **`+ Aktivitas`**, **`Terima`**, **`Edit`**, **`Buang`**, **`Sesuaikan Format Prodi`**, **`Export Excel (.xlsx)`**, **`Buka Logbook & Export`**.
- **Daftar Terlarang (*Zero AI-Slop*)**:
  - Dilarang menggunakan emoji di label/tombol/heading, ikon ✨, istilah *"AI-powered"*, *"Burnout score"*, *"Diagnosa"*, *"Streak"*, *"Skor Produktivitas"*, *"Ranking"*, teks placeholder *lorem ipsum*, angka statistik dummy pada UI produksi, *confetti*, *glassmorphism*, atau *gradient* dekoratif.

### 5.4 Matriks Kepatuhan WCAG 2.2 Level AA
1. **Rasio Kontras (`≥ 4.5:1`)**: Diverifikasi pada `/dev/tokens` di mode *light* dan *dark* untuk teks utama, teks sekunder, badge `flag` *amber*, dan status `--destructive`.
2. **Target Size Minimum (SC 2.5.8)**: Seluruh tombol, switch allowlist, checkbox routing, dan aksi kartu minimal **24×24 px**.
3. **Focus Not Obscured Minimum (SC 2.4.11)**: Elemen terfokus tidak tertutup oleh *sticky header* atau *bottom navigation* mobile; *focus ring* jelas pada semua kontrol interaktif.
4. **Aksesibilitas Grafik & Tabel**: Grafik Recharts wajib memiliki tabel HTML `sr-only` dengan data identik 7 hari; DataTable dapat disortir dan difokus penuh dengan keyboard.
5. **Audit Otomatis**: Ekstensi **axe DevTools** pada 5 layar inti wajib menghasilkan **0 pelanggaran kritis / serius**.

---

## 6. Matriks State UI (5 Layar Inti)

| Layar | Loading State | Empty State | Error / Token Expired State |
| :--- | :--- | :--- | :--- |
| **`/onboarding`** | Skeleton 3 langkah + kartu akun placeholder. | Tampilan form kosong + kartu provider berstatus `'Belum ditaut'` + tombol `+ Tambah akun`. | Banner non-blocking bila gagal mengambil daftar repo/kalender + tombol `'Coba lagi'`; badge `'Perlu taut ulang'` jika token dicabut. |
| **`/drafts/today`** | Skeleton header + 3 kartu draf placeholder + spinner halus di tombol `Sync sekarang` saat polling berjalan. | **`'Tidak ada aktivitas tercatat. Tidak apa-apa.'`** disertai tombol `+ Aktivitas` dan `Sync sekarang`. | Banner peringatan khusus akun yang berstatus `'Perlu taut ulang'` (tautan langsung ke reconnect OAuth) + rollback toast bila mutasi Server Action gagal. |
| **`/summary/weekly`** | Skeleton kotak grafik 7 hari + skeleton panel sinyal. | Grafik 7 hari bernilai 0 dengan keterangan tenang *"Belum ada aktivitas tercatat pada minggu ini."* dan panel sinyal menyembunyikan peringatan kepadatan. | Pesan gagal memuat ringkasan mingguan + tombol muat ulang. |
| **`/reports`** | Skeleton baris DataTable & kartu riwayat export. | *"Belum ada draf yang diterima pada rentang tanggal ini."* dengan CTA menuju `/drafts/today`. | Pesan error pada panel export/tabel apabila `POST /api/reports/export` gagal + tombol `'Coba lagi'`; entri gagal tetap tercatat di `reports` (`status = 'failed'`). |
| **`/settings/internship`** | Skeleton form profil & daftar akun. | Pesan panduan menautkan akun GitHub/Google pertama atau menambah variabel header prodi pertama. | Banner penjelasan apabila *Org Owner* membatasi akses repo privat organisasi (sambil tetap menampilkan repo publik) atau validasi inline Zod bila tanggal/target jam invalid. |

---

## 7. Matriks Ketertelusuran & Kesiapan Demo 90 Detik

### 7.1 Matriks Ketertelusuran (`BO` ↔ `FR` ↔ `NFR` ↔ `Sprint`)

| Business Objective | Functional Requirements | Non-Functional Requirements | Sprint Target |
| :--- | :--- | :--- | :--- |
| **BO-01** (Review ≤ 5 mnt) | `FR-06`, `FR-07`, `FR-08`, `FR-09`, `FR-10` | `NFR-01`, `NFR-02`, `NFR-04` | `S2-Review` |
| **BO-02** (SDG 3 Tanpa Gamifikasi) | `FR-11`, `FR-12` | `NFR-01`, `NFR-02`, `NFR-03`, `NFR-04` | `S3-Signal` |
| **BO-03** (Privasi & Zero-Trust DB) | `FR-02`, `FR-03`, `FR-04`, `FR-05`, `FR-15` | `NFR-05` | `S1-Sync`, `S4-Export` |
| **BO-04** (DataTable & Excel Prodi) | `FR-13`, `FR-14` | `NFR-01`, `NFR-04`, `NFR-05` | `S3-Signal`, `S4-Export` |
| **BO-05** (Serverless Gratis) | `FR-01`, `FR-08`, `FR-15` | `NFR-06` | `S0-Foundation`, `S2-Review`, `S4-Export` |

### 7.2 Checklist Kesiapan Demo Penjurian 90 Detik (Vercel HTTPS Production)
Seluruh 6 segmen demo wajib berjalan lancar pada **akun demo *pre-configured*** (data *seeder* 2 minggu di `src/db/seed.ts`, seluruh akun Google demo terdaftar sebagai *Test Users* & ditaut ulang H-1 sebelum 15 Des 2026):
1. **00–15 dtk**: Login 1-klik → tampilkan multi-akun GitHub (personal + organisasi, allowlist) & multi-akun Google (`9route` toggle Calendar/Drive), tanpa `gmail.*`.
2. **15–35 dtk**: Klik `'Sync sekarang'` → mode **Agregasi** vs **1:1**, commit ≤ 140 char, kartu flag *amber* *"Lewat 22:00"* (**Opsi 5a**), pintasan `E` (edit dampak), `A` (terima + *tactile spring* Bencho), `X` (buang + *toast undo*).
3. **35–50 dtk**: Klik **`+ Aktivitas`** → isi ≤ 3 field → kartu `source=manual` muncul.
4. **50–70 dtk**: Buka **`/summary/weekly`** → grafik 7 hari Recharts + panel Sinyal Kepadatan *amber* (skor `0–3`) + tutup *nudge* tanpa penalti.
5. **70–85 dtk**: Buka **`/reports`** → DataTable + filter/search pasca-dekripsi + panel **`Sesuaikan Format Prodi`** (variabel custom `NIM`/`Prodi`).
6. **85–90 dtk**: Klik **`'Export Excel (.xlsx)'`** → unduh & buka sekilas file `.xlsx` siap kirim.

### 7.3 Tata Kelola Agentic Deployment (`.agents/` & `AGENTS.md`) dan Tracking Rilis (`CHANGELOG.md`)
Untuk menjaga konsistensi eksekusi seluruh fitur `FR-01` s.d. `FR-15` dan memastikan proses rilis serta deployment ke **Vercel (Hobby) + Supabase (Free)** berjalan mulus hingga **15 Desember 2026**, proyek menetapkan standar workspace berikut (spesifikasi teknis lengkap tercantum pada [ARCHITECTURE.md](file:///c:/Users/Amru/OneDrive/文档/Projects/Competition/TECHCOMFEST2027/docs/ARCHITECTURE.md)):

1. **Struktur `.agents/` & `AGENTS.md` (Workspace Antigravity IDE / CLI `agy`)**:
   - **`AGENTS.md`** di root repositori berfungsi sebagai kontrak kerja tunggal yang menjaga *guardrails* produk (*single-role* Mahasiswa, tanpa `gmail.*`, tanpa komponen Pro, tanpa gamifikasi/AI slop, dan wajib lulus 5 gerbang CI).
   - **`.agents/rules/`** menegakkan aturan otomatis batas modul, privasi/enkripsi AES-256-GCM & RLS, standar *Calm Dashboard* + WCAG 2.2 AA, serta parameter wajib deployment Vercel/Supabase (`DATABASE_URL` Supavisor `:6543`, larangan `NEXT_PUBLIC_` untuk secret, dan verifikasi *keep-alive*).
   - **`.agents/workflows/`** menyediakan *runbook* terstandar untuk PR quality gate (`sprint-pr-gate.md`), migrasi DB (`db-migration-sync.md`), pre-flight deployment produksi (`deploy-production.md`), verifikasi seeder & akun demo H-1 (`demo-seed-verify.md`), serta pembaruan `CHANGELOG.md` (`release-changelog.md`).
   - **`.agents/plans/`** memetakan rencana eksekusi 5 sprint (`s0-foundation.md` s.d. `s4-export-deploy.md`) selaras 20 item backlog (82 jam).

2. **Kebijakan Tracking Rilis via `CHANGELOG.md`**:
   - Setiap PR yang digabungkan wajib mencatat perubahan pada **`CHANGELOG.md`** di root proyek di bawah bagian `## [Unreleased]`, lalu dipromosikan menjadi milestone saat tag checkpoint sprint (`s0-done` s.d. `s4-done` → `v1.0.0`).
   - Format entri wajib mencantumkan kode ketertelusuran produk: `- **[<Sprint>][<Kode FR/NFR>]** Deskripsi ringkas berdampak pengguna/sistem (\`<scope>\`, PR #XX).`

| Kategori Keep a Changelog | Penggunaan pada Produk | Contoh Kode Terkait |
| :--- | :--- | :--- |
| **`Added`** | Fitur baru, layar, konektor, atau variabel export baru yang masuk cakupan. | `[S1][FR-03]`, `[S4][FR-14]` |
| **`Changed`** | Perubahan perilaku UI/UX, aturan agregasi, atau optimasi sinkronisasi. | `[S2][FR-09]`, `[S4][NFR-06]` |
| **`Deprecated`** | Penandaan konfigurasi lama sebelum dihapus pada rilis berikutnya. | `[S3][NFR-02]` |
| **`Removed`** | Pembersihan komponen sementara atau rute/konfigurasi usang. | `[S4][NFR-03]` |
| **`Fixed`** | Perbaikan bug UI, *rollback* optimistik, timezone `DensitySignal`, atau error OAuth. | `[S2][FR-09]`, `[S3][FR-11]` |
| **`Security`** | Pembaruan enkripsi AES-256-GCM, kebijakan RLS, redaksi log, dan *auth guard*. | `[S1][FR-02]`, `[S1][NFR-05]` |
