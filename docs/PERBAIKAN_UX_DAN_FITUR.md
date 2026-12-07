# Rencana & Pelacakan Perbaikan UX, Fungsionalitas, dan Kesiapan Lomba — Prolog

**Produk:** Prolog (*Project Log*) — SDG Digital Wellbeing Internship Log  
**Konteks Kompetisi:** TECHCOMFEST 2027 — UN SDG 3 (*Good Health and Well-Being*)  
**Tanggal Dibuat:** 2026-12-06  
**Baseline Commit:** `c81dc9d` (`main`)

Dokumen ini menjadi daftar pelacakan terpusat untuk membenahi kebingungan alur pengguna (*user flow*), melengkapi fitur yang masih terputus antara backend dan UI, serta menyiapkan pengalaman uji coba 90 detik bagi dewan juri lomba.

---

## Legenda Status Tracking

- `- [ ]` Belum dikerjakan
- `- [~]` Sedang dikerjakan
- `- [x]` Selesai dan terverifikasi

---

## Ringkasan Progres per Fase

| Fase | Fokus Utama | Jumlah Item | Prioritas | Target Penyelesaian | Status |
| :--- | :--- | :---: | :---: | :--- | :--- |
| **Fase 1** | Alur Masuk, Onboarding & Panduan Kontekstual | 5 | P0 (Kritis) | Hari 1–2 | Selesai (5/5) |
| **Fase 2** | Penyederhanaan Alur Logbook & Kelengkapan Edit | 4 | P1 (Tinggi) | Hari 2–3 | Selesai (4/4) |
| **Fase 3** | Bahasa Manusiawi, Format Prodi & Integrasi Lengkap | 3 | P1 (Menengah-Tinggi) | Hari 3–4 | Selesai (3/3) |
| **Fase 4** | Paket Kesiapan Penjurian Lomba (UN SDG 3) | 3 | P1 (Lomba) | Hari 4–5 | Selesai (3/3) |
| **Fase 5** | Sinkronisasi Penuh Riwayat Repository & Navigasi Lintas Tanggal | 3 | P0 (Integrasi) | 2026-12-07 | Selesai (3/3) |

---

## Batasan Wajib (Guardrails PRD & BRD)

Setiap perubahan yang dikerjakan pada seluruh fase wajib tetap mematuhi batasan produk di `docs/PRD.md`:

> [!IMPORTANT]
> 1. **Satu Peran In-App (`Mahasiswa`):** Tidak menambahkan login dosen/mentor, tabel `reviews`, atau sistem approval eksternal.
> 2. **Privasi Ketat (*Privacy by Design*):** Nol scope `gmail.*`, hanya membaca metadata (tanpa diff/patch kode GitHub maupun isi dokumen Google Drive), dengan enkripsi AES-256-GCM pada kolom sensitif.
> 3. **Tanpa AI/LLM & Tanpa Diagnosis Medis:** Sinyal kepadatan murni deterministik berbasis aturan timestamp; tidak menampilkan klaim diagnosis kesehatan mental atau klinis.
> 4. **Tanpa Gamifikasi Toksik & Visual AI Slop:** Tidak menambahkan *streak*, skor produktivitas, *leaderboard*, *badge* pencapaian, *confetti*, *glassmorphism* berlebihan, atau emoji dekoratif pada copy UI.

---

## Fase 1 — Perbaikan Alur Masuk, Onboarding & Panduan Kontekstual (P0 / Kritis)

Fokus fase ini adalah menghilangkan kebingungan utama pengguna baru sejak login hingga penarikan aktivitas pertama.

### - [x] `F1-01` — Perbaiki Redirect Login Baru agar Masuk ke `/onboarding`
- **Masalah Saat Ini:** Halaman `src/app/login/page.tsx` mengirim `nextPath` default ke `/drafts/today`. Akibatnya pada `src/app/auth/callback/route.ts`, pengecekan apakah pengguna sudah memiliki profil di tabel `internships` terlewati karena `nextParam` dianggap tujuan eksplisit, sehingga mahasiswa baru langsung dilempar ke halaman kosong `/drafts/today`.
- **Solusi Perbaikan:**
  - Jangan menyisipkan `?next=/drafts/today` secara paksa saat pengguna datang ke `/login` tanpa tujuan spesifik.
  - Pastikan `/auth/callback` dan loader halaman inti (`/drafts/today`, `/summary/weekly`, `/reports`) memeriksa keberadaan profil `internships` (atau status onboarding selesai) dan mengarahkan pengguna baru yang belum mengisi profil ke `/onboarding`.
