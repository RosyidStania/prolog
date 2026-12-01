# Prolog — SDG Digital Wellbeing Internship Log (Next.js Full-Stack)

Aplikasi logbook magang single-role untuk mahasiswa berbasis **Next.js App Router (TypeScript)**, **PostgreSQL + Drizzle ORM**, dan **Tailwind CSS v4 (Material 3 Expressive)**.

## Fitur Utama (Roadmap S0–S4)

- **S0 Foundation**: Skema 8 tabel Drizzle (`src/db/schema.ts`), kontrak API (`docs/contract.md`), token M3 Expressive (`src/app/globals.css` + `/dev/tokens`), enkripsi token AES-256-GCM (`src/lib/crypto.ts`), dan CI GitHub Actions.
- **S1 Sync & Auth**: Auth mahasiswa + isolasi data per akun, OAuth GitHub (`read:user public_repo`), OAuth Google (`calendar.readonly drive.metadata.readonly`, tanpa Gmail), onboarding wizard, allowlist repository.
- **S2 Review**: Connector metadata-only GitHub/Calendar/Drive, idempotent upsert `unique(user_id, source, external_id)`, layar Draf Hari Ini (≤5 menit/hari, pintasan `A`/`E`/`X`), input manual ≤3 field.
- **S3 Signal**: Sinyal kepadatan kerja rule-based (skor 0–3, tanpa ML/LLM), ringkasan mingguan & nudge istirahat, layar Export & Riwayat Laporan.
- **S4 Export & Deploy**: Export Google Docs + Sheets (scope inkremental), retensi metadata mentah 90 hari, seed data & deploy produksi HTTPS.

## Mulai Cepat

1. Salin environment template:
   ```bash
   cp .env.example .env.local
   ```
2. Isi `DATABASE_URL`, `AUTH_SECRET`, dan `TOKEN_ENCRYPTION_KEY` (64 karakter hex / 32 byte).
3. Jalankan migrasi skema database:
   ```bash
   npm run db:generate
   npm run db:migrate
   ```
4. Jalankan development server:
   ```bash
   npm run dev
   ```

## Perintah Verifikasi

```bash
npm run typecheck
npm run lint
npm run test
npm run build
```

## Kebijakan Privasi & Keamanan

- Hanya menyimpan metadata aktivitas (tidak menyimpan `files[].patch`, diff kode, atau isi file Google Drive).
- Tidak pernah meminta scope `gmail.*`.
- **Peringatan Produksi**: jangan merotasi `TOKEN_ENCRYPTION_KEY` tanpa menjalankan migrasi re-enkripsi pada kolom token di `linked_accounts`.
