"use client";

import { useEffect, useRef, useState } from "react";
import { Dithering } from "@paper-design/shaders-react";
import { ScrollReveal } from "@/components/landing/scroll-reveal";
import {
  usePrefersReducedMotion,
  useStudioResolvedTheme,
  useWebGLSupport,
} from "@/components/landing/use-landing-visual-prefs";
import { cn } from "@/lib/utils";

type FeatureId = "drafts" | "density" | "privacy" | "export";

interface FeatureShowcaseItem {
  id: FeatureId;
  title: string;
  description: string;
  shape: "dots" | "wave" | "warp" | "simplex";
  size: number;
  scale: number;
  speed: number;
  frame: number;
  darkBack: string;
  darkFront: string;
  lightBack: string;
  lightFront: string;
}

const FEATURES: readonly FeatureShowcaseItem[] = [
  {
    id: "drafts",
    title: "Draf Otomatis",
    description:
      "Merangkum aktivitas harian dari GitHub, Calendar, dan Drive menjadi draf siap tinjau dalam hitungan menit.",
    shape: "dots",
    size: 2.5,
    scale: 1.0,
    speed: 0.2,
    frame: 800,
    darkBack: "#1a1a1a",
    darkFront: "#a3a3a3",
    lightBack: "#f9fafb",
    lightFront: "#52525b",
  },
  {
    id: "density",
    title: "Sinyal Kepadatan",
    description:
      "Memberi pengingat lembut saat jam kerja mulai terlalu padat tanpa streak, skor produktivitas, atau penalti.",
    shape: "wave",
    size: 2.3,
    scale: 1.0,
    speed: 0.2,
    frame: 1400,
    darkBack: "#1a1a1a",
    darkFront: "#d97706",
    lightBack: "#f9fafb",
    lightFront: "#b45309",
  },
  {
    id: "privacy",
    title: "Privasi Terjaga",
    description:
      "Hanya mencatat ringkasan metadata aktivitas tanpa pernah mengakses isi kode, dokumen, ataupun email.",
    shape: "warp",
    size: 2.6,
    scale: 1.05,
    speed: 0.2,
    frame: 2100,
    darkBack: "#1a1a1a",
    darkFront: "#8a8a8a",
    lightBack: "#f9fafb",
    lightFront: "#3f3f46",
  },
  {
    id: "export",
    title: "Ekspor Excel (.xlsx)",
    description:
      "Menyusun kolom laporan sesuai format kebutuhanmu dan mengunduhnya rapi dalam satu klik.",
    shape: "simplex",
    size: 2.8,
    scale: 0.95,
    speed: 0.18,
    frame: 2800,
    darkBack: "#1a1a1a",
    darkFront: "#10b981",
    lightBack: "#f9fafb",
    lightFront: "#047857",
  },
] as const;

const WEBGL_CONTEXT_ATTRIBUTES: WebGLContextAttributes = {
  preserveDrawingBuffer: true,
};

function FeatureZigZagBand({
  feature,
  index,
}: {
  feature: FeatureShowcaseItem;
  index: number;
}) {
  const [contextLost, setContextLost] = useState(false);
  const viewportRef = useRef<HTMLDivElement | null>(null);

  const theme = useStudioResolvedTheme();
  const reducedMotion = usePrefersReducedMotion();
  const webglSupported = useWebGLSupport();

  useEffect(() => {
    const container = viewportRef.current;
    if (!container || !webglSupported) return;

    const handleContextLost = (event: Event) => {
      event.preventDefault();
      setContextLost(true);
    };
    const handleContextRestored = () => {
      setContextLost(false);
    };

    container.addEventListener("webglcontextlost", handleContextLost, true);
    container.addEventListener(
      "webglcontextrestored",
      handleContextRestored,
      true
    );
    return () => {
      container.removeEventListener("webglcontextlost", handleContextLost, true);
      container.removeEventListener(
        "webglcontextrestored",
        handleContextRestored,
        true
      );
    };
  }, [webglSupported]);

  const isReversed = index % 2 === 1;
  const colorBack = theme === "light" ? feature.lightBack : feature.darkBack;
  const colorFront = theme === "light" ? feature.lightFront : feature.darkFront;
  const effectiveSpeed = reducedMotion ? 0 : feature.speed;

  return (
    <section
      id={`feature-${feature.id}`}
      aria-labelledby={`feature-heading-${feature.id}`}
      className="relative z-10 py-14 sm:py-20"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-8 grid gap-10 lg:grid-cols-2 lg:items-center lg:gap-14">
        <ScrollReveal
          x={isReversed ? 18 : -18}
          y={16}
          className={cn(
            "space-y-3 order-1",
            isReversed ? "lg:order-2" : "lg:order-1"
          )}
        >
          <h2
            id={`feature-heading-${feature.id}`}
            className="text-2xl sm:text-3xl font-semibold tracking-tight leading-tight text-foreground"
          >
            {feature.title}
          </h2>

          <p className="text-sm sm:text-base text-muted-foreground leading-relaxed max-w-md">
            {feature.description}
          </p>
        </ScrollReveal>

        <ScrollReveal
          x={isReversed ? -18 : 18}
          y={16}
          scale={0.97}
          delay={0.06}
          className={cn(
            "order-2",
            isReversed ? "lg:order-1" : "lg:order-2"
          )}
        >
          <div
            ref={viewportRef}
            aria-hidden="true"
            className="relative aspect-[16/10] sm:aspect-[16/9] min-h-[240px] w-full overflow-hidden rounded-xl border border-border bg-surface-subtle"
          >
            {webglSupported && !contextLost ? (
              <Dithering
                width="100%"
                height="100%"
                colorBack={colorBack}
                colorFront={colorFront}
                shape={feature.shape}
                type="4x4"
                size={feature.size}
                scale={feature.scale}
                speed={effectiveSpeed}
                frame={feature.frame}
                fit="cover"
                minPixelRatio={1}
                maxPixelCount={960 * 540}
                webGlContextAttributes={WEBGL_CONTEXT_ATTRIBUTES}
                className="h-full w-full"
              />
            ) : (
              <div className="dither-fallback-grid h-full w-full" />
            )}
          </div>
        </ScrollReveal>
      </div>
    </section>
  );
}

/**
 * Renders each core Prolog feature as its own standalone section in an
 * alternating zig-zag layout paired with a dedicated Bayer 4x4 Dither Art canvas.
 */
export function FeaturesSection() {
  return (
    <div
      id="features"
      className="relative overflow-hidden border-t border-border bg-background"
    >
      {/* Calm Aurora Backdrop using existing landing page tones (monochrome, amber, emerald) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-0 overflow-hidden"
      >
        <div className="aurora-blob-neutral absolute -top-24 -right-24 h-[520px] w-[720px]" />
        <div className="aurora-blob-amber absolute top-[22%] -left-32 h-[620px] w-[820px]" />
        <div className="aurora-blob-neutral absolute top-[48%] right-[-10%] h-[540px] w-[740px]" />
        <div className="aurora-blob-emerald absolute -bottom-24 left-[8%] h-[620px] w-[860px]" />
      </div>

      {FEATURES.map((feature, index) => (
        <FeatureZigZagBand
          key={feature.id}
          feature={feature}
          index={index}
        />
      ))}
    </div>
  );
}