- **File Terkait:**
  - `src/app/login/page.tsx`
  - `src/app/auth/callback/route.ts`
  - `src/app/drafts/today/page.tsx`
- **Kriteria Selesai:** Akun baru yang masuk via OAuth maupun email/password tanpa profil magang selalu diarahkan ke `/onboarding`, sedangkan akun yang sudah memiliki profil langsung masuk ke `/drafts/today` (atau path `next` yang valid).

### - [x] `F1-02` — Integrasikan Pemilihan Repository (Allowlist) Langsung di Langkah 2 Onboarding
- **Masalah Saat Ini:** Pada `/onboarding` Langkah 2, pengguna hanya diminta menautkan akun GitHub lalu langsung menekan lanjut ke Langkah 3. Pemilih repository tersembunyi di `/settings/internship?tab=integrations`. Akibatnya `allowlisted_repos` tetap kosong (`[]`), sehingga saat menekan **Sync sekarang** di `/drafts/today`, hasil tarikan selalu 0 draf tanpa penjelasan.
- **Solusi Perbaikan:**
  - Begitu akun GitHub berstatus `connected` di Langkah 2 `/onboarding`, langsung muat daftar repository dari `/api/github/repos`.
  - Sediakan pencarian repository, centang pilih allowlist, opsi opt-in repo privat (opsional), dan tombol simpan ke `/api/internship/allowlist` sebelum lanjut ke Langkah 3 (atau izinkan lanjut setelah minimal 1 repo disimpan / lewati secara sadar).
- **File Terkait:**
  - `src/app/onboarding/page.tsx`
- **Kriteria Selesai:** Setelah menghubungkan GitHub di `/onboarding`, pengguna dapat langsung mencentang repository magangnya dan menyimpannya sebelum masuk ke `/drafts/today`.

### - [x] `F1-03` — Perjelas Pemisahan "Akun Login" vs "Sumber Aktivitas Terhubung"
- **Masalah Saat Ini:** Sesuai desain Opsi A, login 1-klik Google/GitHub hanya membuat sesi masuk dan belum menautkan `linked_accounts`. Pengguna awam mengira login dengan GitHub sudah otomatis menyambungkan penarikan commit, lalu bingung saat tombol **Sync sekarang** memunculkan pesan *"Tidak ada akun terhubung yang perlu disinkronkan."*
- **Solusi Perbaikan:**
  - Perjelas copy di `/onboarding` dan `/drafts/today` tentang perbedaan masuk aplikasi dan menautkan sumber aktivitas.
  - Saat pengguna menekan **Sync sekarang** ketika belum ada akun terhubung atau belum ada repository yang dipilih di allowlist, tampilkan pemberitahuan terarah dengan tombol aksi langsung menuju `/settings/internship?tab=integrations`.
- **File Terkait:**
  - `src/app/onboarding/page.tsx`
  - `src/components/drafts/drafts-today-client.tsx`
- **Kriteria Selesai:** Pengguna tidak lagi menemui pesan buntu tanpa aksi lanjut saat mencoba sinkronisasi sebelum integrasi siap.

### - [x] `F1-04` — Ubah Empty State `/drafts/today` Menjadi Checklist Setup Kontekstual
- **Masalah Saat Ini:** Saat tidak ada draf pada hari aktif, `DraftsTodayClient` selalu menampilkan tombol `Tambah Aktivitas` dan `Sync sekarang` yang sama persis, meskipun profil magang belum lengkap, GitHub/Google belum ditautkan, atau GitHub tertaut namun 0 repository dipilih.
- **Solusi Perbaikan:**
  - Kembalikan ringkasan kesiapan setup dari `getDraftsDayDataForUser` (`hasInternshipProfile`, `connectedProviders`, `allowlistedRepoCount`).
  - Tampilkan panduan checklist langkah berikutnya bila setup belum lengkap.
  - Pertahankan pesan tenang `'Tidak ada aktivitas tercatat. Tidak apa-apa.'` apabila seluruh setup sudah siap dan memang belum ada aktivitas pada hari tersebut.
