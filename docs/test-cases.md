# Test Cases — Prolog (SDG Digital Wellbeing Internship Log)

Dokumen ini merangkum seluruh test case untuk 20 item pada GitHub Project **SDG Digital Wellbeing — Internship Log** (`S0-Foundation` sampai `S4-Export`), diadaptasi untuk arsitektur **Next.js Full-Stack (App Router + Drizzle ORM + PostgreSQL + Vitest)**.

---

## Ringkasan Cakupan

| Sprint | Area | Jumlah TC | Prioritas Utama |
|---|---|---|---|
| `S0-Foundation` | Skema DB, Kontrak API, CI, Design System M3 | 6 | P0, P1 |
| `S1-Sync` | Auth, Isolasi Data, OAuth GitHub/Google, Onboarding, Allowlist | 12 | P0, P1 |
| `S2-Review` | Connectors, Sync Job/Dedup, Draf Hari Ini, Input Manual & Shortcut | 14 | P0, P1 |
| `S3-Signal` | Sinyal Kepadatan Rule-Based, Ringkasan Mingguan, Layar Export | 10 | P1 |
| `S4-Export` | Export Google Docs/Sheets, Retensi 90 Hari, Audit A11y, Deploy Prod | 9 | P0, P1, P2 |
| **Total** | **Seluruh cakupan MVP S0–S4** | **51** | — |

---

## Sprint 0: `S0-Foundation`

### [S0] Kontrak Skema DB & API
| ID | Judul Test Case | Tipe | Prioritas | Langkah / Kondisi | Ekspektasi Hasil |
|---|---|---|---|---|---|
| `TC-S0-01` | Validasi 8 tabel inti tanpa tabel `reviews` | Integration / Schema | P0 | Jalankan migrasi Drizzle (`npm run db:generate && npm run db:migrate`) lalu inspeksi tabel di PostgreSQL. | Tepat 8 tabel terbuat (`users`, `internships`, `linked_accounts`, `sync_states`, `activities`, `draft_entries`, `reports`, `wellbeing_signals`); tidak ada tabel `reviews` atau kolom multi-role mentor. |
| `TC-S0-02` | Constraint unik `activities(user_id, source, external_id)` | Integration | P0 | Insert 2 baris `activities` dengan `user_id`, `source`, dan `external_id` yang sama. | Insert kedua ditolak oleh unique constraint (atau ter-upsert idempoten via `onConflictDoUpdate`), tidak menghasilkan duplikat. |
| `TC-S0-03` | Enum `activities.source` hanya menerima 4 sumber valid | Integration | P0 | Insert baris `activities` dengan `source` di luar `github`, `calendar`, `drive`, `manual` (mis. `gmail`). | Database menolak insert dengan error enum constraint. |

### [S0] Bootstrap & Quality Gate CI
| ID | Judul Test Case | Tipe | Prioritas | Langkah / Kondisi | Ekspektasi Hasil |
|---|---|---|---|---|---|
| `TC-S0-04` | Quality gate lokal & CI lolos penuh | CI / Build | P0 | Jalankan `npm run typecheck && npm run lint && npm run test && npm run build`. | Seluruh perintah selesai dengan exit code `0` tanpa error TypeScript, ESLint, test, atau build Next.js. |

### [S0] Design System M3 Expressive & `/dev/tokens`
| ID | Judul Test Case | Tipe | Prioritas | Langkah / Kondisi | Ekspektasi Hasil |
|---|---|---|---|---|---|
| `TC-S0-05` | Kontras WCAG 2.2 AA di `/dev/tokens` (Light & Dark) | Accessibility | P1 | Buka `/dev/tokens` pada mode light dan dark; ukur rasio kontras tiap pasangan token warna dan ukuran target sentuh. | Semua pasangan teks/latar ≥ `4.5:1`, target sentuh tombol/link ≥ `24x24px` (target standar `44px`), dan indikator fokus SC 2.4.11 terlihat jelas. |
| `TC-S0-06` | Anti-slop & tanpa gamifikasi SDG 3 | UI Audit | P1 | Inspeksi seluruh 5 layar dasar dan `/dev/tokens`. | Warna `error` hanya untuk gagal sync / `'Perlu taut ulang'`, `tertiary-container` hangat untuk sinyal kepadatan, tanpa streak/poin/leaderboard, tanpa em-dash slop. |

