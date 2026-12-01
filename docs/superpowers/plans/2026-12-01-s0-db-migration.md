# S0 Supabase Database Migration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Menghasilkan migrasi SQL Drizzle untuk 8 tabel inti Prolog dengan RLS aktif & indeks FK lengkap, menerapkannya ke Supabase `projectlog` (`rtsrxaomjxidlkaqiafp`), serta meloloskan seluruh integration test skema (`TC-S0-01` s/d `TC-S0-03`) dan CI quality gate (`TC-S0-04`).

**Architecture:** Skema deklaratif Drizzle ORM di `src/db/schema.ts` menjadi satu-satunya sumber kebenaran (*single source of truth*) yang menghasilkan file SQL terversi di `./drizzle`. Koneksi `node-postgres` (`pg`) dan `drizzle-kit` dinormalisasi oleh parser konfigurasi tunggal (`src/db/connection.ts`) agar aman terhadap SSL Supabase Session Pooler maupun PostgreSQL non-SSL di lokal/CI, sementara Vitest menjalankan migrasi idempoten dan menguji constraint langsung di PostgreSQL dengan isolasi data uji berbasis `ON DELETE CASCADE`.

**Tech Stack:** Next.js 16 (TypeScript), Drizzle ORM `0.45.4`, Drizzle Kit `0.31.11`, `pg` (`node-postgres` `8.23.1`), Supabase PostgreSQL 17 (`ap-northeast-1`), Vitest `5.1.2`, GitHub Actions (`postgres:16`).

**Spec:** `docs/superpowers/specs/2026-12-01-s0-db-migration-design.md`

## Global Constraints

- Single-role student app: tepat 8 tabel (`users`, `internships`, `linked_accounts`, `sync_states`, `activities`, `draft_entries`, `reports`, `wellbeing_signals`); **tidak boleh** ada tabel `reviews` atau kolom role mentor/dosen (`TC-S0-01`).
- Constraint unik `activities(user_id, source, external_id)` (`activities_user_source_external_uidx`) wajib menolak duplikat per mahasiswa dan mendukung idempotent upsert `onConflictDoUpdate` (`TC-S0-02`).
- Enum `activity_source` hanya menerima 4 nilai: `github`, `calendar`, `drive`, `manual` (`TC-S0-03`).
- Seluruh 8 tabel di schema `public` wajib mengaktifkan Row-Level Security (`.enableRLS()`) tanpa policy `anon` publik agar Data API Supabase terkunci rapat.
- Jangan memakai `NODE_OPTIONS="--env-file-if-exists=..."` (ditolak oleh runtime Node.js); muat `.env.local` menggunakan `process.loadEnvFile(".env.local")` jika file tersedia tanpa menimpa environment variable yang sudah diset.
- Quality gate wajib lulus penuh (`exit 0`): `npm run typecheck && npm run lint && npm run test && npm run build` (`TC-S0-04`).
- Konvensi Git: branch `feat/s0-db-migration`, Conventional Commits (`feat:`, `test:`, `chore:`, `docs:`), jangan pernah commit `.env.local` atau mencetak secret ke output/log.

## Review Focus

