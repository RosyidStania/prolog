# Business Requirements Document (BRD)
## Prolog (*Project Log*) — SDG Digital Wellbeing Internship Log

| Atribut Dokumen | Detail |
| :--- | :--- |
| **Nama Proyek** | **Prolog** (*Project Log*) — SDG Digital Wellbeing Internship Log |
| **Nama Repositori** | `prolog` |
| **Konteks Kompetisi** | TECHCOMFEST 2027 |
| **Tema Utama** | UN SDG 3 (*Good Health and Well-Being*) — Digital Wellbeing untuk Mahasiswa Magang |
| **Arsitektur & Hosting** | **Next.js 16 Fullstack (App Router, TypeScript)** · **Vercel (Hobby)** · **Supabase (PostgreSQL + Auth + RLS + `pg_cron`/`pg_net`)** · **Drizzle ORM** · **ExcelJS (`.xlsx`)** |
| **Arah Desain UI** | **Calm Productivity & Data Dashboard** (*Arc UI Calm Motion + BoardUI Dashboard & DataTable* di atas **shadcn/ui (Base UI) + Tailwind CSS v4**, hasil perbandingan 5 referensi UI modern) |
| **Referensi Project Board** | [GitHub Project #8](https://github.com/users/amrudzr/projects/8) (20 Item · Estimasi Revisi **82 Jam** — *catatan: sinkronisasi board ke BRD v3.0 menyusul sesuai persetujuan*) |
| **Target Pengguna In-App** | Single-Role: **Mahasiswa** (Multi-Akun dengan Isolasi Data Ketat via RLS + Server Guard) |
| **Periode Pelaksanaan** | **3 Desember 2026 – 13 Desember 2026** (5 Sprint) · Buffer & Gladi Bersih: **14 Desember 2026** |
| **Tenggat Akhir (Deadline)** | **Selasa, 15 Desember 2026** |
| **Status Dokumen** | **Final v3.0** — Terkunci Pasca Audit Product Researcher, IT Consultant & CTO |

---

## 1. Ringkasan Eksekutif (Executive Summary)

### 1.1 Pernyataan Masalah (Problem Statement)
Mahasiswa yang sedang menjalani program magang (*internship*) wajib menyusun laporan aktivitas harian dan mingguan sebagai bukti capaian belajar kepada dosen pembimbing maupun mentor industri. Dalam praktiknya, jejak pekerjaan mahasiswa tersebar di berbagai perangkat kerja: *commit*, *Pull Request (PR)*, dan *issue* di **GitHub** (personal maupun organisasi), jadwal rapat di **Google Calendar**, perubahan dokumen kerja di **Google Drive**, serta aktivitas diskusi atau pekerjaan lapangan non-sistem. Merekonstruksi seluruh aktivitas tersebut secara manual setiap akhir hari atau akhir pekan memakan waktu, rentan terlupa, dan menambah beban kognitif.

Di sisi lain, mahasiswa magang kerap mengalami kepadatan jam kerja (*overwork*), rapat beruntun tanpa jeda, serta aktivitas kerja hingga larut malam atau akhir pekan tanpa menyadarinya. Aplikasi pencatat aktivitas atau produktivitas konvensional sering kali memperburuk tekanan ini karena menggunakan pendekatan gamifikasi yang menekan mental—seperti *streak* harian, skor produktivitas, dan *leaderboard*—serta meminta izin akses data yang terlalu invasif (seperti membaca kode sumber, isi dokumen pribadi, atau seluruh kotak masuk email).

### 1.2 Solusi yang Diusulkan (Proposed Solution)
**Prolog (*Project Log*)** adalah aplikasi web *single-role* khusus **Mahasiswa** berbasis **Next.js 16 Fullstack (TypeScript)** yang di-hosting di **Vercel** dengan database dan autentikasi **Supabase (PostgreSQL)**. Aplikasi mengotomatisasi penyusunan draf log magang harian hanya dari **metadata** aktivitas kerja (multi-akun GitHub personal/organisasi, serta multi-akun Google Calendar & Google Drive dengan *source routing* granular per akun) ditambah fitur input manual cepat (≤ 3 field), sehingga proses peninjauan (*review*) log harian dapat diselesaikan dalam **≤ 5 menit per hari**.

Untuk mendukung **SDG 3 (*Good Health and Well-Being*)**, sistem dilengkapi modul **Deteksi Sinyal Kepadatan** berbasis aturan waktu (*rule-based* murni TypeScript atas *timestamp*, skor `0–3`, tanpa ML/LLM, dan bukan diagnosis medis) yang menandai kartu pemicu kepadatan secara tenang di *Draf Hari Ini* serta menyajikan halaman **Ringkasan Mingguan** dengan *nudge* istirahat ringan tanpa penalti. Setelah draf harian ditinjau dan diterima (*accepted*), mahasiswa dapat meninjau logbook pada tampilan **Logbook DataTable** yang rapi, menyesuaikan variabel header dan urutan/label kolom sesuai format prodi, lalu mengunduh file **Excel (`.xlsx`)** siap serah kepada dosen pembimbing atau mentor tanpa mengharuskan pembimbing membuat akun di dalam aplikasi.

---

## 2. Tujuan Bisnis & Keselarasan SDG 3 (Business Objectives)

| Kode | Tujuan Bisnis | Indikator Keberhasilan (Target Terukur) |
| :--- | :--- | :--- |
| **BO-01** | **Efisiensi Review Log Harian** | Waktu yang dibutuhkan mahasiswa untuk meninjau, menyunting dampak/hasil, dan menyetujui draf log harian **≤ 5 menit/hari** (didukung mode default **Agregasi** per repo/file per hari dengan opsi switch ke **Detail 1:1**, aksi cepat *Terima / Edit / Buang*, serta pintasan keyboard `A`/`E`/`X`). |
| **BO-02** | **Kesejahteraan Digital Selaras SDG 3** | **0 elemen gamifikasi toksik** (tanpa *streak*, tanpa skor produktivitas, tanpa *leaderboard*, tanpa penalti saat *nudge* diabaikan). Deteksi beban waktu menggunakan istilah netral **"sinyal kepadatan"** (skor `0–3`) dengan penanda kartu *amber* lembut pada pemicu spesifik dan penjelasan 1 kalimat netral per alasan, dibalut antarmuka *calm motion* bebas distraksi. |
| **BO-03** | **Privasi & Keamanan Data (*Privacy by Design*)** | **100% hanya metadata**: pesan commit GitHub dipotong maks. 140 karakter tanpa `files[].patch`/diff; Google Drive hanya mengambil metadata file tanpa pernah mengunduh isi dokumen; **0 pemakaian scope `gmail.*`**; seluruh token OAuth dan teks sensitif aktivitas (`title`, `summary`, `impact_note`, judul laporan) terenkripsi **AES-256-GCM** di lapis aplikasi; metadata mentah dihapus otomatis setelah **90 hari** pasca-draf diterima. |
| **BO-04** | **Visualisasi & Ekspor Logbook Fleksibel Sesuai Format Prodi** | Mahasiswa dapat memantau seluruh draf `accepted` dalam **Logbook DataTable** yang mudah dibaca (filter tanggal/kategori/sumber/akun + pencarian kata kunci), menyesuaikan variabel header prodi (NIM, Prodi, Divisi, dll.) dan urutan/label kolom, lalu mengunduh file **Excel (`.xlsx`)** siap kirim dalam 1 klik tanpa memerlukan login dosen/mentor atau scope Google tambahan. |
| **BO-05** | **Kesiapan Produksi di Infrastruktur Serverless Gratis** | Aplikasi berjalan penuh pada **Vercel (Hobby)** dan **Supabase (Free)** — Next.js 16 App Router (Server Components, Server Actions, Route Handlers), PostgreSQL + RLS + Drizzle ORM, penjadwalan sinkronisasi 30–60 menit melalui **Supabase `pg_cron` + `pg_net`** dengan *batching* aman anti-timeout (maks. 5 akun/eksekusi), retensi 90 hari via `pg_cron` SQL harian, client polling ringan, serta mitigasi *7-day inactivity pause* tanpa ketergantungan VPS atau paket berbayar. |

---

## 3. Pemangku Kepentingan & Model Peran (Stakeholders & Role Model)

### 3.1 Aktor Tunggal In-App: Mahasiswa (*Single-Role, Multi-Account*)
Aplikasi ini dirancang secara ketat hanya untuk **1 peran pengguna (*single-role*) di dalam sistem, yaitu Mahasiswa**:
- **Autentikasi 1-Klik (Opsi A — Identitas Dasar Terpisah dari Integrasi Data)**:
  - Mahasiswa dapat langsung membuat akun dan masuk dalam 1 klik menggunakan **Google** atau **GitHub** melalui **Supabase Auth** (`@supabase/ssr`) hanya dengan **scope identitas dasar** (`openid email profile` / `read:user user:email`), ditambah opsi **email/password** sebagai cadangan (*sign up, sign in, sign out, reset password*).
  - Identitas login (`auth.users`) **dipisahkan secara tegas** dari akun integrasi sumber aktivitas (`linked_accounts`). Dengan pemisahan ini:
    1. Halaman login tetap bersih tanpa memicu peringatan bawaan Google (*Unverified App*) untuk scope sensitif/terbatas di awal.
    2. Satu akun mahasiswa mendukung penautan **lebih dari 1 akun GitHub (personal & organisasi) dan/atau lebih dari 1 akun Google** (misal: login menggunakan email kampus/pribadi, lalu menautkan GitHub pribadi sekaligus GitHub organisasi kantor, atau Google pribadi sekaligus Google Workspace instansi magang).
    3. Memutus tautan salah satu akun integrasi di `linked_accounts` tidak pernah memutus akses login mahasiswa ke aplikasi.
- **Isolasi Kepemilikan Data Berlapis (*Defense in Depth*)**: Setiap mahasiswa hanya dapat melihat, menyinkronkan, menyunting, dan mengekspor data miliknya sendiri (`user_id === auth.uid()`). Isolasi ditegakkan di dua lapis:
  1. **Lapis Database**: **PostgreSQL Row Level Security (RLS)** aktif (`ENABLE ROW LEVEL SECURITY`) dengan kebijakan `auth.uid() = user_id` pada seluruh 8 tabel domain di schema `public`.
  2. **Lapis Aplikasi Server**: Helper wajib `requireAuthUser()` (memanggil `supabase.auth.getUser()`, bukan `getSession()`) dan filter eksplisit `eq(table.userId, user.id)` pada seluruh query/mutasi **Drizzle ORM** di Server Components, Server Actions, dan Route Handlers. Percobaan akses ke ID resource milik akun mahasiswa lain wajib mengembalikan `403 Forbidden` atau `404 Not Found`.

### 3.2 Pemangku Kepentingan Eksternal (Di Luar Aplikasi)
- **Dosen Pembimbing & Mentor Industri (Penerima Laporan — Non-User)**:
  - Tidak memiliki akun, halaman login, *dashboard view*, maupun fitur *approve/revisi* di dalam aplikasi.
  - Menerima file laporan magang **Excel (`.xlsx`)** yang diunduh dan dibagikan langsung oleh mahasiswa (melalui LMS kampus, email, atau kanal komunikasi pembimbing).
- **Dewan Juri TECHCOMFEST 2027**:
  - Mengevaluasi fungsionalitas, kualitas desain *Calm Productivity & Data Dashboard* (hasil perbandingan 5 referensi UI modern), kepatuhan aksesibilitas WCAG 2.2 AA, privasi *Zero-Trust DB* (enkripsi AES-256-GCM), serta kelancaran alur demo *end-to-end* berdurasi 90 detik pada domain produksi HTTPS **Vercel** menggunakan **akun demo *pre-configured*** (yang telah didaftarkan sebagai *Test Users* pada Google Cloud Console).

---

## 4. Ruang Lingkup Proyek (Project Scope)

Untuk menjaga kelayakan jadwal menuju tenggat **15 Desember 2026**, batasan cakupan dikunci sebagai berikut:

### 4.1 Dalam Cakupan (In-Scope)
1. **Autentikasi Mahasiswa (Social Login 1-Klik + Cadangan Email) & Isolasi Data**: Daftar/masuk 1-klik dengan Google/GitHub (scope identitas dasar saja) atau email/password via Supabase Auth (`@supabase/ssr`), terpisah dari integrasi data, serta penegakan kepemilikan data lintas akun via PostgreSQL RLS + server guard Drizzle.
2. **Onboarding 3 Langkah & Multi-Akun Integrasi**: Pengisian profil magang (`internships` + target jam/minggu) → penautan **1 atau lebih akun GitHub** OAuth App → penautan **1 atau lebih akun Google** OAuth (dilengkapi label akun `@username`/email), opsi `'Lewati dulu'`, dan putus tautan individual dengan *toast undo* 5 detik (`sonner`) tanpa mengganggu login.
3. **Allowlist Repository GitHub (Personal & Organisasi) per Akun**: Pemilihan repository yang diizinkan pada masing-masing akun GitHub tertaut (`affiliation=owner,collaborator,organization_member`). Default membaca repo **publik** personal & organisasi (`read:user public_repo read:org`); akses repo **privat** personal/organisasi membutuhkan *opt-in* eksplisit (`repo`), dengan pemberitahuan UI bahwa repo privat organisasi memerlukan persetujuan *Organization Owner* di GitHub.
4. **Source Routing Granular per Akun Google (Konsep `9route`)**: Pada setiap akun Google tertaut, mahasiswa dapat mengaktifkan/menonaktifkan layanan secara terpisah (**Calendar ON/OFF**, **Drive ON/OFF**) serta memilih **kalender spesifik** dan/atau **folder Drive spesifik** yang boleh ditarik ke log magang agar agenda pribadi/kuliah tidak tercampur.
5. **Sinkronisasi Metadata Terjadwal (`pg_cron` Batching) & Manual (Client + Server Throttle)**:
   - **GitHub Connector**: Commits (pesan dipotong maks. 140 karakter, tanpa diff/patch), Pull Requests, dan Issues dari repository allowlist.
   - **Google Calendar Connector**: Metadata jadwal (`events.list` khusus kalender terpilih, `singleEvents=true`, `orderBy=startTime`, menangani *all-day event* & `status=cancelled`).
   - **Google Drive Connector**: Metadata perubahan file (`changes.list` sesuai filter folder terpilih, field terbatas `id,name,mimeType,modifiedTime,webViewLink,parents`).
   - **Penjadwalan & Proteksi Spam**: Eksekusi terjadwal tiap 30–60 menit melalui **Supabase `pg_cron` + `pg_net`** ke `POST /api/cron/sync` (`CRON_SECRET`) dengan **batching maks. 5 akun/eksekusi** (`ORDER BY last_synced_at ASC NULLS FIRST LIMIT 5`), *atomic lock* `sync_states.locked_until` (60 menit), retry eksponensial maks. 3×, idempotent `ON CONFLICT DO UPDATE`, serta tombol manual `'Sync sekarang'` dengan **throttle client 60 detik** + pengecekan atomik **`users.last_manual_sync_at`** (1×/menit per mahasiswa).
6. **Layar Draf Hari Ini, Opsi Agregasi vs 1:1 & Input Manual Cepat**:
   - Pengelompokan kartu aktivitas ke dalam 4 kategori: **Coding**, **Rapat**, **Dokumen**, dan **Manual**, dengan opsi preferensi user (**Mode Agregasi** sebagai default agar review ≤ 5 menit *vs* **Mode Detail 1:1** per aktivitas).
   - Estimasi durasi deterministik untuk GitHub & Google Drive (sesi jeda ≤ 30 menit + 15 menit *padding*, maks. 120 menit/sesi, atau default 15 menit untuk item tunggal) yang dapat dikoreksi mahasiswa.
   - Penanda kartu pemicu kepadatan (Opsi 5a): kartu yang memicu sinyal kepadatan diberi warna *amber* lembut + label pemicu (*"Lewat 22:00"*, *"Rapat beruntun"*, dll.) bergaya BoardUI & *calm motion* Arc UI.
   - Aksi **Terima**, **Edit** (inline fokus `dampak/hasil` + opsional koreksi durasi), dan **Buang** (dengan *toast undo* & *optimistic update* + *rollback*), input manual cepat `+ Aktivitas` (≤ 3 field, `source=manual`), serta pintasan keyboard `A`/`E`/`X` dan `↑`/`↓`.
7. **Deteksi Sinyal Kepadatan (*Rule-Based*) & Layar Ringkasan Mingguan**: Evaluasi murni TypeScript (`DensitySignal`) atas 5 aturan *timestamp* sesuai *timezone* mahasiswa (skor `0–3` + alasan 1 kalimat netral + pemetaan kartu pemicu 5a), grafik timeline 7 hari (Recharts + pola BoardUI + tabel `sr-only`), panel sinyal *amber* hangat, dan banner *nudge* istirahat ringan yang dapat diabaikan tanpa penalti.
8. **Layar Logbook DataTable, Custom Format Prodi (Level 1) & Export Excel (`.xlsx`)**:
   - Visualisasi **Logbook DataTable** interaktif (filter rentang tanggal, kategori, sumber, akun, sorting, serta pencarian kata kunci pasca-dekripsi).
   - Konfigurasi **Variabel Header Custom Prodi** (`internships.custom_fields`, mis. NIM, Program Studi, Fakultas, Divisi, Dosen Pembimbing) di `/settings/internship` dan panel **`Sesuaikan Format Prodi`** (`internships.export_template`) di `/reports` untuk mengatur urutan, visibilitas, dan label kolom tabel/Excel.
   - Ekspor 1-klik ke file **Excel (`.xlsx`)** terformat rapi menggunakan **ExcelJS** di server (tanpa butuh scope Google tambahan) serta riwayat export pada tabel `reports`.
9. **Retensi 90 Hari**: Pembersihan otomatis metadata mentah di tabel `activities` yang telah melewati 90 hari sejak draf diterima melalui jadwal SQL harian **Supabase `pg_cron`**, tanpa memengaruhi integritas `draft_entries` dan `reports`.

### 4.2 Di Luar Cakupan (Out-of-Scope — Dilarang Diimprovisasi)
1. **Peran & Layar Dosen/Mentor**: Tidak ada multi-role `student/lecturer/mentor`, tidak ada login dosen/mentor, tidak ada tabel `reviews`, tidak ada *dashboard approval*/revisi in-app, dan tidak ada pengiriman email/notifikasi otomatis ke pembimbing.
2. **Export Google Docs & Google Sheets API *(Phase 2 / Pasca-Lomba)***: Fokus MVP 15 Des adalah **Logbook DataTable + Export Excel (`.xlsx`)**; tidak meminta scope Google `documents`/`spreadsheets` dan tidak menyertakan kolom tanda tangan statis atau kolom kosong manual di luar kolom aktivitas/header.
3. **Pengambilan Konten Sensitif**:
   - Dilarang mengambil atau menyimpan *source code*, `files[].patch` / *diff* GitHub, atau komentar diskusi panjang pada review PR.
   - Dilarang mengunduh atau membaca isi konten dokumen Google Drive/Docs.
   - Dilarang meminta atau menggunakan scope **`gmail.*`** dalam bentuk apa pun.
4. **Sinkronisasi Tanpa Filter**: Dilarang menyinkronkan repo GitHub di luar allowlist atau kalender/layanan Google yang dimatikan pada *source routing* akun terkait.
5. **AI / ML / Diagnosis Medis**: Dilarang menggunakan model Machine Learning, memanggil API Large Language Model (LLM), menambahkan komponen UI *AI agent/chat/trace* (seperti yang ada pada `affectUI` atau modul agentic `BoardUI`), atau menampilkan klaim diagnosis kesehatan mental/klinis.
6. **Gamifikasi, Efek Suara & Visual AI Slop**: Dilarang menambahkan *streak* harian, skor produktivitas, *leaderboard*, *badge* pencapaian, grafik perbandingan antar-mahasiswa, efek suara klik/notifikasi (meski didukung referensi seperti Kobra/Bencho), confetti, *gradient* dekoratif, *glassmorphism*, ilustrasi AI, atau emoji pada copy UI.
7. **Ketergantungan Berbayar & Kustomisasi Berlebihan**: Dilarang bergantung pada komponen UI Pro berbayar (Kobra Pro, Bencho Pro, affectUI Pro, Arc Pro, BoardUI Pro), Vercel Pro, VPS/WebSocket eksternal, *custom field per entri harian* (Level 2), *multi-preset template* (Level 3), atau *template engine* pengeksekusi kode.

---

## 5. Perjalanan Pengguna & Spesifikasi 5 Layar Inti (User Journey & Core Screens)

### 5.1 Diagram Alur End-to-End Mahasiswa
```mermaid
flowchart TD
  A["1. Mahasiswa Daftar / Login 1-Klik Google/GitHub (Scope Dasar) atau Email (S1)"] --> B["2. Onboarding Wizard: Profil Magang + Target Jam (S1)"]
  B --> C["3a. Taut 1+ Akun GitHub (Personal/Org) + Allowlist Repo per Akun (S1)"]
  B --> D["3b. Taut 1+ Akun Google + Source Routing Calendar/Drive per Akun (S1)"]
  C --> E["4. Sync Terjadwal pg_cron Batch (30-60 mnt) / Tombol 'Sync Sekarang' Throttle 1x/mnt (S2)"]
  D --> E
  E --> F["5. Tabel activities (PostgreSQL): Metadata + Estimasi Durasi Deterministik via Upsert (S2)"]
  F --> G["6. Layar Draf Hari Ini: Mode Agregasi/1:1, Kartu Flag Amber, Aksi A/E/X + Input Manual <= 3 Field (S2)"]
  F --> H["7. Rule Engine DensitySignal (TS): Evaluasi 5 Aturan Timestamp -> Skor 0-3 + Flag Kartu (S3)"]
  H --> I["8. Layar Ringkasan Mingguan: Timeline 7 Hari + Panel Sinyal + Nudge Tanpa Penalti (S3)"]
  G --> J["9. Draf Berstatus 'accepted'"]
  I --> J
  J --> K["10. Layar Logbook DataTable & Format Prodi: Filter, Search Pasca-Dekripsi, Atur Kolom (S3)"]
  K --> L["11. Export 1-Klik Excel (.xlsx) via ExcelJS Sesuai Variabel Header & Kolom Prodi (S4)"]
  L --> M["12. Unduh File .xlsx Siap Kirim ke Dosen/Mentor atau Unggah ke LMS Kampus"]
  L --> N["13. Retensi 90 Hari: pg_cron Harian Hapus Metadata Mentah pada activities (S4)"]
```

### 5.2 Spesifikasi 5 Layar Inti Aplikasi
Seluruh antarmuka terdiri atas tepat **5 layar mahasiswa** dengan struktur *app-interior* responsif (*sidebar/navigation rail* ramping pada layar `≥ 768px` dan *bottom navigation* pada layar `< 768px`, terinspirasi pola BoardUI & Kobra):

| No | Nama Layar | Route App Router | Komponen & Perilaku Utama |
| :--- | :--- | :--- | :--- |
| **1** | **Onboarding & Tautan Akun** | `/onboarding` | • Stepper 3 langkah (pola Arc UI): (1) Form profil magang (`internships`) + target jam/minggu → (2) Taut 1+ akun GitHub (personal/org) → (3) Taut 1+ akun Google.<br>• Daftar kartu akun tertaut per provider dengan hairline border, `account_label` (`@username` / email), status (`Connected`, `Perlu taut ulang` dengan token `destructive`, atau `Belum ditaut`), serta tombol **`+ Tambah akun GitHub`** / **`+ Tambah akun Google`**.<br>• Pada akun Google tertaut tersedia kontrol ringkas **Source Routing** (toggle Calendar ON/OFF, Drive ON/OFF) dan tautan pilih kalender/folder.<br>• Tombol `'Lewati dulu'` agar mahasiswa tetap bisa masuk ke dashboard meski baru menautkan satu atau nol akun.<br>• Tombol putus tautan individual per akun menggunakan *toast undo* 5 detik (`sonner`) tanpa modal konfirmasi dan tanpa memutus sesi login.<br>• Dapat diselesaikan penuh menggunakan keyboard (WCAG 2.2 AA). |
| **2** | **Draf Hari Ini** | `/drafts/today` | • Header bersih dengan tipografi **Inter / Geist Sans**, angka jam/durasi berformat `tabular-nums` (**Geist Mono**), tombol **`'Sync sekarang'`** dengan *client-side throttle/cooldown* 60 detik, serta **toggle mode draf** (`Ringkas / Agregasi` default *vs* `Detail 1:1`).<br>• Kartu aktivitas dikelompokkan ke dalam 4 bagian: **Coding**, **Rapat**, **Dokumen**, dan **Manual**.<br>• Tiap kartu menampilkan badge sumber (termasuk label akun bila > 1 akun tertaut), jam & durasi (dengan indikator halus bila estimasi), 1 baris ringkasan, dan token status konsisten (`auto`: permukaan netral + hairline border, `manual`: tint sekunder lembut, `flag` — **Opsi 5a**: tint *amber* hangat lembut + badge pemicu spesifik seperti *"Lewat 22:00"* atau *"Rapat beruntun"* mengikuti pola kartu/badge **BoardUI** & transisi *calm motion* **Arc UI**).<br>• Aksi **Terima** (`A`): satu-satunya momen *tactile spring* (terkalibrasi ala **Bencho** via `motion`, menghormati `prefers-reduced-motion`).<br>• Aksi **Edit** (`E`): penyuntingan inline fokus pada `dampak/hasil` (serta koreksi cepat durasi jika estimasi GitHub/Drive perlu disesuaikan).<br>• Aksi **Buang** (`X`): menghapus draf dengan *toast undo* (`sonner`), *optimistic update* (`useOptimistic`), dan *rollback* otomatis jika Server Action gagal.<br>• Tombol **`+ Aktivitas`**: membuka dialog/sheet Base UI (`radius 16px`) berisi maksimal **3 field** (`judul`, `durasi`, `dampak/hasil`) yang disimpan dengan `source=manual`.<br>• Pintasan keyboard `A`, `E`, `X`, dan `↑`/`↓` aktif saat fokus di daftar kartu dan otomatis nonaktif ketika fokus berada di `<input>`, `<textarea>`, atau elemen editable. Petunjuk pintasan tampil ringkas di footer.<br>• Pemantauan progres sinkronisasi seluruh akun tertaut via client polling ringan (`GET /api/sync/status`) + *skeleton loading*.<br>• Teks *empty state* wajib persis: **`'Tidak ada aktivitas tercatat. Tidak apa-apa.'`** |
| **3** | **Ringkasan Mingguan** | `/summary/weekly` | • Header `'Ringkasan Minggu Ini'` dengan ringkasan rentang tanggal (`tabular-nums`).<br>• Timeline 7 hari dirender menggunakan **Recharts** (mengikuti pola kepadatan data **BoardUI**) dengan sumbu jam (akumulasi Calendar, Manual, dan sesi estimasi GitHub/Drive), palet warna tenang per sumber, serta tabel `sr-only` sebagai alternatif aksesibel bagi *screen reader*.<br>• Panel **Sinyal Kepadatan** menggunakan container warna *amber* hangat lembut (bukan merah) dan menampilkan alasan 1 kalimat netral untuk setiap aturan yang terpicu.<br>• Banner *nudge* ajakan istirahat ringan dengan transisi *calm motion* (**Arc UI**) yang dapat ditutup atau diabaikan tanpa konsekuensi/penalti.<br>• Tombol `'Buka Logbook & Export'` yang mengarahkan mahasiswa ke `/reports` dengan query rentang minggu aktif. |
| **4** | **Logbook DataTable & Export Excel** | `/reports` | • **Visual UI Logbook DataTable** (pola tabel terstruktur **BoardUI** + navigasi keyboard/sorting **Kobra**, angka `tabular-nums`): menampilkan seluruh draf berstatus `accepted` yang mudah dibaca, dilengkapi filter rentang tanggal, kategori, sumber, akun tertaut, serta kotak pencarian kata kunci (*search* pasca-dekripsi).<br>• Panel/drawer **`Sesuaikan Format Prodi`**: atur urutan, visibilitas, dan ubah label kolom tabel & Excel (memilih dari variabel sistem `{{tanggal}}`, `{{jam_mulai}}`, `{{jam_selesai}}`, `{{durasi_menit}}`, `{{kategori}}`, `{{sumber}}`, `{{judul}}`, `{{ringkasan}}`, `{{dampak}}`, `{{tautan_bukti}}` serta variabel header custom `{{custom.<key>}}`), pratinjau langsung pada DataTable, dan tombol reset ke format default.<br>• Tombol 1-klik **`'Export Excel (.xlsx)'`** yang menghasilkan dan mengunduh file `.xlsx` terformat rapi (header profil magang + variabel custom prodi di bagian atas diikuti tabel logbook sesuai urutan/label kolom) melalui `POST /api/reports/export` (**ExcelJS**).<br>• Bagian ringkas **Riwayat Export** (`reports`) menampilkan rentang tanggal, jumlah entri, waktu pembuatan, serta tombol `'Unduh Ulang .xlsx'`.<br>• Dilengkapi *empty state* (belum ada draf diterima pada rentang tersebut) dan *error state* (gagal membuat file + tombol coba lagi). |
| **5** | **Pengaturan Profil Magang, Routing & Allowlist** | `/settings/internship` | • Formulir pembaruan profil magang (`internships`: nama instansi, posisi, periode mulai–selesai, target jam/minggu, nama pembimbing untuk header laporan, timezone, serta preferensi default mode draf `Agregasi` / `1:1`) dilengkapi seksi **Variabel Header Custom Prodi** (`+ Tambah variabel` key/label/nilai, mis. `NIM`, `Program Studi`, `Fakultas`, `Divisi`, `Dosen Pembimbing`) yang otomatis tersedia pada header export Excel.<br>• Manajemen **Multi-Akun GitHub & Allowlist Repo (Personal & Organisasi)**: daftar akun GitHub tertaut (`+ Tambah akun`, taut ulang, putus tautan), daftar repository terpaginasi (`owner,collaborator,organization_member`) dengan pencarian, *Switch toggle* per repo, badge `Publik`/`Privat`/`Org`, tombol *opt-in* scope `repo` privat, serta banner info jelas apabila repo privat organisasi memerlukan persetujuan *Org Owner*.<br>• Manajemen **Multi-Akun Google & Source Routing (`9route`)**: per akun Google tersedia toggle **Calendar ON/OFF**, pemilihan kalender spesifik (`selected_calendar_ids[]`), toggle **Drive ON/OFF**, dan pemilihan folder Drive (`selected_drive_folder_ids[]`). |

---

## 6. Kebutuhan Fungsional (Functional Requirements)

Setiap kebutuhan fungsional di bawah ini tertelusur langsung ke 20 item kerja Sprint `S0` s.d. `S4`:

### 6.1 Fondasi, Autentikasi & Otorisasi
- **FR-01 — Kontrak Skema 8 Tabel PostgreSQL & Kontrak App Router** *(Ref: `[S0] Kunci kontrak skema DB & API` · P0)*
  - Sistem menggunakan tepat 8 tabel domain pada schema `public` PostgreSQL (`users`, `internships`, `linked_accounts`, `sync_states`, `activities`, `draft_entries`, `reports`, `wellbeing_signals`) tanpa tabel `reviews`, didefinisikan menggunakan **Drizzle ORM** (`src/db/schema.ts`) dan migrasi SQL (`supabase/migrations/`).
  - Kontrak Server Component Props, Server Actions, dan Route Handlers untuk 5 layar didokumentasikan di `docs/contract.md` dan selaras dengan tipe TypeScript (`src/types/`).
- **FR-02 — Autentikasi Mahasiswa 1-Klik (Opsi A) & Isolasi Kepemilikan Data (RLS + Server Guard)** *(Ref: `[S1] Auth mahasiswa & isolasi data per akun` · P0)*
  - Menggunakan **Supabase Auth** (`@supabase/ssr`) dengan tombol **Lanjutkan dengan Google** dan **Lanjutkan dengan GitHub** (scope identitas dasar saja: `openid email profile` / `read:user user:email`, diproses melalui `/auth/callback`) agar mahasiswa bisa langsung membuat akun & masuk dalam 1 klik, ditambah opsi **email/password** sebagai cadangan (*sign up, sign in, sign out, reset password*), tanpa kolom multi-role.
  - Dilengkapi *session refresh* middleware dan sinkronisasi record `public.users` via trigger PostgreSQL pada `auth.users`.
  - Seluruh 8 tabel wajib mengaktifkan PostgreSQL **RLS** (`auth.uid() = user_id`), dan setiap Server Component, Server Action, maupun Route Handler wajib memanggil `requireAuthUser()` (`supabase.auth.getUser()`) serta menyaring query Drizzle berdasarkan `user.id`.

### 6.2 Integrasi OAuth Multi-Akun, GitHub Organization & Google Source Routing
- **FR-03 — Integrasi GitHub OAuth App (Multi-Akun & Organisasi) + Enkripsi AES-256-GCM** *(Ref: `[S1] OAuth GitHub (OAuth App) + enkripsi token` · P0)*
  - Menggunakan *Web Application Flow* **GitHub OAuth App** melalui Route Handlers kustom (`/api/oauth/github/connect` & `/api/oauth/github/callback`) dengan validasi `state` CSRF cookie (`HttpOnly`, `SameSite=Lax`, `Secure`) dan scope awal **`read:user public_repo read:org`** (agar repo publik personal maupun organisasi langsung terdeteksi).
  - Mendukung penautan **lebih dari 1 akun GitHub** pada 1 akun mahasiswa melalui constraint `unique(user_id, provider, provider_user_id)` serta menyimpan `account_label` (`@username`).
  - Menyimpan `access_token` pada tabel `linked_accounts` dalam bentuk terenkripsi **AES-256-GCM** (`src/lib/crypto.ts`, kunci 32-byte `TOKEN_ENCRYPTION_KEY`). Karena GitHub OAuth App standar menerbitkan token *non-expiring*, tidak ada mekanisme *refresh token* untuk GitHub (`refresh_token = null`, `expires_at = null`); apabila mahasiswa mencabut izin aplikasi di GitHub dan API mengembalikan `401 Unauthorized`, status akun otomatis diubah ke `needs_relink` (`'Perlu taut ulang'`).
  - Menerapkan redaksi token pada logger/error handler sehingga tidak pernah ada string berawalan `gho_` atau `ghu_` di database plaintext maupun Vercel Function Logs.
- **FR-04 — Integrasi Google OAuth (Multi-Akun & Source Routing `9route`, Tanpa Gmail)** *(Ref: `[S1] OAuth Google + scope inkremental (tanpa Gmail)` · P0)*
  - Menggunakan *Web Server Flow* Google OAuth melalui Route Handlers (`/api/oauth/google/connect` & `/api/oauth/google/callback`) dengan parameter `access_type=offline`, `prompt=select_account consent` (memungkinkan pemilihan akun Google berbeda saat menambah akun ke-2/berikutnya sekaligus memastikan *refresh token* diterbitkan), dan `include_granted_scopes=true`.
  - Mendukung penautan **lebih dari 1 akun Google** per mahasiswa (`unique(user_id, provider, provider_user_id)` + `account_label` berupa alamat email Google).
  - Scope dibatasi secara ketat hanya pada: `openid`, `email`, `profile`, `https://www.googleapis.com/auth/calendar.readonly`, dan `https://www.googleapis.com/auth/drive.metadata.readonly`. Sama sekali tidak meminta scope `gmail.*` (dan tidak meminta scope eksternal tambahan karena export memakai Excel `.xlsx`).
  - Setiap akun Google menyimpan konfigurasi **Source Routing** di `linked_accounts.source_config` (`jsonb`): `{ calendar_enabled: boolean, selected_calendar_ids: string[], drive_enabled: boolean, selected_drive_folder_ids: string[] }` sehingga mahasiswa mengontrol penuh sumber mana yang ditarik per akun.
  - Menyimpan `access_token` dan `refresh_token` terenkripsi **AES-256-GCM** beserta `expires_at`, menjalankan mekanisme *refresh token* otomatis saat token 1 jam kedaluwarsa, serta mengubah status baris `linked_accounts` terkait ke `needs_relink` (`'Perlu taut ulang'`) bila terjadi `invalid_grant` (termasuk batas 7 hari mode *Testing* Google OAuth).
- **FR-05 — Allowlist Repository GitHub (Personal & Organisasi) per Akun & Opt-In Repo Privat** *(Ref: `[S1] Allowlist repository yang boleh dibaca` · P1)*
  - Mengambil daftar repo melalui `/user/repos?affiliation=owner,collaborator,organization_member` per akun GitHub tertaut dan menyimpannya di `linked_accounts.allowlisted_repos` (`jsonb`).
  - Default hanya menampilkan dan menyinkronkan repo publik (personal & organisasi) yang dipilih mahasiswa ke dalam allowlist.
  - Repo privat (personal maupun organisasi) tidak ditampilkan sebelum mahasiswa melakukan *opt-in* eksplisit melalui *re-consent* scope `repo` pada akun tersebut. Untuk repo privat organisasi yang diblokir oleh *GitHub Organization OAuth App Access Restrictions*, UI menampilkan panduan jelas untuk meminta persetujuan *Organization Owner* sambil tetap menyinkronkan repo publik/personal yang tersedia tanpa error.

### 6.3 Konektor Metadata, Estimasi Durasi & Sinkronisasi Terjadwal
- **FR-06 — Konektor Metadata GitHub (`GitHubConnector`)** *(Ref: `[S2] Connector GitHub: commits, PR, issues` · P0)*
  - Service TypeScript murni (`src/lib/connectors/github.ts`) yang hanya melakukan `fetch` ke repository yang terdaftar di allowlist masing-masing akun GitHub.
  - Mengambil metadata commits (`since/until`, `author`), issues, dan PR (memisahkan PR dari endpoint Issues menggunakan keberadaan key `pull_request`), serta mengikuti pagination header `Link`.
  - Memotong pesan commit maksimal **140 karakter** dan membuang field `files[].patch` / *diff*.
  - Menangani HTTP `401` → `needs_relink`, serta HTTP `403`/`429` dengan membaca `X-RateLimit-Remaining` dan `X-RateLimit-Reset` untuk melakukan *backoff*.
- **FR-07 — Konektor Metadata Google Calendar & Drive (`CalendarConnector` & `DriveConnector`)** *(Ref: `[S2] Connector Google Calendar + Drive metadata` · P0)*
  - Kedua konektor menghormati konfigurasi *source routing* pada `linked_accounts.source_config`: melewati layanan jika toggle `calendar_enabled` / `drive_enabled` bernilai `false`.
  - `CalendarConnector` (`src/lib/connectors/google-calendar.ts`) hanya memanggil `events.list` untuk kalender di `selected_calendar_ids[]` (default `['primary']`) dengan `timeMin/timeMax`, `singleEvents=true`, `orderBy=startTime`, serta menangani event *all-day* dan `status=cancelled` tanpa error atau duplikasi.
  - `DriveConnector` (`src/lib/connectors/google-drive.ts`) memanggil `changes.list` dengan `startPageToken`, `pageSize<=1000`, dan `fields=nextPageToken,newStartPageToken,changes(file(id,name,mimeType,modifiedTime,webViewLink,parents))`, lalu menyaring file sesuai `selected_drive_folder_ids[]` (jika diatur). Isi dokumen tidak pernah di-fetch.
  - Menyimpan token kursor (`startPageToken`/`nextPageToken`) dan timestamp sinkronisasi ke tabel `sync_states`.
- **FR-08 — Penjadwalan Sync (`pg_cron` Batching), Estimasi Durasi Deterministik, Throttle & Idempotent Upsert** *(Ref: `[S2] Job sync, scheduler, dedup, idempotent upsert` · P0)*
  - **Batching Cron Anti-Timeout**: **Supabase `pg_cron` + `pg_net`** memanggil `POST /api/cron/sync` (`Authorization: Bearer <CRON_SECRET>`) setiap **30–60 menit**; setiap eksekusi memproses batch kecil terkendali (**maks. 5 akun paling lama belum disinkronkan**: `ORDER BY last_synced_at ASC NULLS FIRST LIMIT 5`) dengan *atomic lock* per `(linked_account_id, source)` pada `sync_states.locked_until` (+60 menit) dan retry eksponensial maks. 3× agar selalu selesai jauh di bawah batas timeout Vercel Hobby.
  - **Estimasi Durasi Deterministik (Opsi 3b)**:
    - Calendar menggunakan durasi aktual (`ended_at - started_at`); Input Manual menggunakan durasi input user.
    - Aktivitas titik waktu (**GitHub** pada repo & hari sama; **Google Drive** pada file & hari sama) dengan jeda berurutan **≤ 30 menit** dikelompokkan sebagai 1 sesi kerja dengan estimasi `(last_timestamp - first_timestamp) + 15 menit` (maks. 120 menit per sesi terisolasi), sedangkan item tunggal tanpa tetangga ≤ 30 menit diberi estimasi default **15 menit** (`is_duration_estimated = true`).
  - **Idempotent Upsert & Deduplikasi Lintas Akun**: Menyimpan ke `activities` (mencatat `linked_account_id` `ON DELETE SET NULL`, `title` terenkripsi AES-256-GCM) via Drizzle `onConflictDoUpdate()` pada `unique(user_id, source, external_id)` serta *cursor overlap* 5 menit.
  - **Throttle Sync Manual**: Endpoint `POST /api/sync` dilindungi **throttle client 60 detik** pada tombol UI dan pengecekan atomik server pada **`users.last_manual_sync_at`** (maks. 1×/menit per mahasiswa), dijalankan non-blocking via Next.js `after()` dan dipantau lewat polling ringan `GET /api/sync/status`.

### 6.4 Review Harian, Opsi Agregasi/1:1 & Input Manual
- **FR-09 — Review Draf Harian (Mode Agregasi vs 1:1, Terima / Edit Dampak / Buang)** *(Ref: `[S2] Layar Draf Hari Ini + aksi terima/edit/buang` · P0)*
  - Mahasiswa dapat memilih preferensi **`users.draft_grouping_mode`** (`'aggregated'` default *vs* `'individual'` 1:1):
    - **Mode Agregasi (Default)**: commit pada repo & hari yang sama, atau modifikasi berulang pada file Drive yang sama di hari yang sama, digabungkan menjadi **1 `draft_entry`** (banyak `activities` merujuk ke 1 `draft_entries.id` melalui `activities.draft_entry_id`) agar review tetap **≤ 5 menit/hari**; Calendar & Manual tetap 1:1.
    - **Mode Detail (1:1)**: setiap `activity` memetakan 1-ke-1 ke 1 kartu `draft_entry`.
  - Mahasiswa dapat melakukan 3 aksi utama via Server Actions:
    1. **Terima**: mengubah status draf menjadi `accepted` (memicu 1 momen *tactile spring* via `motion`).
    2. **Edit**: menyunting inline `dampak/hasil` (`impact_note`, terenkripsi AES-256-GCM) serta opsional mengoreksi durasi estimasi.
    3. **Buang**: mengubah status menjadi `dismissed` dengan *optimistic UI update* (`useOptimistic`), *toast undo* 5 detik (`sonner`), dan *rollback* otomatis jika gagal.
- **FR-10 — Input Aktivitas Manual Cepat & Pintasan Keyboard** *(Ref: `[S2] Input manual cepat + pintasan keyboard` · P1)*
  - Mahasiswa dapat menambahkan aktivitas magang non-sistem melalui tombol `+ Aktivitas` dengan mengisi maksimal **3 field** (`judul`, `durasi`, `dampak/hasil`). Sistem menyimpan record ke `activities` (`source=manual`, `external_id = crypto.randomUUID()`, `draft_entry_id` merujuk ke draf yang dibuat) sekaligus `draft_entries` (`title`, `summary`, `impact_note` terenkripsi AES-256-GCM), sehingga `DensitySignal` dan timeline 7 hari selalu mencakup aktivitas manual.
  - Mendukung pintasan keyboard `A` (Terima), `E` (Edit), `X` (Buang) pada kartu terfokus, serta navigasi `↑`/`↓` antar-kartu, otomatis nonaktif saat fokus di elemen input form.

### 6.5 Deteksi Sinyal Kepadatan & Ringkasan Mingguan
- **FR-11 — Mesin Aturan Sinyal Kepadatan (`DensitySignal`) & Penanda Kartu (Opsi 5a)** *(Ref: `[S3] Deteksi sinyal kepadatan (rule-based)` · P1)*
  - Modul **TypeScript murni** (`src/lib/wellbeing/density-signal.ts`, tanpa ML/LLM) yang dijalankan otomatis setiap selesai sync atau perubahan aktivitas manual, mengevaluasi *timestamp* aktivitas harian sesuai `users.timezone` atas **5 aturan deterministik**:
    1. **Durasi Total Harian (`daily_duration_exceeded`)**: total akumulasi `duration_minutes` (Calendar + Manual + sesi estimasi GitHub/Drive) dalam 1 hari kalender melampaui **480 menit (8 jam)** (atau melebihi kuota harian `target_hours_per_week / 5` bila target mingguan mahasiswa lebih rendah).
    2. **Rapat *Back-to-Back* (`back_to_back_meetings`)**: terdapat **`≥ 2` aktivitas kategori `meeting`** berurutan dengan jeda **`< 5 menit`** (atau bersinggungan) berdurasi akumulatif **`≥ 120 menit`**, atau **`≥ 3` rapat beruntun** tanpa jeda istirahat.
    3. **Jeda Singkat (`short_break_gaps`, `< 15 menit`)**: terdapat transisi antar-aktivitas berjadwal pada hari sama dengan selisih **`0 < (started_at_next - ended_at_prev) < 15 menit`**.
    4. **Aktivitas *After-Hours* (`after_hours_activity`, `≥ 22:00`)**: terdapat aktivitas dengan `started_at` atau `ended_at` pada rentang pukul **`22:00`–`04:59`** waktu lokal mahasiswa.
    5. **Aktivitas Akhir Pekan (`weekend_activity`)**: terdapat aktivitas pada hari **Sabtu** atau **Minggu** menurut *timezone* mahasiswa.
  - **Formula Skor (`0–3`) & Penanda Kartu (`Opsi 5a`)**: `score = min(3, count(triggered_rules))` disimpan idempoten berdasarkan `unique(user_id, signal_date)` di `wellbeing_signals` lengkap dengan array `reasons` (1 kalimat netral per pemicu). Sekaligus, `DensitySignal` mengembalikan pemetaan kartu pemicu spesifik untuk memperbarui `draft_entries.has_density_flag` & `density_flag_reasons` (`jsonb`, mis. `["Lewat 22:00"]`, `["Rapat beruntun"]`) sehingga hanya kartu penyebab yang diberi *amber tint* lembut di layar *Draf Hari Ini*.
- **FR-12 — Visualisasi Ringkasan Mingguan & Nudge Tanpa Penalti** *(Ref: `[S3] Ringkasan mingguan & nudge` · P1)*
  - Menampilkan grafik timeline aktivitas 7 hari per sumber, panel penjelasan sinyal kepadatan berwarna *amber* hangat, dan *nudge* ajakan istirahat ringan yang dapat ditutup/diabaikan tanpa penalti.

### 6.6 Logbook DataTable, Custom Format Prodi, Export Excel (`.xlsx`) & Retensi Data
- **FR-13 — Visual UI Logbook DataTable & Konfigurasi Custom Format Prodi (Level 1)** *(Ref: `[S3] Layar Logbook DataTable & Format Prodi` · P1)*
  - Mahasiswa dapat mengelola **Variabel Header Custom Prodi** pada `/settings/internship` (`internships.custom_fields` JSONB, mis. `nim`, `prodi`, `fakultas`, `divisi`, `dosen_pembimbing`) sekali saja tanpa menambah beban input harian.
  - Layar `/reports` menyajikan **Logbook DataTable** terstruktur (pola **BoardUI** + navigasi/sorting **Kobra**) untuk seluruh draf berstatus `accepted`, dengan filter SQL (rentang tanggal, kategori, sumber, akun tertaut) serta pencarian kata kunci (*search*) di memori pasca-dekripsi AES-256-GCM.
  - Panel **`Sesuaikan Format Prodi`** (`internships.export_template` JSONB, tersedia template default & tombol reset) memungkinkan mahasiswa mengatur urutan, visibilitas, dan label kolom tabel/Excel dari daftar variabel sistem (`{{tanggal}}`, `{{jam_mulai}}`, `{{jam_selesai}}`, `{{durasi_menit}}`, `{{kategori}}`, `{{sumber}}`, `{{judul}}`, `{{ringkasan}}`, `{{dampak}}`, `{{tautan_bukti}}`) serta menampilkan variabel header custom (`{{custom.<key>}}`), dengan pratinjau langsung pada DataTable.
- **FR-14 — Ekspor 1-Klik ke Excel (`.xlsx`) via ExcelJS** *(Ref: `[S4] Export Excel (.xlsx) & Riwayat Laporan` · P0)*
  - Route Handler `POST /api/reports/export` membaca draf `accepted` dalam rentang tanggal terpilih, mendekripsi teks aktivitas di server, lalu menggunakan **ExcelJS** + *safe column mapper* (`src/lib/export/excel-builder.ts`, berbasis *whitelist* variabel tanpa `eval`) untuk membangkitkan file **`.xlsx`** yang terdiri atas:
    1. **Blok Header Profil Magang**: nama mahasiswa, instansi, posisi, periode, nama pembimbing, dan seluruh variabel `internships.custom_fields` (mis. NIM, Prodi, Divisi).
    2. **Tabel Logbook Terformat**: header tebal, lebar kolom otomatis, format angka/durasi rapi, mengikuti urutan dan label kolom `export_template.sheet_columns[]` (atau template default).
  - Mengembalikan file `.xlsx` sebagai *binary download* langsung (`Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`) sekaligus mencatat riwayat ekspor (`title` terenkripsi AES-256-GCM, `period_start`, `period_end`, `entry_count`, `filename`, `status`) pada tabel `reports`, tanpa memerlukan scope Google tambahan dan tanpa pernah menyertakan *diff* kode atau isi dokumen mentah.
- **FR-15 — Retensi 90 Hari & Pembersihan Metadata Mentah** *(Ref: `[S4] Retention 90 hari & hapus metadata mentah` · P2)*
  - Saat draf diterima mahasiswa (`status = accepted`), data ringkas (`title`, `summary`, `impact_note` terenkripsi AES-256-GCM, serta `duration_minutes`) dikunci pada `draft_entries`.
  - Menggunakan job SQL harian pada **Supabase `pg_cron`** (`prune-expired-activities`) untuk menghapus baris `activities` yang telah melewati **90 hari** setelah draf terkait diterima mahasiswa (`draft_entries.accepted_at <= NOW() - INTERVAL '90 days'`).
  - Karena arah relasi foreign key berada di **`activities.draft_entry_id`** (`ON DELETE SET NULL`), penghapusan baris `activities` setelah 90 hari menjaga seluruh riwayat `draft_entries` dan `reports` (beserta seluruh kolom terenkripsinya) tetap utuh 100% tanpa pelanggaran integritas referensial.

---

## 7. Kebutuhan Non-Fungsional, Perbandingan 5 Referensi UI & Anti-Slop (Non-Functional Requirements)

### 7.1 Perbandingan 5 Referensi UI Modern & Keputusan Arah Visual
Dilakukan evaluasi komparatif terhadap **5 referensi sistem UI React modern** untuk menentukan arah desain yang paling selaras dengan tema **SDG 3 Digital Wellbeing**, arsitektur **Next.js 16 + Tailwind CSS v4 + shadcn/ui (Base UI)**, kebutuhan **Logbook DataTable** & penanda kartu `flag` (Opsi 5a), tenggat **15 Desember 2026**, serta kebijakan **nol ketergantungan berbayar**:

| Referensi UI | Fokus Utama & Karakter Visual | Fondasi Teknis & Distribusi | Model Lisensi / Harga | Kecocokan Proyek SDG 3 | Keputusan Adopsi |
| :--- | :--- | :--- | :--- | :---: | :--- |
| **1. Arc UI**<br>(`uiarc.dev`) | Komponen animasi & blok layout produk dengan filosofi **"calm motion"** (transisi tenang, halus, minim distraksi). | React, Next.js, Tailwind CSS, kompatibel `shadcn` CLI (`@uiarc/...`), `llms.txt` & MCP. | **Open Core** (**120+ komponen & 22 blok gratis** tanpa akun; Pro berbayar untuk blok lanjutan). | **Sangat Tinggi** — filosofi *calm motion* selaras langsung dengan tema kesejahteraan digital tanpa tekanan visual. | **ADOPSI UTAMA #1** (tier Open-Source gratis saja) untuk sistem gerak tenang (*calm motion*), stepper onboarding, form, dan transisi badge/kartu. |
| **2. BoardUI**<br>(`boardui.com`) | Sistem desain *dashboard-first* untuk aplikasi kaya data (DataTable, chart, kartu status, menu, input terstruktur) + modul agentic. | React, Tailwind CSS, React Aria, kompatibel `shadcn` registry CLI (`npx boardui@latest add`). | **Open Core** (komponen dashboard inti open-source gratis; Pro berbayar untuk template penuh). | **Sangat Tinggi** — kuat pada kepadatan informasi dashboard, kartu status `flag` *amber* (Opsi 5a), timeline 7 hari, dan **Logbook DataTable** (*modul AI/agentic tidak dipakai*). | **ADOPSI UTAMA #2** (komponen & pola dashboard/DataTable gratis saja; tolak modul AI composer/multi-agent). |
| **3. Kobra Systems**<br>(`kobra.systems`) | Komponen *app-interior* (sidebar, tabel, combobox, command menu) dengan paritas *light/dark mode* ketat, navigasi keyboard, motion, dan *sound design*. | **Base UI** + Tailwind CSS, format `shadcn` registry, Figma kit gratis. | **Freemium / Komersial Ketat** (hanya ~11 komponen gratis; pustaka penuh ~$199). | **Tinggi secara standar kualitas, rendah secara lisensi** — paritas *light/dark*, tabel, & keyboard sangat baik, tetapi mayoritas berbayar dan fitur *sound* bertentangan dengan ketenangan SDG 3. | **REFERENSI STANDAR ARSITEKTUR** — mengadopsi fondasi primitif **Base UI** (via shadcn/ui), paritas *light/dark* ketat, dan disiplin fokus/keyboard/sorting tabel tanpa membeli Kobra Pro; efek suara dinonaktifkan. |
| **4. Bencho**<br>(`bencho.dev`) | Pustaka 120+ *micro-interaction* taktil berbasis gestur (*hover, press, drag, swipe, toggle, dynamic island*) dengan parameter fisika yang dapat dikalibrasi. | React + fisika animasi modern, *live bench* & MCP server. | **Freemium** (blok rotasi gratis terbatas; repositori penuh & MCP di balik Bencho Pro). | **Sedang** — sangat baik untuk umpan balik taktil presisi, namun bila dipakai berlebihan berisiko menciptakan distraksi visual. | **REFERENSI KALIBRASI (1 MOMEN)** — mengadaptasi prinsip *tactile feedback* hanya untuk **1 momen penegasan** (aksi **Terima** kartu draf) dan *toast undo*, tanpa ketergantungan Bencho Pro. |
| **5. affectUI**<br>(`affectui.com`) | Komponen `.tsx` mandiri khusus produk **AI Agent** (*agent runs, traces, tool calls, autonomy dials, approval gates*). | Single-file `.tsx` bebas dependensi eksternal, `shadcn` CLI & MCP. | **Freemium** (subset MIT gratis; Pro berbayar untuk layar penuh). | **Rendah secara domain** — proyek ini secara tegas **tanpa AI/ML/LLM**, sehingga seluruh komponen AI agent tidak relevan. | **TOLAK MODUL AI; ADOPSI PRINSIP KODE SAJA** — hanya meniru kerapian struktur komponen `.tsx` mandiri & pola kartu *human review* (Terima/Edit/Buang). |

#### Sintesis Sistem Desain Final: **Calm Productivity & Data Dashboard**
- **Fondasi Primitif**: **shadcn/ui (Base UI)** + **Tailwind CSS v4** (`@theme inline`) — 100% open-source, selaras dengan arah arsitektur **Kobra** dan ekosistem Next.js 16.
- **Pola Visual, DataTable & Kartu Flag (Opsi 5a)**: Menggabungkan ketenangan transisi **Arc UI (*calm motion*)** dan struktur dashboard/DataTable/status badge **BoardUI** (*hairline borders* `1px`, kontras tenang, hierarki data jelas), dengan tepat **1 momen *tactile spring*** terkalibrasi ala **Bencho** pada aksi terima kartu.

### 7.2 Token Desain, Tipografi, Warna, Motion & Anti-Slop
- **NFR-01 — Sistem Warna Semantik & Paritas Light/Dark (Terinspirasi BoardUI & Kobra)**:
  - Palet warna didefinisikan dalam variabel CSS `@theme inline` di `src/app/globals.css` dengan paritas ketat antara mode *light* dan *dark*:
    - Permukaan netral tenang (warm neutral / zinc-slate dengan rasio kontras teks **≥ 4.5:1** di kedua mode) dan **1 warna aksen primer** yang terukur (tidak menyilaukan).
    - Pemisahan hierarki menggunakan *hairline border* `1px` (`--border`) dan perbedaan kontras permukaan halus (`--background` vs `--card` vs `--muted`), bukan *drop shadow* tebal.
  - Token warna status kartu dikunci secara konsisten di seluruh 5 layar:
    - `auto` (hasil sync): permukaan kartu netral (`--card`) + *hairline border* + badge sumber
    - `manual` (input manual): tint sekunder lembut (`--secondary`) + badge `Manual`
    - `flag` (**Opsi 5a — sinyal kepadatan**): tint **amber hangat lembut** (`--signal-bg` / `--signal-border` / `--signal-fg`, **bukan** merah) disertai badge pemicu spesifik (*"Lewat 22:00"*, *"Rapat beruntun"*, dll.) bergaya BoardUI
    - `error` (`--destructive`): khusus kegagalan sistem/sinkronisasi atau status `'Perlu taut ulang'`
- **NFR-02 — Tipografi, Geometri, Ikon & Calm Motion**:
  - **Tipografi**: Menggunakan variable font **Inter** atau **Geist Sans** (via `next/font/google`) untuk keterbacaan tinggi pada dashboard & Logbook DataTable, dipadukan dengan **Geist Mono** (`font-variant-numeric: tabular-nums`) untuk jam, durasi menit, tanggal, dan angka kolom tabel/grafik agar selalu rata vertikal.
  - **Geometri**: Radius terkendali dan konsisten: kartu `10px–12px`, dialog/sheet `14px–16px`, tombol `8px`, badge `pill`. Ikon seragam menggunakan **`lucide-react`**.
  - **Motion (*Calm Motion* ala Arc UI + 1 Momen ala Bencho)**:
    - Transisi standar bersifat tenang dan ringkas (`150–200ms`, kurva *ease-out* tanpa *overshoot* agresif).
    - Hanya terdapat **1 momen *tactile spring*** via library `motion`, yaitu ketika mahasiswa menerima kartu draf (`A` / Terima).
    - Tanpa efek suara (*sound off*) dan wajib menghormati preferensi sistem **`prefers-reduced-motion`**.
- **NFR-03 — Kepatuhan Anti-Slop (Zero AI-Slop Policy)**:
  - Antarmuka dan teks copy Bahasa Indonesia wajib bebas dari: *gradient* dekoratif, *glassmorphism*, efek *glow/blob*, ilustrasi buatan AI, emoji pada elemen UI, ikon ✨, komponen AI chat/trace palsu, angka statistik palsu, teks *lorem ipsum*, efek confetti, serta seluruh bentuk gamifikasi (*streak*, skor produktivitas, *leaderboard*).
  - Seluruh aksi destruktif yang dapat dibatalkan (membuang draf atau memutus tautan akun) menggunakan *toast undo* 5 detik (`sonner`), bukan dialog modal konfirmasi.

### 7.3 Aksesibilitas (WCAG 2.2 Level AA)
- **NFR-04 — Kontras, Target Sentuh & Navigasi Keyboard**:
  - Seluruh pasangan warna teks dan latar belakang pada mode *light* maupun *dark* wajib memiliki rasio kontras **≥ 4.5:1** (diverifikasi melalui halaman internal `/dev/tokens` dan audit *axe DevTools* dengan **0 pelanggaran kritis**).
  - Ukuran target klik/sentuh minimal **24×24 px** sesuai WCAG 2.2 SC 2.5.8 (*Target Size Minimum*).
  - Elemen yang sedang menerima fokus keyboard tidak boleh tertutup oleh komponen *sticky bar* atau *bottom navigation* sesuai WCAG 2.2 SC 2.4.11 (*Focus Not Obscured Minimum*), dengan indikator *focus ring* yang konsisten ala Base UI / Kobra.
  - Grafik Recharts pada halaman Ringkasan Mingguan wajib menyertakan tabel HTML `sr-only` agar data tetap dapat dibaca secara utuh oleh pengguna *screen reader*.

### 7.4 Keamanan, Enkripsi Penuh (`7a`) & Operasional Serverless (Vercel + Supabase)
- **NFR-05 — Enkripsi Penuh AES-256-GCM (Opsi 7a) & Performa Dekripsi**:
  - Seluruh kredensial OAuth (`linked_accounts.access_token`, `refresh_token`) **dan** seluruh teks aktivitas sensitif (`activities.title`, `draft_entries.title`, `draft_entries.summary`, `draft_entries.impact_note`, serta `reports.title`) disimpan terenkripsi menggunakan **AES-256-GCM** (`iv` acak 12 byte + `authTag` 16 byte, format `v1:<iv>:<tag>:<cipher>`).
  - Filter utama Logbook DataTable (`work_date`, `category`, `source`, `status`, `linked_account_id`) dijalankan terindeks di SQL PostgreSQL, sedangkan pencarian kata kunci (*keyword search*) dijalankan di memori/client setelah dekripsi (~1–3 ms untuk 500 baris memanfaatkan akselerasi hardware **AES-NI** di Node.js).
  - Kunci enkripsi `TOKEN_ENCRYPTION_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `DATABASE_URL`, `CRON_SECRET`, serta `GITHUB_CLIENT_SECRET` / `GOOGLE_CLIENT_SECRET` disimpan khusus sebagai *server-only environment variables* di Vercel (dilarang keras menggunakan prefix `NEXT_PUBLIC_`).
  - `TOKEN_ENCRYPTION_KEY` produksi wajib dijaga konsistensinya dan dilarang dirotasi tanpa prosedur re-enkripsi data (didokumentasikan eksplisit di `README.md`).
- **NFR-06 — Kompatibilitas Eksekusi Vercel Hobby & Supabase Free**:
  - Koneksi **Drizzle ORM** (`postgres.js`) dari Vercel Serverless Functions wajib menggunakan **Supabase Supavisor Transaction Pooler URL (port `6543`)** dengan opsi `{ prepare: false }` agar tidak kehabisan koneksi database saat *serverless scaling*, sedangkan migrasi Drizzle Kit menggunakan Session/Direct URL.
  - Karena **Vercel Hobby Cron dibatasi 1×/hari**, penjadwalan sinkronisasi tiap 30–60 menit dijalankan oleh **Supabase `pg_cron` + `pg_net`** yang mengirim HTTP `POST` terautentikasi (`CRON_SECRET`) ke `/api/cron/sync` dengan **batching maks. 5 akun/eksekusi**, sementara retensi 90 hari berjalan sebagai SQL cron harian langsung di `pg_cron`.
  - Untuk mencegah **Supabase Free Tier 7-day inactivity pause**, disiapkan workflow **GitHub Actions** ringan yang melakukan HTTP `GET` ke `/api/health` setiap 3 hari sekali.

---

## 8. Arsitektur Teknis & Skema Database (Technical Architecture & Data Model)

### 8.1 Spesifikasi Tech Stack
| Lapisan | Teknologi & Versi | Keterangan Penggunaan |
| :--- | :--- | :--- |
| **Fullstack Framework** | **Next.js 16** (App Router, Turbopack, TypeScript Strict) | React Server Components (RSC), Server Actions untuk mutasi cepat, Route Handlers untuk OAuth, Cron Batch, Sync (`after()`), dan Export `.xlsx`. |
| **Database & Auth** | **Supabase (PostgreSQL + Auth `@supabase/ssr` + RLS + `pg_cron` + `pg_net`)** | 8 tabel domain pada schema `public` dengan `uuid` FK ke `auth.users(id)`, isolasi data berlapis RLS, penjadwalan cron sub-harian & retensi 90 hari gratis. |
| **ORM, Validasi & Export** | **Drizzle ORM** (`postgres.js`, `prepare: false` via Supavisor `:6543`) + **Zod** + **ExcelJS** | Query type-safe, migrasi SQL terkontrol (`drizzle-kit`), validasi skema ketat, pembangkitan workbook `.xlsx` terformat di server. |
| **UI, DataTable, Motion & Chart** | **shadcn/ui (Base UI) + Tailwind CSS v4 + Arc UI (OSS) + BoardUI (OSS)** | Arah visual *Calm Productivity & Data Dashboard*, Logbook DataTable terstruktur, font **Inter / Geist Sans + Geist Mono** (`tabular-nums`), ikon **`lucide-react`**, animasi **`motion`**, chart **Recharts**, toast **`sonner`**. |
| **Enkripsi & Keamanan** | **Node.js `crypto` (AES-256-GCM)** | Enkripsi penuh token OAuth dan seluruh teks sensitif (`title`, `summary`, `impact_note`, judul laporan) di lapis server (`TOKEN_ENCRYPTION_KEY`). |
| **Testing & Quality Gate** | **Vitest + ESLint + TypeScript Compiler (`tsc --noEmit`) + axe DevTools** | TDD (`RED → GREEN → REFACTOR`) dengan mock `fetch` & `vi.useFakeTimers()`, coverage ≥ 80% pada modul berisiko tinggi. |
| **Target Deployment** | **Vercel (Hobby Plan)** + **Supabase (Free Plan)** | Preview deployment otomatis per PR, HTTPS bawaan Vercel, environment variables terpisah (Development / Preview / Production). |

### 8.2 Diagram Entity Relationship (ERD — 8 Tabel Domain PostgreSQL)
Skema database PostgreSQL di schema `public` tetap terdiri atas tepat **8 tabel domain** (tanpa tabel `reviews`), seluruhnya terhubung ke `auth.users(id)` dan dilindungi **Row Level Security (`auth.uid() = user_id`)**. Perhatikan pembaruan arsitektur dari audit CTO:
- Arah FK `activities.draft_entry_id` (`ON DELETE SET NULL`) mendukung **Mode Agregasi (N:1)** sekaligus **Mode Detail (1:1)** tanpa tabel tambahan, dan tetap aman 100% saat `activities` di-prune setelah 90 hari.
- `last_manual_sync_at` diletakkan pada tabel `users` untuk rate limit atomik 1×/menit per mahasiswa.
- `linked_accounts.source_config` menyimpan konfigurasi *source routing* granular (`9route`) per akun Google.

```mermaid
erDiagram
    users ||--o| internships : "memiliki profil magang"
    users ||--o{ linked_accounts : "menautkan 1+ akun OAuth"
    users ||--o{ sync_states : "isolasi RLS status sync"
    users ||--o{ activities : "memiliki metadata aktivitas"
    users ||--o{ draft_entries : "meninjau draf harian"
    users ||--o{ wellbeing_signals : "menerima sinyal kepadatan"
    users ||--o{ reports : "riwayat export Excel"
    linked_accounts ||--o{ sync_states : "memiliki kursor per sumber"
    linked_accounts |o--o{ activities : "menyinkronkan aktivitas"
    draft_entries |o--o{ activities : "agregasi N:1 atau detail 1:1"

    users {
        uuid id PK "FK -> auth.users(id) ON DELETE CASCADE"
        text name
        text email UK
        text timezone "Default Asia/Jakarta"
        text draft_grouping_mode "aggregated (default) | individual"
        timestamptz last_manual_sync_at "Rate limit sync manual 1x/menit (nullable)"
        timestamptz created_at
        timestamptz updated_at
    }

    internships {
        uuid id PK
        uuid user_id FK "UK (1:1 per mahasiswa), ON DELETE CASCADE"
        text company_name "Nama instansi magang"
        text position "Posisi/peran magang"
        date start_date
        date end_date
        smallint target_hours_per_week
        text supervisor_name "Nama pembimbing untuk header laporan (nullable)"
        jsonb custom_fields "Variabel header custom prodi mis. NIM/Prodi/Divisi (default [])"
        jsonb export_template "Urutan, visibilitas & label kolom DataTable/Excel (nullable, pakai default)"
        timestamptz created_at
        timestamptz updated_at
    }

    linked_accounts {
        uuid id PK
        uuid user_id FK
        text provider "github | google (mendukung 1+ akun per provider)"
        text provider_user_id "UK bersama (user_id, provider)"
        text account_label "Username GitHub atau email Google untuk pembeda UI"
        text access_token "AES-256-GCM"
        text refresh_token "AES-256-GCM (khusus Google; null untuk GitHub OAuth App)"
        jsonb scopes
        jsonb allowlisted_repos "Khusus GitHub per akun personal/org + flag private opt-in (nullable)"
        jsonb source_config "Khusus Google 9route: calendar/drive toggle + selected IDs (nullable)"
        text status "connected | needs_relink"
        timestamptz expires_at "Khusus Google; null untuk GitHub OAuth App"
        timestamptz created_at
        timestamptz updated_at
    }

    sync_states {
        uuid id PK
        uuid user_id FK "Untuk RLS auth.uid() = user_id"
        uuid linked_account_id FK "ON DELETE CASCADE"
        text source "github | calendar | drive (UK bersama linked_account_id)"
        text cursor_token "startPageToken / nextPageToken / timestamp (nullable)"
        text status "idle | running | failed"
        timestamptz locked_until "Anti-overlap lock 60 menit per akun-sumber (nullable)"
        timestamptz last_synced_at "Nullable (dipakai ordering batch cron)"
        text error_message "Nullable"
        timestamptz created_at
        timestamptz updated_at
    }

    activities {
        uuid id PK
        uuid user_id FK
        uuid linked_account_id FK "Nullable (source=manual), ON DELETE SET NULL"
        uuid draft_entry_id FK "Nullable, ON DELETE SET NULL (mendukung N:1 agregasi & 1:1)"
        text source "github | calendar | drive | manual"
        text external_id "UK bersama (user_id, source) — dedup lintas akun"
        text category "coding | meeting | document | manual"
        text title "AES-256-GCM (commit dipotong maks 140 char)"
        timestamptz started_at
        timestamptz ended_at "Nullable"
        smallint duration_minutes "Aktual Calendar/Manual atau estimasi deterministik GitHub/Drive"
        boolean is_duration_estimated "True untuk estimasi GitHub/Drive"
        jsonb raw_metadata "Metadata saja (nullable, dihapus setelah 90 hari)"
        timestamptz pruned_at "Nullable"
        timestamptz created_at
        timestamptz updated_at
    }

    draft_entries {
        uuid id PK
        uuid user_id FK
        date work_date
        text category "coding | meeting | document | manual"
        text source "github | calendar | drive | manual"
        text title "AES-256-GCM (judul ringkas draf)"
        text summary "AES-256-GCM (1 baris ringkasan)"
        text impact_note "AES-256-GCM (field edit dampak/hasil, nullable)"
        smallint duration_minutes
        boolean is_duration_estimated
        smallint source_item_count "1 untuk 1:1, >=1 untuk mode agregasi"
        text status "pending | accepted | dismissed"
        boolean has_density_flag "Opsi 5a: true khusus kartu pemicu kepadatan"
        jsonb density_flag_reasons "Label pemicu kartu mis. Lewat 22:00 / Rapat beruntun (default [])"
        timestamptz accepted_at "Nullable"
        timestamptz created_at
        timestamptz updated_at
    }

    wellbeing_signals {
        uuid id PK
        uuid user_id FK
        date signal_date "UK bersama user_id"
        smallint score "Skor 0..3"
        jsonb triggered_rules "Daftar aturan timestamp yang terpicu"
        jsonb reasons "Array alasan 1 kalimat netral per pemicu"
        timestamptz nudge_dismissed_at "Nullable"
        timestamptz created_at
        timestamptz updated_at
    }

    reports {
        uuid id PK
        uuid user_id FK
        text title "AES-256-GCM (judul ringkas laporan Excel)"
        date period_start
        date period_end
        smallint entry_count "Jumlah baris draf accepted yang diekspor"
        text filename "Nama file .xlsx yang dihasilkan"
        text status "completed | failed"
        text error_message "Nullable"
        timestamptz created_at
        timestamptz updated_at
    }
```

### 8.3 Ringkasan Kontrak Route App Router (5 Layar), Server Actions & Route Handlers
Tabel berikut menjadi acuan dasar penyusunan `docs/contract.md` dan tipe TypeScript `src/types/` pada Sprint `S0-Foundation`:

| Layar / Endpoint | Route / Mekanisme Next.js | Data RSC / Payload & Perilaku Utama |
| :--- | :--- | :--- |
| **Auth Callback (Opsi A)** | `GET /auth/callback` (Supabase Auth) | Menukar `code` Supabase Auth untuk login/register 1-klik Google/GitHub (scope identitas dasar saja, terpisah dari `linked_accounts`) lalu mengarahkan ke `/onboarding` atau `/drafts/today`. |
| **App Shell Layout** | `src/app/(app)/layout.tsx` (RSC) | Memverifikasi sesi via `requireAuthUser()`, memuat `user` (`id`, `name`, `email`, `timezone`, `draftGroupingMode`, `lastManualSyncAt`), `onboardingComplete`, dan ringkasan `linkedAccounts[]` (`id`, `provider`, `accountLabel`, `status`: `connected \| needs_relink`). |
| **1. Onboarding & Tautan Akun** | `GET /onboarding` (RSC + Server Actions) | Memuat `internship` (atau `null`) serta daftar `linkedAccounts` (`github[]`, `google[]` termasuk `sourceConfig`); mutasi via `saveInternshipAction`, `updateGoogleSourceConfigAction`, dan `unlinkAccountAction`. |
| **2. Draf Hari Ini** | `GET /drafts/today` (RSC + Client Actions) | Memuat `workDate`, `draftGroupingMode`, `groups` (`coding`, `meeting`, `document`, `manual` → daftar `DraftEntry` terdekripsi beserta `accountLabel`, `hasDensityFlag`, `densityFlagReasons[]`), dan `syncStates[]`. Mutasi via `acceptDraftAction`, `updateDraftAction` (`impact_note` + opsional koreksi `duration_minutes`), `dismissDraftAction`, `restoreDraftAction`, `createManualDraftAction`, dan `setDraftGroupingModeAction`. |
| **3. Ringkasan Mingguan** | `GET /summary/weekly` (RSC + Server Action) | Memuat `weekRange` (`start`, `end`), `timelineDays` (7 hari × jam per `source`), `signal` (`score` 0–3, `reasons[]`, `nudgeDismissedAt`), `acceptedCount`; aksi `dismissNudgeAction`. |
| **4. Logbook DataTable & Export Excel** | `GET /reports` (RSC + Server Action) | Memuat `periodFilter` (`start`, `end`), `customFields[]`, `exportTemplate` (atau default), `availableVariables[]`, `acceptedEntries[]` (terdekripsi untuk DataTable + client search/sort/filter), serta riwayat `reports[]`; mutasi template via `saveExportTemplateAction` (validasi Zod). |
| **5. Pengaturan Profil, Routing & Allowlist** | `GET /settings/internship` (RSC + Server Actions) | Memuat `internship` (termasuk `customFields[]`), daftar `githubAccounts[]` (`id`, `accountLabel`, `status`, `hasPrivateRepoScope`, `allowlistedRepos[]`, `availableRepos` personal+org terpaginasi), dan daftar `googleAccounts[]` (`id`, `accountLabel`, `status`, `sourceConfig`, daftar kalender & folder Drive); mutasi via `saveInternshipAction`, `updateAllowlistAction(linkedAccountId, repos)`, dan `updateGoogleSourceConfigAction(linkedAccountId, config)`. |
| **OAuth Integrasi Multi-Akun** | `GET /api/oauth/{github\|google}/connect` & `/callback` | Mengelola `state` CSRF cookie (`HttpOnly`, mendukung `?mode=add\|relink\|upgrade&accountId=...`), scope GitHub `read:user public_repo read:org` (+ opt-in `repo`), `prompt=select_account consent` untuk Google, serta upsert terenkripsi AES-256-GCM ke `linked_accounts` berdasarkan `(user_id, provider, provider_user_id)`. |
| **Sync Terjadwal & Manual** | `POST /api/cron/sync` · `POST /api/sync` · `GET /api/sync/status` | `/api/cron/sync` dipanggil `pg_cron`+`pg_net` (`CRON_SECRET`) dalam batch maks. 5 akun; `/api/sync` memeriksa atomik `users.last_manual_sync_at` (throttle 1×/menit) lalu menjalankan sync non-blocking via `after()`; `/api/sync/status` melayani polling ringan client. |
| **Export Excel (`.xlsx`)** | `POST /api/reports/export` | Menerima rentang tanggal (atau `reportId` untuk unduh ulang), memvalidasi sesi & kepemilikan, mendekripsi draf `accepted`, membangkitkan file `.xlsx` memakai **ExcelJS** sesuai `custom_fields` & `export_template`, mencatat riwayat di `reports`, dan mengembalikan stream `.xlsx`. |
| **Healthcheck Anti-Pause** | `GET /api/health` | Melakukan query ringan ke Supabase untuk dipanggil GitHub Actions tiap 3 hari sekali (mencegah *7-day inactivity pause* Supabase Free). |

---

## 9. Jadwal Pelaksanaan, Rencana Sprint & Rincian Backlog (Roadmap & Backlog)

### 9.1 Ringkasan 5 Sprint & Alokasi Waktu (Revisi Realistis: 3 – 15 Desember 2026)
Dengan pemangkasan integrasi Google Docs/Sheets API (beralih ke Excel `.xlsx` lokal di server) dan penghapusan kode refresh GitHub OAuth App yang tidak perlu, total estimasi menyusut menjadi **82 jam** (~41 jam per anggota tim untuk 2 developer) dan seluruh sprint dimulai dari **3 Desember 2026** dengan 1 hari penuh penyangga (**14 Desember**) sebelum deadline **15 Desember 2026**:

| Sprint | Rentang Tanggal | Fokus Utama | Jumlah Item | Total Estimasi | Tag Checkpoint |
| :--- | :--- | :--- | :---: | :---: | :---: |
| **S0-Foundation** | Kam 3 – Jum 4 Des 2026 | Kontrak DB 8 tabel PostgreSQL & App Router, Bootstrap Next.js 16 + Supabase + Drizzle, Design System Calm Dashboard (Arc UI + BoardUI + Base UI) + Wireframe 5 Layar | 3 | **10 Jam** | `s0-done` |
| **S1-Sync** | Sab 5 – Min 6 Des 2026 | Supabase Auth 1-klik (Opsi A) & RLS, OAuth GitHub (Multi-Akun & Org) & Google (`9route` Source Routing) terenkripsi AES-256-GCM, Onboarding Wizard, Allowlist Repo | 5 | **22 Jam** | `s1-done` |
| **S2-Review** | Sen 7 – Rab 9 Des 2026 | Connector GitHub/Calendar/Drive (TS), Scheduler `pg_cron` Batching + Estimasi Durasi + Throttle Manual, Layar Draf Hari Ini (Mode Agregasi/1:1 & Kartu Flag 5a), Input Manual & Pintasan `A`/`E`/`X` | 5 | **26 Jam** | `s2-done` |
| **S3-Signal** | Kam 10 – Jum 11 Des 2026 | Engine `DensitySignal` TS (skor 0–3 + flag kartu 5a), Layar Ringkasan Mingguan & Nudge, Layar Logbook DataTable & Panel Format Prodi | 3 | **13 Jam** | `s3-done` |
| **S4-Export** | Sab 12 – Min 13 Des 2026 | Export Excel (`.xlsx`) via ExcelJS, Retensi 90 hari (`pg_cron`), Seeder & Demo 90 detik, Deploy Vercel + Supabase + Anti-Pause | 4 | **11 Jam** | `s4-done` |
| **Buffer & Final** | Sen 14 – Sel 15 Des 2026 | Verifikasi akhir akun demo di domain HTTPS Vercel, gladi bersih demo 90 detik, penyerahan kompetisi | — | *Buffer 1 Hari* | `v1.0.0` |
| **TOTAL** | **3 – 15 Des 2026** | **Seluruh Cakupan MVP Single-Role Mahasiswa** | **20 Item** | **82 Jam** | — |

### 9.2 Matriks Ketertelusuran 20 Item Backlog (Terselaraskan BRD v3.0)
> **Catatan Sinkronisasi Board**: Board [GitHub Project #8](https://github.com/users/amrudzr/projects/8) sudah disinkronkan dengan matriks ini pada 2 Des 2026 (20 item, 82 jam; seluruh judul, deskripsi *Done jika*/*Workflow*/*Guardrail*, dan estimasi #5 serta #17 telah diperbarui).

| No | Sprint | Target Item Backlog (BRD v3.0) | Owner | Prioritas | Estimasi | Kriteria Selesai Utama (*Done Jika*) |
| :---: | :--- | :--- | :---: | :---: | :---: | :--- |
| **1** | `S0-Foundation` | `[S0] Kunci kontrak skema DB & API` | `Both` | **P0** | 3 jam | ERD 8 tabel PostgreSQL (`uuid`, RLS, `activities.draft_entry_id`, `users.draft_grouping_mode`, `users.last_manual_sync_at`, `linked_accounts.source_config`, `internships.custom_fields/export_template`) disetujui, `docs/contract.md` & tipe TS `src/types/` selaras. |
| **2** | `S0-Foundation` | `[S0] Bootstrap Next.js 16 + Supabase + Drizzle ORM` | `A-Backend` | **P0** | 3 jam | Next.js 16 App Router + TypeScript strict + Drizzle ORM (Supavisor `:6543`, `prepare: false`) + ExcelJS + Vitest + ESLint + CI GitHub Actions hijau, serta kerangka workspace `.agents/{rules,workflows,plans}` + `AGENTS.md` + `CHANGELOG.md` awal (Keep a Changelog) terpasang. |
| **3** | `S0-Foundation` | `[S0] Design system Calm Dashboard (Arc UI + BoardUI + Base UI) + wireframe 5 layar` | `B-Frontend` | **P1** | 4 jam | 5 layar ter-sketch, token warna light/dark (termasuk kartu flag *amber* BoardUI + *calm motion* Arc UI) + font Inter/Geist Sans & Mono terpasang, kontras `/dev/tokens` ≥ 4.5:1, tanpa streak/gamifikasi/Pro lock-in, checklist anti-slop terdokumentasi. |
| **4** | `S1-Sync` | `[S1] Auth mahasiswa (Supabase Auth Opsi A) & isolasi data RLS` | `A-Backend` | **P0** | 4 jam | Social login 1-klik Google/GitHub (scope dasar) + email cadangan berfungsi, RLS aktif di 8 tabel + guard `requireAuthUser()` menolak akses lintas akun (403/404), test Vitest TDD lolos (coverage ≥ 80%). |
| **5** | `S1-Sync` | `[S1] OAuth GitHub (Multi-Akun & Org) + enkripsi AES-256-GCM` | `A-Backend` | **P0** | 5 jam | Route Handler callback scope `read:user public_repo read:org` tukar code → `access_token` terenkripsi AES-256-GCM (tanpa refresh token GitHub), mendukung 1+ akun (`account_label`), `401` → `'Perlu taut ulang'`, grep DB/log bebas `gho_`/`ghu_`. |
| **6** | `S1-Sync` | `[S1] OAuth Google (Multi-Akun & Source Routing 9route, tanpa Gmail)` | `A-Backend` | **P0** | 6 jam | `access_token` + `refresh_token` terenkripsi AES-256-GCM, mendukung 1+ akun (`prompt=select_account consent`), `source_config` toggle Calendar/Drive & filter kalender/folder, 0 scope `gmail.*`, `invalid_grant` → `'Perlu taut ulang'`. |
| **7** | `S1-Sync` | `[S1] Onboarding wizard & status tautan multi-akun` | `B-Frontend` | **P1** | 4 jam | Stepper 3 langkah (pola Arc UI) berfungsi, daftar multi-akun per provider + `+ Tambah akun` + toggle routing Google terlihat, bisa lanjut via `'Lewati dulu'`, putus tautan via toast undo `sonner` tanpa memutus login, aksesibel keyboard. |
| **8** | `S1-Sync` | `[S1] Allowlist repository personal & organisasi per akun GitHub` | `Both` | **P1** | 3 jam | Allowlist (`affiliation=owner,collaborator,organization_member`) & opt-in repo privat (`repo`) dikelola per akun GitHub; info persetujuan *Org Owner* tampil jelas; connector hanya memanggil repo di allowlist. |
| **9** | `S2-Review` | `[S2] Connector GitHub: commits, PR, issues` | `A-Backend` | **P0** | 6 jam | Pesan commit dipotong maks. 140 char, `files[].patch`/diff tidak disimpan, `401` → `needs_relink`, backoff `403`/`429` sesuai `X-RateLimit-Reset`, test Vitest mock `fetch` coverage ≥ 80%. |
| **10** | `S2-Review` | `[S2] Connector Google Calendar + Drive metadata (terfilter 9route)` | `A-Backend` | **P0** | 6 jam | Menghormati `source_config` (toggle layanan + filter kalender/folder), simpan `name, mimeType, modifiedTime, webViewLink`, isi dokumen tidak pernah di-fetch, cursor tersimpan di `sync_states`, event all-day & cancelled tertangani. |
| **11** | `S2-Review` | `[S2] Scheduler sync (`pg_cron` batch), estimasi durasi, throttle & upsert` | `A-Backend` | **P0** | 5 jam | Batch maks. 5 akun/cron + atomic lock `locked_until` 60 mnt, estimasi durasi deterministik (sesi ≤ 30 mnt + 15 mnt / default 15 mnt), throttle manual `users.last_manual_sync_at` 1×/mnt, upsert `ON CONFLICT (user_id, source, external_id) DO UPDATE`, enkripsi AES-256-GCM. |
| **12** | `S2-Review` | `[S2] Layar Draf Hari Ini (mode Agregasi/1:1, kartu flag 5a, aksi A/E/X)` | `B-Frontend` | **P0** | 6 jam | Toggle mode Agregasi (default) vs 1:1, kartu per kategori + badge flag *amber* (Opsi 5a, BoardUI + Arc UI), edit dampak (+ opsional koreksi durasi), 1 momen *tactile spring* Bencho saat terima, tombol Sync throttle 60 detik, empty state `'Tidak ada aktivitas tercatat. Tidak apa-apa.'`, `useOptimistic` + rollback. |
| **13** | `S2-Review` | `[S2] Input manual cepat + pintasan keyboard` | `B-Frontend` | **P1** | 3 jam | Form manual ≤ 3 field (`source=manual`), pintasan `A`/`E`/`X` + `↑`/`↓` berfungsi di daftar draf dan otomatis mati saat fokus di dalam field input. |
| **14** | `S3-Signal` | `[S3] Deteksi sinyal kepadatan (rule-based) & pemetaan flag kartu` | `A-Backend` | **P1** | 4 jam | Fungsi murni TypeScript tanpa ML/LLM, evaluasi 5 aturan timestamp sesuai timezone mahasiswa, skor 0–3 + alasan 1 kalimat netral di `wellbeing_signals`, serta pembaruan `has_density_flag` & `density_flag_reasons` kartu pemicu (Opsi 5a), unit test Vitest coverage ≥ 80%. |
| **15** | `S3-Signal` | `[S3] Ringkasan mingguan & nudge` | `B-Frontend` | **P1** | 4 jam | Timeline 7 hari Recharts (pola BoardUI) + tabel `sr-only`, panel sinyal *amber* hangat, nudge *calm motion* bisa diabaikan tanpa penalti, bebas streak/leaderboard. |
| **16** | `S3-Signal` | `[S3] Layar Logbook DataTable & panel Sesuaikan Format Prodi` | `B-Frontend` | **P1** | 5 jam | Logbook DataTable rapi (BoardUI + Kobra keyboard/sort), filter SQL + search kata kunci pasca-dekripsi, panel `'Sesuaikan Format Prodi'` (urutan/label kolom + variabel `custom_fields`), pratinjau langsung, tombol Export `.xlsx` & riwayat unduh ulang. |
| **17** | `S4-Export` | `[S4] Export Excel (.xlsx) via ExcelJS & riwayat laporan` | `A-Backend` | **P0** | 2 jam | Route Handler `POST /api/reports/export` mendekripsi draf `accepted`, membangkitkan file `.xlsx` terformat (header `custom_fields` + kolom `export_template`) via ExcelJS, mencatat riwayat di `reports`, test Vitest verifikasi kolom/substitusi aman & bebas diff/isi file. |
| **18** | `S4-Export` | `[S4] Retention 90 hari & hapus metadata mentah` | `A-Backend` | **P2** | 2 jam | Job SQL harian `pg_cron` menghapus `activities` > 90 hari pasca-accepted tanpa merusak `draft_entries`/`reports` (`activities.draft_entry_id ON DELETE SET NULL`), seluruh enkripsi tetap utuh, test Vitest `vi.useFakeTimers()` lolos, larangan rotasi `TOKEN_ENCRYPTION_KEY` tercatat di `README.md`. |
| **19** | `S4-Export` | `[S4] Polish, seed data, skrip demo 90 detik` | `B-Frontend` | **P1** | 4 jam | Seeder realistis 2 minggu (`src/db/seed.ts`), skrip demo 90 detik utuh hingga unduh file `.xlsx`, screenshot light/dark, 0 pelanggaran kritis axe DevTools & lolos checklist anti-slop. |
| **20** | `S4-Export` | `[S4] Deploy Vercel + Supabase (Env, `pg_cron`, HTTPS, OAuth redirect produksi)` | `Both` | **P0** | 3 jam | Berjalan penuh di domain HTTPS Vercel, `pg_cron`+`pg_net` batching aktif, GitHub Actions ping `/api/health` aktif, OAuth callback produksi sukses pada akun demo pre-configured, Vercel Function Logs bersih dari error, lulus checklist `.agents/workflows/deploy-production.md`, dan rilis `v1.0.0` dipromosikan di `CHANGELOG.md`. |

### 9.3 Tata Kelola Pengembangan & Quality Gates (`workflow-patterns`)
1. **Manajemen Branch, Kepemilikan File & Tracking Perubahan (`AGENTS.md` / `.agents/` / `CHANGELOG.md`)**:
   - Format branch: `feat/<sprint>-<slug>` (contoh: `feat/s1-github-oauth`).
   - Menggunakan *Conventional Commits*, wajib minimal **1 PR review** dari rekan tim sebelum *merge* (dilengkapi preview URL otomatis dari Vercel), serta menerapkan aturan *one-owner-per-file* di dalam sprint yang sama.
   - Setiap PR yang di-*merge* wajib mematuhi *guardrails* di `AGENTS.md` & `.agents/rules/` serta menambahkan entri perubahan di bawah `## [Unreleased]` pada `CHANGELOG.md` (format `[<Sprint>][<FR/NFR>]`); setiap tag checkpoint sprint (`s0-done`–`s4-done` → `v1.0.0`) dipromosikan melalui `.agents/workflows/release-changelog.md`.
2. **Strategi Pengujian (TDD & Smoke Testing)**:
   - Seluruh modul backend/server berisiko tinggi (Auth/RLS guard, AES-256-GCM crypto, OAuth, Allowlist & Google Source Routing, Connectors, Sync Batch Lock/Estimasi Durasi/Throttle/Upsert, `DensitySignal` + flag kartu, ExcelJS Builder, Retensi 90 hari) wajib dibangun dengan siklus **TDD Vitest (`RED → GREEN → REFACTOR`)** dengan cakupan pengujian (*coverage*) **≥ 80%**.
   - Seluruh 5 layar frontend wajib memiliki *smoke test* render/rute serta lulus pemeriksaan daftar anti-slop dan WCAG 2.2 AA.
3. **Lima Gerbang Kualitas Wajib (*Mandatory Quality Gates*)**:
   Setiap Pull Request wajib lulus 5 perintah berikut pada CI GitHub Actions dan lokal:
   - `pnpm test` (Vitest unit & integration test hijau)
   - `pnpm lint` (ESLint bersih tanpa error)
   - `pnpm typecheck` (`tsc --noEmit` ketat tanpa error)
   - `pnpm build` (`next build` produksi berhasil tanpa error)
   - `pnpm db:check` (Validasi konsistensi skema Drizzle ORM & file migrasi)
4. **Protokol Eskalasi**:
   - Setiap penyimpangan teknis atau hambatan eksternal wajib dicatat menggunakan prefix `DEVIATION:` atau `BLOCKED:` pada komentar/body item backlog.
5. **Prosedur Bootstrap Aman pada Direktori Berisi `docs/` (`S0-Foundation`)**:
   - Karena direktori repositori telah memiliki folder `docs/` (`BRD.md`, `PRD.md`, `ARCHITECTURE.md`) serta dapat memuat `.agents/`, `AGENTS.md`, dan `CHANGELOG.md` sebelum eksekusi `[S0] Bootstrap Next.js 16 + Supabase + Drizzle ORM`, inisialisasi `pnpm create next-app@latest` wajib dijalankan ke sub-direktori sementara (misal `_app_tmp`) lalu memindahkan file hasil bootstrap ke root repositori tanpa menimpa `docs/`, `.agents/`, `AGENTS.md`, maupun `CHANGELOG.md`.

---

## 10. Manajemen Risiko & Strategi Mitigasi (Risk Register)

| ID | Risiko Teknis / Bisnis | Probabilitas | Dampak | Strategi Mitigasi |
| :--- | :--- | :---: | :---: | :--- |
| **R-01** | **Kedaluwarsa Token 7 Hari & Akses Juri pada Mode Testing Google OAuth** (`calendar.readonly`, `drive.metadata.readonly`) | Tinggi | Tinggi | • Pisahkan login 1-klik (Opsi A, scope identitas dasar) dari penautan data agar halaman login tetap bersih.<br>• Penjurian menggunakan **akun demo *pre-configured*** (termasuk multi-akun demo) yang seluruh emailnya sudah terdaftar sebagai **Test Users** di Google Cloud Console.<br>• Gunakan `prompt=select_account consent` untuk multi-akun; tangani `invalid_grant` dengan mengubah status akun terkait ke `needs_relink` (`'Perlu taut ulang'`); taut ulang akun demo H-1 sebelum 15 Des 2026. |
| **R-02** | **Blokir *OAuth App Access Restrictions* pada Repo Privat GitHub Organization** | Tinggi | Sedang | • Scope awal `read:user public_repo read:org` langsung mendukung seluruh repo **publik** organisasi tanpa persetujuan admin.<br>• Untuk repo **privat** organisasi (setelah *opt-in* `repo`), tampilkan panduan UI yang jelas cara meminta persetujuan *Org Owner*, dengan fallback tetap menampilkan & menyinkronkan repo personal/publik tanpa error. |
| **R-03** | **Batas Vercel Hobby Cron (1×/Hari) & Timeout Serverless Function** | Tinggi | Tinggi | • Gunakan **Supabase `pg_cron` + `pg_net`** ke `POST /api/cron/sync` (`CRON_SECRET`) dengan **batching maks. 5 akun paling lama belum di-sync** per eksekusi.<br>• Terapkan **client-side throttle 60 detik** + pengecekan atomik `users.last_manual_sync_at` untuk tombol Sync manual dan jalankan sync non-blocking via Next.js `after()`. |
| **R-04** | **Supabase Free Tier 7-Day Inactivity Pause & Kelelahan Koneksi Serverless** | Sedang | Tinggi | • Pasang workflow **GitHub Actions** terjadwal setiap 3 hari sekali untuk mengirim HTTP `GET /api/health` (mencegah database ter-pause menjelang penjurian).<br>• Wajib gunakan **Supavisor Transaction Pooler URL (port `6543`)** dengan `{ prepare: false }` pada Drizzle ORM di Vercel. |
| **R-05** | **Rate Limit GitHub REST API (`HTTP 403 / 429`) & Duplikasi Lintas Akun** | Sedang | Tinggi | • Batasi sinkronisasi hanya pada repository di **Allowlist** & sumber Google yang diaktifkan di `source_config`.<br>• Baca header `X-RateLimit-Remaining` dan `X-RateLimit-Reset` + *exponential backoff* (maks. 3× retry), terapkan *cursor overlap* 5 menit, *atomic lock* `sync_states.locked_until` (60 menit), dan upsert berbasis `unique(user_id, source, external_id)`. |
| **R-06** | **Kerusakan Data Terenkripsi Akibat Rotasi `TOKEN_ENCRYPTION_KEY`** | Rendah | Kritis | • Kunci nilai `TOKEN_ENCRYPTION_KEY` (32-byte hex) di Vercel Environment Variables sejak deployment pertama.<br>• Dokumentasikan peringatan eksplisit di `README.md` bahwa `TOKEN_ENCRYPTION_KEY` tidak boleh dirotasi tanpa menjalankan skrip re-enkripsi seluruh token & kolom teks aktivitas. |

---

## 11. Metrik Keberhasilan & Skenario Demo Penjurian 90 Detik

### 11.1 Indikator Kinerja Utama (Success Metrics & Verification)
| Kategori | Metrik / Kriteria | Target | Metode Verifikasi |
| :--- | :--- | :--- | :--- |
| **Pengalaman Pengguna** | Waktu penyelesaian review harian di layar Draf Hari Ini | **≤ 5 menit / hari** | Uji skenario review draf harian dalam mode Agregasi (default) menggunakan aksi klik & pintasan `A`/`E`/`X`. |
| **Keamanan & Privasi** | Kebocoran token plaintext (`gho_`, `ghu_`), teks aktivitas plaintext di DB, diff kode, isi dokumen Drive, atau scope `gmail.*` | **0 Kejadian** | Pemeriksaan otomatis di test Vitest (mock `fetch` + verifikasi ciphertext AES-256-GCM) + inspeksi langsung Supabase Table Editor & Vercel Function Logs. |
| **Kualitas Kode** | Cakupan pengujian (*test coverage*) modul berisiko tinggi | **≥ 80%** | Eksekusi `pnpm test --coverage`, `pnpm lint`, `pnpm typecheck`, `pnpm build`. |
| **Aksesibilitas & UI** | Kepatuhan WCAG 2.2 AA & Checklist Anti-Slop (Calm Dashboard) | **Kontras ≥ 4.5:1 & 0 Pelanggaran Kritis** | Verifikasi halaman `/dev/tokens` (light & dark mode) serta pemindaian ekstensi **axe DevTools**. |

### 11.2 Struktur Skrip Demo Penjurian (90 Detik)
Untuk memastikan seluruh nilai bisnis, privasi *Zero-Trust DB*, dan kualitas antarmuka tersampaikan secara tajam di hadapan juri TECHCOMFEST 2027, alur demo pada domain produksi **Vercel HTTPS** menggunakan **akun demo *pre-configured*** dikunci dalam 6 segmen berdurasi total **90 detik**:

1. **Detik 00–15 — Login 1-Klik, Multi-Akun & Source Routing (`9route`)**:
   - Masuk 1-klik sebagai akun mahasiswa demo (Google/GitHub scope dasar via Supabase Auth) dengan data *seeder* realistis 2 minggu. Tunjukkan halaman **Onboarding / Pengaturan**: multi-akun GitHub (personal + organisasi, allowlist per akun) & multi-akun Google dengan *source routing* granular (toggle Calendar/Drive & filter kalender), tanpa `gmail.*`, dan privasi *metadata-only*.
2. **Detik 15–35 — Sinkronisasi, Mode Agregasi/1:1 & Review Cepat di "Draf Hari Ini" (≤ 5 Menit/Hari)**:
   - Klik `'Sync sekarang'` (tunjukkan *client throttle* 60 detik + polling ringan) dan tampilkan kartu bergaya *Calm Dashboard* (BoardUI + Arc UI) yang dikelompokkan ke **Coding / Rapat / Dokumen / Manual** (tunjukkan toggle mode **Agregasi** vs **Detail 1:1**, pesan commit ≤ 140 char tanpa diff, dan kartu pemicu kepadatan bertint *amber* lembut dengan label *"Lewat 22:00"* — Opsi 5a).
   - Demonstrasikan pintasan keyboard: tekan **`E`** untuk menyunting `dampak/hasil`, tekan **`A`** untuk menerima kartu (memicu 1 momen *tactile spring* ala Bencho), dan tekan **`X`** untuk membuang kartu (muncul *toast undo* `sonner`).
3. **Detik 35–50 — Input Manual Cepat Non-Sistem**:
   - Klik **`+ Aktivitas`** (dialog Base UI), isi ≤ 3 field (`judul`, `durasi`, `dampak/hasil`), simpan, dan tunjukkan kartu baru muncul dengan badge `source=manual` (tint sekunder lembut).
4. **Detik 50–70 — Kesejahteraan Digital SDG 3: Sinyal Kepadatan & Ringkasan Mingguan**:
   - Buka layar **Ringkasan Minggu Ini**: tunjukkan grafik timeline 7 hari (Recharts + pola BoardUI, angka `tabular-nums`) dan panel **Sinyal Kepadatan** berwarna *amber* hangat (skor `0–3`) yang menampilkan alasan 1 kalimat netral berbasis *timestamp*, dilengkapi *nudge* istirahat ringan *calm motion* yang dapat ditutup tanpa penalti serta bebas *streak*/leaderboard.
5. **Detik 70–85 — Visual Logbook DataTable & Custom Format Prodi**:
   - Buka layar **Logbook DataTable & Export Excel** (`/reports`): tunjukkan tampilan tabel logbook yang bersih dan mudah dibaca (filter tanggal/kategori + pencarian kata kunci pasca-dekripsi AES-256-GCM), lalu buka sekilas panel **`Sesuaikan Format Prodi`** (variabel header custom `NIM`/`Prodi` & penyesuaian urutan/label kolom tabel).
6. **Detik 85–90 — Export 1-Klik Excel (`.xlsx`) Siap Serah**:
   - Klik **`'Export Excel (.xlsx)'`**, unduh dan tunjukkan sekilas workbook `.xlsx` terformat rapi (header profil magang + variabel custom prodi + baris logbook sesuai kolom prodi) yang siap dikirim ke dosen pembimbing atau diunggah ke LMS kampus tanpa perlu login dosen di aplikasi.
