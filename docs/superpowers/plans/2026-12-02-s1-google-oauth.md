# Sprint 1C — Google OAuth (No Gmail) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mengimplementasikan alur OAuth Google lengkap (`GET /api/oauth/google/start` & `GET /api/oauth/google/callback`), enkripsi token AES-256-GCM pada `linked_accounts`, auto-refresh + penanganan `invalid_grant` ke `needs_relink`, serta tombol aktif **"Tautkan Google"** di `/onboarding` untuk menuntaskan `TC-S1-07` dan `TC-S1-08`.

**Architecture:** Modul `src/lib/oauth/google.ts` mengelola pembuatan URL OAuth Google (`access_type=offline`, `prompt=consent`, `include_granted_scopes=true`), pertukaran `code`, pengambilan profil OIDC `/userinfo`, penyimpanan terenkripsi AES-256-GCM, dan `getValidGoogleAccessToken()` dengan dependency injection `fetchImpl`/`db`/`nowMs`. Route Handlers di `src/app/api/oauth/google/*` menegakkan sesi mahasiswa dan CSRF cookie terikat `userId`, dan `src/app/onboarding/page.tsx` menampilkan tombol tautan & status `Perlu taut ulang` dengan warna `error-container`.

**Tech Stack:** Next.js 16 App Router, TypeScript, Drizzle ORM + PostgreSQL, Node `node:crypto`, AES-256-GCM (`src/lib/crypto.ts`), Vitest 5.

**Spec:** `docs/superpowers/specs/2026-12-02-s1-google-oauth-design.md`

## Global Constraints

- Scope awal Google OAuth wajib persis: `openid email profile https://www.googleapis.com/auth/calendar.readonly https://www.googleapis.com/auth/drive.metadata.readonly` (`TC-S1-07`).
- Nol scope `gmail.*` dan tanpa Docs/Sheets pada alur OAuth awal (`TC-S1-07`).
- Parameter wajib URL OAuth Google: `access_type=offline`, `prompt=consent`, `include_granted_scopes=true`, `response_type=code`.
- Error `invalid_grant` (atau `refresh_token` kosong saat kedaluwarsa) wajib mengubah `linked_accounts.status` menjadi `needs_relink` dan UI menampilkan `'Perlu taut ulang'` dengan peran warna `error-container` (`TC-S1-08`).
- Plaintext token Google (`ya29.*`, `1//*`) tidak pernah disimpan di DB atau bocor ke error/log.
- Quality gate wajib lulus penuh (`exit 0`): `npm run typecheck && npm run lint && npm run test && npm run build`.

## Review Focus

1. **Google refresh response tidak mengirim ulang `refresh_token`:** Berbeda dengan beberapa provider, Google hampir selalu hanya mengembalikan `access_token` + `expires_in` saat `grant_type=refresh_token`. Ekspektasi: `refresh_token_encrypted` yang lama dipertahankan di DB (tidak ditimpa `null`) saat `payload.refresh_token` absen (diuji di Task 1).
2. **`invalid_grant` pada HTTP 400 vs error jaringan/5xx sementara:** Google mengembalikan HTTP `400` `{ error: "invalid_grant" }` saat refresh token dicabut atau melewati batas 7 hari Testing mode. Ekspektasi: `invalid_grant` mengubah status ke `needs_relink` + melempar `GoogleRelinkRequiredError` teredaksi, sedangkan `503` sementara mempertahankan status `connected` (diuji di Task 1).
3. **Pengguna lintas akun memakai ulang cookie `prolog_oauth_google_state` di browser bersama:** Ekspektasi: cookie state terikat `userId`; callback dengan sesi user berbeda ditolak `403` dan cookie dihapus tanpa menulis DB (diuji di Task 2).
4. **Kebocoran token Google (`ya29.` / `1//`) pada error description:** Ekspektasi: semua error dari Google OAuth / userinfo / refresh melewati `redactSensitiveTokens()` (diuji di Task 1).
5. **Env `GOOGLE_CLIENT_ID` atau `GOOGLE_CLIENT_SECRET` belum diset:** Ekspektasi: `GET /api/oauth/google/start` gagal cepat `503` sebelum redirect ke Google (diuji di Task 2).

---

## File Map

- Create: `src/lib/oauth/google.ts` — `GOOGLE_INITIAL_SCOPES`, `GOOGLE_EXPORT_SCOPES`, `GOOGLE_STATE_COOKIE_NAME`, `GoogleOAuthConfigError`, `GoogleRelinkRequiredError`, `assertGoogleOAuthConfigured`, `buildGoogleAuthorizeUrl`, `exchangeGoogleCode`, `fetchGoogleUserInfo`, `upsertGoogleLinkedAccount`, `getValidGoogleAccessToken`.
- Create: `src/lib/oauth/__tests__/google.test.ts` — Unit + integration test DB untuk `TC-S1-07` & `TC-S1-08`.
- Create: `src/app/api/oauth/google/start/route.ts` — `GET /api/oauth/google/start`.
- Create: `src/app/api/oauth/google/callback/route.ts` — `GET /api/oauth/google/callback`.
- Create: `src/app/api/oauth/google/__tests__/google-oauth-routes.test.ts` — Integration test Route Handlers Google (`TC-S1-07`, CSRF `state` + `userId`, `access_denied`, missing env `503`, enkripsi DB).
- Modify: `src/app/onboarding/page.tsx` — Aktifkan tombol **"Tautkan Google"** dan badge status (`Terhubung`, `Perlu taut ulang`, `Belum ditaut`) + notifikasi `?google=connected|denied`.

