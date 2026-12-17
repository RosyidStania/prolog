# Panduan Migrasi Google Drive: `drive.metadata.readonly` ke `drive.file` + Google Picker API

Dokumen ini menjelaskan jalur migrasi dari mode *Testing* (maksimal 100 pengguna) ke rilis publik (>100 pengguna) untuk konektor Google Drive di Prolog tanpa memerlukan audit keamanan CASA berbayar (*R-07* / *ADR-011*).

## 1. Mengapa Perlu Migrasi?

| Tahap | Scope OAuth Drive | Klasifikasi Google | Batas Pengguna | Audit CASA |
| --- | --- | --- | --- | --- |
| MVP / Demo (`<= 100` pengguna) | `https://www.googleapis.com/auth/drive.metadata.readonly` | *Restricted* | 100 *test users* | Tidak diperlukan selama mode *Testing* |
| Rilis Publik (`> 100` pengguna) | `https://www.googleapis.com/auth/drive.file` | *Non-Sensitive* | Tidak dibatasi | Tidak diperlukan (`$0`) |

## 2. Perubahan Scope OAuth

Pada `src/lib/oauth/google.ts`:

```ts
// Sebelum (Testing mode <= 100 pengguna)
"https://www.googleapis.com/auth/drive.metadata.readonly"

// Sesudah (Rilis publik > 100 pengguna, Non-Sensitive)
"https://www.googleapis.com/auth/drive.file"
```

Jangan pernah menambahkan `drive`, `drive.readonly`, `documents`, `spreadsheets`, atau `gmail.*`.

## 3. Alur Token Google Picker API di Frontend

1. Muat Google API (`https://apis.google.com/js/api.js`) dan panggil `gapi.load("picker", callback)` pada panel pengaturan Google Drive.
2. Buat endpoint server terautentikasi untuk mengembalikan token akses Google jangka pendek yang hanya dipakai browser untuk membuka Picker (tanpa mengembalikan `refresh_token`), serta `NEXT_PUBLIC_GOOGLE_API_KEY` yang dibatasi *HTTP referrer* domain produksi di Google Cloud Console.
3. Konfigurasi Picker agar hanya menampilkan file yang relevan:
   - `DocsView(google.picker.ViewId.DOCUMENTS)` (Google Docs)
   - `DocsView(google.picker.ViewId.SPREADSHEETS)` (Google Sheets)
   - Mode multi-select aktif (`enableFeature(Feature.MULTISELECT_ENABLED)`).
4. Setelah pengguna memilih file di Picker, Google secara otomatis memberikan izin `drive.file` hanya untuk file yang dipilih tersebut.
5. Kirim daftar `selected_drive_file_ids` terpilih ke `PATCH /api/linked-accounts` (`provider: "google"`).

## 4. Koeksistensi di `GoogleSourceConfig`

Perluas `source_config` JSONB secara *backward-compatible* tanpa mengubah struktur 8 tabel database:

```ts
interface GoogleSourceConfig {
  calendar_enabled: boolean;
  selected_calendar_ids: string[];
  drive_enabled: boolean;
  selected_drive_folder_ids: string[]; // Dipakai saat mode Testing (drive.metadata.readonly)
  selected_drive_file_ids?: string[];  // Dipakai saat rilis publik (drive.file + Picker)
}
```

Aturan sinkronisasi konektor `src/lib/connectors/drive.ts`:
- Jika `selected_drive_file_ids` terisi, prioritaskan polling `revisions.list` hanya untuk file ID tersebut.
- Jika kosong, pertahankan perilaku `changes.list` berbasis `selected_drive_folder_ids` untuk akun yang masih memiliki `drive.metadata.readonly`.
- Jika `revisions.list` mengembalikan `403` karena file belum di-grant lewat Picker, lewati file secara anggun tanpa mengubah status akun menjadi `needs_relink`.

## 5. Checklist Verifikasi Zero-CASA Sebelum Rilis Publik

- [ ] Hapus `drive.metadata.readonly` dari Google Cloud OAuth Consent Screen sebelum mengajukan verifikasi publik.
- [ ] Pastikan hanya scope `openid`, `email`, `profile`, `calendar.readonly`, dan `drive.file` yang diminta (verifikasi `drive.file` terdaftar sebagai *Non-Sensitive*).
- [ ] Uji ulang bahwa `calendar.readonly` memenuhi kebutuhan verifikasi sensitif gratis (tanpa CASA).
- [ ] Batasi Google Picker API Key berdasarkan *HTTP Referrer* (`https://<domain-produksi>/*`) dan *API restrictions* (`Google Picker API`).
- [ ] Jalankan audit `rg -n "gmail\.readonly|documents|spreadsheets" src/` dan pastikan nol hasil.