---

## Sprint 1: `S1-Sync`

### [S1] Auth Mahasiswa & Isolasi Data per Akun
| ID | Judul Test Case | Tipe | Prioritas | Langkah / Kondisi | Ekspektasi Hasil |
|---|---|---|---|---|---|
| `TC-S1-01` | Registrasi & login mahasiswa single-role | Integration | P0 | Daftarkan akun mahasiswa baru, logout, lalu login kembali dengan kredensial yang benar dan salah. | Registrasi & login valid membuat sesi aktif; password salah ditolak `401`; tidak ada pilihan role mentor/dosen. |
| `TC-S1-02` | Isolasi lintas akun pada seluruh entitas milik user | Security / Integration | P0 | Login sebagai Mahasiswa A (dari seeder 2 akun). Coba akses/ubah ID milik Mahasiswa B pada `internships`, `linked_accounts`, `activities`, `draft_entries`, `reports`, dan `wellbeing_signals`. | Semua request lintas akun mengembalikan `403` atau `404`; Mahasiswa A tidak pernah melihat atau memodifikasi data Mahasiswa B. |

### [S1] OAuth GitHub + Enkripsi Token
| ID | Judul Test Case | Tipe | Prioritas | Langkah / Kondisi | Ekspektasi Hasil |
|---|---|---|---|---|---|
| `TC-S1-03` | Validasi CSRF `state` pada callback OAuth GitHub | Security | P0 | Kirim request ke `/api/oauth/github/callback` dengan parameter `state` tidak cocok atau kosong. | Request ditolak (`400`/`403`) dan token tidak disimpan. |
| `TC-S1-04` | Scope awal GitHub hanya `read:user public_repo` | Integration | P0 | Mulai alur OAuth GitHub dari Onboarding dan inspeksi URL otorisasi. | Query `scope` hanya berisi `read:user public_repo` (tanpa scope `repo` privat sebelum opt-in). |
| `TC-S1-05` | Enkripsi token AES-256-GCM & redaksi di log | Unit / Security | P0 | Simpan `access_token` (`gho_...`) dan `refresh_token` (`ghu_...`), baca langsung dari DB dan trigger error log. | Nilai di DB terenkripsi (tidak mengandung plaintext `gho_`/`ghu_`), round-trip `decryptToken()` cocok, dan log meredaksi token menjadi `[REDACTED_GITHUB_TOKEN]`. |
| `TC-S1-06` | Refresh token GitHub saat kedaluwarsa | Integration | P0 | Simulasikan `expires_at` lewat waktu saat memanggil API GitHub. | Sistem melakukan refresh token secara otomatis dan memperbarui token terenkripsi di `linked_accounts`; jika refresh gagal, status berubah ke `needs_relink`. |

### [S1] OAuth Google + Scope Inkremental (Tanpa Gmail)
| ID | Judul Test Case | Tipe | Prioritas | Langkah / Kondisi | Ekspektasi Hasil |
|---|---|---|---|---|---|
| `TC-S1-07` | Scope awal Google tanpa `gmail.*` dan tanpa Docs/Sheets | Integration | P0 | Mulai alur OAuth Google awal dan inspeksi parameter OAuth. | Mengirim `access_type=offline`, `prompt=consent`, `include_granted_scopes=true`, dengan scope hanya `openid email profile calendar.readonly drive.metadata.readonly`; nol scope `gmail.*`. |
| `TC-S1-08` | Penanganan `invalid_grant` / token kedaluwarsa | Integration | P0 | Mock respons Google OAuth mengembalikan `invalid_grant` (mis. setelah batas 7 hari mode Testing). | Status `linked_accounts` berubah menjadi `needs_relink`, UI menampilkan status `'Perlu taut ulang'` dengan peran warna `error`. |