---

### Task 1: Modul OAuth Google, Enkripsi DB, & Penanganan `invalid_grant` (`src/lib/oauth/google.ts`)

**Files:**
- Create: `src/lib/oauth/google.ts`
- Create: `src/lib/oauth/__tests__/google.test.ts`

**Interfaces:**
- Consumes: `encryptToken`, `decryptToken`, `redactSensitiveTokens` dari `@/lib/crypto`; `getDb`, `linkedAccounts` dari `@/db`; `and`, `eq` dari `drizzle-orm`.
- Produces:
  - `export const GOOGLE_INITIAL_SCOPES = ["openid", "email", "profile", "https://www.googleapis.com/auth/calendar.readonly", "https://www.googleapis.com/auth/drive.metadata.readonly"] as const`
  - `export const GOOGLE_EXPORT_SCOPES = [...GOOGLE_INITIAL_SCOPES, "https://www.googleapis.com/auth/documents", "https://www.googleapis.com/auth/spreadsheets"] as const`
  - `export const GOOGLE_STATE_COOKIE_NAME = "prolog_oauth_google_state"`
  - `export class GoogleOAuthConfigError extends Error { readonly status = 503 }`
  - `export class GoogleRelinkRequiredError extends Error { readonly status = 401 }`
  - `export function assertGoogleOAuthConfigured(opts?: { clientId?: string; clientSecret?: string }): void`
  - `export function buildGoogleAuthorizeUrl(params: { state: string; includeExportScopes?: boolean; clientId?: string; redirectUri?: string }): string`
  - `export async function exchangeGoogleCode(code: string, opts?: { fetchImpl?: typeof fetch; clientId?: string; clientSecret?: string; redirectUri?: string; nowMs?: number }): Promise<GoogleTokenResponse>`
  - `export async function fetchGoogleUserInfo(accessToken: string, opts?: { fetchImpl?: typeof fetch }): Promise<{ sub: string; email: string }>`
  - `export async function upsertGoogleLinkedAccount(params: { userId: string; providerAccountId: string; providerUsername: string; accessToken: string; refreshToken?: string | null; expiresAt?: Date | null; scopes: string[] }, dbOverride?: ReturnType<typeof getDb>)`
  - `export async function getValidGoogleAccessToken(userId: string, opts?: { db?: ReturnType<typeof getDb>; fetchImpl?: typeof fetch; nowMs?: number; clientId?: string; clientSecret?: string }): Promise<string>`

- [ ] **Step 1: Tulis failing test di `src/lib/oauth/__tests__/google.test.ts`**

