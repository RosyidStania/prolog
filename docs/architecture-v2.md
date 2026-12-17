# System & Technical Architecture Document
## Prolog (*Project Log*) — SDG Digital Wellbeing Internship Log (v2.0)

| Atribut Dokumen | Detail |
| :--- | :--- |
| **Nama Sistem** | **Prolog** (*Project Log*) — SDG Digital Wellbeing Internship Log |
| **Versi Dokumen** | **v2.0** *(Evolutif dari ARCHITECTURE Final v1.0 — 6 Konektor Inti \$0 + 2 Jalur Opsional v2.1)* |
| **Nama Repositori** | `RosyidStania/prolog` *(branch `main`, subdirektori `docs/`)* |
| **Dokumen Referensi** | [brd-v2.md](file:///c:/Users/Amru/OneDrive/文档/Projects/Competition/TECHCOMFEST2027/docs/brd-v2.md) · [prd-v2.md](file:///c:/Users/Amru/OneDrive/文档/Projects/Competition/TECHCOMFEST2027/docs/prd-v2.md) *(Dokumen v1 tetap dipertahankan di [BRD.md](file:///c:/Users/Amru/OneDrive/文档/Projects/Competition/TECHCOMFEST2027/docs/BRD.md), [PRD.md](file:///c:/Users/Amru/OneDrive/文档/Projects/Competition/TECHCOMFEST2027/docs/PRD.md), [ARCHITECTURE.md](file:///c:/Users/Amru/OneDrive/文档/Projects/Competition/TECHCOMFEST2027/docs/ARCHITECTURE.md))* |
| **Target Deployment** | **Vercel (Hobby Plan)** + **Supabase (Free Plan)** + **GitHub Actions** |
| **Stack Inti** | Next.js 16 (App Router, Turbopack, TypeScript Strict) · PostgreSQL 15+ · Drizzle ORM (`pg`) · Supabase Auth (`@supabase/ssr`) · ExcelJS · komponen Studio + Tailwind CSS v4 |
| **Status Dokumen** | **v2.0 — Final Specification** |

---

## 1. Architectural Drivers (v2.0)

Seluruh keputusan struktur dan teknologi di dalam dokumen ini diturunkan dari 6 *architectural drivers*:
1. **Privacy by Design & Zero-Trust Database (Opsi 7a)**: Tidak ada penyimpanan *source code* (`files[].patch`/diff), isi teks/sel Google Docs & Sheets, nilai *environment variable* Vercel, isi baris database Supabase, deskripsi/komentar panjang Jira, maupun scope `gmail.*`. Seluruh token OAuth/PAT dan 5 kolom teks aktivitas/laporan dienkripsi di lapis aplikasi menggunakan **AES-256-GCM** (`TOKEN_ENCRYPTION_KEY`) sebelum menyentuh PostgreSQL.
2. **Zero-Cost API-First & Anti-Scraping Guarantee**: Seluruh konektor menggunakan **API resmi gratis** (**\$0 biaya developer**), tidak bergantung pada paket berbayar pengguna (bekerja pada `@gmail.com`, Zoom Basic via Calendar, Vercel Hobby, Supabase Free, Jira Free), serta melarang keras *headless scraping* (Playwright/Puppeteer) yang terblokir auth/2FA dan tidak kompatibel dengan serverless Hobby.
3. **Zero Table Explosion (Tetap 8 Tabel PostgreSQL)**: Ekspansi dari 3 sumber menjadi 6 sumber inti + 2 jalur opsional v2.1 dicapai melalui perluasan enum dan skema JSONB tervalidasi Zod pada `linked_accounts`, `sync_states`, `activities`, dan `draft_entries` tanpa menambah tabel baru.
4. **Serverless Free-Tier Resilience (Vercel Hobby + Supabase Free)**: Penjadwalan sub-harian melalui **Supabase `pg_cron` + `pg_net`** dengan *batching* maksimal **5 akun/eksekusi**, *atomic lock* 60 menit, **Supavisor Transaction Pooler (`:6543`, `{ prepare: false }`)**, *atomic rotating refresh token*, serta GitHub Actions *keep-alive* ke `/api/health` tiap 3 hari.
5. **Defense-in-Depth Multi-Account Isolation**: Pemisahan sesi login (**Opsi A**) dari `linked_accounts`, ditegakkan oleh PostgreSQL **RLS (`auth.uid() = user_id`)** sekaligus **`requireAuthUser()` + filter `eq(table.userId, user.id)`** di server.
6. **Strict Determinism & High Testability (Vitest TDD ≥ 80%)**: Estimasi durasi (Opsi 3b + durasi eksplisit Calendar/Jira Worklog/Vercel Deploy), materialisasi draf, dan `DensitySignal` (skor `0–3` + flag Opsi 5a) berjalan 100% deterministik tanpa AI/LLM, dengan injeksi `fetch` pada seluruh 6 konektor untuk pengujian terisolasi.

---

## 2. Arsitektur Sistem & Konteks (C4 Level 1 & Level 2)

### 2.1 C4 Level 1 — System Context Diagram (v2.0)

```mermaid
flowchart TB
    MHS["Mahasiswa (Single-Role In-App via Browser)"]
    DOSEN["Dosen Pembimbing / Mentor (Eksternal Non-User, Penerima .xlsx)"]

    subgraph APP_PLATFORM ["Platform Aplikasi (Vercel Hobby + Supabase Free - $0)"]
        NEXT["Next.js 16 Fullstack App (App Router, RSC, Actions, Route Handlers)"]
        SUPA_DB["Supabase (PostgreSQL 8 Tabel + RLS + Auth + pg_cron + pg_net)"]
    end

    GH["GitHub REST API (Commits, PR, Issues, Deployments)"]
    GCAL["Google Calendar API (Meet & Zoom Enrichment, RSVP)"]
    GDRV["Google Drive API (changes.list + revisions.list Docs/Sheets)"]
    VRCL["Vercel REST API (/v3/events + /v6/deployments)"]
    SUPA_MGMT["Supabase Management API (/v1/projects, migrations, functions, logs)"]
    JIRA["Jira Cloud REST API v3 (OAuth 3LO: /search/jql, /changelog, /worklog)"]
    OPT["Opsional v2.1: Zoom Webhooks & Browser Extension Metadata"]
    GHA["GitHub Actions (CI Quality Gates & Keep-Alive 3 Harian)"]

    MHS -- "HTTPS: Login 1-klik, Review Draf, Ringkasan, Unduh .xlsx" --> NEXT
    NEXT -- "Unduhan File .xlsx" --> MHS
    MHS -. "Kirim File .xlsx Manual" .-> DOSEN

    NEXT -- "Auth (@supabase/ssr) & SQL Drizzle (:6543)" --> SUPA_DB
    SUPA_DB -- "pg_cron + pg_net: POST /api/cron/sync (Batch <= 5)" --> NEXT
    NEXT -- "HTTPS Polling / OAuth Metadata-Only" --> GH
    NEXT -- "HTTPS Polling / OAuth Metadata-Only" --> GCAL
    NEXT -- "HTTPS Polling / OAuth Metadata-Only" --> GDRV
    NEXT -- "HTTPS Polling / OAuth Metadata-Only" --> VRCL
    NEXT -- "HTTPS Polling / OAuth Metadata-Only" --> SUPA_MGMT
    NEXT -- "HTTPS Polling / OAuth 3LO Metadata-Only" --> JIRA
    OPT -. "Webhook / Ingest Metadata Opsional" .-> NEXT
    GHA -- "GET /api/health tiap 3 hari" --> NEXT
```

### 2.2 C4 Level 2 — Arsitektur Internal & Batas Clean / Hexagonal

```mermaid
flowchart LR
    REQ["HTTP Request / Browser"] --> MW["src/middleware.ts (Session Refresh @supabase/ssr)"]
    MW --> RSC["Server Components (app/(app)/**/page.tsx) - Guard + Dekripsi"]
    MW --> SA["Server Actions (src/actions/*) - Zod + Guard + Revalidate"]
    MW --> RH["Route Handlers (src/app/api/**) - OAuth 5 Provider, Cron, Sync, Export"]

    RSC --> AUTH["src/lib/auth/guard.ts (requireAuthUser via getUser())"]
    SA --> AUTH
    RH --> AUTH

    SA --> SVC["Domain & Connector Services (src/lib/*)"]
    RH --> SVC
    RSC --> SVC

    subgraph SVC_BOX ["Lapis Layanan Domain & Ports (Pure TS / Server-Only)"]
        CRYPTO["crypto.ts (AES-256-GCM + redactSecrets v2)"]
        TOKEN["oauth/token-manager.ts (Atomic Rotating Refresh Token)"]
        CONN["connectors/ (github, google-calendar, google-drive, vercel, supabase, jira)"]
        SYNC["sync/ (orchestrator, duration-estimator, draft-materializer)"]
        WB["wellbeing/density-signal.ts (5 Aturan Timestamp, 6 Kategori)"]
        EXP["export/excel-builder.ts (ExcelJS + Whitelist Mapper)"]
    end

    SVC --> DB["Drizzle ORM (src/db/index.ts -> Supavisor :6543, prepare: false)"]
    DB --> PG[("Supabase PostgreSQL (8 Tabel + RLS)")]
```

Ketergantungan kode mengikuti aturan *inward dependency*:
- **Domain Core (Pure TS — 0 import Next.js/Drizzle/HTTP)**: `density-signal.ts`, `duration-estimator.ts`, `excel-builder.ts`, `validators/*`.
- **Application Use Cases & Connector Ports**: `orchestrator.ts`, `draft-materializer.ts`, `crypto.ts`, `token-manager.ts`, `auth/guard.ts`, serta 6 konektor dengan injeksi `fetch`.
- **Interface Adapters & Infrastructure**: `app/**/page.tsx`, `actions/*`, `app/api/**`, `db/*`.

---

## 3. Pohon Direktori Target (v2.0)

```text
prolog/
├── .github/workflows/
│   ├── ci.yml                                 # test, lint, typecheck, build, db:check
│   └── keep-alive.yml                         # GET /api/health tiap 3 hari
├── docs/
│   ├── BRD.md / PRD.md / ARCHITECTURE.md      # Spesifikasi v1.0 (arsip utuh)
│   ├── brd-v2.md / prd-v2.md / architecture-v2.md  # Spesifikasi v2.0 ini
│   └── contract.md                            # Kontrak RSC, Server Actions & API
├── supabase/migrations/
└── src/
    ├── middleware.ts
    ├── app/
    │   ├── globals.css                        # Tailwind v4 (@theme inline + token 6 kategori)
    │   ├── (auth)/                            # /login, /register, /forgot-password
    │   ├── auth/callback/route.ts
    │   ├── (app)/
    │   │   ├── onboarding/page.tsx
    │   │   ├── drafts/today/page.tsx          # 6 kategori + badge sumber spesifik
    │   │   ├── summary/weekly/page.tsx        # Grafik 7 hari 6 sumber + DensitySignal
    │   │   ├── reports/page.tsx               # Logbook DataTable + Custom Format Prodi
    │   │   └── settings/internship/page.tsx   # Multi-akun & filter 6 provider
    │   ├── dev/tokens/page.tsx
    │   └── api/
    │       ├── health/route.ts
    │       ├── oauth/
    │       │   ├── github/{connect,callback}/route.ts
    │       │   ├── google/{connect,callback}/route.ts
    │       │   ├── vercel/{connect,callback}/route.ts
    │       │   ├── supabase/{connect,callback}/route.ts
    │       │   └── jira/{connect,callback}/route.ts
    │       ├── cron/sync/route.ts             # Batch <= 5 akun lintas semua source
    │       ├── sync/route.ts                  # Throttle 1x/mnt + after()
    │       ├── sync/status/route.ts
    │       ├── reports/export/route.ts
    │       ├── webhooks/zoom/route.ts         # [Opsional v2.1] CRC + HMAC Zoom webhook
    │       └── ingest/extension/route.ts      # [Opsional v2.1] Tab active duration metadata
    ├── actions/
    ├── components/
    ├── db/
    │   ├── index.ts                           # Supavisor :6543, prepare: false
    │   ├── schema.ts                          # Tetap 8 tabel domain
    │   └── seed.ts
    ├── lib/
    │   ├── auth/guard.ts
    │   ├── crypto.ts
    │   ├── oauth/token-manager.ts             # Refresh & atomic lock rotating refresh token
    │   ├── connectors/
    │   │   ├── github.ts
    │   │   ├── google-calendar.ts             # Meet/Zoom enrichment + RSVP filter
    │   │   ├── google-drive.ts                # changes.list + revisions.list + me filter
    │   │   ├── vercel.ts                      # /v3/events + /v6/deployments
    │   │   ├── supabase.ts                    # Management API v1 + DDL logs + skip paused
    │   │   └── jira.ts                        # Two-step JQL + /changelog + /worklog
    │   ├── sync/
    │   │   ├── orchestrator.ts
    │   │   ├── duration-estimator.ts
    │   │   └── draft-materializer.ts
    │   ├── wellbeing/density-signal.ts
    │   ├── export/excel-builder.ts
    │   └── validators/
    └── types/
```

---

## 4. Arsitektur Database & Kontrak JSONB (Tetap 8 Tabel)

### 4.1 Diagram Entity Relationship (8 Tabel Domain v2.0)

```mermaid
erDiagram
    users ||--o| internships : "1:1 profil magang"
    users ||--o{ linked_accounts : "1:N multi-provider multi-akun"
    users ||--o{ sync_states : "1:N isolasi RLS status sync"
    users ||--o{ activities : "1:N metadata aktivitas"
    users ||--o{ draft_entries : "1:N draf log harian"
    users ||--o{ wellbeing_signals : "1:N sinyal harian"
    users ||--o{ reports : "1:N riwayat export .xlsx"
    linked_accounts ||--o{ sync_states : "1:N kursor per sumber"
    linked_accounts |o--o{ activities : "0..1:N sumber akun"
    draft_entries |o--o{ activities : "N:1 agregasi atau 1:1"

    linked_accounts {
        uuid id PK
        uuid user_id FK "ON DELETE CASCADE"
        text provider "github | google | vercel | supabase | jira | zoom"
        text provider_user_id "UK (user_id, provider, provider_user_id)"
        text account_label
        text access_token "AES-256-GCM"
        text refresh_token "AES-256-GCM (Nullable)"
        jsonb scopes
        jsonb allowlisted_repos "Nullable (GitHub)"
        jsonb source_config "Nullable (Filter per Provider)"
        text status "connected | needs_relink"
        timestamptz expires_at "Nullable"
        timestamptz created_at
        timestamptz updated_at
    }

    sync_states {
        uuid id PK
        uuid user_id FK "ON DELETE CASCADE"
        uuid linked_account_id FK "ON DELETE CASCADE"
        text source "github | calendar | drive | vercel | supabase | jira"
        text cursor_token "Nullable"
        text status "idle | running | failed"
        timestamptz locked_until "Nullable (+60 menit)"
        timestamptz last_synced_at "Nullable"
        text error_message "Nullable"
        timestamptz created_at
        timestamptz updated_at
    }

    activities {
        uuid id PK
        uuid user_id FK "ON DELETE CASCADE"
        uuid linked_account_id FK "Nullable, ON DELETE SET NULL"
        uuid draft_entry_id FK "Nullable, ON DELETE SET NULL"
        text source "github | calendar | drive | vercel | supabase | jira | zoom | extension | manual"
        text external_id "UK (user_id, source, external_id)"
        text category "coding | meeting | document | deployment | planning | manual"
        text title "AES-256-GCM"
        timestamptz started_at
        timestamptz ended_at "Nullable"
        smallint duration_minutes
        boolean is_duration_estimated
        jsonb raw_metadata "Nullable (dihapus > 90 hari)"
        timestamptz pruned_at "Nullable"
        timestamptz created_at
        timestamptz updated_at
    }

    draft_entries {
        uuid id PK
        uuid user_id FK "ON DELETE CASCADE"
        date work_date
        text category "coding | meeting | document | deployment | planning | manual"
        text source "github | calendar | drive | vercel | supabase | jira | zoom | extension | manual"
        text title "AES-256-GCM"
        text summary "AES-256-GCM"
        text impact_note "AES-256-GCM (Nullable)"
        smallint duration_minutes
        boolean is_duration_estimated
        smallint source_item_count
        text status "pending | accepted | dismissed"
        boolean has_density_flag
        jsonb density_flag_reasons "Default []"
        timestamptz accepted_at "Nullable"
        timestamptz created_at
        timestamptz updated_at
    }
```
*(Tabel `users`, `internships`, `wellbeing_signals`, dan `reports` mempertahankan struktur kolom dan RLS identik dengan [ARCHITECTURE.md](file:///c:/Users/Amru/OneDrive/文档/Projects/Competition/TECHCOMFEST2027/docs/ARCHITECTURE.md#L228-L348)).*

### 4.2 Kontrak Skema JSONB Baru (`source_config` & `raw_metadata`)

#### `linked_accounts.source_config` (Union Bertipe Zod per Provider)
- **Google (`9route`)**:
  ```ts
  {
    calendar_enabled: boolean;
    selected_calendar_ids: string[];       // default: ["primary"]
    drive_enabled: boolean;
    selected_drive_file_ids?: string[]; // berkas Picker didahulukan
    selected_drive_folder_ids: string[];   // kosong = semua perubahan Drive
  }
  ```
- **Vercel**:
  ```ts
  {
    selected_vercel_project_ids: string[]; // kosong = semua proyek pada scope token
    team_id?: string | null;
    include_setup_events: boolean;         // default: true (/v3/events)
  }
  ```
- **Supabase**:
  ```ts
  {
    selected_supabase_project_refs: string[];
    include_ddl_logs: boolean;             // default: true (jendela < 24 jam)
  }
  ```
- **Jira Cloud**:
  ```ts
  {
    selected_jira_cloud_ids: string[];     // dari /accessible-resources
    selected_jira_project_keys: string[];  // kosong = semua proyek di cloud_id terpilih
    include_worklogs: boolean;             // default: true
  }
  ```

#### `activities.raw_metadata` *(Metadata-Only, Dihapus > 90 Hari Pasca-Accepted)*
- **GitHub**: `{ kind: "commit" | "pr" | "issue" | "deployment", repo: string, unit_key: string, ref_id: string, html_url: string, account_label: string }`
- **Calendar**: `{ calendar_id: string, event_id: string, meeting_platform: "google_meet" | "zoom" | "other", is_all_day: boolean, html_link?: string, attendee_count?: number, account_label: string }`
- **Drive**: `{ file_id: string, mime_type: string, doc_kind: "google_docs" | "google_sheets" | "other", revision_id?: string, web_view_link?: string, parents?: string[], account_label: string }`
- **Vercel**: `{ kind: "deployment" | "setup_event", project_id: string, project_name: string, unit_key: string, target?: "production" | "preview", state?: string, event_type?: string, url?: string, account_label: string }` *(dilarang menyimpan nilai env var)*
- **Supabase**: `{ kind: "project_created" | "migration" | "edge_function" | "ddl_log", project_ref: string, project_name: string, unit_key: string, migration_version?: string, function_slug?: string, ddl_command?: string, account_label: string }` *(dilarang menyimpan isi data baris tabel)*
- **Jira**: `{ kind: "changelog" | "worklog", cloud_id: string, issue_key: string, project_key: string, unit_key: string, field_changed?: string, from_value?: string, to_value?: string, worklog_id?: string, time_spent_seconds?: number, account_label: string }` *(dilarang menyimpan deskripsi/komentar panjang)*
- **Manual / Opsional v2.1**: `{ created_via: "quick_modal" | "zoom_webhook" | "browser_extension", host_domain?: string }`

---

## 5. Keamanan, Enkripsi & Alur OAuth Multi-Provider

### 5.1 Enkripsi AES-256-GCM & Redaksi Logger (`src/lib/crypto.ts`)
- Tetap mengenkripsi **7 kolom sensitif** (`linked_accounts.access_token`, `linked_accounts.refresh_token`, `activities.title`, `draft_entries.{title,summary,impact_note}`, `reports.title`) memakai `aes-256-gcm` (`v1:<iv>:<tag>:<cipher>`).
- `redactSecrets(logMessage)` wajib menutupi pola token berikut dengan `[REDACTED]`:
  - GitHub: `gho_[A-Za-z0-9_]+`, `ghu_[A-Za-z0-9_]+`, `github_pat_[A-Za-z0-9_]+`
  - Google: `ya29\.[A-Za-z0-9\-_]+`, `1\/\/[A-Za-z0-9\-_]+`
  - Supabase: `sbp_[A-Za-z0-9_]+`
  - Bearer / JWT umum (Atlassian 3LO, Vercel, Zoom): `Bearer\s+\S+`, `eyJ[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+`

### 5.2 Penanganan *Atomic Rotating Refresh Token* (`src/lib/oauth/token-manager.ts`)
Atlassian OAuth 2.0 (3LO) menggunakan **single-use rotating refresh tokens** (token lama langsung hangus begitu ditukar). Untuk mencegah *race condition* ketika cron terjadwal dan tombol `Sync sekarang` mengakses akun Jira yang sama secara bersamaan:

```mermaid
sequenceDiagram
    participant Caller as Cron / Manual Sync
    participant TM as token-manager.ts
    participant DB as PostgreSQL (linked_accounts)
    participant Auth as Atlassian / Google / Supabase OAuth

    Caller->>TM: getValidAccessToken(linkedAccountId)
    TM->>DB: Cek expires_at (> NOW() + 5 mnt?)
    alt Token Masih Berlaku
        TM-->>Caller: Kembalikan access_token terdekripsi
    else Token Perlu Refresh
        TM->>DB: Ambil lock transaksi (SELECT ... FOR UPDATE pada baris linked_accounts)
        TM->>DB: Re-read expires_at (apakah sudah di-refresh worker lain?)
        alt Sudah Di-refresh
            TM-->>Caller: Kembalikan access_token baru
        else Belum Di-refresh
            TM->>Auth: POST /oauth/token (grant_type=refresh_token)
            alt Sukses
                TM->>DB: Enkripsi AES-256-GCM & simpan access_token + refresh_token baru + expires_at
                TM-->>Caller: Kembalikan access_token baru
            else invalid_grant / 401
                TM->>DB: UPDATE linked_accounts SET status = 'needs_relink'
                TM-->>Caller: Throw TokenNeedsRelinkError
            end
        end
    end
```

### 5.3 Matriks Environment Variables (v2.0)

| Nama Variabel | Eksposur | Wajib | Fungsi |
| :--- | :--- | :---: | :--- |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_APP_URL` | Publik & Server | Ya | Konfigurasi client/callback Supabase & URL produksi. |
| `DATABASE_URL`, `DIRECT_DATABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `TOKEN_ENCRYPTION_KEY`, `CRON_SECRET` | **Server-Only** | Ya | Supavisor `:6543`, migrasi `:5432`, admin/cron, AES-256-GCM 64-hex. |
| `GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET` | **Server-Only** | Ya | GitHub OAuth App. |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | **Server-Only** | Ya | Google OAuth 2.0 Web Client (`calendar.readonly`, `drive.file` atau `drive.metadata.readonly`). |
| `VERCEL_CLIENT_ID` / `VERCEL_CLIENT_SECRET` | **Server-Only** | Opsional v2 | Vercel OAuth / Integration. |
| `SUPABASE_OAUTH_CLIENT_ID` / `SUPABASE_OAUTH_CLIENT_SECRET` | **Server-Only** | Opsional v2 | Supabase Management API OAuth2 App. |
| `JIRA_CLIENT_ID` / `JIRA_CLIENT_SECRET` | **Server-Only** | Opsional v2 | Atlassian OAuth 2.0 (3LO) App. |
| `ZOOM_CLIENT_ID` / `ZOOM_CLIENT_SECRET` / `ZOOM_WEBHOOK_SECRET_TOKEN` | **Server-Only** | Opsional v2.1 | Zoom User-Managed OAuth & verifikasi CRC/HMAC webhook. |
| `EXTENSION_INGEST_SECRET` | **Server-Only** | Opsional v2.1 | Verifikasi payload ingest Browser Extension. |

---

## 6. Spesifikasi Pipeline 6 Konektor & Domain Inti (`src/lib/`)

### 6.1 `GitHubConnector` (`src/lib/connectors/github.ts`)
- Tetap memanggil `commits`, `issues`, dan `pulls` pada `allowlisted_repos` dengan pemotongan pesan ≤ 140 char dan 0 `patch`/diff.
- **Tambahan v2.0**: Jika user belum menautkan `VercelConnector`, opsional membaca `GET /repos/{owner}/{repo}/deployments?per_page=20` & `/statuses` untuk menangkap metadata deploy dengan `category = 'deployment'`.

### 6.2 `CalendarConnector` (`src/lib/connectors/google-calendar.ts`)
- Scope: `https://www.googleapis.com/auth/calendar.readonly` (*Sensitive Scope*, verifikasi standar gratis tanpa audit CASA).
- Endpoint: `GET https://www.googleapis.com/calendar/v3/calendars/{calendarId}/events` (`singleEvents=true`, `orderBy=startTime`).
- **Logika v2.0**:
  1. Lewati event jika `status === 'cancelled'` atau `attendees?.some(a => a.self && a.responseStatus === 'declined')`.
  2. Jalankan `detectMeetingPlatform(event)` untuk memberi nilai `meeting_platform`:
     - `'google_meet'` bila `conferenceSolution.name` mengandung `google meet` atau URI cocok `/meet\.google\.com\/[a-z-]+/i`.
     - `'zoom'` bila `conferenceSolution.name` mengandung `zoom` atau URI/location/description cocok `/zoom\.us\/(j|my|wc)\//i`.
     - `'other'` jika tidak cocok keduanya.
  3. Event *all-day* (`start.date` tanpa `dateTime`) ditandai `is_all_day: true` dengan `duration_minutes = 0` untuk kalkulasi `DensitySignal`.

### 6.3 `DriveConnector` (`src/lib/connectors/google-drive.ts`)
- Mode standar memakai `drive.file` dengan Google Picker. Untuk pengujian mode folder tersedia `drive.metadata.readonly`. Lihat [panduan Picker](google-drive-picker-migration.md).
- **Langkah 1**: Baca metadata ID pilihan Picker secara langsung. Dalam mode folder, panggil `GET https://www.googleapis.com/drive/v3/changes` (`pageSize=30`, `fields=nextPageToken,newStartPageToken,changes(removed,file(id,name,mimeType,modifiedTime,webViewLink,parents))`) dan filter `parents` terhadap `selected_drive_folder_ids[]`.
- **Langkah 2 (Baru untuk Docs & Sheets)**: Untuk file non-removed dengan `mimeType` `application/vnd.google-apps.document` (`google_docs`) atau `application/vnd.google-apps.spreadsheet` (`google_sheets`), panggil:
  ```http
  GET https://www.googleapis.com/drive/v3/files/{fileId}/revisions
      ?pageSize=200
      &fields=nextPageToken,revisions(id,modifiedTime,lastModifyingUser(me))
  ```
- **Filter Pelaku Wajib**: Hanya masukkan revisi dengan `lastModifyingUser?.me === true` yang `modifiedTime` berada setelah cursor sync (minus 5 menit overlap). Jika daftar revisi Docs/Sheets kosong atau tidak ada revisi milik pengguna, lewati file tersebut. Gunakan `file.modifiedTime` hanya untuk file selain Docs/Sheets. Simpan posisi untuk melanjutkan setelah 10 halaman revisi. Isi file tidak pernah diunduh.

### 6.4 `VercelConnector` (`src/lib/connectors/vercel.ts`)
- Berjalan di **Vercel Hobby** melalui polling (tidak memakai Outbound Webhooks Pro+ maupun Audit Log Drains Enterprise).
- **Endpoint**:
  1. `GET https://api.vercel.com/v3/events?since={sinceMs}&limit=100` (ditambah `teamId` bila ada). Hanya ambil tipe event setup/deploy aman (`project-created`, `domain-add`, `env-variable-add`, `env-variable-update`, `deployment`), buang seluruh payload nilai env var.
  2. `GET https://api.vercel.com/v6/deployments?since={sinceMs}&limit=50` (filter terhadap `selected_vercel_project_ids[]`).
- **Durasi**: Deployment menggunakan `clamp(5, 60, Math.round((ready - createdAt) / 60000))` (`is_duration_estimated = false` bila `ready` valid); setup events memakai klaster Opsi 3b pada unit `vercel:<project_id>`.

### 6.5 `SupabaseConnector` (`src/lib/connectors/supabase.ts`)
- Menggunakan **Supabase Management API v1** (`https://api.supabase.com/v1`) dengan OAuth2 App read-only atau PAT (gratis di **Supabase Free Plan**).
- **Alur Sinkronisasi**:
  1. `GET /v1/projects` → saring sesuai `selected_supabase_project_refs[]`. Catat pembuatan proyek aktif jika `created_at` tersedia dalam jendela sinkronisasi. Proses maksimal lima proyek per akun per siklus.
  2. Jika proyek berstatus `INACTIVE` / *paused* (> 7 hari idle), catat di `sync_states.error_message` lalu **skip** tanpa menandai `linked_accounts.status = 'needs_relink'`.
  3. Untuk proyek aktif:
     - `GET /v1/projects/{ref}/database/migrations` (deteksi migrasi baru berdasarkan `version` > cursor).
     - `GET /v1/projects/{ref}/functions` (deteksi deploy Edge Functions baru berdasarkan `updated_at`).
     - Unified ClickHouse/Postgres log query endpoint (opsional bila `include_ddl_logs = true`) memfilter query DDL (`CREATE`, `ALTER`, `DROP`, `POLICY`) dalam `< 24 jam` terakhir.
- **Unit Agregasi**: `supabase:<project_ref>`, `category = 'deployment'`, `source = 'supabase'`.

### 6.6 `JiraConnector` (`src/lib/connectors/jira.ts`)
- Autentikasi via **Atlassian OAuth 2.0 (3LO)** (scope baca klasik `read:jira-work` dan `read:jira-user` + `offline_access`), token diakses lewat `token-manager.ts` (*atomic rotating refresh token*).
- **Two-Step Fetch Anti-Rate-Limit**:
  1. `POST https://api.atlassian.com/ex/jira/{cloudId}/rest/api/3/search/jql`:
     - Body: `{ jql: "updated >= \"YYYY-MM-DD HH:mm\" AND (assignee = currentUser() OR status CHANGED BY currentUser()) ORDER BY updated DESC", fields: ["summary","status","issuetype","project","updated"], maxResults: 50 }`
     - **Dilarang** memakai `expand=changelog` di endpoint search ini.
  2. Untuk tiap issue hasil langkah 1 (cap maks. 20 issue per siklus cron agar hemat kuota Free):
     - `GET /ex/jira/{cloudId}/rest/api/3/issue/{issueKey}/changelog?maxResults=50` → filter item yang `author.accountId === currentUserAccountId`.
     - `GET /ex/jira/{cloudId}/rest/api/3/issue/{issueKey}/worklog` → filter item yang `author.accountId === currentUserAccountId`.
- **Rate Limit Guard**: Saat menerima `429`, baca header `Retry-After` dan hentikan iterasi issue tersisa pada siklus tersebut dengan menyimpan cursor aman (`exponential backoff`).
- **Durasi**: Worklog menghasilkan durasi eksplisit (`Math.max(1, Math.round(timeSpentSeconds / 60))`, `is_duration_estimated = false`); transisi changelog tanpa worklog di hari yang sama memakai klaster Opsi 3b pada unit `jira:<cloudId>:<issueKey>`.

### 6.7 Engine Estimasi Durasi, Materialisasi Draf, `DensitySignal` & Export
- **Materialisasi Draf (`draft-materializer.ts`)**: Dalam mode default `'aggregated'`, aktivitas `pending` di `work_date` yang sama digabung berdasarkan `(source, unit_key)`:
  - `github` → `repo`
  - `drive` → `file_id`
  - `vercel` → `vercel:<project_id>`
  - `supabase` → `supabase:<project_ref>`
  - `jira` → `jira:<cloud_id>:<issue_key>`
  - `calendar` & `manual` → tetap `1:1`
- **`DensitySignal` (`density-signal.ts`)**: Tetap mengevaluasi 5 aturan murni TypeScript (`daily_duration_exceeded`, `back_to_back_meetings`, `short_break_gaps`, `after_hours_activity`, `weekend_activity`) atas semua `activities` non-dismissed di seluruh 6 kategori.
- **Export `.xlsx` (`excel-builder.ts`)**: Tetap memakai whitelist mapper 10 variabel sistem + `{{custom.<key>}}`; `{{kategori}}` dan `{{sumber}}` menampilkan label v2 (`Deployment`, `Perencanaan`, `Google Docs`, `Google Sheets`, `Google Meet`, `Zoom`, `Vercel`, `Supabase`, `Jira`).
- **Retensi 90 Hari**: Job SQL `pg_cron` (`prune-expired-activities`) pukul `02:00 UTC` membersihkan metadata mentah pada `activities` lebih dari 90 hari setelah `accepted_at`. Baris aktivitas dan penanda platform serta agenda seharian dipertahankan untuk ekspor tanpa memengaruhi `draft_entries` maupun `reports`.

---

## 7. Kontrak API Route Handlers & Server Actions (v2.0)

### 7.1 Route Handlers Baru / Diperbarui (`src/app/api/**`)

| Method & Path | Autentikasi | Perilaku & Output |
| :--- | :--- | :--- |
| `GET /api/oauth/{provider}/connect` | `requireAuthUser()` | Mendukung `provider` in `github | google | vercel | supabase | jira` (+ `zoom` opsional v2.1). Set cookie `state` CSRF `HttpOnly` + redirect ke consent URL provider. |
| `GET /api/oauth/{provider}/callback` | `requireAuthUser()` + CSRF `state` | Tukar `code` → token, ambil `provider_user_id` & `account_label` (plus `accessible-resources` untuk Jira), enkripsi AES-256-GCM, upsert `linked_accounts` & inisialisasi `sync_states`. |
| `POST /api/cron/sync` | `Authorization: Bearer <CRON_SECRET>` | Proses maks. 5 `sync_states` lintas 6 sumber (`LIMIT 5`) dengan atomic lock 60 menit; prioritaskan akun yang memiliki sumber retensi singkat (mis. Supabase DDL < 24 jam). |
| `POST /api/sync` & `GET /api/sync/status` | `requireAuthUser()` | Throttle atomik `users.last_manual_sync_at` (1×/mnt), jalankan via `after()`, polling status seluruh provider. |
| `POST /api/webhooks/zoom` *(Opsional v2.1)* | Validasi CRC + Header `x-zm-signature` HMAC | Tangani `endpoint.url_validation`, `meeting.participant_joined`, `participant_left`, `meeting.ended` untuk rapat host yang telah mengotorisasi app. |
| `POST /api/ingest/extension` *(Opsional v2.1)* | Session / Signed Token + `EXTENSION_INGEST_SECRET` | Terima metadata durasi tab aktif (`platform`, `started_at`, `ended_at`, `title_hash/label`), tanpa isi DOM. |

### 7.2 Server Actions
- `PATCH /api/linked-accounts` memperbarui konfigurasi sumber dari onboarding dan pengaturan dengan skema Zod bertipe diskriminasi per `provider` (`google`, `vercel`, `supabase`, `jira`).
- Seluruh Server Actions review (`acceptDraftAction`, `updateDraftAction`, `dismissDraftAction`, `restoreDraftAction`, `createManualDraftAction`, `saveExportTemplateAction`) tetap identik dan mendukung 6 kategori.

---

## 8. Infrastruktur Serverless Gratis & Strategi Pengujian TDD (v2.0)

- **Topologi Tetap 100% Gratis**: **Vercel Hobby** + **Supabase Free** + **GitHub Actions** (`ci.yml` 5 gerbang & `keep-alive.yml` 3 harian).
- **Kewajiban Unit & Integration Test Vitest (Coverage ≥ 80%, mock `fetch`)**:
  1. `drive.revisions.list`: memverifikasi filter `lastModifyingUser.me === true`, deteksi `google_docs` vs `google_sheets`, dan pengabaian daftar revisi kosong.
  2. `google-calendar`: memverifikasi deteksi `google_meet`, `zoom`, `other`, serta pengabaian event `responseStatus === 'declined'`.
  3. `vercel`: memverifikasi parsing `/v3/events` & `/v6/deployments` tanpa pernah menyimpan nilai env var.
  4. `supabase`: memverifikasi parsing migrasi/functions/DDL < 24 jam dan *graceful skip* saat project berstatus `INACTIVE`/paused (tidak memicu `needs_relink`).
  5. `jira`: memverifikasi two-step fetch (tanpa `expand=changelog` di `/search/jql`), resolusi durasi worklog eksplisit vs fallback changelog Opsi 3b, backoff `429 Retry-After`, serta concurrency test *atomic rotating refresh token*.
  6. `crypto.ts`: verifikasi `redactSecrets()` menutupi pola token Vercel, Supabase `sbp_`, dan JWT Atlassian.

---

## 9. Architecture Decision Records (ADR-001 s.d. ADR-014)

*(ADR-001 s.d. ADR-009 diwariskan penuh dari [ARCHITECTURE.md](file:///c:/Users/Amru/OneDrive/文档/Projects/Competition/TECHCOMFEST2027/docs/ARCHITECTURE.md#L748-L758)).*

| ID | Judul Keputusan | Konteks & Alternatif | Keputusan Terpilih & Konsekuensi |
| :--- | :--- | :--- | :--- |
| **ADR-010** | **Pelarangan Web Scraping & Headless Browser** | Scraping HTML/DOM Docs, Sheets, Meet, Zoom, Vercel, Supabase, dan Jira tampak memberi detail lebih dalam, namun diblokir 2FA/anti-bot, melanggar ToS, butuh simpan cookie penuh, dan gagal di serverless Hobby. | Mengunci kebijakan **API-First Resmi (\$0 Developer)** dan melarang Playwright/Puppeteer/scraper di produksi. **Konsekuensi**: Stabil, aman secara privasi, dan 100% kompatibel Vercel Hobby. |
| **ADR-011** | **`DriveConnector` `revisions.list` + Jalur Migrasi `drive.file` & Picker** | `changes.list` saja hanya memberi timestamp akhir dan tidak membedakan pelaku edit; sementara `drive.metadata.readonly` termasuk *Restricted Scope* (butuh CASA jika publik >100 user). | Memanggil `revisions.list` (`lastModifyingUser.me === true`) dengan `drive.file` dan Picker secara default. Mode folder penguji menggunakan `drive.metadata.readonly`. |
| **ADR-012** | **Calendar Meet/Zoom Enrichment sebagai Default vs Meet REST API / Zoom Reports** | Google Meet REST API v2 menolak `@gmail.com` pribadi (wajib Workspace), dan Zoom Reports API menolak akun Basic (wajib host Pro+). | Menggunakan **Google Calendar API (`calendar.readonly`)** dengan parser platform (`Google Meet` / `Zoom`) + filter RSVP `declined`, serta memposisikan Zoom Webhooks & Browser Extension sebagai opsional v2.1. **Konsekuensi**: Jalan di seluruh akun gratis & peran peserta. |
| **ADR-013** | **Vercel Hobby Polling & Batasan Supabase Free (24h Log + Pause + Team-Only Audit)** | Vercel Webhooks butuh Pro+; Supabase Platform Audit Log butuh Team (\$599/bln+); log Supabase Free kedaluwarsa 24 jam dan project idle 7 hari ter-pause. | Memakai polling `/v3/events` + `/v6/deployments` untuk Vercel; memakai Management API v1 (`migrations`, `functions`, DDL log `< 24 jam`) untuk Supabase dengan *graceful skip* project `INACTIVE`. **Konsekuensi**: Biaya tetap \$0 dan nol false-positive `needs_relink`. |
| **ADR-014** | **Jira Cloud Two-Step Fetch & Atomic Rotating Refresh Token** | `expand=changelog` di `/search/jql` terpotong ~40 item dan menguras kuota *points* Jira Free; refresh token Atlassian bersifat *single-use rotating* dan rawan race condition. | Memisahkan JQL search ringan dari `/issue/{key}/changelog` + `/worklog`, mematuhi `Retry-After`, serta mengunci refresh token dengan transaksi DB (`FOR UPDATE`) di `token-manager.ts`. **Konsekuensi**: Aman pada rate limit Jira Free dan bebas kegagalan token paralel. |