- **File Terkait:**
  - `src/lib/drafts/service.ts`
  - `src/components/drafts/drafts-today-client.tsx`
- **Kriteria Selesai:** Empty state menyesuaikan kondisi akun pengguna secara akurat tanpa menghapus pesan tenang bawaan saat integrasi sudah siap.

### - [x] `F1-05` — Tampilkan Identitas Mahasiswa & Status Ringkas Integrasi di AppShell
- **Masalah Saat Ini:** Sidebar dan header mobile `AppShell` tidak menampilkan siapa yang sedang login (nama/email) maupun status apakah integrasi GitHub/Google sedang aktif atau perlu taut ulang.
- **Solusi Perbaikan:**
  - Tampilkan identitas ringkas mahasiswa (nama atau email) pada area footer sidebar dan menu mobile.
  - Tampilkan indikator ringkas status koneksi integrasi (misal jumlah akun terhubung atau peringatan bila ada akun berstatus `Perlu taut ulang` yang mengarah ke `/settings/internship?tab=integrations`).
- **File Terkait:**
  - `src/components/app-shell.tsx`
  - Halaman/layout pemanggil `AppShell` (`src/app/drafts/today/page.tsx`, `src/app/summary/weekly/page.tsx`, `src/app/reports/page.tsx`, `src/app/settings/internship/page.tsx`)
- **Kriteria Selesai:** Pengguna selalu mengetahui akun aktifnya dan melihat indikator langsung bila salah satu integrasi perlu ditautkan ulang.

---

## Fase 2 — Penyederhanaan Alur Logbook & Kelengkapan Fitur Edit (P1 / Tinggi)

Fokus fase ini adalah memangkas klik ganda yang tidak perlu serta memastikan seluruh data aktivitas dapat disunting secara fleksibel sebelum dan sesudah diterima.

### - [x] `F2-01` — Input Manual Langsung Masuk Logbook + Pilihan Kategori & Jam Kerja
- **Masalah Saat Ini:** Aktivitas dari dialog `Tambah Aktivitas` (`ManualActivityDialog`) tersimpan berstatus `pending`, sehingga mahasiswa harus mengklik **Terima** sekali lagi padahal ia baru saja mengetikkannya sendiri. Selain itu kategori terkunci pada `Manual` dan tidak ada jam mulai–selesai untuk dievaluasi aturan `DensitySignal` (seperti *Lewat 22:00* atau *Jeda singkat*).
- **Solusi Perbaikan:**
  - Tambahkan pilihan kategori aktivitas (`Manual`, `Rapat`, `Dokumen`, `Coding`) pada `ManualActivityDialog`.
  - Tambahkan input opsional Jam Mulai & Jam Selesai (bila diisi, durasi terhitung otomatis; bila dikosongkan, gunakan input durasi menit `1..720`).
  - Simpan aktivitas manual langsung berstatus `accepted` secara default agar langsung masuk ke logbook (atau sediakan opsi bila ingin disimpan sebagai draf), lalu evaluasi ulang `DensitySignal`.
- **File Terkait:**
  - `src/components/drafts/manual-activity-dialog.tsx`
  - `src/lib/drafts/service.ts`
  - `src/actions/drafts.ts`
- **Kriteria Selesai:** Aktivitas manual muncul langsung di daftar logbook diterima pada hari bersangkutan, mendukung pilihan kategori, dan ikut terhitung oleh `DensitySignal` bila memiliki jam mulai–selesai.

### - [x] `F2-02` — Izinkan Edit Judul & Ringkasan pada Kartu Draf
- **Masalah Saat Ini:** `DraftInlineEditor` pada `DraftCard` hanya mengizinkan sunting `Dampak / hasil` dan `Durasi`. Judul commit GitHub yang berantakan (misal `wip fix bug`) tidak bisa dirapikan sebelum diekspor ke laporan dosen.
- **Solusi Perbaikan:**
  - Tambahkan field edit `Judul aktivitas` (3–140 karakter) dan `Ringkasan` (opsional, maks. 500 karakter) ke `DraftInlineEditor`.
  - Perbarui `updateDraftSchema`, `updateDraftForUser`, dan `updateDraftAction` agar menyimpan perubahan judul dan ringkasan dalam bentuk terenkripsi AES-256-GCM.
