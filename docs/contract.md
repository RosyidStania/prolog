# Kontrak Skema Database & API — Prolog (*Project Log*)

Dokumen ini mengunci kontrak teknis Sprint 0 (`S0-Foundation`) untuk aplikasi **Prolog — SDG Digital Wellbeing Internship Log** berbasis **Next.js 16 App Router (TypeScript) + Supabase (PostgreSQL, Auth, RLS, `pg_cron`/`pg_net`) + Drizzle ORM + ExcelJS + Tailwind CSS v4 (*Calm Productivity & Data Dashboard*)**.

Referensi utama: [BRD.md](BRD.md) *(Final v3.0)* · [PRD.md](PRD.md) *(Final v1.0)* · [ARCHITECTURE.md](ARCHITECTURE.md) *(Final v1.0)* · [brd-v2.md](brd-v2.md) · [prd-v2.md](prd-v2.md) · [architecture-v2.md](architecture-v2.md) · [google-drive-picker-migration.md](google-drive-picker-migration.md).

---

## 1. Prinsip & Batasan Arsitektur

- **Single-role `Mahasiswa`**: tidak ada peran dosen/mentor dan tidak ada tabel `reviews`.
- **Autentikasi Terpisah dari Integrasi (Opsi A)**: Supabase Auth (`@supabase/ssr`) 1-klik Google/GitHub (scope identitas dasar) + fallback email/password, terpisah dari tabel `linked_accounts`.
- **Defense-in-Depth Isolation**: PostgreSQL RLS (`auth.uid() = user_id`) aktif pada seluruh 8 tabel + verifikasi server `requireAuthUser()` (`supabase.auth.getUser()`) & filter `eq(table.userId, user.id)` pada setiap query/mutasi Drizzle.
- **Metadata-only & Enkripsi AES-256-GCM (Opsi 7a)**:
  - Dilarang mengambil/menyimpan `files[].patch`/diff GitHub, isi dokumen Google Drive, atau meminta scope `gmail.*`.
  - **7 kolom wajib terenkripsi AES-256-GCM** (`v1:<iv>:<tag>:<cipher>`): `linked_accounts.access_token`, `linked_accounts.refresh_token`, `activities.title`, `draft_entries.title`, `draft_entries.summary`, `draft_entries.impact_note`, `reports.title`.
- **Export Excel (`.xlsx`) via ExcelJS**: tanpa export Google Docs/Sheets di MVP 15 Des; kustomisasi kolom & header prodi memakai *whitelist* variabel tanpa `eval`.
- **Serverless Pooler**: Runtime menggunakan `DATABASE_URL` (Supavisor `:6543`); migrasi `drizzle-kit` menggunakan `DIRECT_DATABASE_URL` (`:5432`) dengan fallback ke `DATABASE_URL`.
- **Retensi 90 Hari (Stretch P2)**: `pg_cron` SQL harian menghapus baris `activities` > 90 hari sejak `draft_entries.accepted_at`, sementara `draft_entries` dan `reports` tetap utuh berkat FK `activities.draft_entry_id` (`ON DELETE SET NULL`).

---

## 2. Entity-Relationship Diagram (8 Tabel Inti)

```mermaid
erDiagram
  users ||--o| internships : "1:1 profil magang & format prodi"
  users ||--o{ linked_accounts : "1:N akun OAuth/PAT (github, google, vercel, supabase, jira, zoom)"
  users ||--o{ sync_states : "1:N kursor & lock sync"
  users ||--o{ activities : "1:N metadata aktivitas"
  users ||--o{ draft_entries : "1:N draf harian"
  users ||--o{ reports : "1:N riwayat export .xlsx"
  users ||--o{ wellbeing_signals : "1:N sinyal kepadatan harian"
  linked_accounts ||--o{ sync_states : "1:N status per sumber"
  linked_accounts |o--o{ activities : "0..1:N sumber akun"
  draft_entries |o--o{ activities : "N:1 agregasi atau 1:1"
```

