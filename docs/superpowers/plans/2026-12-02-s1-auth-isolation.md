# Sprint 1A — Student Auth & Data Isolation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mengimplementasikan autentikasi single-role mahasiswa (`scrypt` + encrypted HTTP-only cookie `prolog_session`), API `/api/auth/*`, halaman `/login` & `/register`, proteksi route Next.js 16 (`src/proxy.ts`), serta guard isolasi lintas akun & seeder 2 akun mahasiswa yang meloloskan `TC-S1-01` dan `TC-S1-02`.

**Architecture:** Autentikasi dibangun zero-dependency di `src/lib/auth.ts` memakai `node:crypto` (`scrypt` + AES-256-GCM) sehingga seragam dengan `src/lib/crypto.ts`. Route Handlers di `src/app/api/auth/*` memvalidasi input memakai Zod dan menyetel cookie `HttpOnly` `prolog_session`. Isolasi kepemilikan data ditegakkan di `src/lib/authorization.ts` (`assertOwnedByUser` + scoped read/update/delete untuk ke-6 entitas) sementara `src/proxy.ts` melindungi halaman privat di Next.js 16 tanpa menyentuh `cookies()` di luar boundary.

**Tech Stack:** Next.js 16.4.6 (App Router + `proxy.ts`), TypeScript, Drizzle ORM + PostgreSQL, Zod v4, Node `node:crypto`, Tailwind CSS v4 (M3 Expressive), Vitest 5.

**Spec:** `docs/superpowers/specs/2026-12-02-s1-auth-isolation-design.md`

## Global Constraints

- Single-role student app: tidak ada pilihan role mentor/dosen di UI, schema, maupun payload API (`TC-S1-01`).
- Password minimal 8 karakter; tidak pernah menyimpan plaintext atau mengembalikan `passwordHash` dalam respons API mana pun.
- Login gagal (email tidak ditemukan atau password salah) selalu mengembalikan `401` dengan pesan generik yang sama.
- Semua akses lintas akun pada ke-6 entitas (`internships`, `linked_accounts`, `activities`, `draft_entries`, `reports`, `wellbeing_signals`) wajib ditolak `403` atau `404` (`TC-S1-02`).
- Konvensi Next.js 16: gunakan `src/proxy.ts` (`export function proxy(request: NextRequest)`), bukan `middleware.ts`.
- UI anti-slop & aksesibilitas: target sentuh minimal `44px`, tanpa em-dash (`—`) pada teks UI, tanpa gamifikasi, mendukung Light & Dark mode.
- Quality gate wajib lulus penuh (`exit 0`): `npm run typecheck && npm run lint && npm run test && npm run build`.

## Review Focus

1. **Normalisasi email duplikat beda kapitalisasi / spasi:** `" Budi@Campus.ac.id "` dan `"budi@campus.ac.id"` harus diperlakukan sebagai akun yang sama; register duplikat mengembalikan `409`, login dengan huruf kapital tetap berhasil (diuji di Task 2).
2. **Kebocoran `passwordHash` & enumerasi akun:** Tidak ada endpoint auth yang mengembalikan `passwordHash`, dan email tidak terdaftar vs password salah menghasilkan status `401` & pesan error identik (diuji di Task 2).
3. **Token sesi corrupt, tampered, atau expired:** `verifySessionToken()` harus mengembalikan `null` tanpa throw error tak tertangani; `GET /api/auth/me` & `requireUser()` menghasilkan `401` (diuji di Task 1 & Task 2).
4. **Open redirect via `?next=` di `/login`:** `sanitizeRedirectPath()` harus menolak URL eksternal (`https://evil.test`), protocol-relative (`//evil.test`), dan fallback ke `"/"` (diuji di Task 4).
5. **Cookie sesi valid milik user yang sudah dihapus dari DB:** `getSessionUser()` dan `requireUser()` harus memverifikasi eksistensi baris di tabel `users` dan mengembalikan `null` / `401` bila baris sudah dihapus (diuji di Task 2).

---

## File Map