- **File Terkait:**
  - `src/components/drafts/draft-card.tsx`
  - `src/lib/drafts/service.ts`
  - `src/actions/drafts.ts`
- **Kriteria Selesai:** Mahasiswa dapat merapikan judul, ringkasan, catatan dampak, serta durasi langsung dari kartu sebelum atau sesudah diterima.

### - [x] `F2-03` — Fitur Edit, Batal Terima & Hapus Entri dari Halaman Logbook (`/reports`)
- **Masalah Saat Ini:** Setelah berstatus `accepted`, kartu di bagian diterima tidak memiliki tombol kembalikan ke draf, dan tabel di `/reports` bersifat murni baca-saja (*read-only*) tanpa opsi koreksi.
- **Solusi Perbaikan:**
  - Tambahkan tombol `Kembalikan ke Draf` (`restoreDraftAction` / status kembali ke `pending`) pada `DraftCard` yang berstatus `accepted`.
  - Tambahkan aksi cepat per baris pada tabel `/reports` (Edit judul/dampak/durasi secara inline atau modal ringkas, serta Hapus/Kembalikan ke Draf disertai toast `Urungkan` 5 detik).
- **File Terkait:**
  - `src/components/drafts/draft-card.tsx`
  - `src/components/reports/reports-client.tsx`
  - `src/actions/drafts.ts`
- **Kriteria Selesai:** Entri yang sudah diterima tetap dapat dikoreksi atau dibatalkan baik dari `/drafts/today` maupun langsung dari `/reports` tanpa harus mengulang input.

### - [x] `F2-04` — Perjelas Alur Perpindahan Draf ke Logbook (Tab Status Harian)
- **Masalah Saat Ini:** Ketika tombol **Terima** diklik di `/drafts/today`, kartu menghilang ke tombol lipatan kecil `Lihat draf diterima (N)` di bawah halaman sehingga pengguna mudah mengira datanya terhapus, dan tidak ada tautan langsung menuju halaman export setelah selesai meninjau.
- **Solusi Perbaikan:**
  - Ubah tampilan `/drafts/today` menjadi dua segmen/tab yang jelas dengan penghitung jumlah: `Perlu Ditinjau (N)` dan `Sudah Masuk Logbook (N)`.
  - Ketika seluruh draf hari aktif selesai ditinjau (`pending === 0` dan `accepted > 0`), tampilkan CTA langsung menuju `Logbook & Export Excel` (`/reports`).
- **File Terkait:**
  - `src/components/drafts/drafts-today-client.tsx`
- **Kriteria Selesai:** Pengguna melihat secara jelas ke mana aktivitas berpindah setelah disetujui dan langsung diarahkan ke `/reports` untuk mengunduh Excel.

---

## Fase 3 — Bahasa Manusiawi, Penyempurnaan Format Prodi & Konsistensi Integrasi (P1)

Fokus fase ini adalah menghapus istilah teknis programmer dari antarmuka, menyederhanakan kustomisasi format Excel Prodi, dan menuntaskan fitur integrasi yang masih tertinggal di UI.

### - [x] `F3-01` — Ganti Seluruh Istilah Teknis/Developer Menjadi Bahasa Mahasiswa
- **Masalah Saat Ini:** Beberapa halaman masih menampilkan jargon teknis, antara lain:
  - *"Cari kata kunci terdekripsi..."* dan kode template `{{tanggal}}` / `{{durasi_menit}}` serta input `Key (a-z, 0-9, _)` di `src/components/reports/reports-client.tsx`.
  - *"sinkronisasi metadata"* dan `read:user public_repo` di `src/app/onboarding/page.tsx`.
  - Pesan developer *"Matikan 'Confirm email' di Supabase Auth untuk mode dev"* di `src/app/login/page.tsx` dan `src/app/register/page.tsx`.
- **Solusi Perbaikan:**
  - Audit seluruh teks antarmuka di auth, onboarding, draf, ringkasan, laporan, dan pengaturan; ganti dengan bahasa Indonesia yang alami, jelas, dan non-teknis (misal: *"Cari catatan logbook..."*, *"Catatan aktivitas (judul & ringkasan saja, tanpa isi kode)"*).
  - Pindahkan pesan troubleshooting dev mode agar hanya muncul di log server atau saat `NODE_ENV === "development"` dengan format rapi, tidak tampil ke pengguna umum di produksi.
