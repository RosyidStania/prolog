# Audit implementasi Prolog v2 — 17 Desember 2026

Acuan [BRD §4–11](brd-v2.md), [PRD §3–7](prd-v2.md) dan [Arsitektur §4–9](architecture-v2.md). Tanda centang menunjukkan pekerjaan yang selesai di repo dan diperiksa secara lokal. Aktivasi di lingkungan produksi dan uji akun asli dicatat terpisah.

## P0 · Retensi, privasi dan sinkronisasi

- [x] **Retensi 90 hari (FR-15).** [Job SQL](../supabase/setup_pg_cron.sql) dijadwalkan pukul 02.00 UTC. Hanya metadata mentah aktivitas yang drafnya telah diterima lebih dari 90 hari yang dibersihkan. Penanda platform dan agenda seharian tetap tersedia untuk laporan. Tes mencakup batas tepat 90 hari, pending, dismissed, eksekusi berulang, label Sheets dan integritas laporan. Sinkronisasi ulang mempertahankan metadata yang sudah dibersihkan.
- [x] **Nama file Drive (BO-03).** [Konektor](../src/lib/connectors/drive.ts) tidak lagi menduplikasi nama di JSONB. [Tes integrasi](../src/lib/sync/__tests__/orchestrator-routes.test.ts) memeriksa judul terenkripsi dan isi baris yang disimpan. [Migrasi kompatibel dengan data lama](../supabase/migrations/20261217010000_remove_drive_metadata_name.sql) diuji dua kali pada data sintetis.
- [x] **Jeda HTTP 429 (FR-19, NFR-06).** [Orkestrator](../src/lib/sync/orchestrator.ts) menghentikan siklus saat provider membatasi akses. Lock menyimpan waktu boleh mencoba kembali. Tes Jira memeriksa kegagalan di tengah pemrosesan, cursor tetap, blokir cron dan manual pada detik ke-59, serta akses kembali pada detik ke-60.
- [x] **Drive.** Batas ukuran halaman perubahan sudah mengikuti anggaran berkas. Tambahan checkpoint menyimpan berkas, halaman revisi dan awal jendela. [Tes](../src/lib/connectors/__tests__/drive.test.ts) memeriksa halaman revisi ke-11. [Tes lintas konektor](../src/lib/connectors/__tests__/continuation.test.ts) memeriksa berkas ke-31.
- [x] **Jira.** [Konektor](../src/lib/connectors/jira.ts) menyimpan site, token halaman, kunci isu yang selesai dan posisi detail. Tes mencakup isu ke-21, halaman pencarian berikutnya, changelog dan worklog bertingkat, serta kegagalan site kedua. Kegagalan site membatalkan batch agar cursor tidak melewati data.
- [x] **Vercel.** [Deployment dan event](../src/lib/connectors/vercel.ts) memiliki cursor terpisah. Filter proyek tetap berlaku setelah pergantian halaman. Event dengan timestamp milidetik berbentuk string juga diuji. Lihat [referensi event Vercel](https://vercel.com/docs/rest-api/reference/endpoints/user/list-user-events).
- [x] **Supabase.** [Batch](../src/lib/connectors/supabase.ts) berisi maksimal lima proyek per akun dengan kelanjutan berdasarkan ref dan prioritas cron. Tes mencakup enam proyek serta sinyal respons terpotong untuk proyek, migrasi, fungsi dan log. Jika respons menandai pemotongan, sinkronisasi gagal tanpa memajukan cursor. Volume yang terus melampaui batas memerlukan tindak lanjut operasional.

## P1 · Fitur, UI dan kualitas

- [x] **US-8.4.** Aktivitas pembuatan proyek aktif memakai `created_at` dari [daftar proyek Supabase](https://supabase.com/docs/reference/api/v1-list-all-projects) jika tersedia dan masuk jendela sinkronisasi. Konektor tidak mengarang waktu pembuatan.
- [x] **FR-19.** Keputusan implementasi mempertahankan [scope klasik Jira](../src/lib/oauth/jira.ts) `read:jira-work`, `read:jira-user` dan `offline_access` untuk menjaga kompatibilitas izin baca yang telah diuji. Target awal granular belum diadopsi. Tidak ada permintaan scope tulis.
- [x] **Ringkasan.** [Batas kesalahan segmen](../src/app/(workspace)/summary/error.tsx) menyediakan tombol Muat ulang untuk ringkasan dan ringkasan mingguan. [Tes](../src/components/summary/__tests__/summary-error.test.ts) memeriksa pesan dan pemanggilan retry.
- [x] **Katalog UI.** [Halaman token](../src/app/dev/tokens/page.tsx) memuat enam kategori dan badge platform. Label Drive generik menjadi Google Drive di kartu, filter dan ekspor. [Tes kontras](../src/lib/__tests__/a11y-contrast.test.ts) memeriksa pasangan warna kedua tema pada rasio minimal 4,5:1.
- [x] **Aksesibilitas.** Perbaikan label pencarian, tanggal dan zona waktu serta atribut ARIA pada [peta aktivitas](../src/components/summary/activity-heatmap.tsx). [Audit](../scripts/a11y-audit.ts) memeriksa ukuran tautan tanggal minimal 24 × 24 piksel dan mendeteksi pengalihan rute yang tidak diharapkan.
- [x] **S1–S4.** [Konfigurasi coverage](../vitest.config.ts) menetapkan batas 80% untuk baris, pernyataan, fungsi dan cabang pada modul yang dipilih. Pemeriksaan tambahan mengukur cakupan baris konektor serta token dan redaksi. [CI](../.github/workflows/ci.yml) menjalankan migrasi, `db:check` dan `test:coverage`. Handler POST demo dan logout telah diperbaiki untuk build Webpack.
- [x] **ADR-010/011.** Playwright dipakai untuk QA. Konektor produksi tidak melakukan scraping. Mode standar Drive menggunakan [Picker](google-drive-picker-migration.md) dan `drive.file`. Mode metadata untuk pengujian folder tetap tersedia. Revisi Docs/Sheets memerlukan `me === true`. Hanya file lainnya memakai fallback waktu file. [Changelog](../CHANGELOG.md) dan spesifikasi diperbarui.
- [x] **Stack.** Implementasi mempertahankan driver `pg`, komponen Studio dan [PATCH konfigurasi](../src/app/api/linked-accounts/route.ts) agar onboarding dan pengaturan memakai validasi yang sama. Pengujian desain mencakup tema, kontras, ukuran target dan overflow. Perbedaan dengan stack visual awal dicatat di BRD.

## P2 · FR-20 opsional v2.1

- [x] **Zoom Host.** [OAuth](../src/lib/oauth/zoom.ts), kontrol tautkan dan putuskan di [Pengaturan](../src/app/(workspace)/settings/internship/page.tsx), serta [webhook](../src/app/api/webhooks/zoom/route.ts). Tes dengan mock memeriksa state, pertukaran kode, token terenkripsi, host dan pembaruan draf.
- [x] **Ekstensi Chromium.** [Worker](../extension/worker.mjs) aktif setelah klik, membaca waktu tab terpilih tanpa isi DOM, dan mengirim metadata melalui [sesi Prolog](../src/app/api/ingest/extension/route.ts). Paket dan registrasi listener diuji pada profil Chromium sementara. Tes terpisah memeriksa pemetaan domain, interval dan penyimpanan draf. Lihat [petunjuk instalasi](DEPLOY.md#integrasi-opsional-v21).

## Cakupan yang sudah ditemukan

| Acuan | Bukti implementasi lokal |
| --- | --- |
| FR-01–05, S1 | [Skema](../src/db/schema.ts) 8 tabel, [RLS](../supabase/migrations/20261203000000_rls_and_auth_trigger.sql), guard, multi-akun, allowlist, OAuth/PAT, AES-GCM, redaksi dan [tes konkurensi refresh](../src/lib/oauth/__tests__/token-manager.test.ts). |
| FR-06–10, S2–S3 | GitHub dan fallback deployment, scheduler batch 5 dengan lock 60 menit, prioritas Supabase, sync manual, [estimasi](../src/lib/sync/duration-estimator.ts), agregasi/detail, A/E/X dan manual. FR-07 diperluas FR-16. |
| FR-11–14, S3 | [Lima aturan kepadatan](../src/lib/wellbeing/density-signal.ts), [grafik dan tabel aksesibel](../src/components/summary/weekly-timeline-chart.tsx), filter, pencarian, template prodi serta [tes label Excel](../src/lib/export/__tests__/excel-export.test.ts). |
| FR-16–19, AC-8.1–8.5 | [Tes enam konektor](../src/lib/connectors/__tests__) dan [tes integrasi sync](../src/lib/sync/__tests__/orchestrator-routes.test.ts). Termasuk Sheets 35 menit, Meet/Zoom dan RSVP, durasi deploy, proyek terjeda dan worklog Jira 45 menit. |
| S4 | Changelog 2.0.0, panduan Picker, [keep-alive](../.github/workflows/keep-alive.yml), skrip cron sinkronisasi dan CI tersedia. |

## Hasil verifikasi lokal

| Pemeriksaan | Hasil |
| --- | --- |
| PostgreSQL 18 sementara | Migrasi Drizzle dan pemeriksaan skema lulus |
| Vitest | 257 tes lulus dalam 56 berkas |
| Coverage V8, modul dalam konfigurasi | Baris 94,82%, pernyataan 92,05%, fungsi 91,26%, cabang 82,50% |
| Lint, typecheck, pemeriksaan statis deploy | Lulus |
| Build produksi dari salinan bersih | Turbopack dan Webpack lulus |
| Axe, 7 rute × 2 viewport × 2 tema | 0 serius, 0 kritis, 0 overflow horizontal pada lima layar inti. Sebelumnya ada 24 temuan serius berulang |
| Ekstensi | Paket localhost dan registrasi worker Chromium lulus |

## Verifikasi yang membutuhkan lingkungan rilis

- [ ] Tinjau data lama, terapkan migrasi dan aktifkan job sesuai [panduan deploy](DEPLOY.md#retensi-dan-migrasi-setelah-audit). Verifikasi RLS, pooler, riwayat cron dan interval DDL kurang dari 24 jam pada beban nyata. Cadangan dan data produksi belum diubah.
- [ ] Verifikasi GitHub Actions pada revisi yang dipublikasikan, keep-alive dan demo HTTPS. Pengujian lokal tidak menjalankan workflow jarak jauh.
- [ ] Uji consent, pembatalan, pembatasan organisasi, sinkronisasi dan ekspor pada akun gratis asli. Uji Zoom Host dan ekstensi dari tab nyata sampai draf. Periksa potensi pencatatan ganda jika beberapa sumber aktif untuk rapat yang sama.
- [ ] Verifikasi biaya aktual $0 dan ukur review harian ≤5 menit dengan pengguna.