### Constraint & Kolom Kunci
- `users`: `draft_grouping_mode` (`aggregated` | `individual`, default `aggregated`), `last_manual_sync_at` (throttle 1×/menit), tanpa kolom `role`/`mentor_id`.
- `internships`: `UNIQUE(user_id)`, `custom_fields` (JSONB maks. 10 variabel header prodi), `export_template` (JSONB urutan/visibilitas/label kolom).
- `linked_accounts`: `provider` (`github | google | vercel | supabase | jira | zoom`), `access_token_encrypted` & `refresh_token_encrypted` (AES-256-GCM), `account_label`, `allowlisted_repos` (JSONB), `source_config` (JSONB `ProviderSourceConfig` discriminated union untuk `google`, `vercel`, `supabase`, `jira`).
- `sync_states`: `source` (`github | calendar | drive | vercel | supabase | jira`), `cursor_token`, `locked_until` (atomic lock +60 menit untuk batching `pg_cron`), `error_message` (termasuk notice non-blocking proyek Supabase terjeda), index `(status, last_synced_at)` untuk seleksi batch maks. 5 akun.
- `activities`: `UNIQUE(user_id, source, external_id)` untuk idempotent upsert; `source` enum (`github | calendar | drive | vercel | supabase | jira | zoom | extension | manual`, menolak `gmail`); `category` enum (`coding | meeting | document | deployment | planning | manual`); `draft_entry_id` (`ON DELETE SET NULL`); `is_duration_estimated` (Opsi 3b).
- `draft_entries`: `category` enum (6 nilai), `source` enum (9 nilai), `summary`, `impact`, `is_duration_estimated`, `source_item_count`, `has_density_flag`, `density_flag_reasons` (Opsi 5a), index `(user_id, entry_date, status)`.
- `reports`: `title` (AES-256-GCM), `period_start`, `period_end`, `entry_count`, `filename` (`logbook-magang-<start>-sd-<end>.xlsx`), `status` (`completed | failed`).
- `wellbeing_signals`: `UNIQUE(user_id, signal_date)`, `density_score` (`0..3`), `triggered_rules` & `reasons` (1 kalimat netral per aturan), `nudge_dismissed_at`.

---

## 3. Kontrak Route, Server Actions & Route Handlers

### 5 Layar Utama (App Router)
| Layar | Route | Fokus Utama |
|---|---|---|
| 1. Onboarding & Tautan Akun | `/onboarding` | Stepper 3 langkah: profil magang, tautan GitHub, tautan Google Calendar, opsi `'Lewati dulu'` |
| 2. Draf Hari Ini | `/drafts/today` | Mode Agregasi (default) vs 1:1, 6 kategori (`Coding`, `Rapat`, `Dokumen`, `Deployment`, `Perencanaan`, `Manual`), label platform granular, notice Supabase terjeda, flag amber (Opsi 5a), `A`/`E`/`X`, `+ Aktivitas` |
| 3. Ringkasan Mingguan | `/summary/weekly` | Grafik timeline bertumpuk 6 sumber inti + Manual (Recharts + tabel `sr-only`), panel Sinyal Kepadatan *amber*, banner *nudge* tanpa penalti |
| 4. Logbook DataTable & Export | `/reports` | DataTable draf `accepted` (filter SQL 6 kategori/9 sumber + search pasca-dekripsi), panel `Sesuaikan Format Prodi`, export 1-klik `.xlsx` (ExcelJS) & riwayat |
| 5. Pengaturan & Allowlist | `/settings/internship` | Profil magang, variabel header `custom_fields`, allowlist repo GitHub, routing sumber Google, Vercel, Supabase, dan Jira Cloud (+ PAT opsional) |
| Dev Tokens (QA) | `/dev/tokens` | Audit kontras Light/Dark WCAG 2.2 AA (`≥ 4.5:1`) & 4 token status kartu |