- Create: `src/lib/redirect.ts` — Helper client-safe `sanitizeRedirectPath()` untuk mencegah open redirect pada `?next=`.
- Create: `src/lib/auth.ts` — Password hashing `scrypt`, AES-256-GCM session token (`prolog_session`), cookie helpers, `getSessionUser()`, `requireUser()`, `UnauthorizedError`, `normalizeEmail()`.
- Create: `src/lib/__tests__/auth.test.ts` — Unit test untuk `src/lib/auth.ts` (hash/verify, token round-trip/tamper/expiry, `sanitizeRedirectPath`).
- Create: `src/app/api/auth/register/route.ts` — `POST /api/auth/register`.
- Create: `src/app/api/auth/login/route.ts` — `POST /api/auth/login`.
- Create: `src/app/api/auth/logout/route.ts` — `POST /api/auth/logout`.
- Create: `src/app/api/auth/me/route.ts` — `GET /api/auth/me`.
- Create: `src/app/api/auth/__tests__/auth-routes.test.ts` — Integration test `TC-S1-01` (register, me, logout, login benar/salah, normalisasi email, tanpa `passwordHash`, user terhapus).
- Create: `src/lib/authorization.ts` — `ForbiddenError`, `NotFoundError`, `assertOwnedByUser()`, dan scoped repository helpers untuk ke-6 entitas milik user.
- Create: `src/db/seed-isolation.ts` — Seeder idempoten 2 akun mahasiswa (`Mahasiswa A` & `Mahasiswa B`) lengkap dengan data di seluruh 6 entitas.
- Create: `src/lib/__tests__/isolation.test.ts` — Integration test `TC-S1-02` (Mahasiswa A mencoba baca & ubah ID milik Mahasiswa B pada seluruh 6 entitas → `403` / `404`, data B tidak pernah berubah).
- Create: `src/proxy.ts` — Proteksi route Next.js 16 (`proxy()`).
- Create: `src/lib/__tests__/proxy.test.ts` — Unit test untuk `src/proxy.ts` (public routes, protected redirect ke `/login?next=...`, authenticated redirect dari `/login` ke `/`).
- Create: `src/app/login/page.tsx` & `src/app/register/page.tsx` — Halaman masuk & daftar single-role mahasiswa bergaya M3 Expressive.
- Modify: `src/components/app-shell.tsx` — Tambah tombol `Keluar` (memanggil `POST /api/auth/logout` lalu redirect ke `/login`).

---

### Task 1: Modul Kriptografi Auth & Session Cookie (`src/lib/auth.ts`)

**Files:**
- Create: `src/lib/redirect.ts`
- Create: `src/lib/auth.ts`
- Create: `src/lib/__tests__/auth.test.ts`

**Interfaces:**
- Consumes: `node:crypto` (`scrypt`, `randomBytes`, `timingSafeEqual`, `createCipheriv`, `createDecipheriv`, `createHash`), `next/headers` (`cookies`), `@/db` (`getDb`, `users`), `drizzle-orm` (`eq`).
- Produces:
  - `export const SESSION_COOKIE_NAME = "prolog_session"`
  - `export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7`
  - `export type SafeUser = { id: string; name: string; email: string; timezone: string; onboardingCompletedAt: Date | null }`
  - `export class UnauthorizedError extends Error { readonly status = 401 }`
  - `export async function hashPassword(password: string): Promise<string>`
  - `export async function verifyPassword(password: string, storedHash: string): Promise<boolean>`
  - `export function createSessionToken(userId: string, opts?: { secret?: string; nowMs?: number; ttlSeconds?: number }): string`
  - `export function verifySessionToken(token: string | undefined, opts?: { secret?: string; nowMs?: number }): { userId: string; exp: number } | null`
  - `export function sanitizeRedirectPath(raw: string | null | undefined): string`
  - `export function normalizeEmail(email: string): string`
  - `export async function getSessionUser(tokenOverride?: string): Promise<SafeUser | null>`
  - `export async function requireUser(tokenOverride?: string): Promise<SafeUser>`
  - `export function buildSessionCookieOptions(maxAge?: number)`

- [ ] **Step 1: Tulis failing unit test di `src/lib/__tests__/auth.test.ts`**

