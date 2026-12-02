import Link from "next/link";
import { AppShell } from "@/components/app-shell";

export default function DraftsTodayPage() {
  return (
    <AppShell>
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between border-b border-border pb-6">
        <div>
          <p className="text-xs font-medium text-muted-foreground">
            Logbook Harian
          </p>
          <h1 className="type-expressive-title text-2xl sm:text-3xl text-foreground mt-1">
            Draf Hari Ini
          </h1>
          <p className="text-sm text-muted-foreground mt-1.5">
            Tinjau aktivitas dari Coding, Rapat, Dokumen, dan Manual dalam
            hitungan menit.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/onboarding"
            className="inline-flex items-center justify-center rounded-[var(--radius-button)] bg-primary px-4 min-h-[44px] text-sm font-medium text-primary-foreground hover:opacity-90 transition-opacity duration-150"
          >
            Tautkan Akun
          </Link>
        </div>
      </header>

      <section
        aria-label="Daftar draf aktivitas hari ini"
        className="mt-8 rounded-[var(--radius-card)] border border-border bg-card p-10 text-center"
      >
        <p className="text-lg font-medium text-foreground">
          Tidak ada aktivitas tercatat. Tidak apa-apa.
        </p>
        <p className="text-sm text-muted-foreground mt-2 max-w-md mx-auto leading-relaxed">
          Setelah GitHub dan Google Calendar ditautkan, draf aktivitas harian
          (mode Ringkas / Agregasi atau Detail 1:1) akan muncul di sini untuk
          diterima, diedit dampaknya, atau dibuang.
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <Link
            href="/settings/internship"
            className="inline-flex items-center justify-center rounded-[var(--radius-button)] border border-border bg-background px-4 min-h-[44px] text-sm font-medium text-foreground hover:bg-muted transition-colors duration-150"
          >
            Atur Allowlist &amp; Profil
          </Link>
          <Link
            href="/dev/tokens"
            className="inline-flex items-center justify-center rounded-[var(--radius-button)] border border-border bg-background px-4 min-h-[44px] text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground transition-colors duration-150"
          >
            Lihat Token Desain
          </Link>
        </div>
      </section>
    </AppShell>
  );
}
