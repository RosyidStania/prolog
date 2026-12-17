# Changelog

Semua perubahan penting pada **Prolog (Project Log)** dicatat di dokumen ini.

## Perubahan setelah audit v2

- Retensi harian metadata setelah 90 hari sejak persetujuan. Label platform tetap tersedia saat ekspor. Migrasi terpisah menghapus duplikasi nama berkas Drive.
- Sinkronisasi dapat melanjutkan batch Drive, Vercel, Supabase dan Jira. Cron dan sinkronisasi manual menghormati jeda HTTP 429. Aktivitas pembuatan proyek Supabase menggunakan `created_at`.
- Perbaikan label aksesibel, target sentuh, katalog sumber, pemulihan ringkasan dan pemeriksaan tipe route autentikasi.
- CI memeriksa skema database dan cakupan tes. Panduan [aktivasi Zoom Host dan ekstensi lokal](docs/DEPLOY.md#integrasi-opsional-v21) tersedia untuk pengujian v2.1.

## [2.0.0] - 2026-12-17

### Added
- **Multi-Platform Zero-Cost Connectors (v2.0 Core):**
  - Dukungan 6 provider integrasi pada `linked_accounts` (`github`, `google`, `vercel`, `supabase`, `jira`, `zoom`) dan 9 nilai `activities.source` (`github`, `calendar`, `drive`, `vercel`, `supabase`, `jira`, `zoom`, `extension`, `manual`).
  - Perluasan kategori aktivitas menjadi 6 (`coding`, `meeting`, `document`, `deployment`, `planning`, `manual`) beserta migrasi Drizzle `drizzle/0003_windy_gwen_stacy.sql` tanpa menambah jumlah tabel (tetap 8 tabel inti).
  - OAuth token manager transaksional (`getValidAccessToken`) dengan row-level lock `.for("update")`, deteksi `TokenNeedsRelinkError`, serta dukungan HTTP Basic Auth (`supabase`) dan `S256` PKCE cookie.
  - Endpoint OAuth & resource routing: `/api/oauth/{vercel,supabase,jira}/{start,connect,callback}`, `POST /api/linked-accounts/token` (PAT Vercel/Supabase terenkripsi AES-256-GCM), dan `GET /api/providers/{vercel,supabase,jira}/resources`.
  - Konektor metadata-only:
    - **Vercel** (`/v6/deployments` `[5, 60]` menit & `/v3/events` tanpa nilai env).
    - **Supabase** (`/v1/projects`, skip anggun proyek `INACTIVE`/`PAUSED`, migrasi DB, Edge Functions, dan log DDL `< 24` jam).
    - **Jira Cloud** (`*.atlassian.net`, 2-step `/rest/api/3/search/jql`, `/myself` `timeZone`-aware JQL, `/changelog` & `/worklog` filter `author.accountId`, batas 20 isu per siklus).
    - **Google Calendar** (deteksi platform `google_meet`, `zoom`, `other`, skip RSVP `declined`).
    - **Google Drive** (`revisions.list` dengan `lastModifyingUser.me === true`, skip anggun `403`/`404`, kelanjutan pagination setelah 10 halaman dan pengabaian revisi kosong).
    - **GitHub Deployments fallback** kondisional bila Vercel belum terhubung.
  - UI & Pelaporan v2:
    - Token badge `.studio-theme` baru (`--badge-violet-*`, `--badge-amber-*`, `--chart-vercel`, `--chart-supabase`, `--chart-jira`) terverifikasi kontras `>= 4.5:1` Light/Dark.
    - Ikon SVG baru (`VercelIcon`, `SupabaseIcon`, `JiraIcon`, `GoogleMeetIcon`, `ZoomIcon`).
    - Resolusi label platform granular (`Google Docs`, `Google Sheets`, `Google Meet`, `Zoom`, `Vercel`, `Supabase`, `Jira`, `GitHub Deploy`) di DataTable `/reports`, ExcelJS (`.xlsx`), dan `/drafts/today`.
    - Stacked bar chart & tabel `sr-only` `/summary/weekly` untuk 6 sumber inti + Manual.
    - Panel routing `ProviderSourceRoutingPanel` & `PatConnectCard` di `/onboarding` dan `/settings/internship`, banner non-blocking proyek Supabase terjeda di `/drafts/today`, dan pembaruan `/privacy` serta demo seed 6 kategori.
- **v2.1 Stretch (`FR-20`):**
  - `POST /api/webhooks/zoom` (CRC `endpoint.url_validation`, verifikasi HMAC-SHA256 `timingSafeEqual` + jendela timestamp 300 detik, event `meeting.ended` / `participant_joined` / `participant_left`).
  - `POST /api/ingest/extension` (autentikasi sesi atau `X-Extension-Ingest-Secret`, skema Zod `.strict()` yang menolak `domHtml`/`bodyText`/`transcript`).
- **Dokumentasi:**
  - Panduan migrasi `docs/google-drive-picker-migration.md` (`drive.metadata.readonly` -> `drive.file` + Google Picker API untuk zero-CASA rilis publik).