```ts
import { describe, expect, it } from "vitest";
import {
  createSessionToken,
  hashPassword,
  normalizeEmail,
  verifyPassword,
  verifySessionToken,
} from "@/lib/auth";
import { sanitizeRedirectPath } from "@/lib/redirect";

const TEST_SECRET =
  "abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789";

describe("auth crypto & session primitives", () => {
  it("hashes password with random scrypt salt and verifies matching vs wrong password", async () => {
    const hashA = await hashPassword("RahasiaMagang2026!");
    const hashB = await hashPassword("RahasiaMagang2026!");

    expect(hashA).toMatch(/^scrypt\$[0-9a-f]{32}\$[0-9a-f]{128}$/);
    expect(hashA).not.toBe(hashB);
    expect(await verifyPassword("RahasiaMagang2026!", hashA)).toBe(true);
    expect(await verifyPassword("SalahPassword!", hashA)).toBe(false);
    expect(await verifyPassword("RahasiaMagang2026!", "malformed")).toBe(false);
  });

  it("creates and verifies encrypted session token, rejecting tampered or expired tokens", () => {
    const now = 1_796_000_000_000;
    const token = createSessionToken("user-uuid-1", {
      secret: TEST_SECRET,
      nowMs: now,
      ttlSeconds: 60,
    });

    expect(token).not.toContain("user-uuid-1");
    expect(verifySessionToken(token, { secret: TEST_SECRET, nowMs: now + 30_000 })).toEqual({
      userId: "user-uuid-1",
      exp: now + 60_000,
    });

    // Expired
    expect(verifySessionToken(token, { secret: TEST_SECRET, nowMs: now + 61_000 })).toBeNull();

    // Tampered
    const tampered = `${token.slice(0, -2)}AA`;
    expect(verifySessionToken(tampered, { secret: TEST_SECRET, nowMs: now + 1_000 })).toBeNull();
    expect(verifySessionToken("", { secret: TEST_SECRET })).toBeNull();
    expect(verifySessionToken(undefined, { secret: TEST_SECRET })).toBeNull();
  });

  it("normalizes email and sanitizes redirect paths against open redirects", () => {
    expect(normalizeEmail("  Budi@Campus.AC.ID ")).toBe("budi@campus.ac.id");
    expect(sanitizeRedirectPath("/mingguan")).toBe("/mingguan");
    expect(sanitizeRedirectPath("/export?from=2026-12-01")).toBe("/export?from=2026-12-01");
    expect(sanitizeRedirectPath("https://evil.example/phish")).toBe("/");
    expect(sanitizeRedirectPath("//evil.example")).toBe("/");
    expect(sanitizeRedirectPath("/\\evil.example")).toBe("/");
    expect(sanitizeRedirectPath(undefined)).toBe("/");
  });
});
```

- [ ] **Step 2: Jalankan test untuk memastikan gagal**

Run: `npm run test -- src/lib/__tests__/auth.test.ts`
Expected: FAIL (`Cannot find package '@/lib/auth'`)

- [ ] **Step 3: Implementasikan `src/lib/auth.ts`**

Gunakan `node:crypto` (`scrypt` promisified via `N: 16384, r: 8, p: 1`, `keylen: 64`, `salt: 16 bytes`, `timingSafeEqual`) dan AES-256-GCM (`iv: 12B`, `authTag: 16B`, `base64url`). Kunci AES diturunkan dari `AUTH_SECRET` (wajib minimal 32 karakter; jika 64 hex pakai langsung 32 byte, selain itu SHA-256 ke 32 byte). `getSessionUser()` membaca cookie `prolog_session` via `await cookies()` (kecuali `tokenOverride` diberikan), memverifikasi token, lalu query `users` dengan proyeksi terbatas (`id`, `name`, `email`, `timezone`, `onboardingCompletedAt` — tanpa `passwordHash`). `requireUser()` memanggil `getSessionUser()` dan melempar `UnauthorizedError` bila `null`.

- [ ] **Step 4: Jalankan test & typecheck**

Run: `npm run test -- src/lib/__tests__/auth.test.ts && npm run typecheck`
Expected: PASS (3 tests lulus, `tsc --noEmit` exit `0`)

- [ ] **Step 5: Commit Task 1**

```bash
git add src/lib/redirect.ts src/lib/auth.ts src/lib/__tests__/auth.test.ts
git commit -m "feat(auth): add scrypt password hashing and encrypted HTTP-only session helpers"
```

---

### Task 2: Route Handlers `/api/auth/*` & Integration Test `TC-S1-01`

