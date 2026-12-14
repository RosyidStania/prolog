# Ringkasan Multi-Periode (Harian, Mingguan, Bulanan, Tahunan)

## Intent & Scope
Mengganti label navigasi *"Ringkasan Mingguan"* / *"Mingguan"* di sidebar dan bottom navigation menjadi **"Ringkasan"**, serta menambahkan pengalih periode **Harian | Mingguan | Bulanan | Tahunan** pada halaman Ringkasan (`/summary` dan alias `/summary/weekly`).

## Key Decisions
1. **Navigasi & Rute**:
   - Label di `AppShell` (`NAV_ITEMS`) menjadi **"Ringkasan"** (`shortLabel: "Ringkasan"`), mengarah ke `/summary`.
   - `/summary` menjadi rute utama dengan query `?period=daily|weekly|monthly|yearly&start=YYYY-MM-DD` (default `period=weekly`).
   - `/summary/weekly` tetap dipertahankan dengan loader yang sama agar tautan lama & pengujian tetap berjalan; `/mingguan` redirect ke `/summary`.
2. **Agregasi Periode (`src/lib/wellbeing/summary-periods.ts` & `weekly-summary.ts`)**:
   - **Harian (`daily`)**: 1 hari kalender (`YYYY-MM-DD`), grafik 4 batang per sumber (`GitHub`, `Calendar`, `Drive`, `Manual`), target harian `targetHoursPerWeek / 5`.
   - **Mingguan (`weekly`)**: 7 hari Senin–Minggu, grafik 7 hari (`Sen`–`Min`), target `targetHoursPerWeek`.
   - **Bulanan (`monthly`)**: 1 bulan penuh (`YYYY-MM-01` s/d akhir bulan), grafik harian tanggal `1`–`28/29/30/31`, target `hariKerjaBulan * (targetHoursPerWeek / 5)`.
   - **Tahunan (`yearly`)**: 1 tahun kalender (`YYYY-01-01` s/d `YYYY-12-31`), grafik 12 bulan (`Jan`–`Des`), target `hariKerjaTahun * (targetHoursPerWeek / 5)`.
3. **UI & Aksesibilitas**:
   - Segmented switcher **Harian | Mingguan | Bulanan | Tahunan** di header dengan feedback transisi (`useTransition`).
   - Seluruh periode mempertahankan tabel `sr-only`, palet token `Calm Productivity`, dan panel Sinyal Kepadatan *amber* hangat.