### [S1] Onboarding Wizard & Status Tautan Akun
| ID | Judul Test Case | Tipe | Prioritas | Langkah / Kondisi | Ekspektasi Hasil |
|---|---|---|---|---|---|
| `TC-S1-09` | Alur 3 langkah Onboarding & tombol `Lewati dulu` | E2E | P1 | Isi profil magang + target jam mingguan di langkah 1, klik `Lewati dulu` di langkah tautan GitHub & Google. | Mahasiswa dapat menyelesaikan onboarding tanpa wajib menautkan kedua akun; status provider tampil akurat (`Connected`, `Perlu taut ulang`, `Belum ditaut`). |
| `TC-S1-10` | Unlink akun dengan 5 detik `sonner` undo toast | E2E / A11y | P1 | Klik tombol putuskan tautan akun menggunakan keyboard (`Tab` + `Enter`), lalu uji klik `Batalkan` sebelum 5 detik dan uji biarkan lewat 5 detik. | Tidak ada modal konfirmasi blokir; klik `Batalkan` membatalkan unlink; jika dibiarkan >5 detik akun terputus dan token dihapus. |

### [S1] Allowlist Repository GitHub
| ID | Judul Test Case | Tipe | Prioritas | Langkah / Kondisi | Ekspektasi Hasil |
|---|---|---|---|---|---|
| `TC-S1-11` | Hanya repo dalam allowlist yang dibaca connector | Integration | P1 | Aktifkan 1 dari 3 repo publik pada halaman Pengaturan, lalu jalankan `GitHubConnector`. | Connector hanya memanggil API GitHub untuk repo yang ada di `internships.allowed_repos`; repo lain tidak disentuh. |
| `TC-S1-12` | Opt-in eksplisit untuk repository privat | E2E / Integration | P1 | Cek daftar repo sebelum opt-in, lalu klik opt-in repo privat (dengan penjelasan akses metadata-only). | Sebelum opt-in, repo privat tersembunyi; setelah re-consent scope `repo`, repo privat muncul dengan badge `Private` dan dapat ditoggle ke allowlist. |

---

## Sprint 2: `S2-Review`

### [S2] Connector GitHub (Commits, PR, Issues)
| ID | Judul Test Case | Tipe | Prioritas | Langkah / Kondisi | Ekspektasi Hasil |
|---|---|---|---|---|---|
| `TC-S2-01` | Pemotongan pesan commit ≤ 140 karakter & tanpa diff | Unit / Integration | P0 | Mock respons GitHub berisi commit message 250 karakter dan field `files[].patch`. | `title` terpotong maksimal 140 karakter; `files[].patch` dan diff kode tidak pernah disimpan ke DB maupun `metadata`. |
| `TC-S2-02` | Pemisahan PR dan Issue berdasarkan key `pull_request` | Unit | P0 | Mock endpoint `/issues` GitHub yang mengembalikan gabungan Issue dan PR. | Item dengan key `pull_request` diklasifikasikan sebagai PR, sisanya sebagai Issue; pagination via header `Link` diproses lengkap. |
| `TC-S2-03` | Rate-limit backoff HTTP 403 / 429 | Unit | P0 | Mock respons GitHub `403`/`429` dengan header `X-RateLimit-Remaining: 0` dan `X-RateLimit-Reset`. | Connector tidak crash, menghormati waktu reset / exponential backoff, dan mencatat error aman di `sync_states`. |

### [S2] Connector Google Calendar + Drive Metadata
| ID | Judul Test Case | Tipe | Prioritas | Langkah / Kondisi | Ekspektasi Hasil |
|---|---|---|---|---|---|
| `TC-S2-04` | Calendar menangani all-day event & `status=cancelled` | Unit | P0 | Mock `events.list` berisi event normal, all-day (`date` tanpa `dateTime`), dan `status=cancelled`. | Event normal dihitung durasinya; all-day ditangani tanpa `NaN`/error; event `cancelled` dilewati atau dibersihkan. |
| `TC-S2-05` | Drive `changes.list` hanya menyimpan metadata & cursor | Unit / Integration | P0 | Mock `changes.list` dengan `nextPageToken` & `newStartPageToken`. | Hanya menyimpan `name`, `mimeType`, `modifiedTime`, `webViewLink`; tidak pernah memanggil endpoint download isi file; `newStartPageToken` tersimpan di `sync_states.cursor_token`. |

