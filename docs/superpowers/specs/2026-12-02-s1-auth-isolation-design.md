# Desain Sprint 1 Tahap 1A — Auth Mahasiswa & Isolasi Data (`TC-S1-01` & `TC-S1-02`)

## 1. Intent & Mengapa (Why)
Membangun lapisan autentikasi single-role mahasiswa dan isolasi kepemilikan data ketat di **Prolog** agar setiap mahasiswa memiliki sesi terenkripsi sendiri dan secara teknis mustahil membaca atau mengubah data milik mahasiswa lain pada seluruh 6 entitas inti sebelum masuk ke integrasi OAuth GitHub & Google (Tahap 1B–1C).

## 2. Goals, Non-Goals, & Anti-Goals
- **Goals:**
  - Modul autentikasi `src/lib/auth.ts`: password hashing `scrypt` (`node:crypto` + random salt 16-byte + `timingSafeEqual`), enkripsi/dekripsi session cookie HTTP-only `prolog_session` (AES-256-GCM memakai `AUTH_SECRET`, TTL 7 hari, `HttpOnly`, `SameSite=Lax`, `Secure` di production), dan helper `requireUser()` (melempar/mengembalikan `401` bila sesi tidak valid).
  - Route Handlers: `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`, dan `GET /api/auth/me` dengan validasi Zod dan normalisasi email (`trim().toLowerCase()`).
  - Halaman UI `/login` dan `/register` bergaya M3 Expressive (target sentuh >= `44px`, tanpa pilihan role mentor/dosen, mendukung Light & Dark mode, serta tombol keluar/status akun di `AppShell`).
  - Guard kepemilikan data `assertOwnedByUser` dan scoped Data Access Layer (`src/lib/authorization.ts`) untuk ke-6 entitas milik user (`internships`, `linked_accounts`, `activities`, `draft_entries`, `reports`, `wellbeing_signals`), mengembalikan `403` / `404` pada akses lintas akun.
  - Seeder 2 akun mahasiswa (`src/db/seed-isolation.ts`) beserta integration test otomatis untuk `TC-S1-01` dan `TC-S1-02`.
  - Proteksi navigasi Next.js 16 via `src/proxy.ts` (mengalihkan pengguna belum login pada `/`, `/onboarding`, `/mingguan`, `/export`, `/pengaturan` ke `/login`, sambil membiarkan `/login`, `/register`, `/dev/tokens`, `/api/health`, `/api/auth/*` tetap terbuka).
- **Non-Goals:**
  - Belum mengimplementasikan OAuth GitHub, OAuth Google, onboarding wizard 3 langkah, atau allowlist repo (Tahap 1B–1D).
  - Belum mengimplementasikan reset password lewat email atau verifikasi email.
- **Anti-Goals:**
  - Menyertakan pilihan role mentor/dosen di form registrasi atau payload API (`TC-S1-01`).
  - Membocorkan informasi apakah email terdaftar atau tidak pada respons gagal login (selalu pesan generik `401` untuk email/password salah), atau mengembalikan `passwordHash` pada respons API mana pun.
  - Membiarkan satu pun query/mutasi entitas mengambil data hanya berdasarkan `id` tanpa memverifikasi `user_id === sessionUser.id` (`TC-S1-02`).

## 3. Constraints
- **Next.js 16 (`cacheComponents: true`):** File proteksi route wajib bernama `src/proxy.ts` (`export function proxy(request: NextRequest)`), bukan `middleware.ts` yang sudah deprecated. Pembacaan `cookies()` dilakukan di Route Handlers (`/api/auth/*`) dan server helper di balik `<Suspense>` bila dipanggil dari Server Component.
- **Single-role & Kontrak (`docs/contract.md`):** Tabel `users` tidak memiliki kolom `role`; semua pendaftar adalah mahasiswa.
- **Keamanan Kriptografi:** `AUTH_SECRET` wajib 64 karakter hex (32 byte) untuk AES-256-GCM (atau di-hash SHA-256 deterministik jika panjang berbeda di env uji, namun tetap menolak string kosong/terlalu pendek `< 32` karakter). Password minimum 8 karakter.

## 4. Approaches yang Dipertimbangkan
1. **Pendekatan A (Dipilih) — Native Node Crypto (`scrypt` + AES-256-GCM Cookie) + Scoped DAL 6 Entitas + `src/proxy.ts`**
   - *Cara kerja:* Menggunakan `node:crypto` bawaan (`scrypt` + `aes-256-gcm`) tanpa paket eksternal, menyediakan scoped DAL (`assertOwnedByUser` + helper read/update/delete terikat `userId`) untuk ke-6 entitas sekaligus memproteksi route halaman lewat `src/proxy.ts`.
   - *Trade-off:* Zero dependency tambahan, konsisten dengan `src/lib/crypto.ts`, langsung memberi fondasi DAL aman untuk S1B–S4, serta `TC-S1-02` teruji nyata terhadap PostgreSQL.
2. **Pendekatan B — Library Eksternal (`jose` / `iron-session`) + Auth API Tanpa `proxy.ts` Redirect**
   - *Cara kerja:* Menambah dependensi JWT/session eksternal dan menunda redirect halaman terproteksi ke akhir Sprint 1.
   - *Trade-off:* Menambah ketergantungan pihak ketiga dan membiarkan halaman terproteksi terbuka bagi pengunjung anonim selama S1 awal.

**Alasan memilih Pendekatan A:** Zero-dependency, seragam dengan pola kriptografi `src/lib/crypto.ts`, dan menegakkan batas isolasi sesi + data sejak hari pertama Sprint 1.

## 5. Keputusan Pengguna
- Memilih **Pendekatan A** untuk autentikasi single-role mahasiswa, isolasi data lintas 6 entitas, dan proteksi route Next.js 16 (`src/proxy.ts`).

## 6. Keputusan Teknis Builder (Builder Calls)
- **Format Password Hash (`scrypt`):** `scrypt$<saltHex16B>$<derivedKeyHex64B>` dengan parameter standar aman (`N=16384, r=8, p=1`, perbandingan via `timingSafeEqual`).
- **Format Session Cookie (`prolog_session`):** JSON `{ userId, exp }` dienkripsi AES-256-GCM (IV 12B + AuthTag 16B + ciphertext, Base64URL) dengan kunci yang diturunkan dari `AUTH_SECRET`, TTL 7 hari (`604800` detik), `httpOnly: true`, `sameSite: "lax"`, `path: "/"`, `secure: process.env.NODE_ENV === "production"`.
- **Error HTTP Terstandar (`AuthorizationError` / `UnauthorizedError`):**
  - Sesi tidak ada / kedaluwarsa / tampered → `401 Unauthorized`.
  - Mencoba membaca/mengubah ID entitas milik user lain → `403 Forbidden` (pada `assertOwnedByUser`) atau `404 Not Found` (pada query scoped `WHERE id = $1 AND user_id = $2`).
- **Proteksi `src/proxy.ts`:** Memverifikasi keberadaan & validitas struktur/expiry cookie `prolog_session` secara cepat; bila tidak valid pada route terproteksi, redirect ke `/login?next=<pathname>`. Pengunjung yang sudah login membuka `/login` atau `/register` diarahkan ke `/`.
- **UI `/login` & `/register` + Tombol Keluar:** Menggunakan token M3 Expressive (`surface`, `surface-low`, `primary`, `error-container`), target sentuh >= `44px`, validasi error jelas, tanpa em-dash slop, serta tombol `Keluar` di `AppShell`.
