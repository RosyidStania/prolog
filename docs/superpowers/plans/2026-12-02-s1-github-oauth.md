# Sprint 1B — GitHub OAuth & Encrypted Token Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mengimplementasikan alur OAuth GitHub lengkap (`GET /api/oauth/github/start` & `GET /api/oauth/github/callback`), penyimpanan token terenkripsi AES-256-GCM pada `linked_accounts`, redaksi log token, serta refresh token otomatis dengan fallback `needs_relink` untuk menuntaskan `TC-S1-03`, `TC-S1-04`, `TC-S1-05`, dan `TC-S1-06`.

**Architecture:** Logika OAuth GitHub dipusatkan di `src/lib/oauth/github.ts` dengan dependency injection `fetchImpl` agar seluruh skenario token exchange, profil `/user`, dan refresh token teruji deterministik terhadap PostgreSQL nyata tanpa akses internet. Route Handlers di `src/app/api/oauth/github/*` menegakkan sesi mahasiswa via `requireUser()` dan proteksi CSRF `state` lewat cookie HTTP-only berumur 10 menit.

**Tech Stack:** Next.js 16 App Router, TypeScript, Drizzle ORM + PostgreSQL, Node `node:crypto`, AES-256-GCM (`src/lib/crypto.ts`), Vitest 5.

**Spec:** `docs/superpowers/specs/2026-12-02-s1-github-oauth-design.md`

## Global Constraints

- Scope awal OAuth GitHub wajib persis `read:user public_repo` (tanpa scope `repo` privat sebelum opt-in eksplisit, `TC-S1-04`).
- Callback dengan `state` kosong, tidak cocok, atau tanpa cookie CSRF wajib ditolak `400`/`403` dan tidak boleh menyimpan apa pun ke `linked_accounts` (`TC-S1-03`).
- `access_token` & `refresh_token` wajib terenkripsi AES-256-GCM sebelum masuk DB; log/error tidak boleh memuat plaintext token GitHub (`gho_`, `ghu_`, `ghp_`, `ghs_`, `ghr_`) (`TC-S1-05`).
- Token kedaluwarsa (`expires_at <= now + 60s`) wajib dicoba refresh otomatis; jika berhasil, perbarui ciphertext & `expires_at` di DB; jika gagal, ubah `linked_accounts.status` ke `needs_relink` (`TC-S1-06`).
- Quality gate wajib lulus penuh (`exit 0`): `npm run typecheck && npm run lint && npm run test && npm run build`.

## Review Focus

1. **Perbedaan panjang `state` pada `timingSafeEqual`:** `crypto.timingSafeEqual` melempar `RangeError` jika panjang buffer berbeda. Ekspektasi: helper `verifyOAuthState()` membandingkan panjang buffer terlebih dahulu dan mengembalikan `false` (`403`) tanpa crash `500` (diuji di Task 1 & Task 2).
2. **Pengguna membatalkan otorisasi di GitHub (`?error=access_denied`):** Callback menerima `error` tanpa `code`. Ekspektasi: cookie state dihapus, tidak ada penulisan DB, dan respons mengembalikan `400` / redirect aman ke `/onboarding?github=denied` (diuji di Task 2).
3. **Plaintext token GitHub (`ghr_` / `gho_` / `ghu_`) bocor di error log saat exchange/refresh gagal:** Ekspektasi: `redactSensitiveTokens()` meredaksi semua prefix `gh[opusr]_` termasuk `ghr_` dan diterapkan pada seluruh pesan error OAuth (diuji di Task 1).
4. **Token kedaluwarsa tanpa `refresh_token_encrypted` atau refresh ditolak GitHub (`bad_refresh_token`):** Ekspektasi: `getValidGitHubAccessToken()` menandai `linked_accounts.status = "needs_relink"` dan melempar `GitHubRelinkRequiredError` (diuji di Task 1).
5. **Env `GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET` belum diset:** Ekspektasi: melempar error konfigurasi jelas (`503`) sebelum memanggil GitHub tanpa membocorkan secret atau mengirim `client_id=undefined` (diuji di Task 2).

---

## File Map

- Modify: `src/lib/crypto.ts` — Perluas regex redaksi GitHub agar turut mencakup `ghr_` (refresh token GitHub).
- Create: `src/lib/oauth/github.ts` — `GITHUB_INITIAL_SCOPES`, `GITHUB_PRIVATE_SCOPES`, `GITHUB_STATE_COOKIE_NAME`, `GitHubOAuthConfigError`, `GitHubRelinkRequiredError`, `generateOAuthState`, `verifyOAuthState`, `buildGitHubAuthorizeUrl`, `exchangeGitHubCode`, `fetchGitHubUser`, `upsertGitHubLinkedAccount`, `getValidGitHubAccessToken`.
- Create: `src/lib/oauth/__tests__/github.test.ts` — Unit + integration test DB untuk `TC-S1-04`, `TC-S1-05` (ciphertext di DB + redaksi `gho_`/`ghu_`/`ghr_`), dan `TC-S1-06` (auto-refresh sukses & fallback `needs_relink`).
- Create: `src/app/api/oauth/github/start/route.ts` — `GET /api/oauth/github/start`.
- Create: `src/app/api/oauth/github/callback/route.ts` — `GET /api/oauth/github/callback`.
- Create: `src/app/api/oauth/github/__tests__/github-oauth-routes.test.ts` — Integration test `TC-S1-03`, `TC-S1-04`, `TC-S1-05` (end-to-end start → callback → DB terenkripsi, tolak `state` kosong/salah, tangani `access_denied`, dan missing env `503`).