### [S2] Job Sync, Scheduler, Dedup & Idempotent Upsert
| ID | Judul Test Case | Tipe | Prioritas | Langkah / Kondisi | Ekspektasi Hasil |
|---|---|---|---|---|---|
| `TC-S2-06` | Pencegahan overlap sync & idempotent upsert | Integration | P0 | Picu sync untuk user & sumber yang sama 2 kali beruntun, serta jalankan ulang dengan 5-menit cursor overlap. | Sync yang sedang berjalan tidak tumpang tindih; data pada jendela overlap 5 menit ter-upsert tanpa duplikasi baris `activities`. |
| `TC-S2-07` | Retry 3x dengan exponential backoff saat kegagalan sementara | Unit / Integration | P0 | Mock kegagalan jaringan `503` sebanyak 2 kali lalu sukses pada percobaan ke-3. | Job mencoba ulang hingga 3 kali dengan jeda eksponensial dan berakhir `idle` dengan `last_synced_at` terbarui. |
| `TC-S2-08` | Rate limit tombol `Sync sekarang` (1x/menit/mahasiswa) | Integration | P0 | Panggil `POST /api/sync` 2 kali dalam 30 detik dari akun mahasiswa yang sama. | Request pertama diterima (`200`/`202`), request kedua ditolak dengan `429 Too Many Requests`. |
| `TC-S2-09` | Proteksi endpoint cron dengan `CRON_SECRET` | Security | P0 | Panggil `POST /api/cron/sync` tanpa header otorisasi atau dengan secret salah. | Endpoint mengembalikan `401 Unauthorized`. |

### [S2] Layar Draf Hari Ini + Aksi Terima / Edit / Buang
| ID | Judul Test Case | Tipe | Prioritas | Langkah / Kondisi | Ekspektasi Hasil |
|---|---|---|---|---|---|
| `TC-S2-10` | Pengelompokan 4 kategori & tampilan ringkas kartu | E2E | P0 | Muat Draf Hari Ini berisi aktivitas GitHub, Calendar, Drive, dan Manual. | Kartu terkelompok dalam `Coding`, `Rapat`, `Dokumen`, `Manual`; tiap kartu menampilkan badge sumber, durasi jam, dan ringkasan 1 baris (tanpa diff/isi dokumen). |
| `TC-S2-11` | Inline edit terbatas hanya pada field `dampak/hasil` | E2E | P0 | Klik Edit pada kartu draf. | Hanya field `dampak/hasil` yang dapat diedit inline dan tersimpan ke `draft_entries.impact`. |
| `TC-S2-12` | Optimistic Discard + undo toast & rollback saat gagal | E2E | P0 | Klik Buang pada kartu, uji Undo pada toast `sonner`; lalu simulasikan API error `500` saat Buang. | Klik Undo mengembalikan kartu ke daftar; jika API gagal, UI melakukan rollback otomatis dan menampilkan pesan error. |
| `TC-S2-13` | Empty state persis & hormati `prefers-reduced-motion` | E2E / A11y | P0 | Buka Draf Hari Ini saat tidak ada aktivitas, dan aktifkan `prefers-reduced-motion: reduce` saat Terima kartu. | Menampilkan teks persis `'Tidak ada aktivitas tercatat. Tidak apa-apa.'`; animasi spring pada Terima kartu dinonaktifkan saat reduced motion aktif. |

### [S2] Input Manual Cepat & Pintasan Keyboard
| ID | Judul Test Case | Tipe | Prioritas | Langkah / Kondisi | Ekspektasi Hasil |
|---|---|---|---|---|---|
| `TC-S2-14` | Form `+ Aktivitas` (≤3 field) & shortcut `A`/`E`/`X` | E2E / A11y | P1 | Tambah aktivitas lewat `+ Aktivitas` (`judul`, `durasi`, `dampak/hasil`), lalu uji `ArrowUp`/`ArrowDown` + `A`/`E`/`X` di luar dan di dalam `<input>`/`<textarea>`. | Aktivitas tersimpan dengan `source=manual` dan warna `secondary-container`; shortcut bekerja pada kartu terfokus dan nonaktif total saat mengetik di `<input>`/`<textarea>`; fokus tidak tertutup sticky bar. |

---

## Sprint 3: `S3-Signal`