Menguji:
- `TC-S1-07`: `buildGoogleAuthorizeUrl` mengirim `access_type=offline`, `prompt=consent`, `include_granted_scopes=true`, `response_type=code`, scope persis `openid email profile https://www.googleapis.com/auth/calendar.readonly https://www.googleapis.com/auth/drive.metadata.readonly`, **nol** `gmail`, **nol** `documents`/`spreadsheets` di awal (dan menyertakan `documents`/`spreadsheets` hanya saat `includeExportScopes: true`).
- Enkripsi AES-256-GCM: `upsertGoogleLinkedAccount` menyimpan `ya29.*` & `1//*` terenkripsi tanpa plaintext di DB, dan mempertahankan `refresh_token_encrypted` lama saat re-upsert tanpa `refreshToken` baru.
- Auto-refresh sukses: `getValidGoogleAccessToken` me-refresh token kedaluwarsa, memperbarui `access_token_encrypted` & `expires_at`, serta mempertahankan `refresh_token_encrypted` saat Google tidak mengembalikan `refresh_token` baru (Review Focus #1).
- `TC-S1-08`: saat Google mengembalikan HTTP `400` `{ error: "invalid_grant" }` (dengan token di `error_description`), status berubah ke `needs_relink`, error teredaksi tanpa plaintext `ya29.`/`1//`, panggilan berikutnya short-circuit tanpa memanggil `fetch`, dan error `503` sementara mempertahankan status `connected`.

- [ ] **Step 2: Jalankan test untuk memastikan gagal**

Run: `npm run test -- src/lib/oauth/__tests__/google.test.ts`
Expected: FAIL (`Cannot find package '@/lib/oauth/google'`)

- [ ] **Step 3: Implementasikan `src/lib/oauth/google.ts`**

Endpoint Google:
- Authorize: `https://accounts.google.com/o/oauth2/v2/auth`
- Token: `https://oauth2.googleapis.com/token` (form-urlencoded `application/x-www-form-urlencoded`)
- Userinfo: `https://openidconnect.googleapis.com/v1/userinfo`
Gunakan `new URL("/api/oauth/google/callback", process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").toString()` sebagai default `redirectUri`, refresh buffer 60 detik, dan guard rotasi konkuren pada `markGoogleNeedsRelink()`.

- [ ] **Step 4: Jalankan test, typecheck, dan lint**

Run: `npm run test -- src/lib/oauth/__tests__/google.test.ts && npm run typecheck && npm run lint`
Expected: PASS (`exit 0`, `0` warnings)

- [ ] **Step 5: Commit Task 1**

```bash
git add src/lib/oauth/google.ts src/lib/oauth/__tests__/google.test.ts
git commit -m "feat(oauth): add Google OAuth helpers, encryption, and invalid_grant relink handling"
```

---

### Task 2: Route Handlers `/api/oauth/google/start` & `/callback`, UI Onboarding, & Integration Test (`TC-S1-07`)

**Files:**
- Create: `src/app/api/oauth/google/start/route.ts`
- Create: `src/app/api/oauth/google/callback/route.ts`
- Create: `src/app/api/oauth/google/__tests__/google-oauth-routes.test.ts`
- Modify: `src/app/onboarding/page.tsx`

**Interfaces:**
- Consumes: `getSessionUser`, `SESSION_COOKIE_NAME` dari `@/lib/auth`; `generateOAuthState`, `verifyOAuthState` dari `@/lib/oauth/github`; `sanitizeRedirectPath` dari `@/lib/redirect`; seluruh helper dari `@/lib/oauth/google`.
- Produces:
  - `GET /api/oauth/google/start` → `302` ke Google (`access_type=offline`, `prompt=consent`, `include_granted_scopes=true`, tanpa `gmail.*`) + cookie `prolog_oauth_google_state` (`HttpOnly`, `SameSite=Lax`, terikat `userId`) | `401` | `503`.
  - `GET /api/oauth/google/callback` → verifikasi `state` + `userId`, tangani `access_denied`, tukar `code`, simpan terenkripsi ke `linked_accounts(provider="google")`, hapus cookie state, redirect `302` ke `/onboarding?google=connected`.
  - UI kartu Langkah 3 di `src/app/onboarding/page.tsx` dengan tombol **"Tautkan Google"** dan badge status `Terhubung`, `Perlu taut ulang` (`bg-error-container text-on-error-container`), atau `Belum ditaut`.

- [ ] **Step 1: Tulis failing integration test di `src/app/api/oauth/google/__tests__/google-oauth-routes.test.ts`**

Menguji:
- `401` anonim dan `503` saat `GOOGLE_CLIENT_ID` atau `GOOGLE_CLIENT_SECRET` kosong.
- `TC-S1-07`: `GET /api/oauth/google/start` menghasilkan `302` ke `https://accounts.google.com/o/oauth2/v2/auth` dengan `access_type=offline`, `prompt=consent`, `include_granted_scopes=true`, scope `openid email profile https://www.googleapis.com/auth/calendar.readonly https://www.googleapis.com/auth/drive.metadata.readonly`, nol `gmail`, nol Docs/Sheets.
- Penolakan CSRF `state` kosong (`400`), salah (`403`), lintas `userId` (`403`), dan `access_denied` (`302` ke `?google=denied`, `0` baris di DB).
- Alur end-to-end `start` → `callback` dengan mock `globalThis.fetch` menyimpan token `ya29.*` & `1//*` terenkripsi ke `linked_accounts(provider="google")` dan menghapus cookie state.

- [ ] **Step 2: Jalankan test untuk memastikan gagal**

Run: `npm run test -- src/app/api/oauth/google/__tests__/google-oauth-routes.test.ts`
Expected: FAIL (`Cannot find package '@/app/api/oauth/google/start/route'`)

- [ ] **Step 3: Implementasikan `/api/oauth/google/start`, `/api/oauth/google/callback`, dan perbarui kartu Langkah 3 di `src/app/onboarding/page.tsx`**

Ikuti pola keamanan yang identik dengan `/api/oauth/github/*`, dan pada `src/app/onboarding/page.tsx` tampilkan notifikasi `?google=connected|denied`, badge status Google (`Terhubung: <email>`, `Perlu taut ulang` dengan `bg-error-container text-on-error-container`, `Belum ditaut`), serta tombol `<a href="/api/oauth/google/start?next=/onboarding">`.

- [ ] **Step 4: Jalankan seluruh Quality Gate (`typecheck`, `lint`, `test`, `build`)**

Run: `npm run typecheck && npm run lint && npm run test && npm run build`
Expected: PASS penuh (`exit 0`, `0` error/warning)

- [ ] **Step 5: Commit Task 2**

```bash
git add src/app/api/oauth/google/start/route.ts src/app/api/oauth/google/callback/route.ts src/app/api/oauth/google/__tests__/google-oauth-routes.test.ts src/app/onboarding/page.tsx
git commit -m "feat(oauth): implement Google OAuth routes and wire onboarding connect button"
```