1. **Query param `?sslmode=require` pada URL Supabase menimpa konfigurasi SSL `pg`:** Di `pg@8.x`, `pg-connection-string` mem-parsing `sslmode=require` menjadi verifikasi CA ketat yang memicu `SELF_SIGNED_CERT_IN_CHAIN` pada Supabase Pooler. Ekspektasi: parser koneksi mengurai URL ke field diskrit (`host`, `port`, `user`, `password`, `database`) dan memaksa `ssl: { rejectUnauthorized: false }` untuk host `.supabase.com`/`.supabase.co` (diuji di Task 1).
2. **Password database dengan karakter spesial ter-encode URL (mis. `%40`, `%23`, `%2F`):** Jika `URL.password` tidak di-`decodeURIComponent`, koneksi gagal dengan `password authentication failed`. Ekspektasi: `user` dan `password` didekode dengan benar sebelum dikirim ke `pg` / `drizzle-kit` (diuji di Task 1).
3. **Salah menyalin Direct Connection IPv6-only (`db.<ref>.supabase.co`) pada jaringan IPv4:** Menghasilkan timeout/`ENETUNREACH` yang membingungkan. Ekspektasi: helper memberikan peringatan/petunjuk jelas untuk memakai Session Pooler (`*.pooler.supabase.com:5432`) ketika mendeteksi host direct `db.<ref>.supabase.co` (diuji di Task 1).
4. **Unique constraint `activities` salah membatasi lintas mahasiswa:** Dua mahasiswa berbeda yang mencatat commit/event eksternal dengan `(source, external_id)` sama harus tetap diizinkan, sedangkan duplikat pada `user_id` yang sama wajib ditolak. Ekspektasi: test memverifikasi duplikat sesama user gagal dan insert lintas user berhasil (diuji di Task 3).
5. **Eksekusi test berulang pada DB yang sudah termigrasi atau gagal di tengah asersi:** Menjalankan `npm run test` dua kali berturut-turut tidak boleh error `already exists` dan tidak boleh meninggalkan baris yatim di tabel `public`. Ekspektasi: `migrate()` dipanggil idempoten dan pembersihan user uji dilakukan di `afterEach` dengan `ON DELETE CASCADE` (diuji di Task 3).

---

## File Map