- **File Terkait:**
  - `src/app/login/page.tsx`
  - `src/app/register/page.tsx`
  - `src/app/onboarding/page.tsx`
  - `src/components/drafts/drafts-today-client.tsx`
  - `src/components/reports/reports-client.tsx`
- **Kriteria Selesai:** Tidak ada jargon database, kriptografi, nama scope OAuth mentah, atau instruksi konfigurasi developer yang terlihat oleh mahasiswa di UI utama.

### - [x] `F3-02` — Satukan Tombol Simpan & Tambah Preview Kop Laporan di `Sesuaikan Format Prodi`
- **Masalah Saat Ini:** Panel `Sesuaikan Format Prodi` memiliki dua tombol simpan berbeda (`Simpan Variabel Prodi` di dalam editor variabel dan `Simpan Format Prodi` di header panel), memaksa mahasiswa mengisi `Key (a-z, 0-9, _)`, serta tidak menampilkan pratinjau kop laporan Excel yang akan tercetak.
- **Solusi Perbaikan:**
  - Hilangkan kewajiban mengisi `Key` secara manual pada UI; bentuk `key` otomatis dari `Label Header` (slug aman `[a-z0-9_]+`) di balik layar.
  - Gabungkan penyimpanan variabel header prodi dan konfigurasi kolom tabel menjadi **1 tombol `Simpan Format Prodi`**.
  - Tampilkan kartu pratinjau ringkas **Kop Laporan Excel** (Nama Instansi, Posisi, Pembimbing, Periode, serta variabel Prodi yang dicentang) tepat di atas DataTable `/reports`.
- **File Terkait:**
  - `src/components/reports/reports-client.tsx`
  - `src/actions/reports.ts`
  - `src/lib/reports/template.ts`
- **Kriteria Selesai:** Pengguna cukup mengisi label + nilai variabel prodi, melihat pratinjau kop laporan secara langsung, dan menyimpan seluruh format dengan satu tombol.

### - [x] `F3-03` — Tuntaskan Integrasi Google Drive, Source Routing & Dukungan Multi-Akun di UI
- **Masalah Saat Ini:**
  - `DraftsTodayClient` meng-hardcode `sources: ["github", "calendar"]` sehingga connector Google Drive (`src/lib/connectors/drive.ts`) tidak pernah dipicu lewat sync manual.
  - `src/app/settings/internship/page.tsx` belum memiliki pengaturan `source_config` untuk memilih kalender Google atau mengaktifkan/menonaktifkan Google Drive.
  - Baik `/onboarding` maupun `/settings/internship` memakai `accounts.find(...)` sehingga hanya menampilkan 1 akun GitHub dan 1 akun Google, padahal skema dan PRD mendukung multi-akun (mis. akun pribadi + kantor/kampus).
- **Solusi Perbaikan:**
  - Sertakan `"drive"` pada permintaan sync manual (`sources: ["github", "calendar", "drive"]`) atau sesuaikan secara dinamis dengan akun/layanan yang aktif.
  - Render seluruh akun terhubung (`accounts.filter(...)`) beserta tombol `+ Tambah akun GitHub` dan `+ Tambah akun Google`.
  - Tambahkan kontrol per akun Google di Pengaturan untuk mengaktifkan/menonaktifkan Calendar & Drive (serta memilih kalender/folder jika tersedia), dan pemilihan allowlist repo per akun GitHub.
- **File Terkait:**
  - `src/components/drafts/drafts-today-client.tsx`
  - `src/app/settings/internship/page.tsx`
  - `src/app/onboarding/page.tsx`
- **Kriteria Selesai:** Pengguna dapat menautkan lebih dari 1 akun GitHub/Google, mengatur sumber Calendar/Drive per akun, dan menarik metadata aktivitas Drive saat sinkronisasi.

---

## Fase 4 — Paket Kesiapan Penjurian Lomba TECHCOMFEST / UN SDG 3 (P1)

Fokus fase ini adalah memastikan dewan juri langsung memahami nilai produk dan dapat menguji seluruh fitur dalam 90 detik tanpa hambatan.

