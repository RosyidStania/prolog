# System & Technical Architecture Document
## Prolog (*Project Log*) — SDG Digital Wellbeing Internship Log

| Atribut Dokumen | Detail |
| :--- | :--- |
| **Nama Sistem** | **Prolog** (*Project Log*) — SDG Digital Wellbeing Internship Log |
| **Nama Repositori** | `prolog` |
| **Dokumen Referensi** | [BRD.md](file:///c:/Users/Amru/OneDrive/文档/Projects/Competition/TECHCOMFEST2027/docs/BRD.md) (**Final v3.0**) · [PRD.md](file:///c:/Users/Amru/OneDrive/文档/Projects/Competition/TECHCOMFEST2027/docs/PRD.md) (**Final v1.0**) |
| **Target Deployment** | **Vercel (Hobby Plan)** + **Supabase (Free Plan)** + **GitHub Actions** |
| **Stack Inti** | Next.js 16 (App Router, Turbopack, TypeScript Strict) · PostgreSQL 15+ · Drizzle ORM (`postgres.js`) · Supabase Auth (`@supabase/ssr`) · ExcelJS · shadcn/ui (Base UI) + Tailwind CSS v4 |
| **Tenggat Produksi** | **Selasa, 15 Desember 2026** (5 Sprint S0–S4: 3–13 Des 2026 · Buffer: 14 Des 2026) |
| **Status Dokumen** | **Final v1.0** — Terkunci Pasca Audit CTO & Product Researcher |

---

## 1. Architectural Drivers (Penggerak Kualitas Arsitektur)

Seluruh keputusan struktur dan teknologi di dalam dokumen ini diturunkan langsung dari 5 *architectural drivers* berikut:
1. **Privacy by Design & Zero-Trust Database (Opsi 7a)**: Tidak ada penyimpanan *source code* (`files[].patch`/diff), isi file Drive, atau scope `gmail.*`. Seluruh token OAuth dan 5 kolom teks aktivitas/laporan dienkripsi di lapis aplikasi menggunakan **AES-256-GCM** (`TOKEN_ENCRYPTION_KEY`) sebelum menyentuh PostgreSQL.
2. **Serverless Free-Tier Resilience (Vercel Hobby + Supabase Free)**: Mengatasi batas Vercel Hobby Cron (1×/hari) dan timeout fungsi melalui **Supabase `pg_cron` + `pg_net`** dengan *batching* maksimal **5 akun/eksekusi**, *atomic lock* 60 menit, **Supavisor Transaction Pooler (`:6543`, `{ prepare: false }`)**, serta GitHub Actions *keep-alive* ke `/api/health` tiap 3 hari untuk mencegah *7-day inactivity pause*.
3. **Defense-in-Depth Multi-Account Isolation**: Model *single-role* (**Mahasiswa**) memisahkan sesi login (**Opsi A**, scope identitas dasar) dari tabel integrasi `linked_accounts` (multi-akun GitHub & Google). Isolasi kepemilikan ditegakkan di lapis PostgreSQL (**RLS `auth.uid() = user_id`**) sekaligus di lapis server aplikasi (**`requireAuthUser()`** + filter eksplisit Drizzle `eq(table.userId, user.id)`).
4. **Strict Determinism (Zero AI / ML / LLM)**: Estimasi durasi aktivitas titik waktu (Opsi 3b), agregasi draf harian, serta mesin `DensitySignal` (skor `0–3` + flag kartu Opsi 5a) berjalan **100% deterministik** di TypeScript murni tanpa ketergantungan API AI eksternal maupun risiko halusinasi.
5. **High Testability (Vitest TDD ≥ 80%)**: Seluruh logika domain (`crypto`, `connectors`, `sync`, `density-signal`, `excel-builder`, `auth guard`) dipisahkan sebagai modul/layanan murni agar dapat diuji secara terisolasi menggunakan `fetch` mock dan `vi.useFakeTimers()`.

---

## 2. Arsitektur Sistem & Konteks (C4 Level 1 & Level 2)

### 2.1 C4 Level 1 — System Context Diagram

```mermaid
flowchart TB
    MHS["Mahasiswa (Single-Role In-App via Browser)"]
    DOSEN["Dosen Pembimbing / Mentor (Eksternal Non-User, Penerima .xlsx)"]

    subgraph APP_PLATFORM ["Platform Aplikasi (Vercel Hobby + Supabase Free)"]
        NEXT["Next.js 16 Fullstack App (App Router, RSC, Actions, Route Handlers)"]
        SUPA["Supabase (PostgreSQL + RLS + Auth + pg_cron + pg_net)"]
    end

    GH["GitHub REST API & OAuth App (Metadata Commits, PR, Issues)"]
    GCAL["Google Calendar API (Metadata Jadwal Terfilter)"]
    GDRV["Google Drive API (Metadata Changes Terfilter)"]
    GHA["GitHub Actions (CI Quality Gates & Keep-Alive 3 Harian)"]

    MHS -- "HTTPS: Login 1-klik, Review Draf, Ringkasan, Unduh .xlsx" --> NEXT
    NEXT -- "Unduhan File .xlsx" --> MHS
    MHS -. "Kirim File .xlsx Manual (LMS / Email)" .-> DOSEN

    NEXT -- "Auth Session (@supabase/ssr) & SQL Drizzle (Supavisor :6543)" --> SUPA
    SUPA -- "pg_cron + pg_net: POST /api/cron/sync (CRON_SECRET, Batch <= 5)" --> NEXT
    NEXT -- "HTTPS OAuth & Fetch Metadata (Allowlist Repo)" --> GH
    NEXT -- "HTTPS OAuth & events.list (9route)" --> GCAL
    NEXT -- "HTTPS OAuth & changes.list (9route)" --> GDRV
    GHA -- "GET /api/health tiap 3 hari (Anti-Pause)" --> NEXT
```

### 2.2 C4 Level 2 — Arsitektur Internal Next.js 16 App Router

```mermaid
flowchart LR
    REQ["HTTP Request / Browser"] --> MW["src/middleware.ts (Session Refresh @supabase/ssr)"]
    MW --> RSC["Server Components (app/(app)/**/page.tsx) - Guard + Dekripsi"]
    MW --> SA["Server Actions (src/actions/*) - Zod + Guard + Revalidate"]
    MW --> RH["Route Handlers (src/app/api/**) - OAuth, Cron, Sync after(), Export"]

    RSC --> AUTH["src/lib/auth/guard.ts (requireAuthUser via getUser())"]
    SA --> AUTH
    RH --> AUTH

    SA --> SVC["Domain Services (src/lib/*)"]
    RH --> SVC
    RSC --> SVC

    subgraph SVC_BOX ["Lapis Layanan Domain (Pure TS / Server-Only)"]
        CRYPTO["crypto.ts (AES-256-GCM)"]
        CONN["connectors/ (github, google-calendar, google-drive)"]
        SYNC["sync/ (orchestrator, duration-estimator, draft-materializer)"]
        WB["wellbeing/density-signal.ts (5 Aturan Timestamp)"]
        EXP["export/excel-builder.ts (ExcelJS + Whitelist Mapper)"]
    end

    SVC --> DB["Drizzle ORM (src/db/index.ts -> Supavisor :6543, prepare: false)"]
    DB --> PG[("Supabase PostgreSQL (8 Tabel + RLS)")]
```

---

## 3. Struktur Direktori & Tata Kelola Repositori

### 3.1 Pohon Direktori Target

```text
prolog/
├── .agents/                           # Workspace-scoped Antigravity (IDE & CLI agy)
│   ├── rules/                         # Guardrails otomatis agen & developer
│   │   ├── 01-architecture-boundaries.md
│   │   ├── 02-security-privacy-rls.md
│   │   ├── 03-calm-ui-anti-slop.md
│   │   └── 04-deployment-vercel-supabase.md
│   ├── workflows/                     # Prosedur eksekusi & deployment terstandar
│   │   ├── sprint-pr-gate.md
│   │   ├── db-migration-sync.md
│   │   ├── deploy-production.md
│   │   ├── demo-seed-verify.md
│   │   └── release-changelog.md
│   └── plans/                         # Rencana kerja per sprint (selaras Project #8)
│       ├── s0-foundation.md
│       ├── s1-sync.md
│       ├── s2-review.md
│       ├── s3-signal.md
│       └── s4-export-deploy.md
├── .github/
│   └── workflows/
│       ├── ci.yml                     # 5 gerbang kualitas wajib (test, lint, typecheck, build, db:check)
│       └── keep-alive.yml             # Ping GET /api/health tiap 3 hari (mitigasi 7-day pause)
├── docs/
│   ├── BRD.md                         # Business Requirements Document (Final v3.0)
│   ├── PRD.md                         # Product Requirements Document (Final v1.0)
│   ├── ARCHITECTURE.md                # Dokumen Arsitektur ini
│   └── contract.md                    # Kontrak RSC Props, Server Actions & API (Sprint S0)
├── supabase/
│   └── migrations/                    # Migrasi SQL Drizzle + RLS policies + trigger auth + pg_cron
├── src/
│   ├── middleware.ts                  # Refresh session @supabase/ssr + proteksi route (app)
│   ├── app/
│   │   ├── globals.css                # Tailwind CSS v4 (@theme inline token Light/Dark & signal amber)
│   │   ├── layout.tsx                 # Root layout (Inter/Geist Sans, Geist Mono, Toaster sonner)
│   │   ├── (auth)/                    # /login, /register, /forgot-password
│   │   ├── auth/callback/route.ts     # Supabase Auth OAuth callback (Opsi A)
│   │   ├── (app)/                     # Shell terautentikasi (layout.tsx: sidebar >=768px, bottom nav <768px)
│   │   │   ├── onboarding/page.tsx    # Layar 1: Stepper 3 langkah & multi-akun
│   │   │   ├── drafts/today/page.tsx  # Layar 2: Draf Hari Ini (Agregasi/1:1, Flag 5a, A/E/X)
│   │   │   ├── summary/weekly/page.tsx# Layar 3: Ringkasan Mingguan + DensitySignal + Nudge
│   │   │   ├── reports/page.tsx       # Layar 4: Logbook DataTable + Format Prodi + Export .xlsx
│   │   │   └── settings/internship/page.tsx # Layar 5: Profil, Custom Fields, Allowlist & 9route
│   │   ├── dev/tokens/page.tsx        # Halaman audit kontras >= 4.5:1 & token kartu
│   │   └── api/
│   │       ├── health/route.ts        # GET /api/health
│   │       ├── oauth/github/{connect,callback}/route.ts
│   │       ├── oauth/google/{connect,callback}/route.ts
│   │       ├── cron/sync/route.ts     # POST /api/cron/sync (CRON_SECRET, batch <= 5)
│   │       ├── sync/route.ts          # POST /api/sync (throttle 1x/mnt + after())
│   │       ├── sync/status/route.ts   # GET /api/sync/status (lightweight polling)
│   │       └── reports/export/route.ts# POST /api/reports/export (ExcelJS .xlsx)
│   ├── actions/                       # Server Actions per domain (drafts, onboarding, settings, reports, summary)
│   ├── components/                    # UI primitives (Base UI/shadcn), Arc UI motion, BoardUI DataTable & charts
│   ├── db/
│   │   ├── index.ts                   # Drizzle client (Supavisor :6543, prepare: false)
│   │   ├── schema.ts                  # Definisi 8 tabel domain + relasi
│   │   └── seed.ts                    # Seeder data realistis 2 minggu untuk demo 90 detik
│   ├── lib/
│   │   ├── auth/guard.ts              # requireAuthUser() + helper verifikasi ownership
│   │   ├── crypto.ts                  # AES-256-GCM encrypt/decrypt + redactSecrets()
│   │   ├── connectors/                # github.ts, google-calendar.ts, google-drive.ts
│   │   ├── sync/                      # orchestrator.ts, duration-estimator.ts, draft-materializer.ts
│   │   ├── wellbeing/density-signal.ts# Evaluasi murni 5 aturan timestamp (skor 0-3 + flag 5a)
│   │   ├── export/excel-builder.ts    # ExcelJS generator + whitelist resolver
│   │   └── validators/                # Skema Zod untuk form, JSONB, template & API payload
│   └── types/                         # Kontrak TypeScript lintas RSC/Client/API
├── AGENTS.md                          # Kontrak operasional root bagi agen (Antigravity IDE/CLI) & developer
├── CHANGELOG.md                       # Catatan rilis & progres sprint (Keep a Changelog + SemVer)
├── drizzle.config.ts                  # Menggunakan DIRECT_DATABASE_URL untuk drizzle-kit
├── next.config.ts
├── vitest.config.ts
└── package.json
```

### 3.2 Prosedur Bootstrap Aman (`S0-Foundation`)
Karena direktori repositori telah berisi folder `docs/` (`BRD.md`, `PRD.md`, `ARCHITECTURE.md`) serta dapat memuat `.agents/`, `AGENTS.md`, dan `CHANGELOG.md` sebelum bootstrap proyek:
1. Jalankan `pnpm create next-app@latest _app_tmp` pada sub-direktori sementara.
2. Pindahkan seluruh berkas aplikasi dari `_app_tmp/` ke root repositori tanpa menimpa atau menghapus `docs/`, `.agents/`, `AGENTS.md`, maupun `CHANGELOG.md`.
3. Hapus `_app_tmp/` setelah pemindahan dan pastikan seluruh dependensi inti (`drizzle-orm`, `postgres`, `@supabase/ssr`, `@supabase/supabase-js`, `exceljs`, `zod`, `motion`, `recharts`, `lucide-react`, `sonner`, `vitest`) terpasang.

### 3.3 Batas Modul Clean / Hexagonal Architecture (`architecture-patterns`)
Mengadopsi prinsip **Clean Architecture & Hexagonal Ports-and-Adapters** (*inward dependency rule*), ketergantungan kode di dalam `src/` hanya boleh mengalir ke dalam (*inward*) agar logika inti 100% deterministik, bebas *framework lock-in*, dan dapat diuji dengan Vitest tanpa server HTTP atau database live:

```mermaid
flowchart BT
    ADAPT["Interface Adapters & Frameworks (src/app/**/page.tsx, src/actions/*, src/app/api/**, src/db/*)"]
    APP["Application Use Cases & Ports (src/lib/sync/orchestrator.ts, draft-materializer.ts, crypto.ts, auth/guard.ts, connectors/*)"]
    CORE["Domain Core Pure TS (wellbeing/density-signal.ts, sync/duration-estimator.ts, export/excel-builder.ts, validators/*)"]

    ADAPT -- "Memanggil & menyuntikkan adapter DB/fetch" --> APP
    APP -- "Menggunakan aturan murni & skema Zod" --> CORE
```

- **Domain Core (`Pure TS` — 0 import Next.js, Drizzle, atau HTTP)**:
  - `src/lib/wellbeing/density-signal.ts`, `src/lib/sync/duration-estimator.ts`, `src/lib/export/excel-builder.ts` (*whitelist mapper* + pembangun workbook), serta `src/lib/validators/*` (skema Zod).
- **Application Use Cases & Ports**:
  - `src/lib/sync/orchestrator.ts`, `src/lib/sync/draft-materializer.ts`, `src/lib/crypto.ts`, `src/lib/auth/guard.ts`, serta **Connector Ports** (`GitHubConnector`, `CalendarConnector`, `DriveConnector`) yang menerima dependensi `fetch` melalui *dependency injection* agar mudah di-mock pada pengujian TDD.
- **Interface Adapters & Infrastructure**:
  - `src/app/**/page.tsx` (RSC), `src/actions/*` (Server Actions), `src/app/api/**` (Route Handlers), dan `src/db/*` (adapter PostgreSQL/Drizzle via Supavisor `:6543`).

### 3.4 Tata Kelola Agentic Workspace (`.agents/` & `AGENTS.md`) untuk Percepatan Deployment (`antigravity-guide`)
Mengacu pada konvensi **Google Antigravity (IDE & CLI `agy`)**, `<project-root>/.agents/` dan **`AGENTS.md`** di root repositori ditemukan otomatis (*workspace-scoped auto-discovery*) untuk mengunci arsitektur, mencegah regresi privasi/UI, serta menstandarkan *runbook* deployment Vercel + Supabase agar bebas kesalahan manual menjelang tenggat **15 Desember 2026**:

| Artefak Workspace | Lokasi & Berkas Wajib | Tujuan & Isi Wajib | Dampak Langsung pada Deployment & Quality Gate |
| :--- | :--- | :--- | :--- |
| **Root Agent Contract** | `AGENTS.md` | Kontrak ringkas root: ringkasan arsitektur 8 tabel, *inward dependency rule*, larangan scope (`gmail.*`, diff/patch, `eval`, komponen Pro, gamifikasi), daftar 5 gerbang CI, serta aturan wajib update `CHANGELOG.md` per PR. | Memastikan setiap sesi agen/developer langsung mematuhi batas arsitektur dan *environment safety* sejak prompt pertama. |
| **Workspace Rules** | `.agents/rules/`<br>• `01-architecture-boundaries.md`<br>• `02-security-privacy-rls.md`<br>• `03-calm-ui-anti-slop.md`<br>• `04-deployment-vercel-supabase.md` | • `01`: Aturan batas Clean/Hexagonal, 8 tabel tetap (tanpa `reviews`), *one-owner-per-file* per sprint.<br>• `02`: Wajib `requireAuthUser()` (`getUser()`), filter `user.id`, enkripsi AES-256-GCM 7 kolom, larangan rotasi `TOKEN_ENCRYPTION_KEY`, redaksi `gho_`/`ghu_`/`ya29.`.<br>• `03`: Token Light/Dark, `tabular-nums`, empty state wajib, nol AI slop/emoji/streak/sound.<br>• `04`: Wajib `DATABASE_URL` Supavisor `:6543` (`{ prepare: false }`) untuk runtime, `DIRECT_DATABASE_URL` untuk migrasi, larangan prefix `NEXT_PUBLIC_` pada secret, verifikasi `pg_cron`+`pg_net` & keep-alive `/api/health`. | Mencegah kesalahan konfigurasi fatal saat deploy produksi (kelelahan koneksi pooler, kebocoran secret ke bundle client, dan error timeout serverless). |
| **Deployment & Ops Workflows** | `.agents/workflows/`<br>• `sprint-pr-gate.md`<br>• `db-migration-sync.md`<br>• `deploy-production.md`<br>• `demo-seed-verify.md`<br>• `release-changelog.md` | • `sprint-pr-gate.md`: Menjalankan 5 gerbang wajib (`pnpm test`, `lint`, `typecheck`, `build`, `db:check`) + update `[Unreleased]` di `CHANGELOG.md`.<br>• `db-migration-sync.md`: Urutan aman `drizzle-kit generate` → review SQL (cek RLS + index) → `migrate` via `DIRECT_DATABASE_URL`.<br>• `deploy-production.md`: Checklist pre-flight Vercel Env (Preview vs Prod), verifikasi `redirect_uri` GitHub & Google OAuth produksi, aktivasi `pg_cron` (`sync` batch 5 & `prune` 90 hari), dan verifikasi GitHub Actions `keep-alive.yml`.<br>• `demo-seed-verify.md`: Eksekusi `src/db/seed.ts`, uji akun demo *pre-configured* (Google Test Users, relink H-1), audit `/dev/tokens` + axe DevTools, dan simulasi skrip demo 90 detik.<br>• `release-changelog.md`: Promosi bagian `[Unreleased]` di `CHANGELOG.md` ke tag sprint (`s0-done` s.d. `s4-done` / `v1.0.0`). | Mengubah proses deployment multi-langkah (Vercel + Supabase + OAuth Console + GitHub Actions) menjadi prosedur deterministik yang dapat diulang tanpa ada langkah terlewat. |
| **Sprint Execution Plans** | `.agents/plans/`<br>• `s0-foundation.md`<br>• `s1-sync.md`<br>• `s2-review.md`<br>• `s3-signal.md`<br>• `s4-export-deploy.md` | Rencana eksekusi per sprint yang memecah 20 item backlog (total 82 jam) menjadi daftar file target (*one-owner-per-file*), dependensi antar-task, dan kriteria verifikasi Vitest TDD sebelum *tag checkpoint*. | Mempercepat eksekusi paralel 2 developer (`A-Backend` & `B-Frontend`) dengan visibilitas kesiapan rilis setiap sprint. |

---

## 4. Arsitektur Database, Skema 8 Tabel & Drizzle ORM

### 4.1 Strategi Koneksi PostgreSQL Serverless
- **Runtime Aplikasi (`src/db/index.ts`)**: Menggunakan **Supabase Supavisor Transaction Pooler URL (port `6543`)** melalui driver `postgres.js` dengan opsi wajib **`{ prepare: false }`** (karena *prepared statements* tidak kompatibel dengan *transaction pooling* Supavisor dan mencegah kehabisan koneksi pada Vercel Serverless Functions).
- **Migrasi Skema (`drizzle.config.ts`)**: Menggunakan `DIRECT_DATABASE_URL` (Session Pooler / Direct Connection port `5432`) khusus saat menjalankan `drizzle-kit generate` / `drizzle-kit migrate` / `pnpm db:check`.

### 4.2 Diagram Entity Relationship (8 Tabel Domain)

```mermaid
erDiagram
    users ||--o| internships : "1:1 profil magang"
    users ||--o{ linked_accounts : "1:N multi-akun OAuth"
    users ||--o{ sync_states : "1:N isolasi RLS status sync"
    users ||--o{ activities : "1:N metadata aktivitas"
    users ||--o{ draft_entries : "1:N draf log harian"
    users ||--o{ wellbeing_signals : "1:N sinyal harian"
    users ||--o{ reports : "1:N riwayat export .xlsx"
    linked_accounts ||--o{ sync_states : "1:N kursor per sumber"
    linked_accounts |o--o{ activities : "0..1:N sumber akun"
    draft_entries |o--o{ activities : "N:1 agregasi atau 1:1"

    users {
        uuid id PK "FK -> auth.users(id) ON DELETE CASCADE"
        text name
        text email UK
        text timezone "Default Asia/Jakarta"
        text draft_grouping_mode "aggregated | individual"
        timestamptz last_manual_sync_at "Nullable"
        timestamptz created_at
        timestamptz updated_at
    }

    internships {
        uuid id PK
        uuid user_id FK "UK, ON DELETE CASCADE"
        text company_name
        text position
        date start_date
        date end_date
        smallint target_hours_per_week
        text supervisor_name "Nullable"
        jsonb custom_fields "Default []"
        jsonb export_template "Nullable"
        timestamptz created_at
        timestamptz updated_at
    }

    linked_accounts {
        uuid id PK
        uuid user_id FK "ON DELETE CASCADE"
        text provider "github | google"
        text provider_user_id "UK (user_id, provider, provider_user_id)"
        text account_label
        text access_token "AES-256-GCM"
        text refresh_token "AES-256-GCM (Nullable)"
        jsonb scopes
        jsonb allowlisted_repos "Nullable"
        jsonb source_config "Nullable (Google 9route)"
        text status "connected | needs_relink"
        timestamptz expires_at "Nullable"
        timestamptz created_at
        timestamptz updated_at
    }

    sync_states {
        uuid id PK
        uuid user_id FK "ON DELETE CASCADE"
        uuid linked_account_id FK "ON DELETE CASCADE"
        text source "github | calendar | drive"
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
        text source "github | calendar | drive | manual"
        text external_id "UK (user_id, source, external_id)"
        text category "coding | meeting | document | manual"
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
        text category "coding | meeting | document | manual"
        text source "github | calendar | drive | manual"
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

    wellbeing_signals {
        uuid id PK
        uuid user_id FK "ON DELETE CASCADE"
        date signal_date "UK (user_id, signal_date)"
        smallint score "0..3"
        jsonb triggered_rules
        jsonb reasons
        timestamptz nudge_dismissed_at "Nullable"
        timestamptz created_at
        timestamptz updated_at
    }

    reports {
        uuid id PK
        uuid user_id FK "ON DELETE CASCADE"
        text title "AES-256-GCM"
        date period_start
        date period_end
        smallint entry_count
        text filename
        text status "completed | failed"
        text error_message "Nullable"
        timestamptz created_at
        timestamptz updated_at
    }
```

### 4.3 Spesifikasi Constraint, Index & Kontrak Kolom JSONB

#### Daftar Index & Constraint Kritis
| Tabel | Constraint Unik & Check | Index Performa |
| :--- | :--- | :--- |
| `users` | `PK(id)`, `FK(id -> auth.users.id ON DELETE CASCADE)`, `UK(email)`, `CHECK(draft_grouping_mode IN ('aggregated','individual'))` | — |
| `internships` | `PK(id)`, `UK(user_id)`, `CHECK(end_date >= start_date)`, `CHECK(target_hours_per_week BETWEEN 1 AND 80)` | — |
| `linked_accounts` | `PK(id)`, `UK(user_id, provider, provider_user_id)`, `CHECK(status IN ('connected','needs_relink'))` | `idx_linked_accounts_user_provider (user_id, provider)` |
| `sync_states` | `PK(id)`, `UK(linked_account_id, source)`, `CHECK(status IN ('idle','running','failed'))` | `idx_sync_states_cron (status, last_synced_at ASC NULLS FIRST)` · `idx_sync_states_user (user_id)` |
| `activities` | `PK(id)`, `UK(user_id, source, external_id)`, `FK(linked_account_id ON DELETE SET NULL)`, `FK(draft_entry_id ON DELETE SET NULL)` | `idx_activities_user_started (user_id, started_at DESC)` · `idx_activities_draft_id (draft_entry_id)` |
| `draft_entries` | `PK(id)`, `CHECK(status IN ('pending','accepted','dismissed'))` | `idx_draft_entries_user_date_status (user_id, work_date DESC, status)` |
| `wellbeing_signals` | `PK(id)`, `UK(user_id, signal_date)`, `CHECK(score BETWEEN 0 AND 3)` | `idx_wellbeing_user_date (user_id, signal_date DESC)` |
| `reports` | `PK(id)`, `CHECK(status IN ('completed','failed'))` | `idx_reports_user_created (user_id, created_at DESC)` |

#### Kontrak Skema JSONB (Validasi Zod)
- **`internships.custom_fields`**: `Array<{ key: string; label: string; value: string }>` (maks. 10 item; `key` regex `/^[a-z0-9_]{2,32}$/`).
- **`internships.export_template`**:
  ```ts
  {
    header_fields: string[]; // key custom_fields yang ikut dicetak di blok header Excel
    sheet_columns: Array<{
      variable: string;      // Whitelist: {{tanggal}} | ... | {{custom.<key>}}
      label: string;         // Label header kolom
      visible: boolean;
      order: number;
    }>;
  }
  ```
- **`linked_accounts.allowlisted_repos`**:
  ```ts
  {
    has_private_scope: boolean;
    repos: Array<{ id: number; full_name: string; is_private: boolean; owner_type: "User" | "Organization" }>;
  }
  ```
- **`linked_accounts.source_config` (`9route`)**:
  ```ts
  {
    calendar_enabled: boolean;
    selected_calendar_ids: string[];       // default: ["primary"]
    drive_enabled: boolean;
    selected_drive_folder_ids: string[];   // kosong = semua perubahan Drive saat drive_enabled=true
  }
  ```
- **`activities.raw_metadata`** *(disimpan metadata saja, di-prune > 90 hari pasca-accepted)*:
  - GitHub: `{ kind: "commit" | "pr" | "issue", repo: string, unit_key: string, ref_id: string, html_url: string, account_label: string }` *(dilarang menyimpan `patch`, `diff`, atau body review panjang)*.
  - Calendar: `{ calendar_id: string, event_id: string, is_all_day: boolean, html_link?: string, attendee_count?: number, account_label: string }`.
  - Drive: `{ file_id: string, mime_type: string, web_view_link?: string, parents?: string[], account_label: string }`.
  - Manual: `{ created_via: "quick_modal" }`.
- **`draft_entries.density_flag_reasons`**: `string[]` (contoh: `["Lewat 22:00", "Rapat beruntun"]`).
- **`wellbeing_signals.triggered_rules` & `reasons`**: `string[]` (ID aturan dan array kalimat netral Bahasa Indonesia).

### 4.4 Trigger Sinkronisasi Auth & Strategi RLS
- **Trigger `on_auth_user_created`**: Fungsi `SECURITY DEFINER` pada PostgreSQL menyalin `id`, `email`, dan `raw_user_meta_data->>'full_name'` dari `auth.users` ke `public.users` secara idempoten (`ON CONFLICT (id) DO NOTHING`).
- **PostgreSQL RLS & Defense in Depth**:
  - Seluruh 8 tabel menjalankan `ALTER TABLE public.<tabel> ENABLE ROW LEVEL SECURITY;` dengan policy `CREATE POLICY "owner_isolation" ON public.<tabel> FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);`.
  - **Catatan Arsitektur Kritis**: Karena Drizzle ORM terhubung ke Supavisor menggunakan connection string server (`postgres` role yang memiliki atribut `BYPASSRLS`), **RLS menjadi benteng untuk klien Supabase/PostgREST**, sementara **isolasi utama pada jalur Drizzle WAJIB ditegakkan oleh lapis server aplikasi** melalui pemanggilan `const user = await requireAuthUser()` dan klausa `and(eq(table.id, resourceId), eq(table.userId, user.id))` di setiap query/mutasi.

---

## 5. Arsitektur Keamanan, Autentikasi & Enkripsi (Opsi A & Opsi 7a)

### 5.1 Autentikasi Terpisah dari Integrasi (Opsi A)
- `src/middleware.ts` menyegarkan token Supabase Auth (`@supabase/ssr`) pada setiap request ke route terlindungi dan mengarahkan pengguna anonim ke `/login`.
- `requireAuthUser()` (`src/lib/auth/guard.ts`) memanggil **`supabase.auth.getUser()`** (memverifikasi JWT ke server Supabase Auth, **bukan** `getSession()` yang hanya membaca cookie tanpa verifikasi).
- Akun login di `auth.users` tidak pernah dipakai langsung untuk menyinkronkan repo/kalender/Drive; seluruh sinkronisasi membaca baris di `linked_accounts`.

### 5.2 Spesifikasi Kriptografi AES-256-GCM (`src/lib/crypto.ts`)
- **Algoritma**: `aes-256-gcm` via modul bawaan Node.js `node:crypto`.
- **Kunci**: `TOKEN_ENCRYPTION_KEY` (64 karakter hex = 32 byte), divalidasi saat boot/akses modul.
- **Format Ciphertext**: `v1:<iv_base64url>:<authTag_base64url>:<ciphertext_base64url>`
  - `iv`: 12 byte acak (`crypto.randomBytes(12)`) unik per operasi enkripsi.
  - `authTag`: 16 byte untuk integritas *authenticated encryption*.
- **Daftar Eksak 7 Kolom Terenkripsi (Opsi 7a)**:
  1. `linked_accounts.access_token`
  2. `linked_accounts.refresh_token`
  3. `activities.title`
  4. `draft_entries.title`
  5. `draft_entries.summary`
  6. `draft_entries.impact_note`
  7. `reports.title`
- **Performa & Tata Kelola Kunci**: Dekripsi 500 baris pada Node.js (dengan akselerasi hardware AES-NI) memakan waktu **~1–3 ms**, sehingga *keyword search* di `/reports` dapat dijalankan aman di memori setelah filter SQL. **Dilarang keras merotasi `TOKEN_ENCRYPTION_KEY` di produksi** tanpa menjalankan skrip migrasi dekripsi-enkripsi ulang seluruh 7 kolom.
- **Redaksi Log (`redactSecrets`)**: Helper pembungkus logger/error handler mengganti pola sensitif (`gho_[A-Za-z0-9_]+`, `ghu_[A-Za-z0-9_]+`, `ya29\.[A-Za-z0-9\-_]+`, `1\/\/[A-Za-z0-9\-_]+`, `Bearer\s+\S+`) dengan `[REDACTED]` sebelum masuk ke `console.error` atau Vercel Function Logs.

### 5.3 Alur OAuth Multi-Akun GitHub & Google

```mermaid
sequenceDiagram
    actor M as Mahasiswa
    participant API as Next.js Route Handler
    participant OAuth as GitHub / Google OAuth
    participant DB as PostgreSQL (linked_accounts)

    M->>API: GET /api/oauth/{provider}/connect?mode=add|relink|upgrade
    API->>API: requireAuthUser() + generate state token + simpan HttpOnly cookie
    API-->>M: 302 Redirect ke URL OAuth (GitHub: read:user public_repo read:org / Google: select_account consent)
    M->>OAuth: Setujui akses pada akun pilihan
    OAuth-->>API: GET /api/oauth/{provider}/callback?code=...&state=...
    API->>API: Verifikasi cookie state (CSRF) & requireAuthUser()
    API->>OAuth: Tukar code -> access_token (+ refresh_token untuk Google)
    API->>OAuth: Ambil provider_user_id & account_label (@username / email)
    API->>API: Enkripsi token dengan AES-256-GCM (v1:iv:tag:cipher)
    API->>DB: Upsert ON CONFLICT (user_id, provider, provider_user_id) -> status = connected
    API->>DB: Pastikan baris sync_states (idle) tersedia
    API-->>M: 302 Redirect ke /onboarding atau /settings/internship
```

### 5.4 Matriks Environment Variables

| Nama Variabel | Eksposur | Wajib | Fungsi |
| :--- | :--- | :---: | :--- |
| `NEXT_PUBLIC_SUPABASE_URL` | Publik (Browser & Server) | Ya | URL proyek Supabase untuk `@supabase/ssr`. |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Publik (Browser & Server) | Ya | Anon key Supabase Auth (dilindungi RLS). |
| `DATABASE_URL` | **Server-Only** | Ya | Supavisor Transaction Pooler URL (`:6543`) untuk Drizzle runtime. |
| `DIRECT_DATABASE_URL` | **Server-Only / CI** | Ya | Session/Direct URL (`:5432`) untuk `drizzle-kit` migrasi. |
| `SUPABASE_SERVICE_ROLE_KEY` | **Server-Only** | Ya | Operasi admin/cron terisolasi bila diperlukan (dilarang memakai `NEXT_PUBLIC_`). |
| `TOKEN_ENCRYPTION_KEY` | **Server-Only** | Ya | 64-hex (32 byte) kunci AES-256-GCM. |
| `GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET` | **Server-Only** | Ya | Kredensial GitHub OAuth App. |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | **Server-Only** | Ya | Kredensial Google OAuth 2.0 Web Client. |
| `CRON_SECRET` | **Server-Only** | Ya | Bearer token otorisasi `POST /api/cron/sync`. |
| `NEXT_PUBLIC_APP_URL` | Publik & Server | Ya | Base URL produksi/preview untuk `redirect_uri` OAuth. |

---

## 6. Arsitektur Pipeline Domain Inti

### 6.1 Pipeline Sinkronisasi Terjadwal (`pg_cron` Batching) & Manual (`after()`)

```mermaid
sequenceDiagram
    participant PG as Supabase pg_cron + pg_net
    participant CRON as POST /api/cron/sync
    participant DB as PostgreSQL (sync_states, activities, draft_entries)
    participant EXT as GitHub / Calendar / Drive API

    PG->>CRON: HTTP POST tiap 30-60 mnt (Authorization: Bearer CRON_SECRET)
    CRON->>DB: Pilih maks 5 akun (status != running OR locked_until < NOW()) ORDER BY last_synced_at ASC NULLS FIRST LIMIT 5
    CRON->>DB: Atomic lock: UPDATE sync_states SET status='running', locked_until=NOW()+60m
    loop Untuk tiap akun-sumber dalam batch (<= 5)
        CRON->>EXT: Fetch metadata sejak (cursor - 5 menit overlap) dengan retry maks 3x
        alt HTTP 401 atau Google invalid_grant
            CRON->>DB: UPDATE linked_accounts SET status='needs_relink'
        else Sukses
            CRON->>CRON: Hitung estimasi durasi (Opsi 3b) + enkripsi AES-256-GCM
            CRON->>DB: Upsert activities ON CONFLICT (user_id, source, external_id) DO UPDATE
            CRON->>DB: Materialisasi draft_entries (mode aggregated/individual)
            CRON->>CRON: Jalankan DensitySignal (TS) untuk work_date terdampak
            CRON->>DB: Upsert wellbeing_signals & update has_density_flag kartu pemicu
            CRON->>DB: UPDATE sync_states SET status='idle', locked_until=NULL, last_synced_at=NOW()
        end
    end
    CRON-->>PG: 200 OK (ringkasan batch tanpa token)
```

```mermaid
sequenceDiagram
    actor M as Mahasiswa
    participant UI as Client (/drafts/today)
    participant API as POST /api/sync
    participant POLL as GET /api/sync/status
    participant DB as PostgreSQL

    M->>UI: Klik "Sync sekarang" (cooldown client 60 detik aktif)
    UI->>API: POST /api/sync
    API->>API: requireAuthUser()
    API->>DB: Atomic check-and-set users.last_manual_sync_at (< NOW() - 60s)
    alt < 60 detik sejak sync terakhir
        API-->>UI: 429 Too Many Requests
    else Diizinkan
        API-->>UI: 202 Accepted (Sync dijadwalkan)
        Note over API: Next.js after() menjalankan orchestrator sync di background
        loop Polling tiap 2.5 detik hingga selesai
            UI->>POLL: GET /api/sync/status
            POLL->>DB: Baca sync_states milik user.id
            POLL-->>UI: Status per akun-sumber (idle | running | failed)
        end
        UI->>UI: router.refresh() memuat draf terbaru
    end
```

### 6.2 Spesifikasi 3 Konektor Metadata (`src/lib/connectors/`)
1. **`GitHubConnector` (`github.ts`)**:
   - Hanya melakukan iterasi pada `linked_accounts.allowlisted_repos.repos`.
   - Endpoint: `GET /repos/{owner}/{repo}/commits?since=...&until=...&author=...`, `GET /repos/{owner}/{repo}/issues?since=...&state=all`, dan `GET /repos/{owner}/{repo}/pulls` (atau memisahkan PR dari endpoint `/issues` via keberadaan properti `item.pull_request`).
   - Memotong pesan commit maksimal **140 karakter**, membuang `files[].patch`/diff, mengikuti header `Link: rel="next"`, dan menerapkan *exponential backoff* bila `X-RateLimit-Remaining === "0"` atau HTTP `403`/`429`.
2. **`CalendarConnector` (`google-calendar.ts`)**:
   - Berjalan hanya jika `source_config.calendar_enabled === true`. Refresh `access_token` otomatis via `refresh_token` sebelum kedaluwarsa (`expires_at - 5 menit`).
   - Memanggil `GET https://www.googleapis.com/calendar/v3/calendars/{calendarId}/events` untuk setiap ID pada `source_config.selected_calendar_ids` dengan `singleEvents=true`, `orderBy=startTime`, `timeMin`, `timeMax`.
   - Menangani *all-day events* (`start.date` tanpa `dateTime`) dengan flag `is_all_day: true` pada `raw_metadata` dan melewati/menandai event `status === "cancelled"`.
3. **`DriveConnector` (`google-drive.ts`)**:
   - Berjalan hanya jika `source_config.drive_enabled === true`.
   - Mengambil `startPageToken` awal bila `sync_states.cursor_token` kosong, lalu memanggil `GET https://www.googleapis.com/drive/v3/changes` dengan `pageSize=1000` dan `fields=nextPageToken,newStartPageToken,changes(removed,file(id,name,mimeType,modifiedTime,webViewLink,parents))`.
   - Jika `source_config.selected_drive_folder_ids` tidak kosong, hanya menyertakan file yang memiliki irisan di `file.parents` dengan folder terpilih. Isi dokumen tidak pernah di-fetch.

### 6.3 Engine Estimasi Durasi & Materialisasi Draf (`src/lib/sync/`)
1. **`duration-estimator.ts` (Opsi 3b)**:
   - Input: daftar `activities` milik mahasiswa pada `work_date` yang sama (timezone `users.timezone`).
   - Kelompokkan aktivitas GitHub berdasarkan `(repo, work_date)` dan Drive berdasarkan `(file_id, work_date)`.
   - Urutkan berdasarkan `started_at` ASC. Bentuk klaster sesi: jika `next.started_at - prev.started_at <= 30 menit`, gabung ke sesi aktif; jika `> 30 menit`, tutup sesi aktif dan mulai sesi baru.
   - Durasi sesi = `min(120, round((last_ts - first_ts) / 60000) + 15)` menit; item tunggal = `15` menit.
2. **`draft-materializer.ts`**:
   - Jika `users.draft_grouping_mode === 'individual'`: setiap `activity` tanpa `draft_entry_id` membuat 1 `draft_entries` baru (`source_item_count = 1`).
   - Jika `users.draft_grouping_mode === 'aggregated'` (default):
     - Untuk GitHub & Drive, cari `draft_entries` berstatus **`'pending'`** pada `(user_id, work_date, source)` dan unit (`repo` atau `file_id`) yang sama.
     - Jika ditemukan, tautkan `activities.draft_entry_id` ke draf `pending` tersebut dan perbarui `duration_minutes`, `source_item_count`, serta `summary` ringkasnya.
     - Jika draf sebelumnya sudah **`'accepted'`** atau **`'dismissed'`**, draf lama dibiarkan utuh (immutable) dan dibuat draf `pending` baru untuk aktivitas susulan.

### 6.4 Engine `DensitySignal` (`src/lib/wellbeing/density-signal.ts`)
Fungsi murni TypeScript:
```ts
export function evaluateDailyDensitySignal(input: {
  workDate: string;          // YYYY-MM-DD (timezone mahasiswa)
  timezone: string;          // IANA e.g. "Asia/Jakarta"
  targetHoursPerWeek: number;
  activities: Array<{
    id: string;
    draftEntryId: string | null;
    category: "coding" | "meeting" | "document" | "manual";
    startedAt: Date;
    endedAt: Date | null;
    durationMinutes: number;
    isAllDay?: boolean;
  }>;
}): {
  score: 0 | 1 | 2 | 3;
  triggeredRules: DensityRuleId[];
  reasons: string[];
  flaggedDraftIds: Record<string, string[]>; // draftEntryId -> badge labels (Opsi 5a)
};
```
- Mengevaluasi 5 aturan deterministik (*durasi harian*, *rapat back-to-back*, *jeda singkat < 15 menit*, *aktivitas 22:00–04:59*, *akhir pekan Sabtu/Minggu*) menggunakan `Intl.DateTimeFormat` pada `timezone` mahasiswa.
- Hasil di-upsert ke `wellbeing_signals` (`ON CONFLICT (user_id, signal_date) DO UPDATE`) dan `flaggedDraftIds` dipakai memperbarui `draft_entries.has_density_flag` & `density_flag_reasons`.

### 6.5 Pipeline Export Excel `.xlsx` (`src/lib/export/excel-builder.ts`)
1. `POST /api/reports/export` memvalidasi sesi (`requireAuthUser()`), mengambil `internships` dan seluruh `draft_entries` (`status = 'accepted'`) dalam rentang `period_start..period_end` milik `user.id`.
2. Mendekripsi `title`, `summary`, `impact_note` via `crypto.ts`.
3. Menyusun **Workbook ExcelJS** secara deterministik:
   - Memetakan setiap kolom pada `export_template.sheet_columns` (yang `visible = true`, urut berdasarkan `order`) menggunakan `Map` **whitelist resolver** (nol `eval`, nol eksekusi string dinamis).
   - Menulis blok header profil + `custom_fields` pada baris 1–N, baris kosong pemisah, header tabel tebal, baris data logbook terformat, dan baris total durasi.
4. Mengembalikan `Buffer` sebagai respons stream `.xlsx` (`Content-Disposition: attachment; filename="logbook-magang-..."`) dan menyimpan baris riwayat pada `reports` (`title` terenkripsi AES-256-GCM).

### 6.6 Pipeline Retensi 90 Hari (`pg_cron` SQL Harian)
Berjalan langsung di PostgreSQL melalui `pg_cron` setiap hari pukul `02:00 UTC`:
```sql
SELECT cron.schedule(
  'prune-expired-activities',
  '0 2 * * *',
  $$
    DELETE FROM public.activities a
    USING public.draft_entries d
    WHERE a.draft_entry_id = d.id
      AND d.status = 'accepted'
      AND d.accepted_at <= NOW() - INTERVAL '90 days';
  $$
);
```
Karena `activities.draft_entry_id` bersifat `ON DELETE SET NULL` (atau arah FK di `activities`), menghapus baris `activities` tidak pernah menghapus ataupun merusak integritas `draft_entries` maupun `reports`.

---

## 7. Kontrak API (Route Handlers) & Server Actions

### 7.1 Route Handlers (`src/app/api/**` & `/auth/callback`)

| Method & Path | Autentikasi | Input & Validasi | Perilaku & Output |
| :--- | :--- | :--- | :--- |
| `GET /auth/callback` | Supabase PKCE `code` | Query `code`, `next` (whitelist path lokal) | Menukar kode Supabase Auth (Opsi A), redirect ke `/onboarding` atau `/drafts/today`. |
| `GET /api/oauth/github/connect` | `requireAuthUser()` | Query `mode` (`add\|relink\|upgrade`), `accountId?` | Set cookie `state` `HttpOnly` + redirect ke GitHub OAuth App (`read:user public_repo read:org` atau `+repo`). |
| `GET /api/oauth/github/callback` | `requireAuthUser()` + CSRF `state` | Query `code`, `state` | Tukar token, enkripsi AES-256-GCM, upsert `linked_accounts`, redirect `/onboarding` atau `/settings/internship`. |
| `GET /api/oauth/google/connect` | `requireAuthUser()` | Query `mode` (`add\|relink`), `accountId?` | Set cookie `state` `HttpOnly` + redirect Google OAuth (`access_type=offline`, `prompt=select_account consent`, tanpa `gmail.*`). |
| `GET /api/oauth/google/callback` | `requireAuthUser()` + CSRF `state` | Query `code`, `state` | Tukar `access_token` + `refresh_token`, enkripsi AES-256-GCM, upsert `linked_accounts`, redirect. |
| `POST /api/cron/sync` | Header `Authorization: Bearer <CRON_SECRET>` | Opsional JSON `{ limit?: number }` (cap `5`) | Dipanggil `pg_cron`+`pg_net`; proses batch maks. 5 akun dengan atomic lock; return `200 { processed, skipped, failed }`. |
| `POST /api/sync` | `requireAuthUser()` | — | Cek atomik `users.last_manual_sync_at` (1×/mnt → `429` jika terlalu cepat); jadwalkan sync via `after()` → `202 Accepted`. |
| `GET /api/sync/status` | `requireAuthUser()` | — | Mengembalikan daftar `sync_states` milik `user.id` untuk polling client ringan. |
| `POST /api/reports/export` | `requireAuthUser()` | Body Zod `{ periodStart, periodEnd }` atau `{ reportId }` | Generate `.xlsx` via ExcelJS, catat di `reports`, return binary `.xlsx` (`200`) atau `400/404`. |
| `GET /api/health` | Publik (Non-sensitif) | — | Menjalankan `SELECT 1` ke Supabase via Drizzle; return `200 { ok: true }` (dipanggil GitHub Actions 3 harian). |

### 7.2 Server Actions (`src/actions/*`)
Seluruh Server Actions mengembalikan tipe seragam `ActionResult<T> = { ok: true; data: T } | { ok: false; error: string }`, memanggil `requireAuthUser()`, memvalidasi input dengan **Zod**, dan memanggil `revalidatePath()` pada route terkait:

| Server Action | Domain | Mutasi & Efek Samping |
| :--- | :--- | :--- |
| `saveInternshipAction` | Profil & Custom Fields | Upsert `internships` (termasuk `custom_fields`) + update `users.timezone`, `revalidatePath('/onboarding' \| '/settings/internship' \| '/reports')`. |
| `updateAllowlistAction` | GitHub Allowlist | Validasi kepemilikan `linked_account_id`, update `allowlisted_repos` JSONB. |
| `updateGoogleSourceConfigAction` | Google `9route` | Validasi kepemilikan `linked_account_id`, update `source_config` (`calendar_enabled`, `selected_calendar_ids`, `drive_enabled`, `selected_drive_folder_ids`). |
| `unlinkAccountAction` | Multi-Akun | Menghapus/menonaktifkan tautan `linked_accounts` milik `user.id` (tanpa memutus sesi login) + mendukung pemulihan undo 5 detik. |
| `acceptDraftAction` | Review Draf | Update `draft_entries` (`status = 'accepted'`, `accepted_at = NOW()`). |
| `updateDraftAction` | Review Draf | Enkripsi `impact_note` baru + opsional update `duration_minutes`; jika durasi berubah, jalankan ulang `DensitySignal`. |
| `dismissDraftAction` / `restoreDraftAction` | Review Draf | Mengubah `status` ke `'dismissed'` atau mengembalikan ke `'pending'` untuk *toast undo*. |
| `createManualDraftAction` | Input Manual | Validasi ≤ 3 field, simpan `activities` (`source='manual'`) + `draft_entries` terenkripsi, jalankan `DensitySignal`. |
| `setDraftGroupingModeAction` | Preferensi Tampilan | Update `users.draft_grouping_mode` (`'aggregated' \| 'individual'`), re-materialisasi draf `pending` hari aktif. |
| `dismissNudgeAction` | Wellbeing | Update `wellbeing_signals.nudge_dismissed_at = NOW()`. |
| `saveExportTemplateAction` | Format Prodi | Validasi Zod whitelist variabel, simpan `internships.export_template`. |

---

## 8. Arsitektur Frontend & Pola Interaksi

### 8.1 Pemisahan Server Components vs Client Components
- **Server Components (`page.tsx`)**: Bertanggung jawab memanggil `requireAuthUser()`, melakukan query Drizzle terfilter `user.id`, mendekripsi ciphertext AES-256-GCM di server, dan mengirim **DTO plaintext aman (tanpa token OAuth)** sebagai props ke Client Components.
- **Client Components**:
  - **Draf Hari Ini**: `useOptimistic` untuk aksi Buang/Terima + rollback otomatis, `sonner` untuk *toast undo* 5 detik, `motion` untuk **1 momen *tactile spring*** pada tombol Terima (menghormati `prefers-reduced-motion`), hook `useDraftKeyboardShortcuts` (`A`/`E`/`X`/`↑`/`↓`/`Esc` dengan guard elemen editable), serta `setInterval` polling `GET /api/sync/status` saat ada state `running`.
  - **Ringkasan Mingguan**: Recharts `ResponsiveContainer` + `BarChart` 7 hari (angka `tabular-nums`) disertai tabel HTML `sr-only` dengan data identik.
  - **Logbook DataTable (`/reports`)**: Tabel terstruktur ala BoardUI + navigasi/sorting keyboard ala Kobra, penyaringan kata kunci sisi memori/client pasca-dekripsi, dan panel drawer **`Sesuaikan Format Prodi`** dengan live preview kolom.

### 8.2 Konfigurasi Sistem Desain (`src/app/globals.css`)
- Menggunakan **Tailwind CSS v4 (`@theme inline`)** dengan paritas penuh Light & Dark mode serta token khusus sinyal kepadatan (`--signal-bg`, `--signal-border`, `--signal-fg` bernuansa *amber* lembut).
- Komponen dasar dibangun di atas **shadcn/ui (Base UI)** dengan gaya transisi *calm motion* (**Arc UI OSS**, `150–200ms ease-out`) dan kepadatan dashboard (**BoardUI OSS**).
- Halaman `/dev/tokens` merender seluruh varian token warna, tipografi, dan status kartu (`auto`, `manual`, `flag`, `error`) untuk verifikasi rasio kontras WCAG 2.2 AA (`≥ 4.5:1`) dan audit **axe DevTools**.

---

## 9. Infrastruktur, Deployment, CI/CD & Strategi Pengujian

### 9.1 Topologi Vercel Hobby + Supabase Free + GitHub Actions
- **Vercel (Hobby)**: Hosting Next.js 16 dengan preview deployment per Pull Request dan domain HTTPS produksi. Seluruh environment variables sensitif dikonfigurasi terpisah untuk *Preview* dan *Production*.
- **Supabase (Free)**:
  - Mengaktifkan ekstensi `pg_cron` dan `pg_net` melalui migrasi SQL / Dashboard Supabase.
  - Job `sync-activities-batch` memanggil `net.http_post` ke `https://<domain-produksi>/api/cron/sync` tiap 30–60 menit dengan `CRON_SECRET`.
  - Job `prune-expired-activities` berjalan tiap hari pukul `02:00 UTC`.
- **GitHub Actions Keep-Alive (`.github/workflows/keep-alive.yml`)**: Berjalan terjadwal (`cron: '0 3 */3 * *'`) mengirim HTTP `GET` ke `https://<domain-produksi>/api/health` untuk mencegah *Supabase Free Tier 7-day inactivity pause*.

### 9.2 Pipeline CI & 5 Gerbang Kualitas Wajib
Setiap Pull Request ke `main` wajib melewati `.github/workflows/ci.yml` dengan 5 gerbang perintah lokal & CI:
1. `pnpm test` — Vitest unit & integration suite.
2. `pnpm lint` — ESLint bersih tanpa error.
3. `pnpm typecheck` — `tsc --noEmit` mode strict.
4. `pnpm build` — `next build` produksi sukses.
5. `pnpm db:check` — Validasi sinkronisasi skema Drizzle (`src/db/schema.ts`) dengan `supabase/migrations/`.

### 9.3 Strategi Pengujian TDD (Vitest ≥ 80% Coverage)
- **Modul Wajib TDD (`RED → GREEN → REFACTOR`, coverage ≥ 80%)**:
  1. `src/lib/crypto.ts` (round-trip AES-256-GCM, format `v1:`, tamper detection authTag, `redactSecrets`).
  2. `src/lib/auth/guard.ts` (penolakan unauthenticated & cross-user ownership).
  3. `src/lib/connectors/*.ts` (mock `fetch`: pagination `Link`, truncate commit ≤ 140 char, zero `patch`, `401` → `needs_relink`, backoff `403`/`429`, filter `9route` Calendar/Drive, all-day & cancelled event).
  4. `src/lib/sync/*.ts` (batch limit 5, atomic lock `locked_until`, throttle `last_manual_sync_at`, estimasi durasi 3b, agregasi vs 1:1, idempotent upsert).
  5. `src/lib/wellbeing/density-signal.ts` (5 aturan timestamp lintas timezone, skor `0–3`, mapping kartu flag Opsi 5a).
  6. `src/lib/export/excel-builder.ts` (whitelist variable substitution tanpa `eval`, custom header fields, buffer `.xlsx` valid).
  7. Logika retensi 90 hari menggunakan `vi.useFakeTimers()`.
- **Frontend Smoke & Accessibility Verification**:
  - Smoke test render 5 layar inti (`onboarding`, `drafts/today`, `summary/weekly`, `reports`, `settings/internship`) + verifikasi empty state `'Tidak ada aktivitas tercatat. Tidak apa-apa.'`.
  - Pemindaian **axe DevTools** (0 pelanggaran kritis) pada mode light & dark.

### 9.4 Standar Tracking Perubahan & Format `CHANGELOG.md`
Untuk memudahkan pelacakan kemajuan 5 sprint (`S0` s.d. `S4`), audit keamanan, dan kesiapan rilis `v1.0.0`, repositori wajib memelihara berkas **`CHANGELOG.md`** di root proyek mengacu pada standar **Keep a Changelog 1.1.0**, **Semantic Versioning (`SemVer`)**, dan **Tag Checkpoint Sprint** (`s0-done` s.d. `s4-done` → `v1.0.0`).

#### Aturan Pembaruan Wajib
1. **Update per Pull Request**: Setiap PR yang lolos 5 gerbang CI wajib menambahkan 1 baris entri di bawah `## [Unreleased]` sebelum *merge* (dijalankan melalui workflow `.agents/workflows/sprint-pr-gate.md`).
2. **Promosi per Sprint / Rilis**: Saat tag checkpoint sprint (`s0-done` s.d. `s4-done`) atau rilis produksi (`v1.0.0`) dibuat via `.agents/workflows/release-changelog.md`, seluruh item di `[Unreleased]` dipindahkan ke heading versi baru bertanggal `YYYY-MM-DD`.
3. **Format Entri Terstandar**:
   - Gunakan format: `- **[<Sprint>][<Kode FR/NFR/OPS>]** Deskripsi ringkas berdampak pengguna/sistem (\`<scope>\`, PR #XX).`
   - Selaraskan dengan *Conventional Commits* (`feat` → `Added`, `refactor/perf` → `Changed`, `fix` → `Fixed`, `security/crypto/rls` → `Security`).
   - Setiap penyimpangan teknis atau hambatan yang dicatat dengan `DEVIATION:` / `BLOCKED:` wajib diringkas pada entri terkait agar jejak keputusan tetap utuh.
4. **6 Kategori Resmi** *(tulis hanya kategori yang memiliki perubahan)*: `Added`, `Changed`, `Deprecated`, `Removed`, `Fixed`, `Security`.

#### Struktur & Contoh Format Penulisan `CHANGELOG.md`

````markdown
# Changelog

Seluruh perubahan penting pada proyek **Prolog (*Project Log*)** dicatat dalam berkas ini.
Format mengacu pada [Keep a Changelog 1.1.0](https://keepachangelog.com/en/1.1.0/) dan [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added
- **[S4][FR-15]** Menambahkan job SQL `pg_cron` harian `prune-expired-activities` untuk retensi metadata 90 hari (`supabase/migrations`, PR #18).

### Changed
- **[S4][NFR-06]** Mengoptimalkan `POST /api/cron/sync` agar memproses maksimal 5 akun paling lama belum sinkron dengan atomic lock 60 menit (`sync/orchestrator`, PR #19).

## [1.0.0] - 2026-12-15

### Added
- **[S4][FR-14]** Ekspor 1-klik Excel (`.xlsx`) terformat via ExcelJS dengan blok header `custom_fields` dan kolom `export_template` (`export/excel-builder`, PR #17).
- **[S3][FR-11][FR-12]** Mesin `DensitySignal` 5 aturan timestamp (skor `0–3`), flag kartu amber Opsi 5a, dan halaman Ringkasan Mingguan + `sr-only` (`wellbeing`, PR #14).

### Fixed
- **[S2][FR-09]** Menambahkan rollback otomatis `useOptimistic` saat Server Action `dismissDraftAction` gagal (`drafts/today`, PR #12).

### Security
- **[S1][FR-03][NFR-05]** Enkripsi AES-256-GCM penuh (Opsi 7a) pada token OAuth & teks aktivitas serta redaksi pola token di logger (`crypto`, PR #05).

## [0.1.0-s0] - 2026-12-04

### Added
- **[S0][FR-01]** Kontrak skema PostgreSQL 8 tabel (Drizzle ORM + RLS), tata kelola `.agents/` & `AGENTS.md`, serta token desain Calm Dashboard (`foundation`, PR #01).

[Unreleased]: https://github.com/amrudzr/prolog/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/amrudzr/prolog/compare/s0-done...v1.0.0
[0.1.0-s0]: https://github.com/amrudzr/prolog/releases/tag/s0-done
````

---

## 10. Architecture Decision Records (ADR)

| ID | Judul Keputusan | Konteks & Alternatif | Keputusan Terpilih & Konsekuensi |
| :--- | :--- | :--- | :--- |
| **ADR-001** | **Pemisahan Auth Login dari Akun Integrasi (Opsi A)** | Menggabungkan scope Calendar/Drive langsung saat login awal memicu layar peringatan Google *Unverified App* dan membatasi pengguna hanya pada 1 akun per provider. | Login 1-klik memakai Supabase Auth scope identitas dasar; penautan data memakai Route Handler `/api/oauth/*` ke `linked_accounts`. **Konsekuensi**: Mendukung multi-akun GitHub/Google & pemutusan tautan aman tanpa logout. |
| **ADR-002** | **Single-Role Mahasiswa & Export Excel `.xlsx` Lokal** | Fitur review dosen in-app dan export Google Docs/Sheets menambah scope OAuth terbatas, tabel `reviews`, dan beban UI besar menjelang 15 Des 2026. | Mengunci aplikasi pada 1 peran (**Mahasiswa**) dan menghasilkan laporan via **ExcelJS (`.xlsx`)** di server. **Konsekuensi**: Memangkas total estimasi menjadi 82 jam tanpa memerlukan akun dosen ataupun scope Google tambahan. |
| **ADR-003** | **Enkripsi Aplikasi AES-256-GCM Penuh (Opsi 7a)** | Menjaga privasi *Zero-Trust DB* apabila isi database diinspeksi, sementara filter tetap perlu cepat. | Enkripsi AES-256-GCM pada token OAuth dan 5 kolom teks sensitif; filter tanggal/kategori/sumber dijalankan di SQL, sedangkan keyword search berjalan di memori pasca-dekripsi (~1–3 ms/500 baris). **Konsekuensi**: Kunci `TOKEN_ENCRYPTION_KEY` tidak boleh dirotasi sembarangan. |
| **ADR-004** | **FK `activities.draft_entry_id` (`ON DELETE SET NULL`)** | Mode Agregasi (N:1) dan Retensi 90 hari membutuhkan penghapusan baris `activities` lama tanpa merusak `draft_entries`. | Meletakkan FK di `activities.draft_entry_id` dengan `ON DELETE SET NULL`. **Konsekuensi**: Mendukung mode Agregasi (N:1) dan Detail (1:1) dalam 8 tabel saja, serta aman 100% saat *pruning* 90 hari. |
| **ADR-005** | **Supavisor `:6543` (`prepare: false`) & Batch `pg_cron` Maks. 5 Akun** | Vercel Hobby memiliki batas timeout dan cron 1×/hari; koneksi langsung PostgreSQL mudah kehabisan slot saat serverless scaling. | Runtime Drizzle memakai Supavisor Transaction Pooler (`prepare: false`); penjadwalan tiap 30–60 menit dijalankan `pg_cron` + `pg_net` dengan batch `LIMIT 5` & *atomic lock* 60 menit. **Konsekuensi**: Berjalan stabil 100% di tier gratis. |
| **ADR-006** | **Source Routing Granular (`9route`) & Allowlist Repo Per Akun** | Mahasiswa kerap mencampur jadwal kuliah/pribadi atau repo pribadi dengan magang. | Setiap baris `linked_accounts` menyimpan `allowlisted_repos` (GitHub) atau `source_config` (Google Calendar/Drive ON/OFF + ID terpilih). **Konsekuensi**: Data log magang bersih sejak tahap *ingestion*. |
| **ADR-007** | **Estimasi Durasi Deterministik (Opsi 3b) & `DensitySignal` Murni TS** | GitHub & Drive tidak menyediakan durasi kerja; pemakaian LLM melanggar batasan determinisme, privasi, dan biaya. | Clustering sesi jeda ≤ 30 menit + 15 menit (cap 120 menit) / default 15 menit, serta 5 aturan *timestamp* murni TS (skor `0–3` + flag kartu *amber* Opsi 5a). **Konsekuensi**: Cepat, teruji 100% unit test, dan bebas halusinasi. |
| **ADR-008** | **Sistem Desain *Calm Dashboard* Tanpa Ketergantungan Pro** | Referensi komersial (Kobra/Bencho/Arc Pro/BoardUI Pro) memiliki biaya lisensi dan fitur AI/sound yang bertentangan dengan SDG 3. | Adopsi primitif **shadcn/ui (Base UI) + Tailwind CSS v4**, **Arc UI (OSS)**, **BoardUI (OSS)**, 1 *tactile spring* ala Bencho, dan 0 komponen Pro/AI/sound/gamifikasi. **Konsekuensi**: Ringan, aksesibel WCAG 2.2 AA, dan zero vendor lock-in. |
| **ADR-009** | **Tata Kelola `.agents/`, `AGENTS.md` & `CHANGELOG.md` dengan Clean Boundaries** | Pengembangan cepat 5 sprint (12 hari) oleh 2 developer dan asisten agen berisiko memicu *drift* arsitektur, kebocoran secret Env Vercel, atau langkah deploy terlewat. | Menerapkan batas modul Clean/Hexagonal (*inward dependency*), menyediakan `.agents/{rules,workflows,plans}` + `AGENTS.md` (standar Antigravity IDE/CLI), serta mewajibkan `CHANGELOG.md` berformat Keep a Changelog + kode `[Sprint][FR]`. **Konsekuensi**: Proses deploy Vercel + Supabase terstandar dan progres rilis tertelusur per PR. |