---

### Task 1: Modul OAuth GitHub, Enkripsi DB, & Auto-Refresh (`src/lib/oauth/github.ts`)

**Files:**
- Modify: `src/lib/crypto.ts:58-63`
- Create: `src/lib/oauth/github.ts`
- Create: `src/lib/oauth/__tests__/github.test.ts`

**Interfaces:**
- Consumes: `encryptToken`, `decryptToken`, `redactSensitiveTokens` dari `@/lib/crypto`; `getDb`, `linkedAccounts` dari `@/db`; `and`, `eq` dari `drizzle-orm`.
- Produces:
  - `export const GITHUB_INITIAL_SCOPES = ["read:user", "public_repo"] as const`
  - `export const GITHUB_PRIVATE_SCOPES = ["read:user", "repo"] as const`
  - `export const GITHUB_STATE_COOKIE_NAME = "prolog_oauth_github_state"`
  - `export class GitHubOAuthConfigError extends Error { readonly status = 503 }`
  - `export class GitHubRelinkRequiredError extends Error { readonly status = 401 }`
  - `export function generateOAuthState(): string`
  - `export function verifyOAuthState(expected: string | undefined, actual: string | null | undefined): boolean`
  - `export function buildGitHubAuthorizeUrl(params: { state: string; includePrivateRepos?: boolean; clientId?: string; redirectUri?: string }): string`
  - `export async function exchangeGitHubCode(code: string, opts?: { fetchImpl?: typeof fetch; clientId?: string; clientSecret?: string; redirectUri?: string }): Promise<GitHubTokenResponse>`
  - `export async function fetchGitHubUser(accessToken: string, opts?: { fetchImpl?: typeof fetch }): Promise<{ id: string; login: string }>`
  - `export async function upsertGitHubLinkedAccount(params: { userId: string; providerAccountId: string; providerUsername: string; accessToken: string; refreshToken?: string | null; expiresAt?: Date | null; scopes: string[] }, dbOverride?: ReturnType<typeof getDb>)`
  - `export async function getValidGitHubAccessToken(userId: string, opts?: { db?: ReturnType<typeof getDb>; fetchImpl?: typeof fetch; nowMs?: number; clientId?: string; clientSecret?: string }): Promise<string>`

- [ ] **Step 1: Tulis failing test di `src/lib/oauth/__tests__/github.test.ts`**

Menguji:
- `TC-S1-04`: `buildGitHubAuthorizeUrl({ state, clientId, redirectUri })` menghasilkan URL `https://github.com/login/oauth/authorize` dengan `scope=read:user public_repo` (tanpa `repo` privat), sedangkan `includePrivateRepos: true` menghasilkan `read:user repo`.
- `verifyOAuthState`: cocok → `true`; beda panjang / kosong / tidak cocok → `false` (tidak pernah throw `RangeError`).
- `TC-S1-05`: `upsertGitHubLinkedAccount` menyimpan `accessTokenEncrypted` & `refreshTokenEncrypted` tanpa plaintext `gho_`/`ghu_`/`ghr_` di DB PostgreSQL, round-trip `decryptToken()` cocok, dan `redactSensitiveTokens()` meredaksi `ghr_` juga.
- `TC-S1-06` (sukses): saat `expires_at` lewat waktu, `getValidGitHubAccessToken()` memanggil endpoint refresh token GitHub, memperbarui `access_token_encrypted` + `refresh_token_encrypted` + `expires_at` di DB, dan mengembalikan token baru.
- `TC-S1-06` (gagal): saat refresh gagal (`bad_refresh_token` / HTTP 400) atau `refreshTokenEncrypted` null, status `linked_accounts` berubah ke `needs_relink` dan melempar `GitHubRelinkRequiredError` dengan pesan teredaksi.

- [ ] **Step 2: Jalankan test untuk memastikan gagal**

Run: `npm run test -- src/lib/oauth/__tests__/github.test.ts`
Expected: FAIL (`Cannot find package '@/lib/oauth/github'`)

- [ ] **Step 3: Perbarui `src/lib/crypto.ts` (tambah `ghr_`) dan implementasikan `src/lib/oauth/github.ts`**

Pada `src/lib/crypto.ts`, ubah `\b(gh[opsu]_[A-Za-z0-9_]+)\b` menjadi `\b(gh[opusr]_[A-Za-z0-9_]+)\b`. Implementasikan seluruh fungsi di `src/lib/oauth/github.ts` dengan validasi env (`GitHubOAuthConfigError`), `timingSafeEqual` dengan guard panjang buffer, upsert idempoten pada `(user_id, provider = "github")`, dan refresh buffer 60 detik.

- [ ] **Step 4: Jalankan test, typecheck, dan lint**