### [S3] Deteksi Sinyal Kepadatan (Rule-Based)
| ID | Judul Test Case | Tipe | Prioritas | Langkah / Kondisi | Ekspektasi Hasil |
|---|---|---|---|---|---|
| `TC-S3-01` | Evaluasi 5 aturan kepadatan & skor 0–3 tanpa ML/LLM | Unit | P1 | Jalankan fungsi murni `evaluateDensitySignal()` dengan kombinasi durasi harian tinggi, rapat back-to-back, jeda <15 menit, aktivitas after-hours, dan akhir pekan. | Mengembalikan skor bulat `0..3` secara deterministik tanpa panggilan jaringan/LLM; tiap aturan terpicu menghasilkan tepat 1 kalimat netral. |
| `TC-S3-02` | Boundary case tepat pukul `22:00` di zona waktu mahasiswa | Unit | P1 | Uji timestamp aktivitas pada `21:59` dan `22:00` waktu lokal `users.timezone` (mis. `Asia/Jakarta` vs `UTC`). | `21:59` tidak memicu aturan after-hours; `22:00` memicu aturan sesuai zona waktu profil mahasiswa. |
| `TC-S3-03` | Boundary case jeda tepat `15 menit` antar rapat | Unit | P1 | Uji dua rapat dengan jeda `14 menit` dan `15 menit`. | Jeda `14 menit` memicu aturan jeda pendek (`<15 min`); jeda `15 menit` tidak memicu. |
| `TC-S3-04` | Boundary case akhir pekan (Sabtu/Minggu) & penyimpanan DB | Unit / Integration | P1 | Uji aktivitas hari Jumat `23:30`, Sabtu `09:00`, dan Minggu `14:00` lalu simpan ke `wellbeing_signals`. | Sabtu/Minggu memicu aturan akhir pekan; hasil tersimpan unik per `(user_id, signal_date)`. |

### [S3] Ringkasan Mingguan & Nudge
| ID | Judul Test Case | Tipe | Prioritas | Langkah / Kondisi | Ekspektasi Hasil |
|---|---|---|---|---|---|
| `TC-S3-05` | Timeline 7 hari + tabel aksesibel `sr-only` | E2E / A11y | P1 | Buka `/mingguan` dengan data 7 hari. | Grafik menampilkan sumbu jam dengan warna sumber M3, disertai tabel `sr-only` yang memuat data identik untuk screen reader. |
| `TC-S3-06` | Panel sinyal kepadatan (`tertiary-container`) & nudge tanpa penalti | E2E | P1 | Buka `/mingguan` saat skor kepadatan ≥ 1, lalu klik tutup pada banner nudge istirahat. | Panel memakai warna hangat `tertiary-container` (bukan merah), memakai istilah `'sinyal kepadatan'` (bukan diagnosis), dan menutup nudge menyimpan `nudge_dismissed_at` tanpa penalti/streak. |
| `TC-S3-07` | Navigasi `Siapkan draft laporan` membawa rentang minggu aktif | E2E | P1 | Klik tombol `Siapkan draft laporan` di `/mingguan`. | Mengarahkan ke `/export` dengan `periodStart` dan `periodEnd` minggu aktif sudah terisi. |

### [S3] Layar Export & Riwayat Laporan
| ID | Judul Test Case | Tipe | Prioritas | Langkah / Kondisi | Ekspektasi Hasil |
|---|---|---|---|---|---|
| `TC-S3-08` | Preview export hanya menyertakan draf berstatus `accepted` | E2E / Integration | P1 | Buat draf berstatus `pending`, `accepted`, dan `discarded` dalam rentang tanggal yang sama, lalu buka preview di `/export`. | Hanya draf `accepted` yang muncul di preview dan terhitung di `entryCount`. |
| `TC-S3-09` | Banner izin inkremental, polling status & `Salin tautan` | E2E | P1 | Uji state sebelum scope Docs/Sheets diberikan, saat proses export (`queued`/`generating`), dan saat `completed`. | Banner penjelasan izin inkremental tampil jika belum diberi izin; status terbarui via polling tanpa WebSocket; klik `Salin tautan` menyalin URL ke clipboard dan menampilkan toast konfirmasi. |
| `TC-S3-10` | State error export (`Perlu taut ulang` / gagal + retry) & tanpa layar mentor | E2E | P1 | Simulasikan laporan gagal atau token Google expired. | Menampilkan status `'Perlu taut ulang'` atau pesan error dengan tombol coba lagi; tidak ada rute atau menu khusus mentor/dosen. |

---

## Sprint 4: `S4-Export`