- Create: `src/db/connection.ts` — Parser `DATABASE_URL` / `TEST_DATABASE_URL` ke objek kredensial `pg` & `drizzle-kit` (penanganan SSL Supabase vs lokal, URL decoding, deteksi host IPv6 direct, pemuatan `.env.local`).
- Create: `src/db/__tests__/connection.test.ts` — Unit test untuk `src/db/connection.ts`.
- Modify: `src/db/index.ts` — Integrasi `parsePgConnectionConfig`, ekspor `createDb(connectionString?: string)` untuk test terisolasi, dan singleton `getDb()`.
- Modify: `drizzle.config.ts` — Pemuatan `.env.local` otomatis & penggunaan `parsePgConnectionConfig` pada `dbCredentials`.
- Modify: `vitest.config.ts` — Pemuatan `.env.local` otomatis sebelum test berjalan.
- Modify: `.env.example` — Dokumentasi format URI Supabase Session Pooler (`:5432`) dan `TEST_DATABASE_URL` opsional.
- Modify: `src/db/schema.ts` — Penambahan `.enableRLS()` pada 8 tabel dan `index("draft_entries_activity_id_idx").on(table.activityId)` pada `draft_entries`.
- Create (Generated): `drizzle/0000_*.sql` & `drizzle/meta/*` — Artefak migrasi SQL perdana Drizzle.
- Create: `src/db/__tests__/schema.test.ts` — Integration test PostgreSQL untuk `TC-S0-01`, `TC-S0-02`, dan `TC-S0-03` (+ kasus Review Focus #4 & #5).
- Modify: `.github/workflows/ci.yml` — Penambahan service container `postgres:16` dan `TEST_DATABASE_URL` pada step `npm run test`.

---

### Task 1: Normalisasi Koneksi PostgreSQL/Supabase & Pemuatan `.env.local`

**Files:**
- Create: `src/db/connection.ts`
- Create: `src/db/__tests__/connection.test.ts`
- Modify: `src/db/index.ts:1-26`
- Modify: `drizzle.config.ts:1-12`
- Modify: `vitest.config.ts:1-14`
- Modify: `.env.example:4-6`

**Interfaces:**
- Consumes: Node built-in `node:fs` (`existsSync`), `process.loadEnvFile`, `pg` (`Pool`, `PoolConfig`).
- Produces:
  - `export type ParsedPgConfig = { host: string; port: number; user: string; password: string; database: string; ssl: false | { rejectUnauthorized: false }; isSupabaseDirectIpv6Host: boolean }` in `src/db/connection.ts`
  - `export function loadLocalEnvIfPresent(envPath?: string): void` in `src/db/connection.ts`
  - `export function parsePgConnectionConfig(connectionString: string): ParsedPgConfig` in `src/db/connection.ts`
  - `export function createDb(connectionString?: string): { db: NodePgDatabase<typeof schema>; pool: Pool }` in `src/db/index.ts`
  - `export function getDb(): NodePgDatabase<typeof schema>` in `src/db/index.ts`

- [ ] **Step 1: Tulis failing unit test di `src/db/__tests__/connection.test.ts`**

```ts
import { describe, expect, it } from "vitest";
import { parsePgConnectionConfig } from "@/db/connection";

describe("parsePgConnectionConfig", () => {
  it("enables non-strict SSL and ignores sslmode=require clobbering for Supabase pooler URLs", () => {
    const cfg = parsePgConnectionConfig(
      "postgresql://postgres.rtsrxaomjxidlkaqiafp:secret123@aws-0-ap-northeast-1.pooler.supabase.com:5432/postgres?sslmode=require"
    );

    expect(cfg).toEqual({
      host: "aws-0-ap-northeast-1.pooler.supabase.com",
      port: 5432,
      user: "postgres.rtsrxaomjxidlkaqiafp",
      password: "secret123",
      database: "postgres",
      ssl: { rejectUnauthorized: false },
      isSupabaseDirectIpv6Host: false,
    });
  });

  it("decodes URL-encoded special characters in username and password", () => {
    const cfg = parsePgConnectionConfig(
      "postgresql://user%40org:p%40ss%23w%2Frd@localhost:5432/prolog_test"
    );

    expect(cfg.user).toBe("user@org");
    expect(cfg.password).toBe("p@ss#w/rd");
    expect(cfg.ssl).toBe(false);
    expect(cfg.database).toBe("prolog_test");
  });

  it("flags Supabase direct IPv6-only host db.<ref>.supabase.co", () => {
    const cfg = parsePgConnectionConfig(
      "postgresql://postgres:secret@db.rtsrxaomjxidlkaqiafp.supabase.co:5432/postgres"
    );

    expect(cfg.isSupabaseDirectIpv6Host).toBe(true);
    expect(cfg.ssl).toEqual({ rejectUnauthorized: false });
  });

  it("throws a clear error when connection string is empty or invalid", () => {
    expect(() => parsePgConnectionConfig("")).toThrow(/DATABASE_URL/i);
    expect(() => parsePgConnectionConfig("not-a-url")).toThrow(/Invalid PostgreSQL URL/i);
  });
});
```

- [ ] **Step 2: Jalankan test untuk memastikan gagal**

Run: `npm run test -- src/db/__tests__/connection.test.ts`
Expected: FAIL dengan `Cannot find module '@/db/connection'`

- [ ] **Step 3: Implementasikan `src/db/connection.ts` dan perbarui `src/db/index.ts`, `drizzle.config.ts`, `vitest.config.ts`, serta `.env.example`**

Pada `src/db/connection.ts`:
- `loadLocalEnvIfPresent(envPath = ".env.local")`: cek `existsSync(envPath)`, panggil `process.loadEnvFile?.(envPath)`.
- `parsePgConnectionConfig(connectionString)`: validasi non-kosong & protokol `postgres:`/`postgresql:`, dekode `username`/`password` via `decodeURIComponent`, default port `5432` & database `"postgres"`, set `ssl: { rejectUnauthorized: false }` bila hostname berakhiran `.supabase.com` atau `.supabase.co` (selain itu `ssl: false`), dan tandai `isSupabaseDirectIpv6Host` bila cocok `/^db\.[a-z0-9-]+\.supabase\.co$/i`.

Pada `src/db/index.ts`:
- Panggil `loadLocalEnvIfPresent()`, urai `{ isSupabaseDirectIpv6Host, ...credentials } = parsePgConnectionConfig(url)`, gunakan `new Pool(credentials)` (pasang listener `pool.on("error", ...)` / petunjuk memakai URI Session Pooler `:5432` bila `isSupabaseDirectIpv6Host === true`), dan ekspor `createDb(connectionString?: string)` beserta singleton `getDb()`.

Pada `drizzle.config.ts` dan `vitest.config.ts`:
- Panggil `loadLocalEnvIfPresent()` di awal file; pada `drizzle.config.ts` urai `{ isSupabaseDirectIpv6Host: _, ...dbCredentials } = parsePgConnectionConfig(process.env.DATABASE_URL ?? "postgresql://postgres:postgres@localhost:5432/prolog")` dan teruskan `dbCredentials` ke `defineConfig`.

Pada `.env.example`:
- Perbarui komentar `DATABASE_URL` dengan contoh format Supabase Session Pooler IPv4 (`postgresql://postgres.<project-ref>:<password>@aws-0-ap-northeast-1.pooler.supabase.com:5432/postgres`) dan tambahkan variabel opsional `# TEST_DATABASE_URL="postgresql://postgres:postgres@localhost:5432/prolog_test"`.

- [ ] **Step 4: Jalankan unit test dan typecheck untuk verifikasi**

Run: `npm run test -- src/db/__tests__/connection.test.ts && npm run typecheck`
Expected: PASS (4 tests lulus, `tsc --noEmit` exit `0`)

- [ ] **Step 5: Commit Task 1**

```bash
git add src/db/connection.ts src/db/__tests__/connection.test.ts src/db/index.ts drizzle.config.ts vitest.config.ts .env.example
git commit -m "feat(db): normalize Supabase/Postgres pool config and auto-load .env.local"
```

---

### Task 2: Penguatan Skema Drizzle (RLS 8 Tabel + FK Index) & Generasi Migrasi SQL

**Files:**
- Modify: `src/db/schema.ts:75-314`
- Create (Generated): `drizzle/0000_*.sql` dan `drizzle/meta/*`
- Modify: `src/db/__tests__/connection.test.ts` (atau test artefak SQL ringan di `src/db/__tests__/migration-sql.test.ts`)

**Interfaces:**
- Consumes: `pgTable`, `index`, `uniqueIndex` dari `drizzle-orm/pg-core`.
- Produces:
  - 8 tabel Drizzle (`users`, `internships`, `linkedAccounts`, `syncStates`, `activities`, `draftEntries`, `reports`, `wellbeingSignals`) masing-masing dengan `.enableRLS()`.
  - Index baru `draft_entries_activity_id_idx` pada `draftEntries.activityId`.
  - Folder `./drizzle` berisi `meta/_journal.json` dan file migrasi SQL perdana.

- [ ] **Step 1: Tulis failing test verifikasi artefak migrasi SQL di `src/db/__tests__/migration-sql.test.ts`**

```ts
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("generated Drizzle SQL migration artifacts", () => {
  const drizzleDir = path.resolve(process.cwd(), "drizzle");

  it("contains generated SQL enabling RLS on all 8 core tables and indexing draft_entries.activity_id", () => {
    expect(existsSync(drizzleDir)).toBe(true);
    const sqlFiles = readdirSync(drizzleDir).filter((f) => f.endsWith(".sql"));
    expect(sqlFiles.length).toBeGreaterThanOrEqual(1);

    const combinedSql = sqlFiles
      .map((f) => readFileSync(path.join(drizzleDir, f), "utf8"))
      .join("\n");

    const expectedTables = [
      "users",
      "internships",
      "linked_accounts",
      "sync_states",
      "activities",
      "draft_entries",
      "reports",
      "wellbeing_signals",
    ];

    for (const table of expectedTables) {
      expect(combinedSql).toMatch(
        new RegExp(`ALTER TABLE "${table}" ENABLE ROW LEVEL SECURITY;`)
      );
    }
    expect(combinedSql).not.toMatch(/CREATE TABLE "reviews"/i);
    expect(combinedSql).toContain("draft_entries_activity_id_idx");
    expect(combinedSql).toContain("activities_user_source_external_uidx");
  });
});
```

- [ ] **Step 2: Jalankan test untuk memastikan gagal**

Run: `npm run test -- src/db/__tests__/migration-sql.test.ts`
Expected: FAIL karena direktori `drizzle` belum ada (`expected false to be true`)

- [ ] **Step 3: Perbarui `src/db/schema.ts` dan jalankan `npm run db:generate`**

Di `src/db/schema.ts`:
1. Tambahkan `.enableRLS()` pada akhir deklarasi `pgTable(...)` ke-8 tabel: `users`, `internships`, `linkedAccounts`, `syncStates`, `activities`, `draftEntries`, `reports`, dan `wellbeingSignals`.
2. Pada `draftEntries`, tambahkan `index("draft_entries_activity_id_idx").on(table.activityId)` di dalam array builder indeks berdampingan dengan `draft_entries_user_date_status_idx`.
3. Jalankan `npm run db:generate` untuk menghasilkan file SQL di `./drizzle`.

- [ ] **Step 4: Jalankan test & inspeksi hasil SQL**

Run: `npm run test -- src/db/__tests__/migration-sql.test.ts && npm run typecheck`
Expected: PASS (8 pernyataan `ENABLE ROW LEVEL SECURITY`, `draft_entries_activity_id_idx`, tanpa tabel `reviews`)

- [ ] **Step 5: Commit Task 2**

```bash
git add src/db/schema.ts drizzle src/db/__tests__/migration-sql.test.ts
git commit -m "feat(db): enable RLS on 8 core tables, index draft activity FK, and generate initial migration"
```

---

### Task 3: Integration Test Skema PostgreSQL (`TC-S0-01`..`TC-S0-03`) & Service Postgres di CI (`TC-S0-04`)

**Files:**
- Create: `src/db/__tests__/schema.test.ts`
- Modify: `.github/workflows/ci.yml:8-21`

**Interfaces:**
- Consumes: `createDb`, `users`, `activities` dari `@/db`; `migrate` dari `drizzle-orm/node-postgres/migrator`; `sql`, `eq` dari `drizzle-orm`.
- Produces: Suite integration test otomatis untuk `TC-S0-01`, `TC-S0-02`, `TC-S0-03`, serta workflow CI GitHub Actions dengan container `postgres:16` (`TC-S0-04`).

- [ ] **Step 1: Siapkan database uji lokal `prolog_test` (satu perintah idempoten) dan tulis `src/db/__tests__/schema.test.ts`**

Buat `src/db/__tests__/schema.test.ts` yang mengambil URL dari `process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL` dan menguji:

```ts
import { randomUUID } from "node:crypto";
import path from "node:path";
import { eq, sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { activities, createDb, users } from "@/db";

const testDbUrl = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;

describe("S0 database schema integration (TC-S0-01..TC-S0-03)", () => {
  if (!testDbUrl) {
    if (process.env.CI === "true") {
      throw new Error("TEST_DATABASE_URL or DATABASE_URL must be set in CI");
    }
    it.skip("requires TEST_DATABASE_URL or DATABASE_URL", () => {});
    return;
  }

  const { db, pool } = createDb(testDbUrl);
  const createdUserIds: string[] = [];

  beforeAll(async () => {
    const migrationsFolder = path.resolve(process.cwd(), "drizzle");
    await migrate(db, { migrationsFolder });
    // Review Focus #5: second migrate() call must be a clean idempotent no-op
    await migrate(db, { migrationsFolder });
  });

  afterEach(async () => {
    for (const id of createdUserIds.splice(0)) {
      await db.delete(users).where(eq(users.id, id));
    }
  });

  afterAll(async () => {
    await pool.end();
  });

  it("TC-S0-01: creates exact 8 core tables with RLS enabled and no reviews/mentor role", async () => {
    const res = await db.execute<{ tablename: string; rowsecurity: boolean }>(sql`
      SELECT tablename, rowsecurity
      FROM pg_tables
      WHERE schemaname = 'public'
      ORDER BY tablename ASC
    `);

    const expected = [
      "activities",
      "draft_entries",
      "internships",
      "linked_accounts",
      "reports",
      "sync_states",
      "users",
      "wellbeing_signals",
    ];

    expect(res.rows.map((r) => r.tablename)).toEqual(expected);
    expect(res.rows.every((r) => r.rowsecurity === true)).toBe(true);

    const userCols = await db.execute<{ column_name: string }>(sql`
      SELECT column_name
      FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'users'
    `);
    const colNames = userCols.rows.map((c) => c.column_name);
    expect(colNames).not.toContain("role");
    expect(colNames).not.toContain("mentor_id");
  });

  it("TC-S0-02: enforces unique(user_id, source, external_id), supports idempotent upsert, and allows same external_id across different users", async () => {
    const [userA] = await db
      .insert(users)
      .values({
        name: "Mahasiswa A",
        email: `s0-a-${randomUUID()}@prolog.test`,
        passwordHash: "hash-a",
      })
      .returning();
    createdUserIds.push(userA.id);

    const [userB] = await db
      .insert(users)
      .values({
        name: "Mahasiswa B",
        email: `s0-b-${randomUUID()}@prolog.test`,
        passwordHash: "hash-b",
      })
      .returning();
    createdUserIds.push(userB.id);

    const occurredAt = new Date("2026-12-01T09:00:00Z");

    await db.insert(activities).values({
      userId: userA.id,
      source: "github",
      category: "coding",
      externalId: "commit:abc123",
      title: "feat: initial commit",
      occurredAt,
      durationMinutes: 30,
    });

    // Duplicate insert for same user + source + external_id must be rejected
    await expect(
      db.insert(activities).values({
        userId: userA.id,
        source: "github",
        category: "coding",
        externalId: "commit:abc123",
        title: "duplicate",
        occurredAt,
      })
    ).rejects.toThrow();

    // Idempotent upsert via onConflictDoUpdate must update in-place without duplicating
    await db
      .insert(activities)
      .values({
        userId: userA.id,
        source: "github",
        category: "coding",
        externalId: "commit:abc123",
        title: "feat: updated commit title",
        occurredAt,
        durationMinutes: 45,
      })
      .onConflictDoUpdate({
        target: [activities.userId, activities.source, activities.externalId],
        set: { title: "feat: updated commit title", durationMinutes: 45 },
      });

    const rowsA = await db
      .select()
      .from(activities)
      .where(eq(activities.userId, userA.id));
    expect(rowsA).toHaveLength(1);
    expect(rowsA[0].title).toBe("feat: updated commit title");

    // Review Focus #4: User B can insert the exact same (source, external_id)
    await expect(
      db.insert(activities).values({
        userId: userB.id,
        source: "github",
        category: "coding",
        externalId: "commit:abc123",
        title: "feat: co-authored commit",
        occurredAt,
      })
    ).resolves.toBeDefined();
  });

  it("TC-S0-03: accepts only github, calendar, drive, manual in activities.source and rejects invalid sources like gmail", async () => {
    const [user] = await db
      .insert(users)
      .values({
        name: "Mahasiswa Enum",
        email: `s0-enum-${randomUUID()}@prolog.test`,
        passwordHash: "hash",
      })
      .returning();
    createdUserIds.push(user.id);

    const validSources = ["github", "calendar", "drive", "manual"] as const;
    for (const source of validSources) {
      await db.insert(activities).values({
        userId: user.id,
        source,
        category: source === "manual" ? "manual" : "coding",
        externalId: `ext-${source}`,
        title: `Activity ${source}`,
        occurredAt: new Date("2026-12-01T10:00:00Z"),
      });
    }

    await expect(
      db.execute(sql`
        INSERT INTO activities (user_id, source, category, external_id, title, occurred_at)
        VALUES (${user.id}, 'gmail', 'document', 'msg-1', 'Disallowed Gmail', NOW())
      `)
    ).rejects.toThrow();
  });
});
```

- [ ] **Step 2: Pastikan test integrasi tidak ter-skip dan berjalan terhadap PostgreSQL uji**

Buat DB uji lokal `prolog_test` bila belum ada (`psql -U postgres -tc "SELECT 1 FROM pg_database WHERE datname = 'prolog_test'" | grep -q 1 || psql -U postgres -c "CREATE DATABASE prolog_test;"`), lalu jalankan:
Run: `TEST_DATABASE_URL="postgresql://postgres:postgres@localhost:5432/prolog_test" npm run test`
Expected: PASS (`TC-S0-01`, `TC-S0-02`, `TC-S0-03`, `connection.test.ts`, `migration-sql.test.ts`, `crypto.test.ts` lulus semua)

- [ ] **Step 3: Perbarui `.github/workflows/ci.yml` dengan container `postgres:16` (`TC-S0-04`)**

Tambahkan pada job `verify` di `.github/workflows/ci.yml`:
- `services.postgres`: image `postgres:16-alpine`, env `POSTGRES_USER: postgres`, `POSTGRES_PASSWORD: postgres`, `POSTGRES_DB: prolog_test`, ports `["5432:5432"]`, options healthcheck `pg_isready -U postgres -d prolog_test`.
- Pada step `npm run test`, tambahkan `env: TEST_DATABASE_URL: postgresql://postgres:postgres@localhost:5432/prolog_test`.
- Pastikan `schema.test.ts` melempar kegagalan eksplisit jika `process.env.CI === "true"` dan `testDbUrl` kosong sehingga test tidak pernah diam-diam ter-skip di CI.

- [ ] **Step 4: Jalankan seluruh perintah Quality Gate lokal (`TC-S0-04`)**

Run: `TEST_DATABASE_URL="postgresql://postgres:postgres@localhost:5432/prolog_test" npm run typecheck && npm run lint && TEST_DATABASE_URL="postgresql://postgres:postgres@localhost:5432/prolog_test" npm run test && npm run build`
Expected: PASS penuh (`exit 0` pada keempat perintah)

- [ ] **Step 5: Commit Task 3**

```bash
git add src/db/__tests__/schema.test.ts .github/workflows/ci.yml
git commit -m "test(db): add S0 schema integration tests and configure CI Postgres service"
```

---

### Task 4: Migrasi ke Supabase `projectlog`, Setup `.env.local`, & Verifikasi MCP

**Files:**
- Create (Local-only, gitignored): `.env.local`

**Interfaces:**
- Consumes: Artefak migrasi `./drizzle` dari Task 2, MCP server `supabase_mcp` (`apply_migration` / `list_tables` / `get_advisors` untuk project `rtsrxaomjxidlkaqiafp`), serta `npm run db:migrate`.
- Produces: Project Supabase `projectlog` (`rtsrxaomjxidlkaqiafp`) termigrasi lengkap dengan 8 tabel ber-RLS aktif, `.env.local` siap pakai untuk `npm run dev`, dan `0` temuan kritis di Supabase Advisors.

- [ ] **Step 1: Siapkan `.env.local` dengan kunci kriptografi acak yang aman**

Salin `.env.example` ke `.env.local`, generate `AUTH_SECRET` dan `TOKEN_ENCRYPTION_KEY` (64 karakter hex acak via `crypto.randomBytes(32).toString('hex')`), isi `TEST_DATABASE_URL="postgresql://postgres:postgres@localhost:5432/prolog_test"`, dan minta pengguna mengisi URI **Session Pooler (`:5432`)** Supabase `projectlog` pada `DATABASE_URL` (atau jika pengguna memilih menerapkan DDL langsung sekarang sambil mengisi password nanti, terapkan SQL `./drizzle/0000_*.sql` via `npm run db:migrate` begitu `DATABASE_URL` terisi). Jangan pernah mencetak isi `.env.local` ke terminal/chat.

- [ ] **Step 2: Jalankan migrasi ke Supabase `projectlog` dan sinkronkan dengan Drizzle**

Run: `npm run db:migrate` (menggunakan `DATABASE_URL` Supabase Session Pooler di `.env.local`).
Expected: Migrasi selesai dengan exit `0` tanpa error SSL atau autentikasi.

- [ ] **Step 3: Verifikasi tabel & keamanan di Supabase `projectlog` melalui `supabase_mcp`**

Panggil MCP `supabase_mcp`:
1. `list_tables` (`project_id: "rtsrxaomjxidlkaqiafp"`, `schemas: ["public"]`, `verbose: true`) → pastikan ke-8 tabel (`users`, `internships`, `linked_accounts`, `sync_states`, `activities`, `draft_entries`, `reports`, `wellbeing_signals`) muncul lengkap dengan RLS aktif dan tanpa tabel `reviews`.
2. `get_advisors` (`project_id: "rtsrxaomjxidlkaqiafp"`, `type: "security"`) & `get_advisors` (`type: "performance"`) → pastikan tidak ada warning tabel `public` tanpa RLS maupun unindexed foreign key.

- [ ] **Step 4: Jalankan verifikasi akhir melawan `.env.local` lengkap & pastikan git bersih dari secret**

Run: `npm run typecheck && npm run lint && npm run test && npm run build && git status`
Expected: Seluruh test (termasuk `schema.test.ts`) lulus `0` error, `.env.local` **tidak** muncul di `git status` (ter-ignore oleh `.gitignore`).
