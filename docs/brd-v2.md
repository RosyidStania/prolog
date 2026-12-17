# Business Requirements Document (BRD)
## Prolog (*Project Log*) — SDG Digital Wellbeing Internship Log (v2.0)

| Atribut Dokumen | Detail |
| :--- | :--- |
| **Nama Proyek** | **Prolog** (*Project Log*) — SDG Digital Wellbeing Internship Log |
| **Versi Dokumen** | **v2.0** *(Evolutif dari BRD Final v3.0 — Ekspansi Konektor Multi-Platform Biaya Developer \$0)* |
| **Nama Repositori** | `RosyidStania/prolog` *(branch `main`, subdirektori `docs/`)* |
| **Dokumen Terkait** | [prd-v2.md](file:///c:/Users/Amru/OneDrive/文档/Projects/Competition/TECHCOMFEST2027/docs/prd-v2.md) · [architecture-v2.md](file:///c:/Users/Amru/OneDrive/文档/Projects/Competition/TECHCOMFEST2027/docs/architecture-v2.md) *(Dokumen v1 tetap dipertahankan di [BRD.md](file:///c:/Users/Amru/OneDrive/文档/Projects/Competition/TECHCOMFEST2027/docs/BRD.md), [PRD.md](file:///c:/Users/Amru/OneDrive/文档/Projects/Competition/TECHCOMFEST2027/docs/PRD.md), [ARCHITECTURE.md](file:///c:/Users/Amru/OneDrive/文档/Projects/Competition/TECHCOMFEST2027/docs/ARCHITECTURE.md))* |
| **Konteks Kompetisi** | TECHCOMFEST 2027 — Web Application Competition · Sub-Tema 3: *Smart Lifestyle & Digital Wellbeing* (*UN SDG 3 — Good Health and Well-Being*) |
| **Arsitektur & Hosting** | **Next.js 16 Fullstack (App Router, TypeScript)** · **Vercel (Hobby)** · **Supabase (PostgreSQL + Auth + RLS + `pg_cron`/`pg_net`)** · **Drizzle ORM** · **ExcelJS (`.xlsx`)** |
| **Arah Desain UI** | **Calm Productivity & Data Dashboard** (*Arc UI Calm Motion + BoardUI Dashboard & DataTable* di atas **komponen Studio + Tailwind CSS v4**) |
| **Target Pengguna In-App** | Single-Role: **Mahasiswa** (Multi-Provider, Multi-Akun dengan Isolasi Data Ketat via RLS + Server Guard) |
| **Status Dokumen** | **v2.0 — Final Specification** *(Terverifikasi terhadap kelayakan API gratis 7 platform tanpa scraping & tanpa biaya integrasi developer)* |

---

## 1. Ringkasan Eksekutif (Executive Summary)

### 1.1 Pernyataan Masalah (Problem Statement)
Pada versi 1.0, **Prolog** mengotomatisasi rekonstruksi logbook magang mahasiswa dari **GitHub**, **Google Calendar**, dan **Google Drive** (*changes.list*). Dalam praktik magang modern di perusahaan teknologi, produk, maupun riset, jejak aktivitas mahasiswa sebenarnya jauh lebih terfragmentasi:
1. **Dokumen & Spreadsheet Kolaboratif (Google Docs & Google Sheets)**: Mahasiswa kerap menyunting satu dokumen atau lembar kerja yang sama dalam beberapa sesi terpisah dalam sehari, sementara `changes.list` saja hanya mencatat timestamp modifikasi terakhir tanpa membedakan apakah modifikasi dilakukan oleh mahasiswa sendiri atau rekan satu tim.
2. **Rapat Daring Multi-Platform (Google Meet & Zoom)**: Agenda rapat tersebar antara tautan Google Meet dan Zoom di kalender kerja, sehingga mahasiswa perlu membedakan jenis rapat secara akurat tanpa terblokir oleh paket akun gratis (`@gmail.com` pribadi atau **Zoom Basic**) dan tanpa bergantung pada peran *Host*.
3. **Setup & Deployment Infrastruktur (Vercel & Supabase)**: Mahasiswa magang di divisi *software/fullstack/DevOps* rutin melakukan setup proyek, mengelola environment variables, domain, migrasi skema database, dan deployment preview/produksi di **Vercel** serta **Supabase**, yang selama ini harus dicatat manual sebagai aktivitas terpisah.
4. **Manajemen Tugas & Sprint (Jira Cloud)**: Pergerakan status tiket (`To Do → In Progress → Done`) dan pencatatan waktu kerja (*worklog*) di **Jira Cloud** menjadi bukti utama progres harian yang sebelumnya tidak tersinkronisasi.
5. **Kendala Biaya & Keamanan**: Solusi agregator pihak ketiga berbayar maupun *web scraping* HTML/headless browser (Playwright/Puppeteer) tidak layak karena terblokir autentikasi/2FA/CAPTCHA, melanggar *Terms of Service* (ToS), rawan membocorkan kredensial pengguna, dan tidak kompatibel dengan infrastruktur serverless gratis (**Vercel Hobby + Supabase Free**).

### 1.2 Solusi yang Diusulkan (Proposed Solution)
**Prolog v2.0** memperluas mesin konektor *metadata-only* ke **7 platform utama** (**GitHub**, **Google Docs & Sheets**, **Google Meet & Zoom via Calendar**, **Vercel**, **Supabase**, dan **Jira Cloud**) serta menyediakan jalur opsional **v2.1** (**Zoom OAuth Webhooks** & **Browser Extension *metadata-only***), seluruhnya dengan **biaya integrasi/plan developer sebesar \$0** dan **tanpa web scraping** maupun **tanpa menambah tabel database baru** (tetap **8 tabel domain PostgreSQL**).

Seluruh pilar keamanan dan kesejahteraan digital v1 tetap dikunci penuh:
- **Opsi A**: Autentikasi login 1-klik terpisah dari `linked_accounts`.
- **Opsi 7a**: Enkripsi aplikasi **AES-256-GCM** pada token OAuth dan kolom teks sensitif.
- **Opsi 3b**: Estimasi durasi deterministik (ditambah durasi eksplisit dari Calendar, **Jira Worklog `timeSpentSeconds`**, Vercel build duration, dan input manual).
- **Opsi 5a**: Mesin `DensitySignal` murni TypeScript (5 aturan timestamp, skor `0–3`, penanda kartu *amber* lembut, 0 AI/LLM, 0 gamifikasi).
- **Export Excel (`.xlsx`)**: Logbook DataTable + Custom Format Prodi Level 1 via ExcelJS tanpa butuh login dosen/mentor.

---

## 2. Tujuan Bisnis & Keselarasan SDG 3 (Business Objectives)

| Kode | Tujuan Bisnis | Indikator Keberhasilan (Target Terukur) |
| :--- | :--- | :--- |
| **BO-01** | **Efisiensi Review Log Harian** | Waktu review dan persetujuan draf harian mahasiswa **≤ 5 menit/hari** meskipun sumber aktivitas bertambah ke 7 platform, berkat **Mode Agregasi** default (per repo / file / proyek Vercel / proyek Supabase / tiket Jira per hari) dan pintasan `A`/`E`/`X`. |
| **BO-02** | **Kesejahteraan Digital Selaras SDG 3** | **0 elemen gamifikasi toksik** (tanpa *streak*, skor produktivitas, *leaderboard*, penalti) dan **0 diagnosis medis**. Evaluasi kepadatan kerja (`DensitySignal`, skor `0–3`) mencakup seluruh 6 kategori aktivitas (`coding`, `meeting`, `document`, `deployment`, `planning`, `manual`). |
| **BO-03** | **Privasi & Keamanan Data (*Privacy by Design*)** | **100% hanya metadata**: tanpa `files[].patch`/diff GitHub, tanpa isi teks/sel Google Docs & Sheets, tanpa nilai secret *environment variable* Vercel, tanpa isi baris tabel database Supabase, tanpa deskripsi/komentar panjang tiket Jira, dan **0 scope `gmail.*`**. Enkripsi **AES-256-GCM** penuh + retensi metadata mentah **90 hari**. |
| **BO-04** | **Visualisasi & Ekspor Logbook Sesuai Format Prodi** | Seluruh aktivitas lintas 7 platform yang berstatus `accepted` tampil seragam di **Logbook DataTable** (filter tanggal, kategori, sumber, akun + search pasca-dekripsi) dan dapat diekspor dalam **1 klik ke Excel (`.xlsx`)** sesuai format prodi. |
| **BO-05** | **Kesiapan Produksi Infrastruktur Serverless Gratis** | Seluruh backend, database, scheduler, dan konektor berjalan **100% pada Vercel (Hobby) + Supabase (Free)** dengan `pg_cron`+`pg_net` batching maks. 5 akun/eksekusi, Supavisor `:6543`, dan anti-pause 3 harian. |
| **BO-06** | **Ekspansi Multi-Platform \$0 Developer & Anti-Scraping** | Seluruh integrasi v2.0 menggunakan **API resmi gratis** tanpa biaya langganan/plan developer (**\$0**), tanpa *headless scraping*, bekerja optimal untuk akun gratis mahasiswa (`@gmail.com`, Vercel Hobby, Supabase Free, Jira Free, Zoom Basic via Calendar), serta mendokumentasikan batas plan & jalur migrasi bebas audit CASA (`drive.file` + Picker) jika dirilis ke >100 pengguna publik. |

---

## 3. Pemangku Kepentingan & Model Peran (Stakeholders & Role Model)

### 3.1 Aktor Tunggal In-App: Mahasiswa (*Single-Role, Multi-Provider, Multi-Account*)
- **Autentikasi 1-Klik Terpisah (Opsi A)**: Masuk memakai Google/GitHub (scope identitas dasar) atau email/password via Supabase Auth (`@supabase/ssr`), terpisah total dari tabel `linked_accounts`.
- **Multi-Provider & Multi-Akun**: Mahasiswa dapat menautkan lebih dari satu akun pada provider mana pun (`github`, `google`, `vercel`, `supabase`, `jira`, dan opsional `zoom`), masing-masing dengan `account_label` dan konfigurasi filter independen (*allowlist* / *source routing*) agar aktivitas pribadi tidak bercampur dengan aktivitas magang.
- **Defense in Depth**: Isolasi data ditegakkan di dua lapis — PostgreSQL **Row Level Security (`auth.uid() = user_id`)** pada seluruh 8 tabel dan **`requireAuthUser()` + filter `eq(table.userId, user.id)`** pada setiap operasi Drizzle ORM.

### 3.2 Pemangku Kepentingan Eksternal (Non-User)
- **Dosen Pembimbing & Mentor Industri**: Tidak memiliki akun aplikasi; menerima file **`.xlsx`** yang diunduh oleh mahasiswa.
- **Dewan Juri TECHCOMFEST 2027**: Menguji aplikasi pada domain HTTPS produksi **Vercel** menggunakan akun demo *pre-seeded* serta meninjau kelayakan teknis seluruh konektor gratis \$0.

---

## 4. Ruang Lingkup Proyek v2.0 (Project Scope)

### 4.1 Dalam Cakupan (In-Scope v2.0)
1. **Seluruh Fondasi v1.0** (`FR-01`–`FR-15`): Auth Opsi A, RLS + Guard, AES-256-GCM (Opsi 7a), Onboarding 3 langkah, GitHub Allowlist + Connector, Google Calendar & Drive Connector + `9route`, Estimasi Durasi Opsi 3b, Draf Hari Ini (Agregasi vs 1:1 + `A`/`E`/`X` + Manual ≤ 3 field), `DensitySignal` (Opsi 5a), Ringkasan Mingguan, Logbook DataTable + Custom Format Prodi + Export `.xlsx`, Retensi 90 hari.
2. **Peningkatan `DriveConnector` untuk Google Docs & Sheets (`FR-16`)**:
   - Membedakan `mimeType` Google Docs (`application/vnd.google-apps.document`) dan Google Sheets (`application/vnd.google-apps.spreadsheet`).
   - Memanggil `revisions.list` dengan scope `drive.file` untuk Picker atau `drive.metadata.readonly` untuk folder (tetap \$0 pada mode *Testing* ≤ 100 *Test Users*) untuk mengambil daftar timestamp revisi dalam 1 hari, serta menyaring ketat **`lastModifyingUser.me === true`** agar suntingan rekan tim tidak tercatat sebagai kerja mahasiswa.
   - Menyertakan jalur migrasi resmi bebas CASA (**`drive.file` + Google Picker API**) dalam dokumentasi arsitektur apabila aplikasi dibuka untuk >100 pengguna publik.
3. **Peningkatan `CalendarConnector` untuk Google Meet & Zoom (`FR-16`)**:
   - Mendeteksi platform rapat secara deterministik (`google_meet`, `zoom`, `other`) dari field `conferenceData`, `hangoutLink`, `location`, dan `description`.
   - Melewati event yang ditolak oleh mahasiswa (`attendees[].self` berstatus `declined`).
   - Bekerja untuk akun Google pribadi (`@gmail.com`), **Zoom Basic**, maupun ketika mahasiswa hanya berstatus **peserta** (bukan host).
4. **Konektor Baru — Vercel (`VercelConnector`, `FR-17`)**:
   - Autentikasi via Vercel OAuth / Access Token terenkripsi AES-256-GCM (gratis di akun **Vercel Hobby**).
   - Polling `GET /v3/events` (*Activity Log* setup: buat project, tambah/ubah nama env var tanpa nilai secret, tambah domain, ubah konfigurasi) dan `GET /v6/deployments` (riwayat deploy `production`/`preview`, status `READY`/`ERROR`/`CANCELED`, durasi build).
   - Filter proyek terpilih (`selected_vercel_project_ids[]`).
   - Mendukung *fallback* nol-token lewat **GitHub Deployments API** pada `GitHubConnector` untuk proyek yang tersambung ke GitHub.
5. **Konektor Baru — Supabase (`SupabaseConnector`, `FR-18`)**:
   - Autentikasi via **Supabase OAuth2 App** (gratis di Free Organization, read-only) atau PAT terenkripsi AES-256-GCM.
   - Polling Management API v1 (`https://api.supabase.com/v1`): daftar project (`/projects`), riwayat **migrasi database** (`/projects/{ref}/database/migrations`), riwayat **Edge Functions** (`/projects/{ref}/functions`), serta log runtime/DDL Postgres (`CREATE`/`ALTER`/`DROP`/`POLICY`) pada jendela retensi 24 jam.
   - Filter proyek terpilih (`selected_supabase_project_refs[]`) dan penanganan anggun (*graceful skip*) bila proyek Free pengguna berstatus *paused* (> 7 hari tidak aktif).
6. **Konektor Baru — Jira Cloud (`JiraConnector`, `FR-19`)**:
   - Autentikasi via **Atlassian OAuth 2.0 (3LO)** (gratis di Atlassian Developer Console, tanpa CASA) dengan scope baca klasik `read:jira-work` dan `read:jira-user` + `offline_access` dan *resource-restricted token* (`accessible-resources` → `cloudId`).
   - *Two-step fetch* anti-limit: `POST /rest/api/3/search/jql` (tanpa `expand=changelog`) → `GET /issue/{key}/changelog` (filter `author.accountId === currentUser`, mencatat transisi status `fromString → toString`) + `GET /issue/{key}/worklog` (menggunakan `timeSpentSeconds` sebagai durasi eksplisit bila tersedia).
   - Filter site & project terpilih (`selected_jira_cloud_ids[]`, `selected_jira_project_keys[]`) serta penguncian atomik untuk *rotating refresh token* Atlassian.
7. **Kategori Aktivitas Diperluas (4 → 6 Kategori)**:
   - Menambahkan **`deployment`** (`vercel`, `supabase`, atau GitHub deployment) dan **`planning`** (`jira`) melengkapi `coding`, `meeting`, `document`, dan `manual`.
8. **Modul Opsional Fase v2.1 (`FR-20` — Stretch)**:
   - **Zoom User-Managed OAuth Webhooks** (`POST /api/webhooks/zoom`, verifikasi CRC & HMAC) untuk merekam timestamp aktual *join/leave* khusus rapat yang di-host mahasiswa ke depan.
   - **Browser Extension Ringan (*Client-Side Metadata-Only*)** yang hanya mencatat durasi tab aktif `meet.google.com/*`, `*.zoom.us/*`, `docs.google.com/*` dan mengirim metadata ke `POST /api/ingest/extension` tanpa membaca isi DOM (\$0 lokal / \$5 sekali bayar Chrome Web Store).

### 4.2 Di Luar Cakupan (Out-of-Scope — Tegas Dilarang)
1. **Web Scraping HTML / Headless Browser**: Dilarang menggunakan Playwright, Puppeteer, Selenium, atau cookie session scraping ke Google Docs/Sheets/Meet, Zoom, Vercel, Supabase, atau Jira.
2. **Integrasi Berbayar atau Memaksa Plan Berbayar pada User**:
   - Dilarang mewajibkan **Google Meet REST API v2** (`conferenceRecords` tidak mendukung `@gmail.com` pribadi dan transkrip butuh Google Workspace Business Standard+).
   - Dilarang mewajibkan **Zoom Reports API** (`/report/meetings/.../participants` menolak akun Zoom Basic dan hanya untuk host Pro+).
   - Dilarang bergantung pada **Vercel Outbound Webhooks** (khusus Pro+), **Vercel Compliance Audit Logs/Drains** (Enterprise), atau **Supabase Platform Audit Logs** (khusus paket Team \$599/bln+).
   - Dilarang mendukung **Jira Server / Data Center** (*on-premise*) melalui alur 3LO Cloud.
3. **Pengambilan Konten Sensitif**: Dilarang menyimpan isi/diff Google Docs & Sheets, nilai rahasia *environment variables* Vercel, isi baris data tabel Supabase, deskripsi/komentar panjang tiket Jira, rekaman/transkrip audio rapat, `files[].patch`/diff GitHub, maupun scope `gmail.*`.
4. **Peran Dosen/Mentor In-App, AI/LLM, Gamifikasi & Komponen Pro**: Seluruh anti-scope dari BRD v3.0 tetap berlaku tanpa pengecualian.

---

## 5. Perjalanan Pengguna & Spesifikasi 5 Layar Inti (v2.0)

### 5.1 Diagram Alur End-to-End Mahasiswa v2.0

```mermaid
flowchart TD
  A["1. Mahasiswa Daftar / Login 1-Klik (Opsi A) atau Email"] --> B["2. Onboarding Wizard: Profil Magang + Target Jam"]
  B --> C1["3a. Taut Akun GitHub + Allowlist Repo"]
  B --> C2["3b. Taut Akun Google + Source Routing Calendar & Drive"]
  B --> C3["3c. Taut Akun Vercel, Supabase & Jira Cloud (Opsional)"]
  C1 --> E["4. Sync Terjadwal pg_cron Batch <=5 (30-60 mnt) / Manual Sync (1x/mnt)"]
  C2 --> E
  C3 --> E
  E --> F["5. Tabel activities: 6 Sumber Inti + Estimasi 3b / Durasi Eksplisit (AES-256-GCM)"]
  F --> G["6. Draf Hari Ini: 6 Kategori, Mode Agregasi/1:1, Flag Amber 5a, A/E/X"]
  F --> H["7. DensitySignal (TS): Evaluasi 5 Aturan Timestamp -> Skor 0-3 + Flag Kartu"]
  H --> I["8. Ringkasan Mingguan: Timeline 7 Hari Multi-Sumber + Nudge Tanpa Penalti"]
  G --> J["9. Draf Berstatus 'accepted'"]
  I --> J
  J --> K["10. Logbook DataTable & Custom Format Prodi: Filter 6 Sumber + Search Pasca-Dekripsi"]
  K --> L["11. Export 1-Klik Excel (.xlsx) via ExcelJS"]
  L --> M["12. Retensi 90 Hari: pg_cron Harian Hapus Metadata Mentah pada activities"]
```

### 5.2 Pembaruan Perilaku pada 5 Layar Inti Aplikasi
Struktur tetap **5 layar mahasiswa** tanpa penambahan rute navigasi baru:

| No | Layar & Route | Pembaruan Spesifik v2.0 |
| :--- | :--- | :--- |
| **1** | **Onboarding & Tautan Akun** (`/onboarding`) | Langkah 2 & 3 diperluas dengan bagian **Integrasi DevOps & Manajemen Tugas (Opsional)** untuk menautkan akun **Vercel**, **Supabase**, dan **Jira Cloud** beserta pemilihan *project/site* awal, tetap mendukung `'Lewati dulu'`. |
| **2** | **Draf Hari Ini** (`/drafts/today`) | Kartu dikelompokkan ke **6 kategori** (`Coding`, `Rapat`, `Dokumen`, `Deployment`, `Perencanaan`, `Manual`). Badge sumber menampilkan identitas spesifik seperti `GitHub`, `Google Docs`, `Google Sheets`, `Google Meet`, `Zoom`, `Vercel`, `Supabase`, dan `Jira`. Kartu hasil Jira Worklog atau Calendar tidak berlabel `"Estimasi"`. |
| **3** | **Ringkasan Mingguan** (`/summary/weekly`) | Grafik batang 7 hari Recharts + tabel `sr-only` menampilkan breakdown jam kerja lintas 6 sumber inti secara tenang dengan angka `tabular-nums`. |
| **4** | **Logbook DataTable & Export Excel** (`/reports`) | Filter DataTable mencakup ke-6 kategori dan seluruh sumber (`github`, `calendar`, `drive`, `vercel`, `supabase`, `jira`, `manual`) dengan pencarian pasca-dekripsi AES-256-GCM dan export `.xlsx` 1-klik yang sama. |
| **5** | **Pengaturan Profil, Routing & Allowlist** (`/settings/internship`) | Menambahkan panel manajemen multi-akun & filter resource untuk **Vercel** (`selected_vercel_project_ids[]`), **Supabase** (`selected_supabase_project_refs[]`, menampilkan indikator bila proyek Free sedang *paused*), dan **Jira Cloud** (`selected_jira_cloud_ids[]` & `selected_jira_project_keys[]`). |

---

## 6. Kebutuhan Fungsional (Functional Requirements v2.0)

### 6.1 Ringkasan Kontinuitas Fondasi v1 (`FR-01`–`FR-15`)
- **`FR-01` (Skema 8 Tabel)**: Tetap menggunakan tepat 8 tabel (`users`, `internships`, `linked_accounts`, `sync_states`, `activities`, `draft_entries`, `wellbeing_signals`, `reports`) dengan perluasan nilai `provider`, `source`, dan `category`.
- **`FR-02`–`FR-05` (Auth Opsi A, AES-256-GCM, Multi-Akun & Allowlist/Routing)**: Tetap berlaku; seluruh token OAuth/PAT dari Vercel, Supabase, dan Jira wajib melewati enkripsi **AES-256-GCM** dan redaksi logger.
- **`FR-06`, `FR-08`–`FR-15`**: Tetap berlaku penuh; `FR-08` (scheduler batch `LIMIT 5` & `DensitySignal`) diperluas mengenali durasi eksplisit dari Jira Worklog dan 6 kategori pada `draft_entries`.

### 6.2 Kebutuhan Fungsional Baru & Diperluas (`FR-16`–`FR-20`)

- **`FR-16` — Peningkatan Konektor Google Docs/Sheets (`revisions.list`) & Google Meet/Zoom (`Calendar Enrichment`)** *(Menggantikan/memperluas `FR-07` · P0)*
  - **`DriveConnector` v2**: Untuk perubahan pada file ber-`mimeType` Google Docs atau Google Sheets yang dipilih di Picker atau masuk filter folder, sistem memanggil `revisions.list` dengan izin sesuai mode, hanya mengambil `id, modifiedTime, lastModifyingUser(me)`, memfilter ketat **`lastModifyingUser.me === true`**, lalu meng-klaster timestamp revisi pada hari lokal yang sama memakai rumus Opsi 3b (`≤ 30 menit` → 1 sesi).
  - **`CalendarConnector` v2**: Memindai `conferenceData`, `hangoutLink`, `location`, dan `description` untuk memberi label `meeting_platform` (`google_meet` | `zoom` | `other`), serta melewati event yang di-RSVP `declined` oleh mahasiswa.
- **`FR-17` — Konektor Aktivitas Setup & Deploy Vercel (`VercelConnector`)** *(P1)*
  - Terhubung via Vercel OAuth / Access Token (gratis di **Vercel Hobby**).
  - Mengambil `GET /v3/events` (*setup*: buat project, ubah env var *tanpa nilai secret*, atur domain) dan `GET /v6/deployments` (riwayat deploy per proyek dalam filter `selected_vercel_project_ids[]`).
  - Memetakan aktivitas ke `category = 'deployment'`, `source = 'vercel'`, unit agregasi `vercel:<project_id>`. Durasi deployment memakai selisih `ready - createdAt` (min. 5 mnt, cap 60 mnt) atau pengelompokan Opsi 3b untuk rangkaian *setup events*.
  - *Fallback GitHub*: `GitHubConnector` dapat mengekstrak `GET /repos/{owner}/{repo}/deployments` jika mahasiswa tidak menautkan token Vercel langsung.
- **`FR-18` — Konektor Setup & Database Supabase (`SupabaseConnector`)** *(P1)*
  - Terhubung via **Supabase OAuth2 App** (gratis di Free Organization, read-only) atau PAT.
  - Mengambil daftar project (`/v1/projects`), riwayat migrasi (`/v1/projects/{ref}/database/migrations`), riwayat Edge Functions (`/v1/projects/{ref}/functions`), serta query DDL dari log Postgres/ClickHouse (`CREATE/ALTER/DROP/POLICY`).
  - Mengingat retensi log Supabase Free hanya **24 jam**, scheduler cron memprioritaskan penarikan sinkronisasi `< 24 jam` agar tidak kehilangan jejak DDL. Project berstatus `INACTIVE` / *paused* (> 7 hari idle) dilewati anggun tanpa memicu error `needs_relink`.
  - Memetakan aktivitas ke `category = 'deployment'`, `source = 'supabase'`, unit agregasi `supabase:<project_ref>`.
- **`FR-19` — Konektor Riwayat Issue & Worklog Jira Cloud (`JiraConnector`)** *(P1)*
  - Terhubung via **Atlassian OAuth 2.0 (3LO)** (gratis, tanpa CASA) dengan scope baca klasik `read:jira-work` dan `read:jira-user` + `offline_access` dan `accessible-resources` (`cloudId`).
  - *Two-step fetch*: `POST /rest/api/3/search/jql` (`fields: ["summary","status","issuetype","project","updated"]`, tanpa `expand=changelog`) → `GET /issue/{key}/changelog` (filter `author.accountId === currentUser`) dan `GET /issue/{key}/worklog` (filter `author.accountId === currentUser`).
  - Jika worklog tersedia pada tanggal kerja terkait, gunakan durasi eksplisit `Math.round(timeSpentSeconds / 60)` (`is_duration_estimated = false`); jika tidak ada worklog, gunakan klaster Opsi 3b atas timestamp transisi changelog.
  - Memetakan aktivitas ke `category = 'planning'`, `source = 'jira'`, unit agregasi `jira:<cloud_id>:<issue_key>`.
  - Menangani **rotating refresh token** secara atomik di database dan menerapkan *exponential backoff* mengikuti `Retry-After` pada HTTP `429`.
- **`FR-20` — Ekstensi Opsional Fase v2.1: Zoom Webhooks & Browser Extension Metadata-Only** *(P2 / Stretch)*
  - **Zoom User-Managed OAuth + Webhooks**: Endpoint `POST /api/webhooks/zoom` dengan validasi CRC (`endpoint.url_validation`) dan tanda tangan HMAC untuk mencatat `meeting.participant_joined`, `participant_left`, dan `meeting.ended` bagi rapat yang di-host user.
  - **Browser Extension Ringan**: Endpoint `POST /api/ingest/extension` yang menerima durasi aktif tab `meet.google.com/*`, `*.zoom.us/*`, dan `docs.google.com/*` (*metadata-only*, nol baca DOM) untuk mengukur durasi rapat aktual ketika mahasiswa berstatus peserta di akun gratis.

---

## 7. Kebutuhan Non-Fungsional (v2.0)

- **NFR-01 s.d. NFR-04 (UI Calm Dashboard, Tipografi, Anti-Slop & WCAG 2.2 AA)**: Target awal menggunakan shadcn/ui Base UI, Arc UI, BoardUI dan Bencho. Implementasi memakai komponen Studio, Tailwind CSS v4 dan `tabular-nums`, tanpa AI/LLM, tanpa streak/sound/emoji. Badge kategori baru (`Deployment`, `Perencanaan`) dan badge platform (`Vercel`, `Supabase`, `Jira`, `Google Meet`, `Zoom`) wajib memenuhi rasio kontras **≥ 4.5:1** pada mode Light & Dark di `/dev/tokens`.
- **NFR-05 (Keamanan, Enkripsi AES-256-GCM & Redaksi Log)**:
  - Tetap 7 kolom terenkripsi AES-256-GCM (`access_token`, `refresh_token`, `activities.title`, `draft_entries.{title,summary,impact_note}`, `reports.title`).
  - `redactSecrets()` diperluas untuk meredaksi pola token **Vercel**, **Supabase PAT (`sbp_`)**, **Atlassian 3LO JWT**, serta **Zoom OAuth token**.
  - `refresh_token` Atlassian yang bersifat *single-use rotating* wajib diperbarui secara atomik menggunakan transaksi/lock di `linked_accounts` agar tidak ter-revoke saat cron dan manual sync berjalan bersamaan.
- **NFR-06 (Operasional Serverless Gratis & Rate Limit Eksternal)**:
  - Tetap berjalan 100% di **Vercel Hobby + Supabase Free** (batch cron `pg_cron` maks. 5 akun/eksekusi dengan lock 60 menit).
  - Setiap konektor baru wajib memiliki mekanisme *cursor overlap* 5 menit, *pagination cap*, serta *backoff* `429`/`Retry-After` agar kuota *points-based* Jira Free dan batas API Vercel/Supabase Free tidak pernah terlampaui.

---

## 8. Matriks Kelayakan Teknis & Skema 8 Tabel v2.0

### 8.1 Matriks 7 Platform Inti & 2 Jalur Opsional (\$0 Developer)

| Platform | Jalur Resmi (\$0 Developer) | Data yang Diambil (Metadata-Only) | Jalan di Akun Gratis User? | Jalan sebagai Peserta / Non-Admin? | Batasan Kritis yang Ditangani Arsitektur |
| :--- | :--- | :--- | :---: | :---: | :--- |
| **GitHub** | REST API (`/commits`, `/pulls`, `/issues`, `/deployments`) | Pesan commit ≤ 140 char, PR/Issue title, status deploy | Ya | Ya (repo publik/kolaborator) | Opt-in eksplisit untuk repo privat & info persetujuan *Org Owner*. |
| **Google Docs & Sheets** | Drive API v3 (`changes.list` + `revisions.list`, scope sesuai mode Picker atau folder) | `fileId`, nama, `mimeType`, timestamp revisi `lastModifyingUser.me` | Ya | Ya (file dibagikan) | Coalescing revisi Google; mode Testing ≤ 100 user (\$0); jalur publik bebas CASA via `drive.file` + Picker. |
| **Google Meet** | Calendar API v3 (`events.list`, scope `calendar.readonly`) | Judul rapat, jadwal, `hangoutLink`/`conferenceData`, RSVP | Ya | Ya | Meet REST API v2 ditolak karena memblokir `@gmail.com` pribadi. |
| **Zoom** | Calendar API v3 (`events.list`) [+ Opsional v2.1 Webhooks] | Deteksi URL `zoom.us` di kalender + durasi terjadwal | Ya (Basic+) | Ya (via Calendar) | Zoom Reports API ditolak karena wajib host Pro+; Webhooks hanya real-time & host-only. |
| **Vercel** | REST API (`GET /v3/events` + `GET /v6/deployments`) | Setup events (project, domain, env key action) & riwayat deploy | Ya (Hobby) | Ya (member project) | Webhooks butuh Pro+; Audit Log butuh Enterprise; Hobby khusus non-komersial. |
| **Supabase** | Management API v1 (`/projects`, `/database/migrations`, `/functions`, logs) | Project setup, migrasi SQL, Edge Functions, query DDL | Ya (Free) | Ya (member org) | Retensi log Free **24 jam**; auto-pause **7 hari**; Platform Audit Log butuh Team (\$599/bln)+. |
| **Jira Cloud** | REST API v3 (`/search/jql` + `/changelog` + `/worklog`) via OAuth 2.0 3LO | Transisi status isu (`author == self`) & durasi worklog | Ya (Free) | Ya (assignee/member) | Rate limit *points-based* ketat (wajib two-step fetch); rotating refresh token; hanya Jira Cloud. |

### 8.2 Ringkasan ERD 8 Tabel Tetap (v2.0)
Skema tetap tepat **8 tabel domain** (`users`, `internships`, `linked_accounts`, `sync_states`, `activities`, `draft_entries`, `wellbeing_signals`, `reports`) dengan perluasan enum logis pada:
- `linked_accounts.provider`: `github | google | vercel | supabase | jira | zoom`
- `sync_states.source`: `github | calendar | drive | vercel | supabase | jira`
- `activities.source` & `draft_entries.source`: `github | calendar | drive | vercel | supabase | jira | zoom | extension | manual`
- `activities.category` & `draft_entries.category`: `coding | meeting | document | deployment | planning | manual`

---

## 9. Roadmap Pelaksanaan v2.0 (`V2-S1` – `V2-S4`)

| Sprint v2 | Fokus Utama | Estimasi | Kriteria Selesai Utama |
| :--- | :--- | :---: | :--- |
| **`V2-S1` — Schema & OAuth Multi-Provider** | Ekspansi Zod/TS enum 6 provider & 6 kategori, OAuth `/api/oauth/{vercel,supabase,jira}`, enkripsi & *atomic rotating refresh token* Atlassian, `redactSecrets()` v2 | 12 Jam | Seluruh flow OAuth baru terenkripsi AES-256-GCM, unit test token rotation & redaksi ≥ 80%. |
| **`V2-S2` — Peningkatan Google & 3 Konektor Baru** | `DriveConnector` (`revisions.list` + `lastModifyingUser.me`), `CalendarConnector` (Meet/Zoom + RSVP), `VercelConnector`, `SupabaseConnector` (DDL <24h + skip paused), `JiraConnector` (two-step JQL + changelog + worklog) | 18 Jam | Test Vitest mock `fetch` untuk 6 konektor (termasuk `429 Retry-After` & `401`) lolos ≥ 80%. |
| **`V2-S3` — UI 6 Kategori & Filter Multi-Provider** | Pembaruan `/onboarding`, `/settings/internship` (routing Vercel/Supabase/Jira), `/drafts/today` (6 kategori + badge sumber baru), `/summary/weekly`, `/reports` | 10 Jam | Smoke test 5 layar + `/dev/tokens` WCAG 2.2 AA (kontras ≥ 4.5:1) + 0 error axe DevTools. |
| **`V2-S4` — Opsional v2.1 & Verifikasi Produksi** | *(Opsional)* Zoom Webhook + Extension Ingest endpoint, dokumen migrasi `drive.file`+Picker, 5 gerbang CI hijau (`test`, `lint`, `typecheck`, `build`, `db:check`) | 8 Jam | Seluruh gerbang CI hijau & rilis v2.0 terdokumentasi di `CHANGELOG.md`. |

---

## 10. Manajemen Risiko v2.0 (Risk Register)

| ID | Risiko Teknis / Bisnis | Probabilitas | Dampak | Strategi Mitigasi |
| :--- | :--- | :---: | :---: | :--- |
| **R-01 – R-06** | *Risiko v1.0 (Google Testing 7 hari, GitHub Org privat, Vercel Hobby cron 1×/hari, Supabase 7-day pause, GitHub rate limit, rotasi `TOKEN_ENCRYPTION_KEY`)* | Sedang–Tinggi | Sedang–Kritis | Seluruh mitigasi v1.0 tetap dipertahankan penuh (*pre-seeded demo*, `pg_cron` batch 5, `keep-alive.yml` 3 harian, Supavisor `:6543`, `needs_relink`). |
| **R-07** | **Audit Keamanan CASA Google pada Rilis Publik (>100 User)** akibat `drive.metadata.readonly` (*Restricted Scope*) | Tinggi *(jika rilis publik)* | Tinggi | Untuk demo/kompetisi tetap **\$0** di mode *Testing* (≤100 Test Users). Siapkan jalur migrasi terstruktur ke **`drive.file` (*Non-Sensitive*) + Google Picker API** bila dirilis ke publik luas tanpa biaya audit CASA. |
| **R-08** | **Retensi Log Supabase Free Hanya 24 Jam, Auto-Pause 7 Hari & Tanpa Platform Audit Log** | Tinggi | Sedang | Jadwalkan sync cron (`30–60` menit) sehingga DDL logs tertarik sebelum kedaluwarsa 24 jam; tangani project berstatus `INACTIVE`/paused secara anggun (*skip* tanpa `needs_relink`); batasi klaim fitur ke migrasi DB & DDL (bukan Platform Audit Log dashboard). |
| **R-09** | **Rate Limit *Points-Based* Jira Free, *Rotating Refresh Token* & Keterbatasan Data Center** | Tinggi | Tinggi | Terapkan *two-step fetch* (JQL tanpa `expand=changelog` → `/changelog` hanya issue termodifikasi), patuhi `Retry-After` pada HTTP `429`, perbarui `refresh_token` Atlassian dalam transaksi/lock atomik, dan nyatakan jelas di UI bahwa konektor hanya mendukung **Jira Cloud**. |
| **R-10** | **Pengguna Mengira Meet/Zoom Mencatat Durasi Aktual di Akun Gratis sebagai Peserta** | Sedang | Sedang | Jelaskan secara transparan di UI bahwa sinkronisasi Meet/Zoom default berasal dari **jadwal Google Calendar** (bekerja di semua akun & peran peserta), sedangkan perekaman kehadiran real-time tersedia di fase opsional v2.1 (Zoom Webhook khusus host / Browser Extension *metadata-only*). |
| **R-11** | **Batasan Non-Komersial Vercel Hobby & Ketiadaan Outbound Webhook di Hobby** | Sedang | Rendah | Gunakan **polling REST API** (`/v3/events` & `/v6/deployments`) pada scheduler `pg_cron` sehingga tidak memerlukan Vercel Pro; catat bahwa komersialisasi produk di masa depan memerlukan upgrade akun Vercel developer ke Pro. |

---

## 11. Metrik Keberhasilan v2.0

| Kategori | Metrik / Kriteria | Target |
| :--- | :--- | :--- |
| **Biaya Integrasi Developer** | Biaya platform & API untuk ke-7 platform (mode kompetisi/MVP) | **\$0 / bulan** (Vercel Hobby + Supabase Free + Developer Apps gratis) |
| **Efisiensi Review Harian** | Waktu review draf harian lintas 6 kategori di `/drafts/today` | **≤ 5 menit / hari** |
| **Privasi & Anti-Scraping** | Penggunaan headless scraper, kebocoran plaintext secret/isi file/diff/patch | **0 Kejadian** |
| **Kualitas & Aksesibilitas** | Coverage test Vitest pada konektor & domain inti + kontras WCAG 2.2 AA | **≥ 80% coverage** & **0 pelanggaran kritis axe DevTools** |