### - [x] `F4-01` — Landing Page Publik di `/` untuk Pengunjung & Dewan Juri
- **Masalah Saat Ini:** `src/app/page.tsx` langsung melakukan `redirect("/drafts/today")` yang berujung melempar pengunjung ke halaman `/login` tanpa penjelasan konteks produk, masalah yang diselesaikan, maupun keterkaitannya dengan UN SDG 3.
- **Solusi Perbaikan:**
  - Jadikan `/` sebagai halaman pengantar publik (tambahkan `/` ke pengecualian redirect auth di `src/proxy.ts`).
  - Sajikan secara ringkas dan tanpa visual AI slop: masalah rekonstruksi logbook dan beban kerja tersembunyi mahasiswa magang (UN SDG 3), keunggulan privasi (*metadata-only*, nol akses Gmail, enkripsi AES-256-GCM), alur 3 langkah nyata (Hubungkan -> Tinjau <= 5 menit -> Ekspor `.xlsx` format prodi), serta tombol CTA `Masuk / Mulai Sekarang` (atau `Buka Dashboard` bila sesi sudah aktif) dan `Coba Akun Demo`.
- **File Terkait:**
  - `src/app/page.tsx`
  - `src/proxy.ts`
- **Kriteria Selesai:** Pengunjung baru yang membuka domain utama langsung memahami tujuan, cara kerja, dan nilai SDG 3 Prolog sebelum masuk ke aplikasi.

### - [x] `F4-02` — Akses "Coba Akun Demo (1-Klik)" dengan Skenario 2 Minggu
- **Masalah Saat Ini:** Walaupun `src/db/seed.ts` sudah menyediakan skenario data 2 minggu (`demo.magang@student.uns.ac.id`), di UI belum ada tombol akses demo 1-klik. Jika juri mendaftar akun baru, yang terlihat hanyalah dashboard kosong tanpa grafik maupun sinyal kepadatan.
- **Solusi Perbaikan:**
  - Tambahkan endpoint atau mekanisme login demo aman (aktif ketika dikonfigurasi untuk demo/lomba) yang masuk ke akun demo dan memastikan data seed 2 minggu tersedia secara idempoten.
  - Tempatkan tombol `Coba Akun Demo` di Landing Page (`/`) dan di halaman `/login` agar juri bisa langsung mencoba alur review draf, melihat grafik mingguan SDG 3, dan mengunduh file `.xlsx` dalam 1 klik.
- **File Terkait:**
  - `src/app/page.tsx`
  - `src/app/login/page.tsx`
  - `src/app/api/auth/demo/route.ts` (baru)
- **Kriteria Selesai:** Dalam 1 klik dari `/` atau `/login`, juri masuk sebagai akun demo dengan data 2 minggu lengkap siap uji coba.

### - [x] `F4-03` — Indikator Ritme Jam Kerja Harian (SDG 3) di Layar Utama `/drafts/today`
- **Masalah Saat Ini:** Keterkaitan dengan tema lomba UN SDG 3 (*Good Health and Well-Being*) baru terasa setelah membuka menu kedua (`Ringkasan Mingguan`), sementara di layar utama `/drafts/today` hanya tampil angka total durasi teks biasa.
- **Solusi Perbaikan:**
  - Tambahkan bar ringkas ritme kerja harian yang tenang di bagian atas `/drafts/today`: menampilkan akumulasi jam tercatat hari ini dibandingkan batas harian sehat (`targetHoursPerWeek / 5`), status sinyal kepadatan hari aktif (tenang atau terpicu alasan spesifik), dan tautan cepat ke `/summary/weekly`.
  - Pastikan desain tetap tenang (tanpa angka skor produktivitas, tanpa warna merah menyala, dan tanpa elemen gamifikasi).
- **File Terkait:**
  - `src/components/drafts/drafts-today-client.tsx`
  - `src/lib/drafts/service.ts`
- **Kriteria Selesai:** Nilai kesejahteraan digital SDG 3 langsung terlihat dan bermanfaat sejak layar pertama setelah pengguna masuk.

---

## Fase 5 — Sinkronisasi Penuh Riwayat Repository & Navigasi Lintas Tanggal (P0)

Fokus fase ini adalah memastikan seluruh commit, PR, dan issue sejak awal repository dibuat benar-benar ditarik dan mudah ditemukan oleh mahasiswa.

