import Link from "next/link";
import type { ReactNode } from "react";
import { Lock, ShieldCheck } from "lucide-react";
import { StudioPublicHeader } from "@/components/studio/studio-public-header";

interface AuthFrameProps {
  eyebrow: string;
  title: string;
  subtitle: string;
  children: ReactNode;
  footer?: ReactNode;
}

/**
 * Shared responsive 2-column Geiger Studio frame for public authentication routes.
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
    <div className="studio-theme min-h-screen bg-background text-foreground flex flex-col">
      <StudioPublicHeader backHref="/" backLabel="Beranda" />

      <main className="flex-1 flex flex-col justify-between px-4 sm:px-8 py-8 sm:py-12">
        <div className="mx-auto w-full max-w-5xl my-auto grid gap-10 lg:grid-cols-[0.9fr_1.1fr] lg:items-center">
          {/* Desktop Editorial Context Column */}
          <aside className="hidden lg:block space-y-6 pr-6">
            <div className="space-y-3">
              <span className="inline-flex h-[18px] items-center rounded border border-border bg-surface-subtle px-1.5 font-mono text-[9px] uppercase leading-none tracking-widest text-text-secondary">
                UN SDG 3 · WORKSPACE
              </span>
              <h2 className="text-3xl font-bold tracking-tight text-foreground leading-tight">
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
                  className="h-4 w-4 shrink-0 text-foreground mt-0.5"
                  aria-hidden="true"
                />
                <span>
                  Hanya menarik metadata aktivitas; tidak pernah membaca diff
                  kode atau isi dokumen Drive.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <Lock
                  className="h-4 w-4 shrink-0 text-foreground mt-0.5"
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
          <section className="w-full max-w-md mx-auto lg:mx-0 lg:ml-auto rounded-xl border border-border bg-surface-subtle p-6 sm:p-8">
            <p className="font-mono text-[11px] font-medium uppercase tracking-wider text-text-secondary">
              {eyebrow}
            </p>
            <h1 className="text-2xl font-bold tracking-tight text-foreground mt-1.5">
              {title}
            </h1>
            <p className="text-sm text-muted-foreground mt-1.5 leading-relaxed">
              {subtitle}
            </p>

            {children}

            {footer ? (
              <div className="mt-6 border-t border-border pt-5">{footer}</div>
            ) : null}
          </section>
        </div>

        <footer className="mx-auto w-full max-w-5xl pt-8 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between text-[11px] text-text-secondary">
          <p>Prolog (Project Log) · UN SDG 3 Good Health and Well-Being</p>
          <Link
            href="/privacy"
            className="inline-flex min-h-[44px] sm:min-h-0 items-center hover:text-foreground underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
          >
            Kebijakan Privasi
          </Link>
        </footer>
      </main>
    </div>
  );
}
