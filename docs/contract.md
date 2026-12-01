# Kontrak Skema Database & API — Prolog (Next.js Full-Stack)

Dokumen ini mengunci kontrak Sprint 0 (`S0-Foundation`) untuk aplikasi **SDG Digital Wellbeing — Internship Log** berbasis **Next.js App Router (TypeScript) + PostgreSQL + Drizzle ORM + Tailwind CSS v4 (M3 Expressive)**.

## 1. Arsitektur Ringkas

- **Single-role student app**: tidak ada peran mentor/dosen dan tidak ada tabel `reviews`.
- **Metadata-only**: tidak pernah menyimpan diff kode (`files[].patch`), isi file Google Drive, atau meminta scope `gmail.*`.
- **Isolasi per akun**: setiap query dan mutasi wajib memfilter berdasarkan `user_id` sesi mahasiswa aktif.
- **Retensi 90 hari**: metadata mentah pada `activities.metadata` dihapus otomatis 90 hari setelah `draft_entries.accepted_at`, sementara ringkasan draf dan riwayat `reports` tetap dipertahankan.

## 2. Entity-Relationship Diagram (8 Tabel Inti)

```mermaid
erDiagram
  users ||--o| internships : "has profile"
  users ||--o{ linked_accounts : "links OAuth"
  users ||--o{ sync_states : "tracks cursors"
  users ||--o{ activities : "owns metadata"
  users ||--o{ draft_entries : "reviews daily"
  users ||--o{ reports : "exports reports"
  users ||--o{ wellbeing_signals : "evaluates density"
  activities ||--o{ draft_entries : "generates draft"
```

### Constraint Kunci
- `activities`: `UNIQUE(user_id, source, external_id)` untuk idempotent upsert saat sync berulang; `source` enum: `github | calendar | drive | manual`.
- `linked_accounts`: `UNIQUE(user_id, provider)`, `access_token_encrypted` & `refresh_token_encrypted` dienkripsi AES-256-GCM (`src/lib/crypto.ts`).
- `sync_states`: `UNIQUE(user_id, source)` untuk menyimpan cursor token (`startPageToken` Drive, window Calendar) & status polling.
- `wellbeing_signals`: `UNIQUE(user_id, signal_date)` dengan `density_score` (0–3) dan `triggered_rules` berisi 1 kalimat netral per aturan.

## 3. Kontrak Route & API

### 5 Layar Utama (App Router)
| Layar | Route | Fokus Utama |
|---|---|---|
| 1. Onboarding & Tautan Akun | `/onboarding` | Profil magang, target jam mingguan, status tautan GitHub & Google |
| 2. Draf Hari Ini | `/` | Grup Coding / Rapat / Dokumen / Manual, aksi Terima / Edit `dampak/hasil` / Buang (`A`/`E`/`X`), `+ Aktivitas` |
| 3. Ringkasan Mingguan | `/mingguan` | Timeline 7 hari, panel sinyal kepadatan (`tertiary-container`), nudge istirahat tanpa penalti |
| 4. Export & Riwayat Laporan | `/export` | Pilih rentang draf `accepted`, export Google Docs + Sheets, salin tautan |
| 5. Pengaturan & Allowlist Repo | `/pengaturan` | Profil magang, zona waktu, allowlist repo GitHub & opt-in repo privat |
| Dev Tokens | `/dev/tokens` | Verifikasi pasangan kontras WCAG 2.2 AA & skala sudut M3 |

### API Route Handlers (`/api/*`)
| Endpoint | Method | Sprint | Ringkasan |
|---|---|---|---|
| `/api/health` | `GET` | S0 | Status kesehatan service |
| `/api/auth/*` | `POST/GET` | S1 | Registrasi, login, logout, sesi mahasiswa |
| `/api/oauth/github/*` | `GET` | S1 | OAuth App (`read:user public_repo`, opt-in `repo`) + CSRF state |
| `/api/oauth/google/*` | `GET` | S1/S4 | OAuth awal (`calendar.readonly drive.metadata.readonly`), incremental (`documents spreadsheets`) |
| `/api/sync` | `GET/POST` | S2 | Status `sync_states` & pemicu sync manual (rate-limit 1x/menit/mahasiswa) |
| `/api/drafts` & `/api/drafts/[id]` | `GET/POST/PATCH` | S2 | List draf harian, tambah manual, aksi accept/edit impact/discard |
| `/api/weekly` | `GET` | S3 | Agregasi 7 hari + `wellbeing_signals` |
| `/api/reports/export` | `POST` | S4 | Buat laporan Google Docs + Sheets dari draf `accepted` |
| `/api/cron/sync` & `/api/cron/prune` | `POST` | S2/S4 | Scheduled sync & pembersihan metadata mentah >90 hari (dilindungi `CRON_SECRET`) |

## 4. Aturan Git, PR & Quality Gate

- Branch: `feat/<sprint>-<slug>` (contoh: `feat/s1-github-oauth`).
- Commit: Conventional Commits (`feat:`, `fix:`, `chore:`, `test:`, `docs:`).
- Tag rilis sprint: `s0-done`, `s1-done`, `s2-done`, `s3-done`, `s4-done`.
- Quality gate sebelum merge PR:
  - `npm run typecheck` (`npx tsc --noEmit`)
  - `npm run lint`
  - `npm run test` (`vitest run`)
  - `npm run build`
- **Peringatan keamanan**: jangan pernah merotasi `TOKEN_ENCRYPTION_KEY` di produksi tanpa migrasi re-enkripsi pada `linked_accounts`.
