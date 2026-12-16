"use client";

import Link from "next/link";
import { ScrollReveal } from "@/components/landing/scroll-reveal";

const SLANTED_BARS = [
  { x: 40, tintOpacity: 0, edgeOpacity: 0, hatched: false },
  { x: 108, tintOpacity: 0.03, edgeOpacity: 0.12, hatched: false },
  { x: 176, tintOpacity: 0.06, edgeOpacity: 0.2, hatched: false },
  { x: 244, tintOpacity: 0.09, edgeOpacity: 0.3, hatched: false },
  { x: 312, tintOpacity: 0.12, edgeOpacity: 0.42, hatched: false },
  { x: 380, tintOpacity: 0.16, edgeOpacity: 0.56, hatched: true },
  { x: 448, tintOpacity: 0.2, edgeOpacity: 0.72, hatched: false },
  { x: 516, tintOpacity: 0.24, edgeOpacity: 0.88, hatched: false },
  { x: 584, tintOpacity: 0.24, edgeOpacity: 0.88, hatched: false },
  { x: 652, tintOpacity: 0.2, edgeOpacity: 0.72, hatched: true },
  { x: 720, tintOpacity: 0.16, edgeOpacity: 0.56, hatched: false },
  { x: 788, tintOpacity: 0.12, edgeOpacity: 0.42, hatched: false },
  { x: 856, tintOpacity: 0.09, edgeOpacity: 0.3, hatched: false },
  { x: 924, tintOpacity: 0.06, edgeOpacity: 0.2, hatched: false },
  { x: 992, tintOpacity: 0.03, edgeOpacity: 0.12, hatched: false },
  { x: 1060, tintOpacity: 0, edgeOpacity: 0, hatched: false },
] as const;

/**
 * Centered monochrome closing CTA section featuring an architectural grid,
 * monochrome slanted bar array, bold centered headline, and an outline rounded
 * button with an orbiting border light effect (zero icons).
 */
export function ClosingCtaSection() {
  return (
    <section
      id="start"
      aria-labelledby="closing-cta-heading"
      className="relative overflow-hidden border-t border-border bg-background py-20 sm:py-28"
    >
      {/* Architectural Grid Backdrop fading gently into background */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_right,var(--border)_1px,transparent_1px),linear-gradient(to_bottom,var(--border)_1px,transparent_1px)] [background-size:44px_44px] opacity-45 [mask-image:radial-gradient(ellipse_at_center,black_35%,transparent_80%)]"
      />

      <div className="relative z-10 mx-auto max-w-5xl px-4 sm:px-8 flex flex-col items-center text-center gap-10">
        <ScrollReveal y={22} scale={0.97} className="w-full flex justify-center">
          {/* Monochrome Slanted Bar Graphic Asset */}
          <svg
            viewBox="0 0 1180 150"
            fill="none"
            aria-hidden="true"
            className="w-full max-w-4xl h-auto"
          >
            <defs>
              <pattern
                id="geiger-bar-hatch"
                width="8"
                height="8"
                patternTransform="rotate(35)"
                patternUnits="userSpaceOnUse"
              >
                <line
                  x1="0"
                  y1="0"
                  x2="0"
                  y2="8"
                  stroke="var(--border-strong)"
                  strokeWidth="1.25"
                />
              </pattern>
              {SLANTED_BARS.map((bar, idx) =>
                bar.tintOpacity > 0 ? (
                  <linearGradient
                    key={idx}
                    id={`mono-bar-tint-${idx}`}
                    x1="0"
                    y1="0"
                    x2="0"
                    y2="1"
                  >
                    <stop offset="0%" stopColor="var(--foreground)" stopOpacity="0" />
                    <stop
                      offset="100%"
                      stopColor="var(--foreground)"
                      stopOpacity={bar.tintOpacity}
                    />
                  </linearGradient>
                ) : null
              )}
            </defs>

            {SLANTED_BARS.map((bar, idx) => {
              const topLeftX = bar.x + 34;
              const topRightX = bar.x + 92;
              const bottomRightX = bar.x + 58;
              const bottomLeftX = bar.x;
              const points = `${topLeftX},8 ${topRightX},8 ${bottomRightX},138 ${bottomLeftX},138`;

              return (
                <g key={bar.x}>
                  <polygon
                    points={points}
                    fill="var(--surface-subtle)"
                    fillOpacity="0.85"
                  />
                  {bar.tintOpacity > 0 ? (
                    <polygon points={points} fill={`url(#mono-bar-tint-${idx})`} />
                  ) : null}
                  {bar.hatched ? (
                    <polygon points={points} fill="url(#geiger-bar-hatch)" />
                  ) : null}
                  <polygon
                    points={points}
                    stroke="var(--border-strong)"
                    strokeWidth="1"
                    fill="none"
                  />
                  {bar.edgeOpacity > 0 ? (
                    <line
                      x1={bottomLeftX}
                      y1="138"
                      x2={bottomRightX}
                      y2="138"
                      stroke="var(--foreground)"
                      strokeOpacity={bar.edgeOpacity}
                      strokeWidth="2"
                      strokeLinecap="round"
                    />
                  ) : null}
                </g>
              );
            })}
          </svg>
        </ScrollReveal>

        <ScrollReveal y={18} delay={0.06}>
          <h2
            id="closing-cta-heading"
            className="text-3xl sm:text-5xl font-bold tracking-tight leading-[1.1] text-foreground max-w-2xl"
          >
            Kerja tetap produktif, ritme tetap terjaga.
          </h2>
        </ScrollReveal>

        <ScrollReveal y={14} delay={0.12}>
          {/* Outline rounded button with orbiting perimeter light effect (no icon) */}
          <span className="cta-beam-wrap">
            <span aria-hidden="true" className="cta-beam-spinner" />
            <Link
              href="/login"
              className="cta-beam-inner focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Mulai
            </Link>
          </span>
        </ScrollReveal>
      </div>
    </section>
  );
}
