import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { LokiLandingClient } from "@/components/landing/loki-landing-client";
import { getAuthenticatedUser } from "@/lib/auth/guard";

async function LandingAuthCta() {
  await connection();
  const user = await getAuthenticatedUser();

  if (user) {
    return (
      <Link
        href="/drafts/today"
        className="loki-cta-neon loki-ui-caps inline-flex min-h-[44px] items-center justify-center rounded-xl px-4 text-xs sm:text-sm font-bold transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
      >
        BUKA WORKSPACE
      </Link>
    );
  }

  return (
    <Link
      href="/register"
      className="loki-cta-neon loki-ui-caps inline-flex min-h-[44px] items-center justify-center rounded-xl px-4 text-xs sm:text-sm font-bold transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
    >
      MULAI GRATIS
    </Link>
  );
}

export default function HomePage() {
  return (
    <LokiLandingClient
      authCta={
        <Suspense
          fallback={
            <Link
              href="/register"
              className="loki-cta-neon loki-ui-caps inline-flex min-h-[44px] items-center justify-center rounded-xl px-4 text-xs sm:text-sm font-bold"
            >
              MULAI GRATIS
            </Link>
          }
        >
          <LandingAuthCta />
        </Suspense>
      }
    />
  );
}