**Files:**
- Create: `src/app/api/auth/register/route.ts`
- Create: `src/app/api/auth/login/route.ts`
- Create: `src/app/api/auth/logout/route.ts`
- Create: `src/app/api/auth/me/route.ts`
- Create: `src/app/api/auth/__tests__/auth-routes.test.ts`

**Interfaces:**
- Consumes: `hashPassword`, `verifyPassword`, `createSessionToken`, `getSessionUser`, `normalizeEmail`, `SESSION_COOKIE_NAME`, `buildSessionCookieOptions` dari `@/lib/auth`; `getDb`, `users` dari `@/db`; `zod`.
- Produces:
  - `POST /api/auth/register` → body `{ name, email, password, timezone? }` (mengabaikan/menolak field role) → `201` `{ user: SafeUser }` + `Set-Cookie: prolog_session=...` | `400` validasi | `409` email sudah terdaftar.
  - `POST /api/auth/login` → body `{ email, password }` → `200` `{ user: SafeUser }` + `Set-Cookie: prolog_session=...` | `401` `{ error: "Email atau kata sandi tidak valid." }`.
  - `POST /api/auth/logout` → `200` `{ ok: true }` + hapus cookie `prolog_session` (`maxAge: 0`).
  - `GET /api/auth/me` → `200` `{ user: SafeUser }` | `401` `{ error: "Sesi tidak valid atau telah berakhir." }`.

- [ ] **Step 1: Tulis failing integration test `TC-S1-01` di `src/app/api/auth/__tests__/auth-routes.test.ts`**

Test memanggil fungsi Route Handler `POST`/`GET` langsung terhadap PostgreSQL (`TEST_DATABASE_URL ?? DATABASE_URL`), menguji:
- Registrasi valid → `201`, cookie `prolog_session` (`HttpOnly`, `SameSite=Lax`) terpasang, body berisi `user` tanpa `passwordHash` dan tanpa `role`.
- Registrasi duplikat beda huruf besar (`"  EMAIL@..."`) → `409`.
- `GET /api/auth/me` dengan cookie dari register → `200` mengembalikan user yang sama.
- `POST /api/auth/logout` → `200` menghapus cookie (`Max-Age=0`).
- `POST /api/auth/login` dengan password salah dan dengan email tidak terdaftar → keduanya `401` dengan pesan error identik.
- `POST /api/auth/login` dengan kredensial valid (email kapital) → `200` + cookie sesi aktif baru.
- Review Focus #5: setelah baris `users` dihapus dari DB, `getSessionUser(validToken)` mengembalikan `null`.

- [ ] **Step 2: Jalankan test untuk memastikan gagal**

Run: `npm run test -- src/app/api/auth/__tests__/auth-routes.test.ts`
Expected: FAIL (`Cannot find package '@/app/api/auth/register/route'`)

- [ ] **Step 3: Implementasikan ke-4 Route Handlers di `src/app/api/auth/*/route.ts`**

Gunakan validasi Zod (`name` 2..100 char, `email` valid, `password` min 8 char max 128 char). Pada `GET /api/auth/me`, terima cookie dari header `request.cookies.get(SESSION_COOKIE_NAME)?.value` (dengan fallback `getSessionUser()`) agar mudah diuji secara deterministik baik lewat HTTP maupun unit invocation di Vitest. Pastikan `passwordHash` tidak pernah masuk respons.

- [ ] **Step 4: Jalankan test & typecheck**

Run: `npm run test -- src/app/api/auth/__tests__/auth-routes.test.ts && npm run typecheck`
Expected: PASS (semua test `TC-S1-01` lulus, `tsc --noEmit` exit `0`)

- [ ] **Step 5: Commit Task 2**

```bash
git add src/app/api/auth/register/route.ts src/app/api/auth/login/route.ts src/app/api/auth/logout/route.ts src/app/api/auth/me/route.ts src/app/api/auth/__tests__/auth-routes.test.ts
git commit -m "feat(auth): implement student auth route handlers and TC-S1-01 tests"
```

---

### Task 3: Guard Kepemilikan Data 6 Entitas (`src/lib/authorization.ts`), Seeder 2 Akun (`src/db/seed-isolation.ts`), & Integration Test `TC-S1-02`

**Files:**
- Create: `src/lib/authorization.ts`
- Create: `src/db/seed-isolation.ts`
- Create: `src/lib/__tests__/isolation.test.ts`

