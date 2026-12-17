# Product Requirements Document (PRD)
## Prolog (*Project Log*) — SDG Digital Wellbeing Internship Log (v2.0)

| Atribut Dokumen | Detail |
| :--- | :--- |
| **Nama Produk** | **Prolog** (*Project Log*) — SDG Digital Wellbeing Internship Log |
| **Versi Dokumen** | **v2.0** *(Evolutif dari PRD Final v1.0 — Ekspansi Konektor Multi-Platform Biaya Developer \$0)* |
| **Nama Repositori** | `RosyidStania/prolog` *(branch `main`, subdirektori `docs/`)* |
| **Dokumen Referensi** | [brd-v2.md](file:///c:/Users/Amru/OneDrive/文档/Projects/Competition/TECHCOMFEST2027/docs/brd-v2.md) · [architecture-v2.md](file:///c:/Users/Amru/OneDrive/文档/Projects/Competition/TECHCOMFEST2027/docs/architecture-v2.md) *(Dokumen v1 tetap dipertahankan di [BRD.md](file:///c:/Users/Amru/OneDrive/文档/Projects/Competition/TECHCOMFEST2027/docs/BRD.md), [PRD.md](file:///c:/Users/Amru/OneDrive/文档/Projects/Competition/TECHCOMFEST2027/docs/PRD.md), [ARCHITECTURE.md](file:///c:/Users/Amru/OneDrive/文档/Projects/Competition/TECHCOMFEST2027/docs/ARCHITECTURE.md))* |
| **Konteks Kompetisi** | TECHCOMFEST 2027 — Sub-Tema 3: *Smart Lifestyle & Digital Wellbeing* (UN SDG 3 *Good Health and Well-Being*) |
| **Platform & Stack** | Next.js 16 Fullstack (App Router, TypeScript) · Vercel (Hobby) · Supabase (PostgreSQL, Auth, RLS, `pg_cron`/`pg_net`) · Drizzle ORM · ExcelJS (`.xlsx`) |
| **Sistem Desain** | *Calm Productivity & Data Dashboard* (komponen Studio dan Tailwind CSS v4, lihat keputusan implementasi di audit v2) |
| **Status Dokumen** | **v2.0 — Final Specification** |

---

## 1. Visi Produk, Pemetaan Tujuan & Anti-Scope Guardrails v2.0

### 1.1 Visi Produk
Menyediakan ruang kerja logbook magang yang **tenang, cepat ditinjau (≤ 5 menit/hari), menjaga privasi (*metadata-only* + enkripsi AES-256-GCM), dan bebas biaya integrasi (\$0 developer)** bagi mahasiswa magang lintas **7 platform kerja nyata** (**GitHub**, **Google Docs & Sheets**, **Google Meet & Zoom via Calendar**, **Vercel**, **Supabase**, dan **Jira Cloud**), sekaligus memantau beban jam kerja secara objektif melalui **Deteksi Sinyal Kepadatan** selaras **UN SDG 3 (*Good Health and Well-Being*)**.

### 1.2 Pemetaan Tujuan Bisnis ke Kapabilitas Produk & KPI

| Kode BRD | Tujuan Bisnis | Kapabilitas Produk v2.0 | Indikator Keberhasilan (KPI Terukur) |
| :--- | :--- | :--- | :--- |
| **BO-01** | **Efisiensi Review Log Harian** | Mode default **Agregasi** (per repo / file Docs-Sheets / project Vercel / project Supabase / tiket Jira per hari) + switch ke **Detail 1:1**, aksi `A`/`E`/`X`, input manual ≤ 3 field. | Waktu review & persetujuan draf harian mahasiswa **≤ 5 menit/hari**. |
| **BO-02** | **Kesejahteraan Digital SDG 3** | Evaluasi `DensitySignal` (5 aturan timestamp murni TS, skor `0–3`) mencakup seluruh **6 kategori** (`coding`, `meeting`, `document`, `deployment`, `planning`, `manual`), penanda kartu *amber* (**Opsi 5a**), Ringkasan Mingguan 7 hari, *nudge* tanpa penalti. | **0 elemen gamifikasi toksik** & **0 klaim diagnosis medis**. |
| **BO-03** | **Privasi & Keamanan Data** | Login 1-klik terpisah (**Opsi A**), *metadata-only* di semua 7 platform, enkripsi **AES-256-GCM** (**Opsi 7a**) pada 7 kolom sensitif, *atomic rotating refresh token*, retensi 90 hari. | **0 kebocoran** token plaintext, isi dokumen, diff kode, nilai env var Vercel, isi baris DB Supabase, atau deskripsi panjang Jira; **0 scope `gmail.*`**. |
| **BO-04** | **Visualisasi & Ekspor Prodi** | **Logbook DataTable** lintas 6 kategori & seluruh sumber (filter SQL + search pasca-dekripsi), panel **`Sesuaikan Format Prodi`**, ekspor 1-klik **Excel (`.xlsx`)**. | Mahasiswa mengunduh `.xlsx` terformat sesuai kebutuhan prodi dalam **1 klik**. |
| **BO-05** | **Serverless Gratis** | Next.js 16 + Supavisor `:6543`, `pg_cron`+`pg_net` batch maks. 5 akun, throttle 1×/mnt, keep-alive `/api/health` 3 harian. | Berjalan **100% di Vercel Hobby & Supabase Free**. |
| **BO-06** | **Cakupan Multi-Platform \$0 & Anti-Scraping** | API resmi gratis (tanpa scraper Playwright/Puppeteer), bekerja pada akun gratis user (`@gmail.com`, Vercel Hobby, Supabase Free, Jira Free, Zoom Basic via Calendar) + jalur mitigasi `drive.file` & Picker jika rilis publik >100 user. | **\$0 biaya API/integrasi** di mode kompetisi/MVP dan **0 penggunaan scraper**. |

### 1.3 Anti-Scope Guardrails v2.0 (Tegas Dilarang)
Seluruh guardrails PRD v1.0 tetap berlaku ditambah larangan spesifik ekspansi v2.0:
1. **Dilarang Web Scraping HTML / Headless Browser**: Dilarang memakai Playwright, Puppeteer, atau cookie scraping ke Google Docs, Sheets, Meet, Zoom, Vercel, Supabase, atau Jira.
2. **Dilarang Memaksa Plan Berbayar di Sisi Pengguna / Developer**:
   - Dilarang bergantung pada **Google Meet REST API v2** (tidak mendukung `@gmail.com`, transkrip butuh Workspace Business Standard+).
   - Dilarang bergantung pada **Zoom Reports API** (wajib Zoom Pro+ & host).
   - Dilarang bergantung pada **Vercel Webhooks** (Pro+), **Vercel Compliance Audit Logs** (Enterprise), atau **Supabase Platform Audit Logs** (Team \$599/bln+).
   - Dilarang mendukung **Jira Data Center / Server** (*on-premise*).
3. **Dilarang Mengambil Konten Sensitif Lintas Platform Baru**:
   - Google Docs/Sheets: dilarang mengambil isi teks, sel, atau diff konten (hanya metadata revisi `revisions.list`).
   - Vercel: dilarang mengambil nilai/value *environment variables* (hanya metadata nama/jenis aksi event).
   - Supabase: dilarang membaca isi baris data tabel proyek pengguna (hanya metadata migrasi, Edge Functions, dan pola query DDL).
   - Jira Cloud: dilarang mengambil deskripsi panjang atau komentar panjang tiket (hanya key, summary pendek ≤ 140 char, transisi status, dan worklog).
4. **Tetap Single-Role Mahasiswa, Zero AI/LLM, Zero Gamifikasi, Zero Pro UI Lock-in, Zero `gmail.*`**.

---

## 2. Persona Pengguna & Konteks Pemakaian v2.0

- **Persona Utama**: Mahasiswa Magang (Software Engineering, Fullstack/DevOps, Product, Data, UI/UX, atau Riset).
- **Lingkungan Kerja Nyata**:
  - Menulis kode di **GitHub** (personal & organisasi).
  - Menyusun laporan, spec, atau rekap data bersama tim di **Google Docs & Google Sheets**.
  - Mengikuti *daily standup* dan review mingguan melalui **Google Meet & Zoom** (sering memakai akun gratis dan hanya berperan sebagai **peserta**).
  - Mengelola preview/production deployment di **Vercel** dan skema database di **Supabase**.
  - Memperbarui status *sprint ticket* dan *time tracking* di **Jira Cloud**.
- **Pemangku Kepentingan Eksternal**: Dosen Pembimbing / Mentor Industri (menerima `.xlsx`, tanpa login aplikasi) & Dewan Juri TECHCOMFEST 2027.

---

## 3. Arsitektur Informasi, Peta Route & Aturan Navigasi

### 3.1 Diagram Alur Navigasi & Penjaga Sesi
Struktur navigasi tetap mempertahankan **5 layar inti** dalam App Shell responsif (`≥ 768px` *slim sidebar rail*, `< 768px` *bottom navigation bar*):

```mermaid
flowchart TD
    U["Pengguna Mengakses Aplikasi"] --> AUTH{"Sesi Supabase Auth Valid?"}
    AUTH -- "Tidak" --> LOGIN["/login, /register, /forgot-password"]
    LOGIN --> OAUTH_CB["/auth/callback (Opsi A: Scope Identitas Dasar)"]
    OAUTH_CB --> ONB_CHK{"Profil Magang Sudah Ada?"}
    AUTH -- "Ya" --> ONB_CHK
    ONB_CHK -- "Belum" --> ONB["1. /onboarding (Profil + Multi-Provider + Skip)"]
    ONB -- "Selesai / Lewati dulu" --> DRAFTS["2. /drafts/today (6 Kategori + A/E/X)"]
    ONB_CHK -- "Sudah" --> DRAFTS
    DRAFTS <--> SUMMARY["3. /summary/weekly (7 Hari Multi-Sumber + Nudge)"]
    DRAFTS <--> REPORTS["4. /reports (Logbook DataTable + Format Prodi + .xlsx)"]
    SUMMARY -- "CTA Buka Logbook & Export" --> REPORTS
    DRAFTS <--> SETTINGS["5. /settings/internship (Profil + Allowlist + Source Routing)"]
    REPORTS <--> SETTINGS
```

### 3.2 Daftar Route Aplikasi
- **Publik**: `/login`, `/register`, `/forgot-password`, `/auth/callback`.
- **Terautentikasi (`(app)` shell)**: `/onboarding`, `/drafts/today`, `/summary/weekly`, `/reports`, `/settings/internship`.
- **QA Internal**: `/dev/tokens` (mencakup token warna 6 kategori & seluruh badge sumber v2.0).

---

## 4. Spesifikasi Fungsional Mendalam, User Stories & Acceptance Criteria

### Ringkasan Pembaruan Epic 1–7 (dari PRD v1.0)
- **Epic 1 (Auth Opsi A & Isolasi Data)**: Tetap sama — login Google/GitHub scope dasar + email cadangan, RLS 8 tabel + `requireAuthUser()` + filter `user.id`.
- **Epic 2 (Onboarding & Multi-Akun)**: Diperluas mendukung penautan opsional **Vercel**, **Supabase**, dan **Jira Cloud** pada Langkah 3 Onboarding & `/settings/internship`.
- **Epic 3 (Sync Metadata & Estimasi Durasi)**: Scheduler `pg_cron` batch `LIMIT 5` & atomic lock `locked_until` kini memproses `sync_states` lintas `github`, `calendar`, `drive`, `vercel`, `supabase`, dan `jira`. Durasi eksplisit berasal dari Calendar, Manual, **Jira Worklog (`timeSpentSeconds`)**, serta durasi build deploy Vercel; sisanya memakai rumus klaster deterministik **Opsi 3b** (`≤ 30 menit` → `+15 menit`, cap `120 menit`, item tunggal `15 menit`).
- **Epic 4 (Draf Hari Ini)**: Diperluas dari 4 kategori menjadi **6 kategori**:
  1. `Coding` (`coding` — GitHub)
  2. `Rapat` (`meeting` — Google Meet & Zoom via Calendar, opsional Zoom Webhook/Extension)
  3. `Dokumen` (`document` — Google Docs, Google Sheets, file Drive lain)
  4. `Deployment` (`deployment` — Vercel setup/deploy, Supabase setup/migrasi/DDL, GitHub Deployments)
  5. `Perencanaan` (`planning` — Jira Cloud changelog & worklog)
  6. `Manual` (`manual` — input cepat ≤ 3 field)
- **Epic 5 (`DensitySignal` & Ringkasan Mingguan)**: Evaluasi 5 aturan timestamp (`daily_duration_exceeded`, `back_to_back_meetings`, `short_break_gaps`, `after_hours_activity`, `weekend_activity`) tetap identik; grafik 7 hari dan tabel `sr-only` kini mengakumulasi ke-6 sumber inti.
- **Epic 6 (Logbook DataTable & Export `.xlsx`)**: Filter DataTable mendukung 6 kategori & seluruh sumber; variabel sistem `{{kategori}}` dan `{{sumber}}` memetakan label ramah (mis. `"Deployment"`, `"Perencanaan"`, `"Google Docs"`, `"Google Sheets"`, `"Google Meet"`, `"Zoom"`, `"Vercel"`, `"Supabase"`, `"Jira"`).
- **Epic 7 (Pengaturan & Retensi 90 Hari)**: `/settings/internship` menyediakan tab/seksi terpisah untuk setiap provider + retensi 90 hari `pg_cron` tetap membersihkan metadata mentah `activities` tanpa menyentuh `draft_entries`/`reports`.

---

### Epic 8 — Ekspansi Konektor Zero-Cost Multi-Platform (`FR-16`–`FR-20`)

#### User Stories
- **US-8.1 (Docs & Sheets Revisi Akurat)**: Sebagai mahasiswa, saya ingin setiap sesi penyuntingan **Google Docs** dan **Google Sheets** saya tercatat dengan durasi yang akurat berdasarkan timestamp revisi saya sendiri (bukan suntingan rekan tim), tanpa aplikasi membaca isi dokumen.
- **US-8.2 (Google Meet & Zoom Peserta Gratis)**: Sebagai mahasiswa yang sering menggunakan Gmail pribadi atau Zoom Basic sebagai peserta rapat, saya ingin rapat **Google Meet** dan **Zoom** di kalender saya terdeteksi otomatis dengan label platform masing-masing tanpa meminta saya meng-upgrade akun ke Workspace/Zoom Pro.
- **US-8.3 (Vercel Setup & Deploy)**: Sebagai mahasiswa pengembang web, saya ingin riwayat setup project, pengaturan domain/env (*tanpa nilai rahasia*), dan deployment preview/produksi di **Vercel Hobby** otomatis menjadi draf kategori `Deployment`.
- **US-8.4 (Supabase Setup & Migrasi DB)**: Sebagai mahasiswa pengembang backend, saya ingin riwayat pembuatan project, **migrasi database**, Edge Functions, dan aktivitas DDL di **Supabase Free** otomatis tercatat tanpa error saat project idle ter-pause.
- **US-8.5 (Jira Cloud Transisi & Worklog)**: Sebagai mahasiswa yang memakai **Jira Cloud Free**, saya ingin perpindahan status tiket yang saya lakukan dan *worklog* waktu kerja saya masuk ke kategori `Perencanaan` dengan aman terhadap rate limit ketat.

#### Aturan Bisnis & Spesifikasi Per Konektor

1. **`DriveConnector` v2 — Google Docs & Sheets (`FR-16`)**:
   - Mode standar memakai `drive.file` dan Picker. Mode folder untuk penguji memakai `drive.metadata.readonly`.
   - Untuk Picker, periksa setiap file terpilih. Untuk mode folder, panggil `changes.list`. Apabila `file.mimeType` adalah `application/vnd.google-apps.document` (Google Docs) atau `application/vnd.google-apps.spreadsheet` (Google Sheets) dan lolos filter mode aktif, lakukan pemanggilan lanjutan ke `GET /drive/v3/files/{fileId}/revisions` (`pageSize=200`, `fields=nextPageToken,revisions(id,modifiedTime,lastModifyingUser(me))`).
   - **Filter Pelaku Wajib**: Hanya memproses revisi dengan **`lastModifyingUser.me === true`** dalam rentang waktu cursor sync.
   - **Penamaan Sumber di UI**: Memetakan `mimeType` Docs ke label `Google Docs` dan Sheets ke `Google Sheets` (tetap `source = 'drive'`, `category = 'document'`).
   - **Batasan yang Dikomunikasikan**: Google Drive melakukan *coalescing* revisi lama; untuk rilis publik >100 user tanpa audit CASA, migrasi ke `drive.file` + Google Picker didokumentasikan.

2. **`CalendarConnector` v2 — Google Meet & Zoom Enrichment (`FR-16`)**:
   - Tetap menggunakan scope `https://www.googleapis.com/auth/calendar.readonly` (*Sensitive Scope*, gratis tanpa CASA).
   - Menjalankan deteksi platform deterministik atas `conferenceData.conferenceSolution.name`, `hangoutLink`, `location`, `description`, dan `conferenceData.entryPoints[].uri`:
     - Cocok `google meet` / `meet.google.com/...` → `meeting_platform = 'google_meet'` (label `Google Meet`).
     - Cocok `zoom` / `zoom.us/(j|my|wc)/...` → `meeting_platform = 'zoom'` (label `Zoom`).
     - Lainnya → `meeting_platform = 'other'` (label `Calendar`).
   - **Filter RSVP**: Event di mana peserta `self === true` memiliki `responseStatus === 'declined'` **dilewati**.

3. **`VercelConnector` — Setup & Deploy (`FR-17`)**:
   - Menggunakan token OAuth / User Scoped Access Token terenkripsi AES-256-GCM (berjalan penuh di **Vercel Hobby**).
   - Mengambil `GET /v3/events` (*setup*: `project-created`, `env-variable-add`, `env-variable-update`, `domain-add`, dll. — hanya judul/key event, **nol nilai env var**) dan `GET /v6/deployments` (filter `selected_vercel_project_ids[]`).
   - Durasi deployment = `clamp(5, 60, round((ready - createdAt) / 60000))` (`is_duration_estimated = false` bila `ready` tersedia); event setup memakai klaster **Opsi 3b** dengan unit `vercel:<project_id>`.

4. **`SupabaseConnector` — Setup, Migrasi DB & DDL (`FR-18`)**:
   - Menggunakan **Supabase OAuth2 App** (read-only) atau PAT terenkripsi AES-256-GCM (gratis di **Supabase Free**).
   - Mengambil `GET /v1/projects`; untuk setiap proyek terpilih (`selected_supabase_project_refs[]`):
     - Jika status project `INACTIVE` / *paused* (> 7 hari tidak aktif): **lewati dengan anggun** dan catat status informatif pada `sync_states.error_message` (mis. `"Proyek terjeda (>7 hari idle) — dilewati"`), **jangan** ubah `linked_accounts.status` ke `needs_relink`.
     - Jika aktif: ambil `GET /v1/projects/{ref}/database/migrations`, `GET /v1/projects/{ref}/functions`, serta log Postgres (ClickHouse SQL log endpoint) khusus query DDL (`CREATE`, `ALTER`, `DROP`, `POLICY`) dalam rentang `< 24 jam`.
   - Unit agregasi: `supabase:<project_ref>`.

5. **`JiraConnector` — Issue Changelog & Worklog (`FR-19`)**:
   - Menggunakan **Atlassian OAuth 2.0 (3LO)** (gratis di Atlassian Developer Console) dengan scope baca klasik `read:jira-work` dan `read:jira-user` + `offline_access`.
   - Memanggil `GET /oauth/token/accessible-resources` saat callback untuk menyimpan daftar site (`cloudId`, `name`, `url`).
   - **Two-Step Fetch Wajib**:
     1. `POST /ex/jira/{cloudId}/rest/api/3/search/jql` dengan JQL `updated >= ... AND (assignee = currentUser() OR status CHANGED BY currentUser())` dan `fields: ["summary","status","issuetype","project","updated"]` (**dilarang** memakai `expand=changelog` di sini).
     2. Untuk tiap issue hasil langkah 1 (dibatasi per batch agar aman rate limit Free), panggil `GET /issue/{key}/changelog` (ambil transisi yang `author.accountId === currentUser.accountId`) dan `GET /issue/{key}/worklog` (ambil log milik `currentUser.accountId`).
   - **Resolusi Durasi**: Jika ada worklog pada `work_date` terkait → gunakan `Math.max(1, Math.round(timeSpentSeconds / 60))` (`is_duration_estimated = false`); jika tidak ada worklog → gunakan Opsi 3b atas timestamp changelog (`is_duration_estimated = true`).
   - **Keamanan Token & Rate Limit**: Perbarui *rotating refresh token* secara atomik (lock database) agar tidak bentrok antara cron dan manual sync; hormati header `Retry-After` pada `429`.

6. **Modul Opsional Fase v2.1 (`FR-20`)**:
   - **Zoom Webhooks** (`POST /api/webhooks/zoom`): hanya aktif jika user memilih menautkan akun Zoom Host untuk event real-time ke depan (`meeting.ended`, `participant_joined/left`).
   - **Browser Extension Ringan**: opsional *companion* mengirim durasi tab aktif ke `POST /api/ingest/extension` untuk akurasi waktu rapat peserta Meet/Zoom tanpa akun berbayar.

#### Acceptance Criteria (Given / When / Then)
- **AC-8.1 (Filter `lastModifyingUser.me` pada Docs & Sheets)**: *Given* sebuah Google Sheets bersama di folder magang memiliki 2 revisi oleh rekan tim pada `10:00` dan `10:15`, serta 2 revisi oleh mahasiswa (`me: true`) pada `13:00` dan `13:20`, *When* `DriveConnector` melakukan sync, *Then* revisi rekan tim diabaikan, 2 revisi mahasiswa digabung menjadi 1 sesi berdurasi `(13:20 - 13:00) + 15 = 35 menit`, `category = 'document'`, dan badge UI menampilkan **`Google Sheets`** tanpa pernah mengunduh isi sel.
- **AC-8.2 (Deteksi Meet & Zoom + Filter RSVP Declined)**: *Given* Google Calendar mahasiswa memiliki undangan rapat Google Meet (`accepted`) pukul `09:00–09:30`, undangan Zoom (`zoom.us/j/123456`, `accepted`) pukul `14:00–15:00`, dan rapat lain berstatus `declined`, *When* `CalendarConnector` melakukan sync, *Then* tercipta 2 kartu kategori `Rapat` masing-masing berbadge **`Google Meet`** (30 mnt) dan **`Zoom`** (60 mnt), sedangkan rapat `declined` dilewati.
- **AC-8.3 (Vercel Setup & Deploy tanpa Bocor Nilai Env)**: *Given* mahasiswa menautkan akun Vercel Hobby dan melakukan perubahan env var `API_URL` lalu 1 production deployment (`READY`, durasi 2 menit → minimum 5 menit), *When* `VercelConnector` melakukan sync, *Then* aktivitas masuk ke kategori `Deployment` berbadge **`Vercel`** dan `raw_metadata` hanya memuat nama aksi/proyek/status tanpa nilai secret env var.
- **AC-8.4 (Supabase DDL & Graceful Skip Project Paused)**: *Given* mahasiswa menautkan 2 proyek Supabase Free (`proj-aktif` dengan 1 migrasi baru dan `proj-idle` berstatus `INACTIVE`), *When* `SupabaseConnector` melakukan sync, *Then* migrasi pada `proj-aktif` masuk ke kategori `Deployment` berbadge **`Supabase`**, sedangkan `proj-idle` dilewati tanpa mengubah status akun menjadi `needs_relink`.
- **AC-8.5 (Jira Cloud Two-Step Fetch, Worklog & Rotating Refresh Token)**: *Given* mahasiswa memindahkan tiket `PROJ-12` ke `In Progress` lalu mencatat worklog `45 menit` di Jira Cloud Free, *When* `JiraConnector` melakukan sync, *Then* sistem menjalankan two-step fetch (tanpa `expand=changelog` di search), menyimpan draf kategori `Perencanaan` berbadge **`Jira`** dengan durasi `45 menit` (`is_duration_estimated = false`), dan memperbarui *rotating refresh token* secara atomik.
- **AC-8.6 (Zero Scraping & Zero Paid Plan Dependency)**: *Given* seluruh 7 platform berjalan pada akun gratis mahasiswa (`@gmail.com`, Zoom Basic via Calendar, Vercel Hobby, Supabase Free, Jira Free) dan mode Testing Google OAuth, *When* audit kode & dependency dijalankan, *Then* konektor produksi tidak menggunakan Playwright, Puppeteer atau scraper (Playwright hanya untuk pengujian lokal dan CI) dan total biaya API developer adalah **\$0**.

---

## 5. Sistem Desain, Badge Sumber & Aksesibilitas (v2.0)

### 5.1 Pemetaan Kategori & Badge Sumber (6 Kategori, Calm Dashboard)

| Kategori (`draft_entries.category`) | Label UI | Sumber & Badge Platform | Aturan Warna & Kontras |
| :--- | :--- | :--- | :--- |
| `coding` | **Coding** | `GitHub` | Permukaan netral `--card` + hairline `1px` (`flag` tetap *amber* Opsi 5a jika picu kepadatan). |
| `meeting` | **Rapat** | `Google Meet`, `Zoom`, `Calendar` | Sama (tetap membedakan badge platform di kartu). |
| `document` | **Dokumen** | `Google Docs`, `Google Sheets`, `Google Drive` | Sama (diidentifikasi dari `raw_metadata.mime_type`). |
| `deployment` | **Deployment** | `Vercel`, `Supabase`, `GitHub Deploy` | Sama; ikon `lucide-react` (`Rocket` / `Database` / `Server`). |
| `planning` | **Perencanaan** | `Jira` | Sama; ikon `lucide-react` (`Kanban` / `CheckSquare`). |
| `manual` | **Manual** | `Manual` | Tint sekunder lembut (`--secondary`) + badge `Manual`. |

### 5.2 Microcopy & WCAG 2.2 AA
- Seluruh aturan PRD v1.0 berlaku: Bahasa Indonesia tenang & non-menghakimi, empty state wajib `'Tidak ada aktivitas tercatat. Tidak apa-apa.'`, `tabular-nums` pada Geist Mono, rasio kontras **≥ 4.5:1** di `/dev/tokens` (Light & Dark), target sentuh `≥ 24×24 px`, tabel `sr-only` pada grafik 7 hari, dan **0 pelanggaran kritis axe DevTools**.
- Penjelasan jujur di `/settings/internship` untuk setiap provider:
  - Google Meet & Zoom: *"Disinkronkan dari jadwal Google Calendar Anda (berfungsi untuk akun gratis maupun peran peserta)."*
  - Supabase: *"Mengambil riwayat migrasi DB, Edge Functions, dan log DDL dalam 24 jam terakhir."*
  - Jira: *"Mendukung Jira Cloud (`*.atlassian.net`)."*

---

## 6. Matriks State UI 5 Layar Inti (v2.0)

| Layar | Loading State | Empty State | Error / Batasan Plan Eksternal |
| :--- | :--- | :--- | :--- |
| **`/onboarding`** | Skeleton stepper + kartu provider. | Kartu provider berstatus `'Belum ditaut'` + tombol `+ Tambah akun`. | Pesan jelas jika otorisasi OAuth dibatalkan atau org GitHub/Jira membatasi app pihak ketiga. |
| **`/drafts/today`** | Skeleton header + 3 kartu placeholder + spinner tombol `Sync sekarang`. | **`'Tidak ada aktivitas tercatat. Tidak apa-apa.'`** | Banner `'Perlu taut ulang'` untuk provider yang mengalami `401`/`invalid_grant`; catatan non-blocking jika ada proyek Supabase *paused*. |
| **`/summary/weekly`** | Skeleton grafik 7 hari + panel sinyal. | Grafik nilai 0 + keterangan *"Belum ada aktivitas tercatat pada minggu ini."* | Pesan gagal memuat ringkasan + tombol muat ulang. |
| **`/reports`** | Skeleton DataTable & riwayat export. | *"Belum ada draf yang diterima pada rentang tanggal ini."* | Pesan gagal generate `.xlsx` + `'Coba lagi'`. |
| **`/settings/internship`** | Skeleton profil & tab provider. | Panduan menautkan akun pertama atau menambah variabel prodi. | Indikator `"Proyek terjeda (>7 hari idle)"` pada proyek Supabase Free `INACTIVE`; pesan backoff halus bila Jira Free terkena rate limit `429`. |

---

## 7. Matriks Ketertelusuran & Verifikasi Rilis v2.0

| Business Objective | Functional Requirements | Non-Functional Requirements | Sprint v2 |
| :--- | :--- | :--- | :--- |
| **BO-01** (Review ≤ 5 mnt) | `FR-06`, `FR-08`, `FR-09`, `FR-10`, `FR-16`–`FR-19` | `NFR-01`, `NFR-02`, `NFR-04` | `V2-S2`, `V2-S3` |
| **BO-02** (SDG 3 Tanpa Gamifikasi) | `FR-11`, `FR-12` | `NFR-01`–`NFR-04` | `V2-S3` |
| **BO-03** (Privasi & Zero-Trust DB) | `FR-02`–`FR-05`, `FR-15`–`FR-19` | `NFR-05` | `V2-S1`, `V2-S2` |
| **BO-04** (DataTable & Excel Prodi) | `FR-13`, `FR-14` | `NFR-01`, `NFR-04`, `NFR-05` | `V2-S3` |
| **BO-05** (Serverless Gratis) | `FR-01`, `FR-08`, `FR-15` | `NFR-06` | `V2-S1`, `V2-S4` |
| **BO-06** (Multi-Platform \$0 & Anti-Scraping) | `FR-16`–`FR-20` | `NFR-05`, `NFR-06` | `V2-S1`–`V2-S4` |