Run: `npm run test -- src/lib/oauth/__tests__/github.test.ts && npm run typecheck && npm run lint`
Expected: PASS (`exit 0`, `0` warnings)

- [ ] **Step 5: Commit Task 1**

```bash
git add src/lib/crypto.ts src/lib/oauth/github.ts src/lib/oauth/__tests__/github.test.ts
git commit -m "feat(oauth): add GitHub OAuth helpers, encrypted storage, and token refresh"
```

---

### Task 2: Route Handlers `/api/oauth/github/start` & `/callback` + Integration Test `TC-S1-03` – `TC-S1-05`

**Files:**
- Create: `src/app/api/oauth/github/start/route.ts`
- Create: `src/app/api/oauth/github/callback/route.ts`
- Create: `src/app/api/oauth/github/__tests__/github-oauth-routes.test.ts`

**Interfaces:**
- Consumes: `getSessionUser`, `SESSION_COOKIE_NAME` dari `@/lib/auth`; `sanitizeRedirectPath` dari `@/lib/redirect`; seluruh helper dari `@/lib/oauth/github`.
- Produces:
  - `GET /api/oauth/github/start` → `302` ke GitHub (`scope=read:user public_repo`) + `Set-Cookie: prolog_oauth_github_state=...; HttpOnly; SameSite=Lax; Max-Age=600` | `401` bila belum login | `503` bila `GITHUB_CLIENT_ID` kosong.
  - `GET /api/oauth/github/callback` → validasi `state` (`400`/`403` jika kosong/salah tanpa simpan DB), tangani `?error=access_denied`, tukar `code`, simpan token terenkripsi ke `linked_accounts`, hapus cookie state (`Max-Age=0`), redirect `302` ke `/onboarding?github=connected`.

- [ ] **Step 1: Tulis failing integration test di `src/app/api/oauth/github/__tests__/github-oauth-routes.test.ts`**

Menguji:
- `GET /api/oauth/github/start` tanpa sesi → `401`.
- `GET /api/oauth/github/start` saat `GITHUB_CLIENT_ID` kosong → `503`.
- `TC-S1-04`: `GET /api/oauth/github/start` dengan sesi valid → `302` ke `https://github.com/login/oauth/authorize?...` dengan `scope=read:user public_repo` (tanpa `repo`), cookie `prolog_oauth_github_state` (`HttpOnly`, `SameSite=Lax`) terpasang.
- `TC-S1-03`: `GET /api/oauth/github/callback` dengan `state` kosong, `state` tidak cocok, atau tanpa cookie state → ditolak `400`/`403` dan tabel `linked_accounts` tetap `0` baris untuk user tersebut.
- Review Focus #2: `GET /api/oauth/github/callback?error=access_denied&state=...` → redirect ke `/onboarding?github=denied`, cookie state terhapus (`Max-Age=0`), dan `0` baris di `linked_accounts`.
- `TC-S1-05` end-to-end: `start` → `callback` dengan mock `global.fetch` mengembalikan `gho_...` + `ghr_...` dan profil `/user` → redirect ke `/onboarding?github=connected`, cookie state terhapus, baris `linked_accounts` tersimpan terenkripsi tanpa plaintext `gho_`/`ghr_`.

- [ ] **Step 2: Jalankan test untuk memastikan gagal**

Run: `npm run test -- src/app/api/oauth/github/__tests__/github-oauth-routes.test.ts`
Expected: FAIL (`Cannot find package '@/app/api/oauth/github/start/route'`)

- [ ] **Step 3: Implementasikan `src/app/api/oauth/github/start/route.ts` dan `src/app/api/oauth/github/callback/route.ts`**

Pada `start/route.ts`: cek sesi via `request.cookies.get(SESSION_COOKIE_NAME)?.value` + `getSessionUser()`, baca opsional `?next=` (disanitasi) & `?scope=private`, buat `state` acak, simpan JSON `{ state, next }` terenkripsi/serialized pada cookie `prolog_oauth_github_state` (`httpOnly: true, sameSite: "lax", secure: prod, path: "/api/oauth/github", maxAge: 600`), lalu redirect `302`.
Pada `callback/route.ts`: cek sesi (`401`), baca `state` query & cookie state, tolak `400` jika `state` kosong dan `403` jika tidak cocok (`verifyOAuthState`), tangani `?error=`, tukar `code`, panggil `fetchGitHubUser`, simpan via `upsertGitHubLinkedAccount`, hapus cookie state (`maxAge: 0`), lalu redirect ke `next` dengan `?github=connected`.

- [ ] **Step 4: Jalankan seluruh Quality Gate (`typecheck`, `lint`, `test`, `build`)**

Run: `npm run typecheck && npm run lint && npm run test && npm run build`
Expected: PASS penuh (`exit 0`, `0` error/warning)

- [ ] **Step 5: Commit Task 2**

```bash
git add src/app/api/oauth/github/start/route.ts src/app/api/oauth/github/callback/route.ts src/app/api/oauth/github/__tests__/github-oauth-routes.test.ts
git commit -m "feat(oauth): implement GitHub OAuth start and callback route handlers"
```
