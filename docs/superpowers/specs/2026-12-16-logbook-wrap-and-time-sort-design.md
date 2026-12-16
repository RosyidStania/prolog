# Log & Export: Penggabungan per Tanggal & Pengurutan Berdasarkan Jam

## Intent & Scope
Menambahkan dua kapabilitas pada halaman **Log & Export** (`/reports`) dan endpoint ekspor Excel (`POST /api/reports/export`) tanpa membuat halaman baru:
1. **Opsi pengelompokan (`Pisah` vs `Gabung Tanggal`)**: memungkinkan pengguna menampilkan entri logbook per item/repo seperti saat ini (`split`), atau membungkus seluruh entri diterima pada tanggal (`workDate`) yang sama menjadi **1 baris harian** (`grouped`), baik di tabel/kartu web maupun di file `.xlsx`.
2. **Visibilitas Jam & Urutkan berdasarkan Jam**: menampilkan kolom `Jam Mulai` (`{{jam_mulai}}`) dan `Jam Selesai` (`{{jam_selesai}}`) secara default (serta menampilkan jam aktivitas di UI web meskipun template lama menyembunyikannya), dan menambahkan opsi pengurutan **`Jam`** (`sortBy = "time"`) di web maupun export `.xlsx`.

## Key Decisions
1. **Pendekatan A (Agregasi deterministik di layer `Reports Service`)**:
   - Data asli di tabel `draft_entries` dan `activities` tidak diubah atau digabungkan secara destruktif di database.
   - Satu helper murni bersama (`wrapLogbookEntriesByDate` dan `sortLogbookEntries` di `src/lib/reports/grouping.ts`) dipakai oleh server (`getReportsScreenDataForUser`, `POST /api/reports/export`) dan client (`ReportsClient`) agar tampilan layar dan `.xlsx` selalu identik.
2. **Kontrak Penggabungan per Tanggal (`groupingMode = "grouped"`)**:
   - Entri pada `workDate` yang sama terlebih dahulu diurutkan kronologis berdasarkan jam mulai (`startTime` / `startedAtIso`).
   - Jika suatu tanggal hanya memiliki 1 entri, entri tersebut tampil apa adanya (`isWrapped` tidak aktif).
   - Jika suatu tanggal memiliki >= 2 entri:
     - `startTime` = jam mulai paling awal di tanggal tersebut; `endTime` = jam selesai paling akhir.
     - `durationMinutes` = jumlah total durasi seluruh entri pada tanggal tersebut.
     - `categories` & `sources` = daftar unik kategori/sumber hari itu (dirender lengkap sebagai pill di web dan dipisahkan koma di Excel jika campuran).
     - `title` = ringkasan judul-judul aktivitas hari itu; `summary` = daftar kronologis tiap aktivitas dengan label jam (`[HH:mm] Judul: Ringkasan`); `impactNote` = gabungan catatan dampak yang tidak kosong; `evidenceUrls` = semua tautan bukti unik.
     - `wrappedEntries` menyimpan referensi entri asli sehingga UI web tetap menyediakan aksi **Bukti**, **Edit**, **Ke Draf**, dan **Hapus** untuk setiap sub-entri.
3. **Kontrak Pengurutan & Jam (`sortBy = "time"`)**:
   - Menambahkan `"time"` ke `LogbookSortField` (`"date" | "time" | "duration" | "category" | "title"`).
   - Mode `"time"` mengurutkan entri berdasarkan jam mulai (`HH:mm`), menempatkan entri tanpa jam / `"Sepanjang hari"` di bagian akhir secara deterministik, dengan tie-breaker `workDate` (terbaru lebih dulu) lalu `endTime`.
   - `DEFAULT_EXPORT_TEMPLATE` mengaktifkan `visible: true` untuk `{{jam_mulai}}` (order 1) dan `{{jam_selesai}}` (order 2) setelah `{{tanggal}}`.
   - Pada UI tabel web, jika template tersimpan milik pengguna menyembunyikan kedua kolom jam tersebut, jam (`startTime` / `startTime–endTime`) tetap ditampilkan sebagai sub-teks monospace di bawah tanggal agar fungsi pengurutan jam tetap jelas terlihat.
4. **Sinkronisasi Export `.xlsx` (`POST /api/reports/export`)**:
   - `exportByRangeSchema` dan `exportByReportIdSchema` menerima parameter opsional `groupingMode`, `sortBy`, dan `sortDir` (default backward-compatible: `"split"`, `"date"`, `"asc"`).
   - `ReportsClient` mengirimkan pilihan `groupingMode`, `sortBy`, dan `sortDir` aktif saat menekan **Export .xlsx**.
   - Untuk baris gabungan yang memiliki lebih dari 1 tautan bukti (`evidenceUrls.length > 1`), sel Excel menampilkan hyperlink utama berlabel `Buka Bukti (N)` disertai `cell.note` berisi seluruh daftar tautan bukti hari tersebut.

## Non-Goals
- Tidak membuat halaman atau rute baru.
- Tidak mengubah skema migrasi tabel PostgreSQL atau perilaku `draft-materializer.ts` pada halaman **Draf Hari Ini**.
