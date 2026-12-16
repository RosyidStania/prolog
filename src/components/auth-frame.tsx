import Link from "next/link";
import type { ReactNode } from "react";
import { ScrollReveal } from "@/components/landing/scroll-reveal";
import { StudioPublicHeader } from "@/components/studio/studio-public-header";

interface AuthFrameProps {
  eyebrow?: string;
  title: string;
  subtitle: string;
  children: ReactNode;
  footer?: ReactNode;
}

/**
 * Shared centered Geiger Studio frame for public authentication routes,
 * matching the landing page's minimal copy, aurora atmosphere, and header/footer.
 */
export function AuthFrame({
  title,
  subtitle,
  children,
  footer,
}: AuthFrameProps) {
  return (
    <div className="studio-theme min-h-screen bg-background text-foreground flex flex-col">
      <StudioPublicHeader maxWidthClass="max-w-6xl" />

      <main className="relative flex-1 overflow-hidden flex items-center justify-center px-4 sm:px-8 py-12 sm:py-16">
        {/* Subtle Aurora Wash matching the landing page */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-0 overflow-hidden"
        >
          <div className="aurora-blob-neutral absolute -top-28 right-[-8%] h-[440px] w-[620px]" />
          <div className="aurora-blob-amber absolute top-[20%] -left-28 h-[460px] w-[640px]" />
          <div className="aurora-blob-emerald absolute -bottom-28 left-[20%] h-[420px] w-[620px]" />
        </div>

        <ScrollReveal y={16} className="relative z-10 w-full max-w-md">
          <section className="w-full rounded-xl border border-border bg-card/95 p-6 sm:p-8 backdrop-blur-sm">
            <h1 className="text-2xl font-bold tracking-tight text-foreground">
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
        </ScrollReveal>
      </main>

      <footer className="border-t border-border bg-surface-subtle/40">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 sm:px-8 py-6 text-xs text-text-secondary sm:flex-row sm:items-center sm:justify-between">
          <p>Prolog</p>
          <div className="flex flex-wrap items-center gap-4">
            <Link
              href="/privacy"
              className="inline-flex min-h-[44px] sm:min-h-0 items-center hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
            >
              Kebijakan Privasi
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
