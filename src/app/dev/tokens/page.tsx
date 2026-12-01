import Link from "next/link";
import { PrologLogo } from "@/components/prolog-logo";
import { ThemeToggle } from "@/components/theme-toggle";

const TOKEN_PAIRS = [
  {
    name: "Primary / On-Primary",
    usage: "Tombol utama, fokus, indikator aktif",
    bgClass: "bg-primary text-primary-foreground",
    contrast: "Light 18.88:1 | Dark 17.75:1",
  },
  {
    name: "Primary Container / On-Primary Container",
    usage: "Kartu aktivitas otomatis (auto) & tab aktif",
    bgClass: "bg-primary-container text-on-primary-container",
    contrast: "Light 15.10:1 | Dark 13.21:1",
  },
  {
    name: "Secondary Container / On-Secondary Container",
    usage: "Kartu aktivitas manual (source=manual)",
    bgClass: "bg-secondary-container text-on-secondary-container",
    contrast: "Light 15.32:1 | Dark 12.64:1",
  },
  {
    name: "Tertiary Container / On-Tertiary Container",
    usage: "Sinyal kepadatan (flag) hangat, bukan merah",
    bgClass: "bg-tertiary-container text-on-tertiary-container",
    contrast: "Light 11.56:1 | Dark 7.61:1",
  },
  {
    name: "Error Container / On-Error Container",
    usage: "Khusus gagal sync / Perlu taut ulang",
    bgClass: "bg-error-container text-on-error-container",
    contrast: "Light 13.26:1 | Dark 7.24:1",
  },
  {
    name: "Surface / On-Surface",
    usage: "Latar utama & teks isi",
    bgClass: "bg-surface text-on-surface border border-border",
    contrast: "Light 18.88:1 | Dark 17.75:1",
  },
  {
    name: "Surface Container / On-Surface Variant",
    usage: "Latar sekunder & teks pendukung",
    bgClass: "bg-surface-container text-on-surface-variant border border-border",
    contrast: "Light 7.75:1 | Dark 8.15:1",
  },
] as const;

export default function DevTokensPage() {
  return (
    <main className="min-h-screen bg-surface text-on-surface px-4 sm:px-8 py-8 max-w-5xl mx-auto">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-5">
        <div className="flex items-center gap-3">
          <PrologLogo className="h-10 w-auto" />
          <div>
            <h1 className="type-expressive-title text-2xl sm:text-3xl font-semibold">
              M3 Expressive Monochrome Tokens
            </h1>
            <p className="text-sm text-on-surface-variant mt-1">
              Tema Hitam Putih (Ink &amp; Paper), Roboto Flex, WCAG 2.2 AA (&gt;=
              4.5:1), target sentuh &gt;= 44px.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <ThemeToggle className="px-4" />
          <Link
            href="/"
            className="inline-flex items-center justify-center rounded-none bg-primary px-6 min-h-[44px] text-xs uppercase tracking-[0.12em] font-medium text-primary-foreground"
          >
            Ke Draf Hari Ini
          </Link>
        </div>
      </header>

      <section className="mt-8" aria-labelledby="color-roles-heading">
        <h2
          id="color-roles-heading"
          className="text-lg font-semibold text-on-surface"
        >
          Pasangan Warna & Rasio Kontras
        </h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {TOKEN_PAIRS.map((token) => (
            <div
              key={token.name}
              className={`rounded-[var(--radius-card)] p-4 ${token.bgClass}`}
            >
              <p className="font-semibold text-sm">{token.name}</p>
              <p className="text-xs opacity-90 mt-1">{token.usage}</p>
              <p className="text-xs tabular-nums mt-2">{token.contrast}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="mt-10" aria-labelledby="radius-scale-heading">
        <h2
          id="radius-scale-heading"
          className="text-lg font-semibold text-on-surface"
        >
          Skala Sudut M3 & Motion
        </h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          <div className="rounded-[var(--radius-card)] border border-border bg-surface-low p-4">
            <p className="text-sm font-semibold">Card (12px)</p>
            <p className="text-xs text-on-surface-variant mt-1">
              Kartu draf aktivitas dan panel ringkasan.
            </p>
          </div>
          <div className="rounded-[var(--radius-sheet)] border border-border bg-surface-low p-4">
            <p className="text-sm font-semibold">Sheet / Dialog (28px)</p>
            <p className="text-xs text-on-surface-variant mt-1">
              Form input manual cepat (&lt;= 3 field).
            </p>
          </div>
          <div className="flex items-center">
            <span className="inline-flex items-center justify-center rounded-[var(--radius-pill)] bg-primary text-primary-foreground px-5 min-h-[44px] text-sm font-medium">
              Primary Pill Button
            </span>
          </div>
        </div>
      </section>
    </main>
  );
}