**Interfaces:**
- Consumes: `getDb`, `users`, `internships`, `linkedAccounts`, `activities`, `draftEntries`, `reports`, `wellbeingSignals` dari `@/db`; `hashPassword` dari `@/lib/auth`; `encryptToken` dari `@/lib/crypto`.
- Produces:
  - `export class ForbiddenError extends Error { readonly status = 403 }`
  - `export class NotFoundError extends Error { readonly status = 404 }`
  - `export function assertOwnedByUser(ownerUserId: string, sessionUserId: string): void`
  - `export type OwnedEntityName = "internships" | "linked_accounts" | "activities" | "draft_entries" | "reports" | "wellbeing_signals"`
  - `export async function findOwnedRecordById(entity: OwnedEntityName, recordId: string, sessionUserId: string, db?: ...)` (melempar `NotFoundError` 404 bila tidak ditemukan untuk `sessionUserId`)
  - `export async function updateOwnedRecordTitleOrField(...)` / `export async function assertCanMutateOwnedRecord(entity: OwnedEntityName, recordId: string, sessionUserId: string, db?: ...)` (memeriksa eksistensi & melempar `ForbiddenError` 403 jika milik user lain atau `NotFoundError` 404 jika tidak ada)
  - `export async function seedIsolationFixtures(db?: ...)` di `src/db/seed-isolation.ts` (seeder idempoten 2 akun mahasiswa `mahasiswa-a@prolog.test` & `mahasiswa-b@prolog.test` dengan 1 baris pada tiap 6 entitas untuk kedua akun, sekaligus dapat dijalankan via `npx tsx src/db/seed-isolation.ts`).

- [ ] **Step 1: Tulis failing integration test `TC-S1-02` di `src/lib/__tests__/isolation.test.ts`**

Test menjalankan `seedIsolationFixtures()` (dengan cleanup akun uji terisolasi di `afterAll` atau memakai email unik per run), lalu memverifikasi:
- `assertOwnedByUser(userA.id, userA.id)` tidak melempar error; `assertOwnedByUser(userB.id, userA.id)` melempar `ForbiddenError` (`status === 403`).
- Untuk seluruh 6 entitas (`internships`, `linked_accounts`, `activities`, `draft_entries`, `reports`, `wellbeing_signals`):
  - Mahasiswa A berhasil membaca record miliknya sendiri via `findOwnedRecordById`.
  - Mahasiswa A mencoba membaca record milik Mahasiswa B via `findOwnedRecordById` → ditolak dengan `NotFoundError` (`404`).
  - Mahasiswa A mencoba memodifikasi/menghapus record milik Mahasiswa B via `assertCanMutateOwnedRecord` → ditolak dengan `ForbiddenError` (`403`) dan data Mahasiswa B di DB tidak berubah sedikit pun.

- [ ] **Step 2: Jalankan test untuk memastikan gagal**

Run: `npm run test -- src/lib/__tests__/isolation.test.ts`
Expected: FAIL (`Cannot find package '@/lib/authorization'`)

- [ ] **Step 3: Implementasikan `src/lib/authorization.ts` dan `src/db/seed-isolation.ts`**

Pada `src/lib/authorization.ts`, petakan 6 tabel Drizzle secara type-safe (`internships`, `linkedAccounts`, `activities`, `draftEntries`, `reports`, `wellbeingSignals`), terapkan `and(eq(table.id, recordId), eq(table.userId, sessionUserId))` untuk read scoped (`NotFoundError` 404), dan cek kepemilikan eksplisit via `assertOwnedByUser(row.userId, sessionUserId)` pada `assertCanMutateOwnedRecord` (`ForbiddenError` 403 jika ada namun milik user lain, `NotFoundError` 404 jika tidak ada). Pada `src/db/seed-isolation.ts`, buat fungsi `seedIsolationFixtures` yang menyisipkan 2 mahasiswa beserta 6 entitas masing-masing (token OAuth di `linked_accounts` dienkripsi memakai `encryptToken()`), dan dukung eksekusi CLI bila dijalankan langsung.

- [ ] **Step 4: Jalankan test & typecheck**

Run: `npm run test -- src/lib/__tests__/isolation.test.ts && npm run typecheck`
Expected: PASS (semua 6 entitas terverifikasi terisolasi, `tsc --noEmit` exit `0`)

- [ ] **Step 5: Commit Task 3**