### Route Handlers (`/api/*` & `/auth/callback`)
| Endpoint | Method | Sprint | Ringkasan |
|---|---|---|---|
| `/auth/callback` | `GET` | S1 | Callback PKCE/OAuth Supabase Auth (Opsi A) |
| `/api/health` | `GET` | S0 | Cek koneksi PostgreSQL (`SELECT 1`); dipakai keep-alive 3 harian |
| `/api/oauth/github/{connect,callback}` | `GET` | S1 | GitHub OAuth App (`read:user public_repo read:org`, Stretch opt-in `repo`) + CSRF `state` |
| `/api/oauth/google/{connect,callback}` | `GET` | S1 | Google OAuth (`calendar.readonly`, `drive.metadata.readonly` Testing / `drive.file` publik, **0 `gmail.*`**) |
| `/api/oauth/vercel/{start,connect,callback}` | `GET` | v2.0 | Vercel OAuth (`openid email profile offline_access`) + CSRF `state` |
| `/api/oauth/supabase/{start,connect,callback}` | `GET` | v2.0 | Supabase Management API OAuth dengan PKCE `S256` & HTTP Basic Auth token exchange |
| `/api/oauth/jira/{start,connect,callback}` | `GET` | v2.0 | Jira Cloud OAuth 2.0 3LO (`read:jira-work read:jira-user offline_access`) |
| `/api/linked-accounts` | `GET`/`PATCH` | v2.0 | Daftar akun & simpan `source_config` discriminated union (`google`, `vercel`, `supabase`, `jira`) |
| `/api/linked-accounts/token` | `POST` | v2.0 | Tautan Personal Access Token terenkripsi AES-256-GCM untuk Vercel/Supabase |
| `/api/providers/{vercel,supabase,jira}/resources` | `GET` | v2.0 | Daftar project/site Jira Cloud, Vercel, Supabase (isolasi error per site & flag proyek terjeda) |
| `/api/webhooks/zoom` | `POST` | v2.1 | Webhook Zoom (`endpoint.url_validation` CRC + `x-zm-signature` HMAC-SHA256 + `meeting.*`) |
| `/api/ingest/extension` | `POST` | v2.1 | Ingest metadata-only browser extension (sesi atau `X-Extension-Ingest-Secret`, skema `.strict()`) |
| `/api/cron/sync` | `POST` | S2 | Dipanggil `pg_cron`+`pg_net` (`Authorization: Bearer <CRON_SECRET>`), batch maks. 5 akun + lock 60 mnt |
| `/api/sync` | `POST` | S2 | Pemicu sync manual (throttle `users.last_manual_sync_at` 1×/mnt → `429`), non-blocking via `after()` |
| `/api/sync/status` | `GET` | S2 | Status `sync_states` milik mahasiswa untuk polling client ringan |
| `/api/reports/export` | `POST` | S4 | Generate stream biner `.xlsx` via ExcelJS + catat riwayat pada `reports` |

### Server Actions (`src/actions/*`, respons `ActionResult<T>`)
- `saveInternshipAction`, `updateAllowlistAction`, `updateGoogleSourceConfigAction`, `unlinkAccountAction`
- `acceptDraftAction`, `updateDraftAction`, `dismissDraftAction`, `restoreDraftAction`, `createManualActivityAction`, `toggleDraftGroupingModeAction`
- `dismissNudgeAction`, `saveExportTemplateAction`

---

## 4. Aturan Git, PR & Quality Gate

- Branch: `feat/<sprint>-<slug>` (contoh: `feat/s0-schema-align`).
- Commit: Conventional Commits (`feat:`, `fix:`, `chore:`, `test:`, `docs:`).
- Tag rilis sprint: `s0-done`, `s1-done`, `s2-done`, `s3-done`, `s4-done` (`v1.0.0`).
- Quality gate sebelum merge PR:
  - `npm run typecheck` (`tsc --noEmit`)
  - `npm run lint` (`eslint`)
  - `npm run test` (`vitest run`)
  - `npm run build` (`next build`)
- **Peringatan keamanan**: jangan pernah merotasi `TOKEN_ENCRYPTION_KEY` di produksi tanpa migrasi dekripsi–enkripsi ulang seluruh 7 kolom terenkripsi.
