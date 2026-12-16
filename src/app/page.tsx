import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { ClosingCtaSection } from "@/components/landing/closing-cta-section";
import { FeaturesSection } from "@/components/landing/features-section";
import { HeroInteractiveSection } from "@/components/landing/hero-particle-field";
import { IntegrationGraphSection } from "@/components/landing/integration-graph-section";
import { WorkflowTimelineSection } from "@/components/landing/workflow-timeline-section";
import { StudioPublicHeader } from "@/components/studio/studio-public-header";
import { getAuthenticatedUser } from "@/lib/auth/guard";

async function LandingAuthCta() {
  await connection();
  const user = await getAuthenticatedUser();

  if (user) {
    return (
      <span className="cta-beam-wrap">
        <span aria-hidden="true" className="cta-beam-spinner" />
        <Link
          href="/drafts/today"
          className="cta-beam-inner cta-beam-inner--nav focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          Buka Workspace
        </Link>
      </span>
    );
  }

  return (
    <span className="cta-beam-wrap">
      <span aria-hidden="true" className="cta-beam-spinner" />
      <Link
        href="/register"
        className="cta-beam-inner cta-beam-inner--nav focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        Daftar sekarang
      </Link>
    </span>
  );
}

export default function HomePage() {
  return (
    <div className="studio-theme min-h-screen bg-background text-foreground flex flex-col">
      <StudioPublicHeader
        maxWidthClass="max-w-6xl"
        rightActions={
          <Suspense
            fallback={
              <span className="cta-beam-wrap">
                <span aria-hidden="true" className="cta-beam-spinner" />
                <Link
                  href="/login"
                  className="cta-beam-inner cta-beam-inner--nav focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  Masuk
                </Link>
              </span>
            }
          >
            <LandingAuthCta />
          </Suspense>
        }
      />

      <main className="flex-1">
        {/* Centered Minimalist Hero with Antigravity-inspired Cursor Halo & Scroll Transition */}
        <HeroInteractiveSection>
          <div className="mx-auto flex min-h-[calc(100svh-4rem)] sm:min-h-[calc(100svh-4.5rem)] max-w-5xl flex-col items-center justify-center px-4 sm:px-8 py-24 sm:py-32 text-center">
            <div className="space-y-7">
              <h1 className="text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight leading-[1.06] text-foreground max-w-3xl mx-auto">
                Catat aktivitas otomatis, jaga ritme kerja.
              </h1>

              <p className="text-sm sm:text-base text-muted-foreground leading-relaxed max-w-3xl mx-auto sm:whitespace-nowrap">
                Logbook harian selesai dalam hitungan menit tanpa mengganggu fokusmu.
              </p>

              <div className="flex justify-center pt-2">
                <span className="cta-beam-primary-wrap">
                  <span aria-hidden="true" className="cta-beam-primary-spinner" />
                  <Link
                    href="/login"
                    className="cta-beam-primary-inner focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    Mulai sekarang
                  </Link>
                </span>
              </div>
            </div>
          </div>
        </HeroInteractiveSection>

        {/* Scroll-Scaling Platform Integration Graph with Short Node Labels */}
        <IntegrationGraphSection />

        {/* Progressive Step-by-Step Timeline */}
        <WorkflowTimelineSection />

        {/* Dedicated Features Section Powered by Interactive Bayer 4x4 Dither Art */}
        <FeaturesSection />

        {/* Centered Geiger-Style Closing CTA */}
        <ClosingCtaSection />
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