### - [x] `F5-01` — Tarik Riwayat Penuh Commit Sejak Awal Repository (`since: null`) & Normalisasi Lock Kedaluwarsa
- **Masalah Saat Ini:** Sinkronisasi awal GitHub memakai batas 7 hari (`DEFAULT_LOOKBACK_MS`), memajukan `cursor_token` meski `allowlisted_repos` kosong, dan status `"running"` dengan `lockedUntil` kedaluwarsa membuat tombol sync tetap terkunci.
- **Solusi Perbaikan:**
  - Gunakan `resolveGitHubSince(cursorToken)` (`null` ketika `cursorToken` kosong) dengan pengaman pagination `DEFAULT_MAX_PAGES_PER_REPO = 30` (hingga 3.000 item per repo) dan batch upsert di `orchestrator.ts` / `draft-materializer.ts`.
  - Jangan memajukan `cursor_token` saat allowlist masih kosong, dan normalisasi `status: "idle"` pada `getUserSyncStatusPayload` bila `lockedUntil` sudah lewat.
- **File Terkait:**
  - `src/lib/connectors/github.ts`
  - `src/lib/sync/orchestrator.ts`
  - `src/lib/sync/draft-materializer.ts`
  - `src/lib/sync/status.ts`
- **Kriteria Selesai:** Seluruh commit mahasiswa sejak awal pembuatan repository tertarik utuh secara idempoten.

### - [x] `F5-02` — Reset Kursor & Auto-Sync Otomatis Saat Menyimpan Pilihan Repository
- **Masalah Saat Ini:** Mengklik **Simpan Pilihan Repository** tidak mereset `cursor_token` GitHub maupun menjalankan sinkronisasi otomatis, sehingga commit lama sebelum allowlist disimpan terus terlewati.
- **Solusi Perbaikan:**
  - Reset `sync_states.cursor_token` GitHub ke `null` dan reset cooldown manual di `PATCH /api/internship/allowlist` saat ada repo baru atau `resyncFullHistory: true`.
  - Panggil `POST /api/sync` (`sources: ["github"]`) otomatis dari `/settings/internship` dan `/onboarding` setelah allowlist berhasil disimpan.
- **File Terkait:**
  - `src/app/api/internship/allowlist/route.ts`
  - `src/app/settings/internship/page.tsx`
  - `src/app/onboarding/page.tsx`
- **Kriteria Selesai:** Begitu pengguna mencentang repository lalu klik simpan, seluruh riwayat commit langsung ditarik di latar belakang tanpa klik sync manual terpisah.

### - [x] `F5-03` — Pintasan Riwayat Lintas Tanggal, Sinkronisasi di Ringkasan Mingguan & Preset "Semua Riwayat" Logbook
- **Masalah Saat Ini:** Halaman `/drafts/today`, `/summary/weekly`, dan `/reports` default hanya menampilkan hari ini / pekan berjalan / 30 hari terakhir sehingga commit minggu atau bulan sebelumnya tampak "kosong".
- **Solusi Perbaikan:**
  - Tampilkan banner daftar tanggal beraktivitas lain + tombol `Terima Semua Riwayat` di `/drafts/today`.
  - Tambahkan kartu **Total Riwayat Tercatat (Sejak Awal Repository)**, tombol `Sync sekarang`, dan pintasan `Lihat Pekan Beraktivitas Terakhir` di `/summary/weekly`.
  - Perluas rentang default `/reports` mencakup tanggal entri diterima paling awal dan tambahkan preset tombol `Semua Riwayat` serta `30 Hari Terakhir`.
- **File Terkait:**
  - `src/lib/drafts/service.ts`
  - `src/actions/drafts.ts`
  - `src/components/drafts/drafts-today-client.tsx`
  - `src/lib/wellbeing/weekly-summary.ts`
  - `src/components/summary/weekly-summary-client.tsx`
  - `src/lib/reports/service.ts`
  - `src/components/reports/reports-client.tsx`
- **Kriteria Selesai:** Seluruh riwayat commit historis mudah ditemukan, disetujui massal, dilihat lintas pekan, dan diekspor ke `.xlsx`.

---

## Tabel Log Tracking Eksekusi

