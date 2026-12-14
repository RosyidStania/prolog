import Link from "next/link";
import type { ReactNode } from "react";
import { Lock, ShieldCheck, Sparkles } from "lucide-react";
import { PrologLogo } from "@/components/prolog-logo";
import { ThemeToggle } from "@/components/theme-toggle";

interface AuthFrameProps {
  eyebrow: string;
  title: string;
  subtitle: string;
  children: ReactNode;
  footer?: ReactNode;
}

/**
 * Shared responsive 2-column frame for public authentication routes.
 * Desktop displays calm product context alongside the form; mobile stacks cleanly.
 */
export function AuthFrame({
  eyebrow,
  title,
  subtitle,
  children,
  footer,
}: AuthFrameProps) {
  return (
    <main className="min-h-screen bg-background text-foreground flex flex-col justify-between px-4 sm:px-8 py-6 sm:py-10">
      <div className="mx-auto w-full max-w-5xl flex items-center justify-between">
        <Link
          href="/"
          className="inline-flex items-center gap-2.5 text-foreground min-h-[40px]"
        >
          <PrologLogo className="h-7 w-auto" />
          <span className="text-base font-semibold tracking-tight">Prolog</span>
        </Link>
        <ThemeToggle compact />
      </div>

      <div className="mx-auto w-full max-w-5xl my-auto py-8 grid gap-10 lg:grid-cols-[0.9fr_1.1fr] lg:items-center">
        {/* Desktop Editorial Context Column */}
        <aside className="hidden lg:block space-y-6 pr-6">
          <div className="space-y-3">
            <p className="text-xs font-medium text-[var(--primary-soft-fg)] bg-[var(--primary-soft)] inline-flex items-center gap-1.5 rounded-[var(--radius-pill)] px-3 py-1">
              <Sparkles className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              <span>Sub-Tema 3 · Smart Lifestyle &amp; Digital Wellbeing</span>
            </p>
            <h2 className="type-expressive-title text-3xl text-foreground leading-tight">
              Ruang kerja logbook magang yang tenang dan menjaga privasi.
            </h2>
            <p className="text-sm text-muted-foreground leading-relaxed">
              Otomatiskan draf harian dari jejak GitHub, Google Calendar, dan
              Drive tanpa mengorbankan waktu istirahat atau privasi kode.
            </p>
          </div>

          <ul className="space-y-3 border-t border-border pt-5 text-xs text-muted-foreground">
            <li className="flex items-start gap-2.5">
              <ShieldCheck
                className="h-4 w-4 shrink-0 text-primary mt-0.5"
                aria-hidden="true"
              />
              <span>
                Hanya menarik metadata aktivitas; tidak pernah membaca diff kode
                atau isi dokumen Drive.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <Lock
                className="h-4 w-4 shrink-0 text-primary mt-0.5"
                aria-hidden="true"
              />
              <span>
                Nol akses Gmail, tanpa gamifikasi toksik, dan terenkripsi
                AES-256-GCM per mahasiswa.
              </span>
            </li>
          </ul>
        </aside>

        {/* Authentication Card */}
        <section className="w-full max-w-md mx-auto lg:mx-0 lg:ml-auto rounded-[var(--radius-card)] border border-border bg-card p-6 sm:p-8">
          <p className="text-xs font-medium text-muted-foreground">{eyebrow}</p>
          <h1 className="type-expressive-title text-2xl text-foreground mt-1">
            {title}
          </h1>
          <p className="text-sm text-muted-foreground mt-1.5 leading-relaxed">
            {subtitle}
          </p>

          {children}

          {footer ? <div className="mt-6 border-t border-border pt-5">{footer}</div> : null}
        </section>
      </div>

      <p className="mx-auto w-full max-w-5xl text-center lg:text-left text-[11px] text-muted-foreground">
        Prolog (Project Log) · UN SDG 3 Good Health and Well-Being
      </p>
    </main>
  );
}