```bash
git add src/lib/authorization.ts src/db/seed-isolation.ts src/lib/__tests__/isolation.test.ts
git commit -m "feat(security): add 6-entity user ownership guards, isolation seeder, and TC-S1-02 tests"
```

---

### Task 4: Proteksi Route Next.js 16 (`src/proxy.ts`), Halaman `/login` & `/register`, & Tombol Keluar di `AppShell`

**Files:**
- Create: `src/proxy.ts`
- Create: `src/lib/__tests__/proxy.test.ts`
- Create: `src/app/login/page.tsx`
- Create: `src/app/register/page.tsx`
- Modify: `src/components/app-shell.tsx`

**Interfaces:**
- Consumes: `SESSION_COOKIE_NAME`, `verifySessionToken` dari `@/lib/auth`; `sanitizeRedirectPath` dari `@/lib/redirect` (client-safe); `ThemeToggle` dari `@/components/theme-toggle`; `POST /api/auth/login`, `POST /api/auth/register`, `POST /api/auth/logout`.
- Produces:
  - `export function proxy(request: NextRequest): NextResponse` + `export const config` di `src/proxy.ts`.
  - Halaman `/login` dan `/register` (single-role mahasiswa, M3 Expressive, `min-h-[44px]`, tanpa em-dash slop, menampilkan pesan error validasi jelas).
  - Tombol `Keluar` di `AppShell` yang memanggil `POST /api/auth/logout` dan mengarahkan ke `/login`.

- [ ] **Step 1: Tulis failing unit test untuk `src/proxy.ts` di `src/lib/__tests__/proxy.test.ts`**

Test memanggil `proxy(new NextRequest(...))` untuk kasus:
- Request anonim ke `/` dan `/mingguan` → redirect `307` ke `/login?next=%2F` dan `/login?next=%2Fmingguan`.
- Request anonim ke `/login`, `/register`, `/dev/tokens`, `/api/health`, `/api/auth/login` → lolos (`200` / `NextResponse.next()`).
- Request dengan cookie `prolog_session` valid ke `/` → lolos.
- Request dengan cookie `prolog_session` valid ke `/login` atau `/register` → redirect ke `/`.
- Request dengan cookie `prolog_session` tampered/expired ke `/` → redirect ke `/login`.

- [ ] **Step 2: Jalankan test untuk memastikan gagal**

Run: `npm run test -- src/lib/__tests__/proxy.test.ts`
Expected: FAIL (`Cannot find package '@/proxy'`)

- [ ] **Step 3: Implementasikan `src/proxy.ts`, `/login`, `/register`, dan tombol `Keluar` di `src/components/app-shell.tsx`**

- `src/proxy.ts`: Cek cookie `prolog_session` dengan `verifySessionToken`. Route publik: `/login`, `/register`, `/dev/tokens`, `/api/health`, `/api/auth/*`. Matcher mengecualikan `_next/static`, `_next/image`, `favicon.ico`.
- `src/app/login/page.tsx` & `src/app/register/page.tsx`: Form client component rapi bergaya M3 Expressive (`surface-low`, `radius-card`, `min-h-[44px]`, `<ThemeToggle />` di pojok kanan atas, tanpa pilihan role mentor, tanpa em-dash). Login menghormati `?next=` yang disanitasi oleh `sanitizeRedirectPath`; Register mengarahkan ke `/onboarding` setelah sukses.
- `src/components/app-shell.tsx`: Tambahkan tombol `Keluar` (`min-h-[44px]`) di sidebar footer dan mobile header (ikon `LogOut` dari `lucide-react`) yang memanggil `fetch("/api/auth/logout", { method: "POST" })` lalu `router.push("/login")` + `router.refresh()`.

- [ ] **Step 4: Jalankan seluruh Quality Gate (`typecheck`, `lint`, `test`, `build`)**

Run: `npm run typecheck && npm run lint && npm run test && npm run build`
Expected: PASS penuh (`exit 0` pada keempat perintah, `0` error/warning)

- [ ] **Step 5: Commit Task 4**

```bash
git add src/proxy.ts src/lib/__tests__/proxy.test.ts src/app/login/page.tsx src/app/register/page.tsx src/components/app-shell.tsx
git commit -m "feat(auth): add Next.js 16 route proxy, /login & /register pages, and logout button"
```