| ID | Fase | Judul Singkat | Status | Tanggal Selesai | Commit | Catatan |
| :--- | :---: | :--- | :---: | :--- | :--- | :--- |
| `F1-01` | 1 | Perbaiki redirect login baru ke `/onboarding` | `[x]` | 2026-12-07 | `d53448c` | Fase 1 selesai |
| `F1-02` | 1 | Allowlist repository langsung di Onboarding Langkah 2 | `[x]` | 2026-12-07 | `d53448c` | Fase 1 selesai |
| `F1-03` | 1 | Perjelas pemisahan login vs integrasi & aksi sync | `[x]` | 2026-12-07 | `d53448c` | Fase 1 selesai |
| `F1-04` | 1 | Empty state `/drafts/today` kontekstual | `[x]` | 2026-12-07 | `d53448c` | Fase 1 selesai |
| `F1-05` | 1 | Identitas mahasiswa & status integrasi di `AppShell` | `[x]` | 2026-12-07 | `d53448c` | Fase 1 selesai |
| `F2-01` | 2 | Input manual langsung diterima + kategori & jam kerja | `[x]` | 2026-12-07 | `41b934f` | Fase 2 selesai |
| `F2-02` | 2 | Izinkan edit judul & ringkasan di `DraftCard` | `[x]` | 2026-12-07 | `41b934f` | Fase 2 selesai |
| `F2-03` | 2 | Edit, batal terima & hapus entri di `/reports` | `[x]` | 2026-12-07 | `41b934f` | Fase 2 selesai |
| `F2-04` | 2 | Tab status harian & CTA ke `/reports` di `/drafts/today` | `[x]` | 2026-12-07 | `41b934f` | Fase 2 selesai |
| `F3-01` | 3 | Ganti istilah teknis ke bahasa mahasiswa | `[x]` | 2026-12-07 | `5b6555f` | Fase 3 selesai |
| `F3-02` | 3 | Satu tombol simpan & preview kop di Format Prodi | `[x]` | 2026-12-07 | `5b6555f` | Fase 3 selesai |
| `F3-03` | 3 | Sinkronisasi Drive, `source_config` & multi-akun UI | `[x]` | 2026-12-07 | `5b6555f` | Fase 3 selesai |
| `F4-01` | 4 | Landing page publik di `/` | `[x]` | 2026-12-07 | `7cd3b99` | Fase 4 selesai |
| `F4-02` | 4 | Tombol 1-klik Coba Akun Demo | `[x]` | 2026-12-07 | `7cd3b99` | Fase 4 selesai |
| `F4-03` | 4 | Indikator ritme jam kerja harian SDG 3 di `/drafts/today` | `[x]` | 2026-12-07 | `7cd3b99` | Fase 4 selesai |
| `F5-01` | 5 | Tarik riwayat penuh commit sejak awal repo & normalisasi lock | `[x]` | 2026-12-07 | `84e9a01` | Fase 5 selesai |
| `F5-02` | 5 | Reset kursor & auto-sync saat simpan allowlist repo | `[x]` | 2026-12-07 | `84e9a01` | Fase 5 selesai |
| `F5-03` | 5 | Pintasan riwayat lintas tanggal, sync mingguan & preset Logbook | `[x]` | 2026-12-07 | `84e9a01` | Fase 5 selesai |
| `F5-04` | 5 | Tampilkan penamaan semua commit di kartu draf, tampilan Semua Tanggal & Logbook | `[x]` | 2026-12-07 | `010c16f` | Selesai |
| `F5-05` | 5 | Kunci sidebar penuh viewport & rapikan layout filter, tabel, dan kartu `/reports` | `[x]` | 2026-12-07 | — | Selesai |

---

## Standar Verifikasi Sebelum Menandai `[x]`

Setiap kali satu item atau satu fase selesai dikerjakan, jalankan seluruh pemeriksaan berikut dan pastikan lolos tanpa error sebelum mengubah status menjadi `[x]`:

```bash
npm run typecheck && npm run lint && npm run test && npm run build
```

Untuk perubahan yang menyentuh UI atau alur navigasi, lakukan juga pengecekan aksesibilitas dan kontras (`npm run audit:a11y` bila lingkungan Playwright tersedia) serta uji alur pengguna secara berurutan:
1. Buka `/` -> klik demo atau daftar baru.
2. Lewati `/onboarding` hingga memilih repository.
3. Jalankan sinkronisasi & tambah aktivitas manual di `/drafts/today`.
4. Cek grafik dan sinyal kepadatan di `/summary/weekly`.
5. Sesuaikan format prodi, cek preview kop, dan unduh file `.xlsx` di `/reports`.