### [S4] Export Google Docs + Sheets
| ID | Judul Test Case | Tipe | Prioritas | Langkah / Kondisi | Ekspektasi Hasil |
|---|---|---|---|---|---|
| `TC-S4-01` | Re-consent scope inkremental Docs & Sheets saat klik Export | Integration | P0 | Klik Export dengan akun Google yang hanya memiliki scope awal (`calendar.readonly drive.metadata.readonly`). | Sistem mengarahkan ke consent tambahan untuk `https://www.googleapis.com/auth/documents` dan `https://www.googleapis.com/auth/spreadsheets` tanpa kehilangan scope sebelumnya. |
| `TC-S4-02` | Payload export bersih (zero diff / zero raw file content) | Unit / Integration | P0 | Jalankan job export dengan HTTP mock untuk Google Docs & Sheets API; inspeksi seluruh body request keluar. | Dokumen naratif memuat header profil `internships` + ringkasan draf `accepted`; Sheet memuat tabel terstruktur; nol diff kode atau isi file mentah di payload; URL tersimpan di `reports`. |
| `TC-S4-03` | Kegagalan API Google / token expired menandai `reports.status = failed` | Integration | P0 | Mock respons `401 invalid_grant` atau `500` dari Google Docs API. | Status `reports` menjadi `failed` dengan `error_message` aman (token teredaksi); jika `invalid_grant`, `linked_accounts.status` berubah ke `needs_relink`. |

### [S4] Retensi 90 Hari & Hapus Metadata Mentah
| ID | Judul Test Case | Tipe | Prioritas | Langkah / Kondisi | Ekspektasi Hasil |
|---|---|---|---|---|---|
| `TC-S4-04` | Prune metadata mentah >90 hari pasca-acceptance | Unit / Integration | P2 | Seed aktivitas terkait draf `accepted` berumur 89 hari dan 91 hari, lalu jalankan job/endpoint prune. | Aktivitas 91 hari: `activities.metadata` dikosongkan dan `metadata_pruned_at` diisi; aktivitas 89 hari tetap utuh. |
| `TC-S4-05` | Token terenkripsi, judul ringkas & riwayat `reports` tetap utuh setelah prune | Integration | P2 | Inspeksi `linked_accounts`, `draft_entries`, dan `reports` setelah prune berjalan. | Token OAuth tetap terenkripsi dan valid; `draft_entries.title`/`impact` dan seluruh baris `reports` tidak terhapus. |

### [S4] Polish, Seed Data & Audit Aksesibilitas
| ID | Judul Test Case | Tipe | Prioritas | Langkah / Kondisi | Ekspektasi Hasil |
|---|---|---|---|---|---|
| `TC-S4-06` | Seeder demo 2 minggu & alur demo 90 detik | E2E | P1 | Jalankan seeder 2 minggu lalu jalani alur penuh: Onboarding → Draf Hari Ini (`A`/`E`/`X` + manual) → Ringkasan Mingguan (1–2 hari sinyal kepadatan) → Export & Salin tautan. | Seluruh alur selesai tanpa error konsol dalam ≤90 detik. |
| `TC-S4-07` | Audit axe DevTools & semua state UI (loading/empty/error) | Accessibility | P1 | Jalankan audit axe pada 5 layar di mode Light & Dark, viewport mobile (`<600px`) dan desktop (`>=1024px`). | `0` critical/serious axe violations; tidak ada horizontal overflow; semua 5 layar memiliki loading, empty, dan error state yang jelas. |

### [S4] Deploy Produksi (HTTPS, Cron, OAuth Redirect)
| ID | Judul Test Case | Tipe | Prioritas | Langkah / Kondisi | Ekspektasi Hasil |
|---|---|---|---|---|---|
| `TC-S4-08` | OAuth GitHub & Google berjalan di domain HTTPS produksi | Production / E2E | P0 | Uji tautan GitHub & Google (termasuk akun Test User juri) pada URL produksi HTTPS. | Redirect callback HTTPS berhasil tanpa mismatch URI; token tersimpan terenkripsi. |
| `TC-S4-09` | Scheduled cron sync & prune berjalan bersih di produksi | Production | P0 | Verifikasi jadwal cron (Vercel Cron / server cron) mengeksekusi `/api/cron/sync` dan `/api/cron/prune` serta cek log produksi. | Sync & prune selesai dengan status `200`, health check `/api/health` merespons `ok`, dan nol error pada server logs. |

---

## Perintah Eksekusi Pengujian

```bash
# Type check & lint
npm run typecheck
npm run lint

# Unit & integration tests (Vitest)
npm run test

# Production build verification
npm run build
```
