import type { Metadata } from "next";
import Link from "next/link";
import { StudioPageHeader } from "@/components/studio/studio-page-header";
import { StudioPublicHeader } from "@/components/studio/studio-public-header";

export const metadata: Metadata = {
  title: "Kebijakan Privasi | Prolog",
  description:
    "Kebijakan privasi Prolog (Project Log) mengenai autentikasi Google, sinkronisasi metadata kerja, enkripsi token, dan kontrol data mahasiswa.",
};

const PRIVACY_SECTIONS = [
  {
    id: "01",
    title: "Identitas & Ruang Lingkup Layanan",
    paragraphs: [
      "Prolog (Project Log) adalah aplikasi logbook magang mahasiswa yang merangkum aktivitas kerja dari sumber yang dipilih mahasiswa menjadi draf logbook harian dan memantau kepadatan jam kerja.",
      "Kebijakan ini menjelaskan data apa saja yang diakses saat Anda masuk menggunakan akun Google atau menautkan sumber kerja, bagaimana data tersebut dilindungi, serta bagaimana Anda dapat mengendalikannya.",
    ],
  },
  {
    id: "02",
    title: "Data yang Diakses saat Masuk dengan Google",
    paragraphs: [
      "Saat Anda memilih masuk atau mendaftar dengan Google, Prolog hanya meminta cakupan identitas dasar (openid, email, dan profil) untuk mengenali akun Anda dan membuat sesi masuk yang aman.",
      "Proses autentikasi login dipisahkan dari tautan sumber data magang. Login dengan Google tidak otomatis mengakses kalender, berkas Drive, maupun email Anda.",
    ],
  },
  {
    id: "03",
    title: "Integrasi Sumber Kerja Opsional (Metadata Saja)",
    paragraphs: [
      "Jika Anda menautkan Google Calendar atau Google Drive melalui halaman Onboarding atau Pengaturan, Prolog hanya membaca metadata yang diperlukan untuk menyusun draf aktivitas, seperti judul acara, waktu mulai dan selesai, serta nama dan waktu ubah berkas (calendar.readonly dan drive.metadata.readonly).",
      "Prolog tidak pernah meminta izin Gmail, tidak membaca isi email, tidak membaca isi dokumen Drive, dan tidak mengambil isi kode sumber maupun diff commit GitHub.",
    ],
  },
  {
    id: "04",
    title: "Penyimpanan, Enkripsi, dan Retensi Data",
    paragraphs: [
      "Token OAuth yang ditautkan disimpan dalam bentuk terenkripsi menggunakan AES-256-GCM sebelum disimpan di basis data. Data aktivitas yang ditarik dari sumber eksternal tunduk pada kebijakan retensi 90 hari dan diisolasi per akun pengguna.",
      "Prolog tidak menjual, menyewakan, atau membagikan data aktivitas maupun identitas Anda kepada pihak ketiga, pengiklan, atau mentor/dosen eksternal tanpa persetujuan Anda melalui file ekspor yang Anda unduh sendiri.",
    ],
  },
  {
    id: "05",
    title: "Kontrol Pengguna & Pemutusan Tautan",
    paragraphs: [
      "Anda dapat menonaktifkan sinkronisasi atau memutus tautan akun Google maupun GitHub kapan saja dari halaman Pengaturan di dalam aplikasi, serta dapat mencabut izin akses aplikasi kapan saja melalui halaman Keamanan Akun Google Anda.",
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
      <StudioPublicHeader
        maxWidthClass="max-w-4xl"
        backHref="/login"
        backLabel="Masuk"
      />

      <main className="flex-1 mx-auto w-full max-w-4xl px-4 sm:px-8 py-8 sm:py-12">
        <article className="space-y-8">
          <StudioPageHeader
            title="Kebijakan Privasi"
            badge="PRIVACY"
            subtitle="Terakhir diperbarui: 14 Desember 2026. Prolog dirancang dengan prinsip minimisasi data: cukup metadata aktivitas untuk logbook magang, tanpa membaca isi kode, dokumen, atau email pribadi Anda."
            className="border-b border-border pb-6"
          />

          <ol className="divide-y divide-border rounded-xl border border-border bg-surface-subtle">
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

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <Link
              href="/"
              className="inline-flex min-h-[44px] items-center justify-center rounded-md border border-border bg-card px-4 text-sm font-medium text-foreground hover:bg-surface-hover transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Kembali ke Beranda
            </Link>
            <Link
              href="/login"
              className="inline-flex min-h-[44px] items-center justify-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:opacity-90 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Masuk ke Prolog
            </Link>
          </div>
        </article>
      </main>

      <footer className="border-t border-border bg-surface-subtle">
        <div className="mx-auto flex max-w-4xl flex-col gap-3 px-4 sm:px-8 py-6 text-xs text-text-secondary sm:flex-row sm:items-center sm:justify-between">
          <p>
            Prolog (Project Log) · Logbook Magang &amp; Kesejahteraan Digital UN
            SDG 3
          </p>
          <div className="flex flex-wrap items-center gap-4">
            <Link
              href="/"
              className="inline-flex min-h-[44px] sm:min-h-0 items-center hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
            >
              Beranda
            </Link>
            <Link
              href="/login"
              className="inline-flex min-h-[44px] sm:min-h-0 items-center hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
            >
              Masuk
            </Link>
            <Link
              href="/register"
              className="inline-flex min-h-[44px] sm:min-h-0 items-center hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
            >
              Daftar
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
