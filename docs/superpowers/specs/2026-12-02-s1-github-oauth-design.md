# Desain Sprint 1 Tahap 1B — OAuth GitHub & Enkripsi Token (`TC-S1-03` – `TC-S1-06`)

## 1. Intent & Mengapa (Why)
Menghubungkan akun GitHub mahasiswa ke **Prolog** secara aman dengan proteksi CSRF `state`, prinsip *least privilege* (scope awal hanya `read:user public_repo` tanpa akses repo privat), enkripsi token AES-256-GCM di PostgreSQL, redaksi token di log, serta refresh token otomatis dengan fallback `needs_relink` saat kedaluwarsa.

## 2. Goals, Non-Goals, & Anti-Goals
- **Goals:**
  - `src/lib/oauth/github.ts`: pembuat URL otorisasi (`read:user public_repo`, opsional `repo` hanya saat opt-in eksplisit), pertukaran `code` ke token, pengambilan profil GitHub (`/user`), penyimpanan terenkripsi AES-256-GCM ke `linked_accounts`, serta `getValidGitHubAccessToken()` dengan auto-refresh dan fallback `needs_relink`.
  - `GET /api/oauth/github/start`: mewajibkan sesi mahasiswa (`requireUser()`), menyetel cookie HTTP-only CSRF `prolog_oauth_github_state` (`SameSite=Lax`, TTL 10 menit), lalu redirect ke GitHub.
  - `GET /api/oauth/github/callback`: mewajibkan sesi mahasiswa, memverifikasi CSRF `state` secara *constant-time* (`400`/`403` jika kosong/tidak cocok tanpa menyentuh DB), menukar `code`, menyimpan token terenkripsi, membersihkan cookie `state`, lalu redirect kembali ke halaman tujuan aman (`sanitizeRedirectPath`).
  - Integration test lengkap untuk `TC-S1-03`, `TC-S1-04`, `TC-S1-05` (cek DB + redaksi log), dan `TC-S1-06`.
- **Non-Goals:**
  - Belum membangun UI onboarding 3 langkah atau UI allowlist repo privat (Tahap 1D).
  - Belum membangun connector commits/PR/issues (Sprint 2).
- **Anti-Goals:**
  - Meminta scope `repo` privat pada alur OAuth awal sebelum opt-in (`TC-S1-04`).
  - Menyimpan plaintext `gho_`/`ghu_`/`ghr_` di database atau mencetaknya ke log/error (`TC-S1-05`).
  - Menerima callback tanpa verifikasi `state` yang cocok dengan cookie HTTP-only (`TC-S1-03`).

## 3. Approach (Single Sensible Path)
Zero-dependency native `fetch` + `node:crypto` (`timingSafeEqual` & `randomBytes`) yang langsung memakai `encryptToken`/`decryptToken`/`redactSensitiveTokens` dari `src/lib/crypto.ts` dan `requireUser()` dari `src/lib/auth.ts`. Library OAuth generik (seperti NextAuth) tidak dipakai karena akan bertabrakan dengan sesi single-role mahasiswa dan skema enkripsi token terpisah pada `linked_accounts`.

## 4. Keputusan Teknis Builder
- **Cookie CSRF State (`prolog_oauth_github_state`):** JSON `{ state, next, includePrivate }` atau `state` 32-byte hex + metadata redirect aman (`sanitizeRedirectPath`) di cookie `HttpOnly`, `SameSite=Lax`, `path: "/api/oauth/github"`, `maxAge: 600`.
- **Redaksi Token:** Memastikan pola `ghr_` (GitHub refresh token) juga ikut teredaksi di `redactSensitiveTokens()` selain `gho_`/`ghu_`/`ghp_`/`ghs_`.
- **Refresh Buffer:** Menganggap token kedaluwarsa jika `expiresAt` berada dalam 60 detik dari `now` agar tidak gagal di tengah request API GitHub.
