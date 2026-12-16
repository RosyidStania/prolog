"use client";

import { useRef, useState } from "react";
import {
  motion,
  useMotionValueEvent,
  useScroll,
  useTransform,
} from "motion/react";
import { Check } from "lucide-react";
import { ScrollReveal } from "@/components/landing/scroll-reveal";
import { usePrefersReducedMotion } from "@/components/landing/use-landing-visual-prefs";
import { cn } from "@/lib/utils";

const TIMELINE_STEPS = [
  {
    index: "01",
    title: "Hubungkan",
    description: "Pilih alat kerja yang kamu pakai.",
    accent: "#d97706",
    activeBadgeClass:
      "border-[#d97706] bg-[#d97706] text-white ring-4 ring-[#d97706]/25",
    completedBadgeClass:
      "border-[#d97706]/80 bg-[#d97706]/15 text-[#fbbf24]",
    activeCardClass:
      "border-[#d97706]/60 bg-gradient-to-br from-[#d97706]/12 via-card to-card",
    completedCardClass:
      "border-[#d97706]/35 bg-gradient-to-br from-[#d97706]/6 via-surface-subtle to-surface-subtle",
  },
  {
    index: "02",
    title: "Tinjau singkat",
    description: "Periksa draf harian dalam hitungan menit.",
    accent: "#10b981",
    activeBadgeClass:
      "border-[#10b981] bg-[#10b981] text-[#052e16] ring-4 ring-[#10b981]/25",
    completedBadgeClass:
      "border-[#10b981]/80 bg-[#10b981]/15 text-[#34d399]",
    activeCardClass:
      "border-[#10b981]/60 bg-gradient-to-br from-[#10b981]/12 via-card to-card",
    completedCardClass:
      "border-[#10b981]/35 bg-gradient-to-br from-[#10b981]/6 via-surface-subtle to-surface-subtle",
  },
  {
    index: "03",
    title: "Unduh laporan",
    description: "Ekspor logbook rapi kapan saja dibutuhkan.",
    accent: "#6366f1",
    activeBadgeClass:
      "border-[#6366f1] bg-[#6366f1] text-white ring-4 ring-[#6366f1]/25",
    completedBadgeClass:
      "border-[#6366f1]/80 bg-[#6366f1]/15 text-[#a5b4fc]",
    activeCardClass:
      "border-[#6366f1]/60 bg-gradient-to-br from-[#6366f1]/12 via-card to-card",
    completedCardClass:
      "border-[#6366f1]/35 bg-gradient-to-br from-[#6366f1]/6 via-surface-subtle to-surface-subtle",
  },
] as const;

/**
 * Progressive step-by-step Timeline section.
 * Each passed or active step shifts into its distinct accent color
 * (Amber -> Emerald -> Indigo) along the gradient spine rail.
 */
export function WorkflowTimelineSection() {
  const sectionRef = useRef<HTMLElement | null>(null);
  const reducedMotion = usePrefersReducedMotion();

  const [scrollStep, setScrollStep] = useState(0);
  const [manualStep, setManualStep] = useState<number | null>(null);

  const { scrollYProgress } = useScroll({
    target: sectionRef,
    offset: ["start 80%", "center 40%"],
  });

  const spineProgress = useTransform(scrollYProgress, [0.08, 0.92], [0, 1]);

  useMotionValueEvent(spineProgress, "change", (latest) => {
    if (manualStep !== null) return;
    if (latest >= 0.72) setScrollStep(2);
    else if (latest >= 0.34) setScrollStep(1);
    else setScrollStep(0);
  });

  const activeStep = reducedMotion ? 2 : (manualStep ?? scrollStep);
  const manualProgressScale =
    manualStep === null ? undefined : (manualStep + 0.15) / 2.15;

  return (
    <section
      ref={sectionRef}
      id="workflow"
      aria-labelledby="workflow-heading"
      className="border-t border-border bg-background py-14 sm:py-20"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-8 space-y-10">
        <ScrollReveal y={16}>
          <h2
            id="workflow-heading"
            className="text-2xl sm:text-3xl font-semibold tracking-tight text-foreground"
          >
            Cara kerja
          </h2>
        </ScrollReveal>

        <ol className="relative grid gap-6 lg:grid-cols-3 lg:gap-8">
          {/* Desktop horizontal spine track + multi-color progressive fill */}
          <div
            aria-hidden="true"
            className="hidden lg:block absolute top-5 left-5 right-5 h-px bg-border"
          >
            <motion.div
              style={
                reducedMotion
                  ? { scaleX: 1, transformOrigin: "left center" }
                  : manualProgressScale !== undefined
                    ? {
                        scaleX: Math.min(1, manualProgressScale),
                        transformOrigin: "left center",
                      }
                    : {
                        scaleX: spineProgress,
                        transformOrigin: "left center",
                      }
              }
              className="h-full w-full bg-[linear-gradient(90deg,#d97706_0%,#10b981_52%,#6366f1_100%)] transition-transform duration-300 ease-out"
            />
          </div>

          {/* Mobile vertical spine track + multi-color progressive fill */}
          <div
            aria-hidden="true"
            className="lg:hidden absolute top-5 bottom-5 left-5 w-px bg-border"
          >
            <motion.div
              style={
                reducedMotion
                  ? { scaleY: 1, transformOrigin: "top center" }
                  : manualProgressScale !== undefined
                    ? {
                        scaleY: Math.min(1, manualProgressScale),
                        transformOrigin: "top center",
                      }
                    : {
                        scaleY: spineProgress,
                        transformOrigin: "top center",
                      }
              }
              className="h-full w-full bg-[linear-gradient(180deg,#d97706_0%,#10b981_52%,#6366f1_100%)] transition-transform duration-300 ease-out"
            />
          </div>

          {TIMELINE_STEPS.map((step, idx) => {
            const isCompleted = idx < activeStep;
            const isCurrent = idx === activeStep;
            const isUpcoming = idx > activeStep;

            return (
              <li
                key={step.index}
                className={cn(
                  "relative flex gap-4 lg:flex-col lg:gap-5 transition-opacity duration-300",
                  isUpcoming ? "opacity-55" : "opacity-100"
                )}
              >
                <div className="relative z-10 flex shrink-0 items-center">
                  <button
                    type="button"
                    aria-label={`Langkah ${step.index}: ${step.title}`}
                    aria-current={isCurrent ? "step" : undefined}
                    onClick={() =>
                      setManualStep((prev) => (prev === idx ? null : idx))
                    }
                    className={cn(
                      "inline-flex h-10 w-10 items-center justify-center rounded-full border font-mono text-xs font-semibold tabular-nums transition-[background-color,border-color,color,box-shadow] duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer",
                      isCurrent
                        ? step.activeBadgeClass
                        : isCompleted
                          ? step.completedBadgeClass
                          : "border-border-strong bg-card text-muted-foreground hover:border-foreground hover:text-foreground"
                    )}
                  >
                    {isCompleted ? (
                      <Check className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      step.index
                    )}
                  </button>
                </div>

                <div
                  className={cn(
                    "flex-1 rounded-xl border p-5 space-y-1.5 transition-[border-color,background-color] duration-300",
                    isCurrent
                      ? step.activeCardClass
                      : isCompleted
                        ? step.completedCardClass
                        : "border-border bg-surface-subtle"
                  )}
                >
                  <h3 className="text-base font-semibold tracking-tight text-foreground">
                    {step.title}
                  </h3>
                  <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
                    {step.description}
                  </p>
                </div>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
