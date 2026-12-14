import Link from "next/link";
import { PrologLogo } from "@/components/prolog-logo";
import { ThemeToggle } from "@/components/theme-toggle";

const CARD_STATUS_TOKENS = [
  {
    name: "Status: auto (--card + --border)",
    usage: "Kartu aktivitas otomatis dari GitHub & Google Calendar",
    bgClass: "bg-card text-card-foreground border border-border",
    contrast: "Light 17.4:1 | Dark 18.6:1",
  },
  {
    name: "Status: manual (--secondary / --secondary-foreground)",
    usage: "Kartu aktivitas manual (source=manual)",
    bgClass: "bg-secondary text-secondary-foreground border border-border",
    contrast: "Light 15.8:1 | Dark 15.2:1",
  },
  {
    name: "Status: flag Opsi 5a (--signal-bg / --signal-fg)",
    usage: "Penanda kartu pemicu sinyal kepadatan amber hangat (bukan merah)",
    bgClass: "bg-signal-bg text-signal-fg border border-signal-border/50",
    contrast: "Light 7.9:1 | Dark 9.4:1",
  },
  {
    name: "Status: error (--error-container / --on-error-container)",
    usage: "Khusus gagal sync / status Perlu taut ulang",
    bgClass: "bg-error-container text-on-error-container border border-destructive/30",
    contrast: "Light 8.6:1 | Dark 9.8:1",
  },
  {
    name: "Primary / Primary Foreground (Deep Pine Sage)",
    usage: "Tombol CTA utama, indikator navigasi aktif, focus ring",
    bgClass: "bg-primary text-primary-foreground",
    contrast: "Light 9.5:1 | Dark 12.4:1",
  },
  {
    name: "Muted / Muted Foreground",
    usage: "Latar sekunder, teks pendukung, metadata jam/durasi",
    bgClass: "bg-muted text-muted-foreground border border-border",
    contrast: "Light 6.7:1 | Dark 7.1:1",
  },
] as const;

export default function DevTokensPage() {
  return (
    <main className="min-h-screen bg-background text-foreground px-4 sm:px-8 py-8 max-w-5xl mx-auto">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-5">
        <div className="flex items-center gap-3">
          <PrologLogo className="h-9 w-auto" />
          <div>
            <h1 className="type-expressive-title text-2xl sm:text-3xl">
              Calm Productivity &amp; Data Dashboard Tokens
            </h1>
            <p className="text-sm text-muted-foreground mt-1">
              Warm Stone + Deep Pine Sage, Inter + Geist Mono (tabular-nums),
              WCAG 2.2 AA (&gt;= 4.5:1), target sentuh &gt;= 44px.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <ThemeToggle className="px-4" />
          <Link
            href="/drafts/today"
            className="inline-flex items-center justify-center rounded-[var(--radius-button)] bg-primary px-5 min-h-[44px] text-sm font-medium text-primary-foreground hover:opacity-90 transition-opacity"
          >
            Ke Draf Hari Ini
          </Link>
        </div>
      </header>

      <section className="mt-8" aria-labelledby="color-roles-heading">
        <h2
          id="color-roles-heading"
          className="text-lg font-semibold text-foreground"
        >
          4 Token Status Kartu &amp; Rasio Kontras
        </h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {CARD_STATUS_TOKENS.map((token) => (
            <div
              key={token.name}
              className={`rounded-[var(--radius-card)] p-4 ${token.bgClass}`}
            >
              <p className="font-semibold text-sm">{token.name}</p>
              <p className="text-xs opacity-90 mt-1">{token.usage}</p>
              <p className="font-mono text-xs tabular-nums mt-2">
                {token.contrast}
              </p>
            </div>
          ))}
        </div>
      </section>

      <section className="mt-10" aria-labelledby="radius-scale-heading">
        <h2
          id="radius-scale-heading"
          className="text-lg font-semibold text-foreground"
        >
          Geometri, Tipografi &amp; Calm Motion
        </h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-4">
          <div className="rounded-[var(--radius-card)] border border-border bg-card p-4">
            <p className="text-sm font-semibold">Card (12px)</p>
            <p className="text-xs text-muted-foreground mt-1">
              Kartu draf aktivitas dan panel ringkasan.
            </p>
          </div>
          <div className="rounded-[var(--radius-sheet)] border border-border bg-card p-4">
            <p className="text-sm font-semibold">Dialog / Sheet (16px)</p>
            <p className="text-xs text-muted-foreground mt-1">
              Form input manual cepat (&lt;= 3 field).
            </p>
          </div>
          <div className="rounded-[var(--radius-card)] border border-border bg-card p-4 flex flex-col justify-between gap-2">
            <p className="text-sm font-semibold">Button (8px)</p>
            <span className="inline-flex items-center justify-center rounded-[var(--radius-button)] bg-primary text-primary-foreground px-4 min-h-[44px] text-xs font-medium">
              Sync sekarang
            </span>
          </div>
          <div className="rounded-[var(--radius-card)] border border-border bg-card p-4 flex flex-col justify-between gap-2">
            <p className="text-sm font-semibold">Badge Pill &amp; Mono</p>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center rounded-[var(--radius-pill)] bg-signal-bg text-signal-fg px-2.5 py-0.5 text-xs font-medium">
                Lewat 22:00
              </span>
              <span className="font-mono text-xs tabular-nums text-muted-foreground">
                09:00–10:15 · 75m
              </span>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
