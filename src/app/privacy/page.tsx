import type { Metadata } from "next";
import { ScrollReveal } from "@/components/landing/scroll-reveal";
import { StudioPublicHeader } from "@/components/studio/studio-public-header";

export const metadata: Metadata = {
  title: "Kebijakan Privasi | Prolog",
  description:
    "Kebijakan privasi Prolog (Project Log) mengenai autentikasi Google, sinkronisasi metadata kerja, enkripsi token, dan kontrol data pengguna.",
};

const PRIVACY_SECTIONS = [
  {
    id: "01",
    title: "Identitas & Ruang Lingkup Layanan",
    paragraphs: [
      "Prolog (Project Log) adalah aplikasi log aktivitas yang merangkum aktivitas kerja dari sumber pilihan Anda menjadi draf harian dan memantau kepadatan jam kerja.",
      "Kebijakan ini menjelaskan data apa saja yang diakses saat Anda masuk menggunakan akun Google atau menautkan sumber kerja, bagaimana data tersebut dilindungi, serta bagaimana Anda dapat mengendalikannya.",
    ],
  },
  {
    id: "02",
    title: "Data yang Diakses saat Masuk dengan Google",
    paragraphs: [
      "Saat Anda memilih masuk atau mendaftar dengan Google, Prolog hanya meminta cakupan identitas dasar (openid, email, dan profil) untuk mengenali akun Anda dan membuat sesi masuk yang aman.",
      "Proses autentikasi login dipisahkan dari tautan sumber aktivitas. Login dengan Google tidak otomatis mengakses kalender, berkas Drive, maupun email Anda.",
    ],
  },
  {
    id: "03",
    title: "Integrasi Sumber Kerja Opsional (Metadata Saja)",
    paragraphs: [
      "Jika Anda menautkan Google Calendar atau Google Drive melalui halaman Setup Awal atau Pengaturan, Prolog hanya membaca metadata yang diperlukan untuk menyusun draf aktivitas, seperti judul acara, waktu mulai dan selesai, nama dan waktu ubah berkas yang Anda pilih melalui Google Picker, serta indikator platform rapat Google Meet atau Zoom dari metadata kalender (calendar.readonly dan drive.file). Saat uji lokal, Anda dapat memberi izin tambahan drive.metadata.readonly untuk membaca metadata seluruh Drive dan memfilter perubahan berdasarkan folder. Prolog tidak mengunduh isi dokumen.",
      "Untuk integrasi DevOps dan manajemen tugas opsional, Prolog hanya mengakses metadata berikut: status dan waktu deployment Vercel beserta log setup build tanpa nilai environment variable; daftar project, riwayat migrasi database, Edge Functions, serta log DDL 24 jam terakhir pada Supabase tanpa isi baris tabel; dan kunci isu, status transisi, serta worklog pribadi pada Jira Cloud (*.atlassian.net) tanpa deskripsi panjang.",
      "Prolog tidak pernah meminta izin Gmail, tidak membaca isi email, tidak membaca isi dokumen Drive, dan tidak mengambil isi kode sumber maupun diff commit GitHub.",
    ],
  },
  {
    id: "04",
    title: "Penyimpanan, Enkripsi, dan Retensi Data",
    paragraphs: [
      "Token OAuth yang ditautkan disimpan dalam bentuk terenkripsi menggunakan AES-256-GCM sebelum disimpan di basis data. Data aktivitas yang ditarik dari sumber eksternal tunduk pada kebijakan retensi 90 hari dan diisolasi per akun pengguna.",
      "Prolog tidak menjual, menyewakan, atau membagikan data aktivitas maupun identitas Anda kepada pihak ketiga, pengiklan, atau pihak eksternal tanpa persetujuan Anda melalui file ekspor yang Anda unduh sendiri.",
    ],
  },
  {
    id: "05",
    title: "Kontrol Pengguna & Pemutusan Tautan",
    paragraphs: [
      "Anda dapat menonaktifkan sinkronisasi atau memutus tautan akun Google, GitHub, Vercel, Supabase, maupun Jira Cloud kapan saja dari halaman Pengaturan di dalam aplikasi, serta dapat mencabut izin akses aplikasi kapan saja melalui halaman keamanan masing-masing penyedia layanan.",
    ],
  },
  {
    id: "06",
    title: "Kontak Pengembang",
    paragraphs: [
      "Jika Anda memiliki pertanyaan mengenai privasi data atau ingin mengajukan penghapusan akun, silakan hubungi pengelola Prolog melalui email: nyx.poisen98@gmail.com.",
    ],
  },
] as const;

export default function PrivacyPolicyPage() {
  return (
    <div className="studio-theme min-h-screen bg-background text-foreground flex flex-col">
      <StudioPublicHeader maxWidthClass="max-w-6xl" />

      <main className="relative flex-1 overflow-hidden">
        {/* Subtle Aurora Wash matching landing page & auth pages */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-0 overflow-hidden"
        >
          <div className="aurora-blob-neutral absolute -top-24 right-[-8%] h-[460px] w-[660px]" />
          <div className="aurora-blob-amber absolute top-[28%] -left-28 h-[500px] w-[680px]" />
          <div className="aurora-blob-emerald absolute -bottom-24 left-[18%] h-[480px] w-[680px]" />
        </div>

        <article className="relative z-10 mx-auto w-full max-w-4xl px-4 sm:px-8 py-12 sm:py-16 space-y-10">
          <ScrollReveal y={14}>
            <header className="space-y-2.5 border-b border-border pb-6">
              <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-foreground">
                Kebijakan Privasi
              </h1>
              <p className="text-sm text-muted-foreground leading-relaxed max-w-2xl">
                Diperbarui 17 Desember 2026. Prolog hanya mencatat metadata
                aktivitas kerja tanpa mengakses isi kode, dokumen, nilai env,
                baris tabel database, atau email.
              </p>
            </header>
          </ScrollReveal>

          <ScrollReveal y={18}>
            <ol className="divide-y divide-border rounded-xl border border-border bg-card/90 backdrop-blur-sm">
              {PRIVACY_SECTIONS.map((section) => (
                <li
                  key={section.id}
                  className="grid gap-2.5 p-5 sm:p-6 sm:grid-cols-[56px_1fr] sm:items-baseline"
                >
                  <span className="font-mono text-xs font-semibold text-text-secondary tabular-nums">
                    {section.id}
                  </span>
                  <div className="space-y-2">
                    <h2 className="text-base font-semibold tracking-tight text-foreground">
                      {section.title}
                    </h2>
                    {section.paragraphs.map((text, index) => (
                      <p
                        key={index}
                        className="text-sm text-muted-foreground leading-relaxed"
                      >
                        {text}
                      </p>
                    ))}
                  </div>
                </li>
              ))}
            </ol>
          </ScrollReveal>
        </article>
      </main>

      <footer className="border-t border-border bg-surface-subtle/40">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 sm:px-8 py-6 text-xs text-text-secondary sm:flex-row sm:items-center sm:justify-between">
          <p>Prolog</p>
        </div>
      </footer>
    </div>
  );
}
