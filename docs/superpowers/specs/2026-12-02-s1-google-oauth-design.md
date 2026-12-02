# Desain Sprint 1 Tahap 1C — OAuth Google (Tanpa Gmail) (`TC-S1-07` & `TC-S1-08`)

## 1. Intent & Mengapa (Why)
Menghubungkan akun Google mahasiswa ke **Prolog** untuk akses metadata Calendar & Drive tanpa pernah meminta izin Gmail (`gmail.*`) maupun Docs/Sheets di awal, menyimpan token terenkripsi AES-256-GCM di `linked_accounts`, serta menangani kedaluwarsa / `invalid_grant` (mis. batas 7 hari Google OAuth Testing mode) menjadi status `needs_relink` (`'Perlu taut ulang'`).

## 2. Goals, Non-Goals, & Anti-Goals
- **Goals:**
  - `src/lib/oauth/google.ts`: `GOOGLE_INITIAL_SCOPES` (`openid`, `email`, `profile`, `calendar.readonly`, `drive.metadata.readonly`), `GOOGLE_EXPORT_SCOPES` (siap untuk Sprint 4 incremental re-consent), `buildGoogleAuthorizeUrl()` (`access_type=offline`, `prompt=consent`, `include_granted_scopes=true`, `response_type=code`), `exchangeGoogleCode()`, `fetchGoogleUserInfo()`, `upsertGoogleLinkedAccount()`, dan `getValidGoogleAccessToken()` dengan auto-refresh, guard rotasi konkuren, short-circuit `needs_relink`, serta penanganan `invalid_grant`.
  - `GET /api/oauth/google/start` & `GET /api/oauth/google/callback`: proteksi sesi mahasiswa, fail-fast `503` saat `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET` kosong, cookie HTTP-only CSRF `prolog_oauth_google_state` terikat `userId` (`timingSafeEqual`), penanganan `access_denied`, dan pembersihan cookie `Max-Age=0`.
  - Menghubungkan tombol **"Tautkan Google"** dan status koneksi (`Terhubung`, `Perlu taut ulang` warna `error-container`, `Belum ditaut`) di kartu Langkah 3 `src/app/onboarding/page.tsx`.
  - Integration test lengkap untuk `TC-S1-07` dan `TC-S1-08`.
- **Non-Goals:**
  - Belum membangun connector Google Calendar / Drive (Sprint 2) atau export Docs/Sheets (Sprint 4).
  - Belum membangun wizard 3 langkah penuh + tombol `Lewati dulu` + unlink undo toast (Tahap 1D).
- **Anti-Goals:**
  - Meminta scope `gmail.*` dalam kondisi apa pun (`TC-S1-07`).
  - Meminta scope `documents` atau `spreadsheets` pada alur OAuth awal (`TC-S1-07`).
  - Menyimpan plaintext `ya29.` / `1//` di DB atau membocorkannya di pesan error/log.

## 3. Approach (Single Sensible Path)
Native `fetch` + `node:crypto` (`verifyOAuthState`, `generateOAuthState` dibagikan atau seragam dengan `src/lib/oauth/github.ts`), memakai `encryptToken`/`decryptToken`/`redactSensitiveTokens` dari `src/lib/crypto.ts` dan `getSessionUser()` dari `src/lib/auth.ts`.

## 4. Keputusan Teknis Builder
- **Preserve Existing `refresh_token` pada Re-link / Refresh:** Google kadang tidak mengembalikan `refresh_token` baru pada refresh response (hanya `access_token` + `expires_in`), sehingga `getValidGoogleAccessToken()` dan `upsertGoogleLinkedAccount()` mempertahankan `refresh_token_encrypted` yang sudah ada bila respons tidak menyertakan `refresh_token` baru.
- **Konstruksi `redirect_uri` Aman:** Memakai `new URL("/api/oauth/google/callback", NEXT_PUBLIC_APP_URL)` agar tidak terjadi double-slash bila `NEXT_PUBLIC_APP_URL` diakhiri `/`.
- **Pemisahan Error 5xx vs `invalid_grant`:** Hanya `invalid_grant` / error permanen OAuth 4xx yang mengubah status ke `needs_relink`; error 5xx / jaringan sementara dilempar teredaksi tanpa merusak status `connected`.
