"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { motion, useScroll, useTransform } from "motion/react";
import {
  getIdleRingTarget,
  stepRingCenter,
  type Point2D,
} from "@/lib/landing/particle-field";
import {
  useElementInView,
  usePrefersReducedMotion,
  useStudioResolvedTheme,
} from "@/components/landing/use-landing-visual-prefs";

interface HeroInteractiveSectionProps {
  children: ReactNode;
}

/**
 * Full-bleed interactive Hero wrapper featuring distinct multi-color mist gradients
 * (warm amber, emerald teal, and cool indigo-sky) that blend together and disperse
 * color plumes along the cursor's movement trajectory.
 */
export function HeroInteractiveSection({
  children,
}: HeroInteractiveSectionProps) {
  const sectionRef = useRef<HTMLElement | null>(null);
  const ambientAmberRef = useRef<HTMLDivElement | null>(null);
  const ambientEmeraldRef = useRef<HTMLDivElement | null>(null);
  const ambientIndigoRef = useRef<HTMLDivElement | null>(null);
  const cursorCoreRef = useRef<HTMLDivElement | null>(null);
  const wakeAmberRef = useRef<HTMLDivElement | null>(null);
  const wakeEmeraldRef = useRef<HTMLDivElement | null>(null);
  const wakeIndigoRef = useRef<HTMLDivElement | null>(null);

  const theme = useStudioResolvedTheme();
  const reducedMotion = usePrefersReducedMotion();
  const inView = useElementInView(sectionRef, "120px");

  const { scrollYProgress } = useScroll({
    target: sectionRef,
    offset: ["start start", "end start"],
  });

  const contentOpacity = useTransform(
    scrollYProgress,
    [0, 0.45, 0.9],
    [1, 0.82, 0.12]
  );
  const contentY = useTransform(scrollYProgress, [0, 1], [0, -28]);
  const mistOpacity = useTransform(
    scrollYProgress,
    [0, 0.85, 1],
    [1, 0.6, 0.15]
  );

  const pointerTargetRef = useRef<Point2D | null>(null);
  const prevPointerRef = useRef<Point2D | null>(null);
  const velocityRef = useRef<Point2D>({ x: 0, y: 0 });
  const pointerLastMoveRef = useRef(0);

  const corePosRef = useRef<Point2D>({ x: 640, y: 360 });
  const wakeAmberPosRef = useRef<Point2D>({ x: 560, y: 340 });
  const wakeEmeraldPosRef = useRef<Point2D>({ x: 720, y: 380 });
  const wakeIndigoPosRef = useRef<Point2D>({ x: 640, y: 420 });
  const sizeRef = useRef({ width: 1280, height: 740 });

  useEffect(() => {
    const section = sectionRef.current;
    if (!section) return;

    const applyVisuals = (
      elapsed: number,
      dispersion: number,
      velAngle: number
    ) => {
      const { width, height } = sizeRef.current;
      const core = corePosRef.current;
      const wAmber = wakeAmberPosRef.current;
      const wEmerald = wakeEmeraldPosRef.current;
      const wIndigo = wakeIndigoPosRef.current;

      // Ambient zones breathe slowly and shift subtly toward the cursor to blend colors
      const pullX = (core.x - width * 0.5) * 0.12;
      const pullY = (core.y - height * 0.5) * 0.12;
      const breathA = Math.sin(elapsed * 0.32) * 18;
      const breathB = Math.cos(elapsed * 0.27) * 18;

      if (ambientAmberRef.current) {
        ambientAmberRef.current.style.transform = `translate3d(${(width * 0.26 + pullX + breathA).toFixed(1)}px, ${(height * 0.34 + pullY - breathB).toFixed(1)}px, 0) translate(-50%, -50%) scale(${(1 + dispersion * 0.08).toFixed(3)})`;
      }
      if (ambientEmeraldRef.current) {
        ambientEmeraldRef.current.style.transform = `translate3d(${(width * 0.74 + pullX - breathB).toFixed(1)}px, ${(height * 0.38 + pullY + breathA).toFixed(1)}px, 0) translate(-50%, -50%) scale(${(1 + dispersion * 0.08).toFixed(3)})`;
      }
      if (ambientIndigoRef.current) {
        ambientIndigoRef.current.style.transform = `translate3d(${(width * 0.52 + pullX * 0.8 + breathB).toFixed(1)}px, ${(height * 0.72 + pullY * 0.8 - breathA).toFixed(1)}px, 0) translate(-50%, -50%) scale(${(1 + dispersion * 0.08).toFixed(3)})`;
      }

      // Cursor core blend orb + stretched color-dispersion wakes
      const stretchX = (1 + dispersion * 0.42).toFixed(3);
      const stretchY = (1 - dispersion * 0.12).toFixed(3);
      const deg = ((velAngle * 180) / Math.PI).toFixed(1);

      if (cursorCoreRef.current) {
        const coreScale = (1 + dispersion * 0.32).toFixed(3);
        cursorCoreRef.current.style.transform = `translate3d(${core.x.toFixed(1)}px, ${core.y.toFixed(1)}px, 0) translate(-50%, -50%) scale(${coreScale})`;
        cursorCoreRef.current.style.opacity = (0.72 + dispersion * 0.28).toFixed(2);
      }

      if (wakeAmberRef.current) {
        wakeAmberRef.current.style.transform = `translate3d(${wAmber.x.toFixed(1)}px, ${wAmber.y.toFixed(1)}px, 0) translate(-50%, -50%) rotate(${deg}deg) scale(${stretchX}, ${stretchY})`;
        wakeAmberRef.current.style.opacity = (0.55 + dispersion * 0.42).toFixed(2);
      }
      if (wakeEmeraldRef.current) {
        wakeEmeraldRef.current.style.transform = `translate3d(${wEmerald.x.toFixed(1)}px, ${wEmerald.y.toFixed(1)}px, 0) translate(-50%, -50%) rotate(${deg}deg) scale(${stretchX}, ${stretchY})`;
        wakeEmeraldRef.current.style.opacity = (0.55 + dispersion * 0.42).toFixed(2);
      }
      if (wakeIndigoRef.current) {
        wakeIndigoRef.current.style.transform = `translate3d(${wIndigo.x.toFixed(1)}px, ${wIndigo.y.toFixed(1)}px, 0) translate(-50%, -50%) rotate(${deg}deg) scale(${stretchX}, ${stretchY})`;
        wakeIndigoRef.current.style.opacity = (0.5 + dispersion * 0.42).toFixed(2);
      }
    };

    const syncBounds = () => {
      const rect = section.getBoundingClientRect();
      const width = Math.max(320, Math.floor(rect.width));
      const height = Math.max(320, Math.floor(rect.height));
      sizeRef.current = { width, height };

      if (!pointerTargetRef.current) {
        const center = getIdleRingTarget({ width, height }, 0);
        corePosRef.current = center;
        wakeAmberPosRef.current = {
          x: center.x - Math.min(130, width * 0.12),
          y: center.y - Math.min(40, height * 0.06),
        };
        wakeEmeraldPosRef.current = {
          x: center.x + Math.min(130, width * 0.12),
          y: center.y - Math.min(20, height * 0.03),
        };
        wakeIndigoPosRef.current = {
          x: center.x,
          y: center.y + Math.min(90, height * 0.12),
        };
        applyVisuals(0, 0, 0);
      }
    };

    syncBounds();

    const resizeObserver = new ResizeObserver(syncBounds);
    resizeObserver.observe(section);

    const handlePointerMove = (event: PointerEvent) => {
      const rect = section.getBoundingClientRect();
      const nextPos = {
        x: event.clientX - rect.left,
        y: event.clientY - rect.top,
      };

      if (prevPointerRef.current) {
        const dx = nextPos.x - prevPointerRef.current.x;
        const dy = nextPos.y - prevPointerRef.current.y;
        velocityRef.current = {
          x: velocityRef.current.x * 0.55 + dx * 0.45,
          y: velocityRef.current.y * 0.55 + dy * 0.45,
        };
      }
      prevPointerRef.current = nextPos;
      pointerTargetRef.current = nextPos;
      pointerLastMoveRef.current = performance.now();
    };

    const handlePointerLeave = () => {
      prevPointerRef.current = null;
      pointerTargetRef.current = null;
    };

    section.addEventListener("pointermove", handlePointerMove, { passive: true });
    section.addEventListener("pointerleave", handlePointerLeave, {
      passive: true,
    });

    if (reducedMotion || !inView) {
      applyVisuals(0, 0, 0);
      return () => {
        resizeObserver.disconnect();
        section.removeEventListener("pointermove", handlePointerMove);
        section.removeEventListener("pointerleave", handlePointerLeave);
      };
    }

    let rafId = 0;
    let lastTs = performance.now();
    const startTs = lastTs;
    let smoothedDispersion = 0;
    let lastAngle = 0;

    const tick = (now: number) => {
      if (document.hidden) {
        lastTs = now;
        rafId = window.requestAnimationFrame(tick);
        return;
      }

      const dtSeconds = (now - lastTs) / 1000;
      lastTs = now;
      const elapsedSeconds = (now - startTs) / 1000;

      const { width, height } = sizeRef.current;
      const idleTarget = getIdleRingTarget({ width, height }, elapsedSeconds);
      const hasPointer = Boolean(pointerTargetRef.current);
      const primaryTarget = pointerTargetRef.current ?? {
        x:
          idleTarget.x +
          Math.sin(elapsedSeconds * 0.45) * Math.min(180, width * 0.16),
        y:
          idleTarget.y +
          Math.cos(elapsedSeconds * 0.34) * Math.min(75, height * 0.12),
      };

      // Decay velocity smoothly so wakes fan out on sweep and reconverge at rest
      const decay = Math.exp(-3.4 * Math.min(dtSeconds, 0.1));
      velocityRef.current = {
        x: velocityRef.current.x * decay,
        y: velocityRef.current.y * decay,
      };

      const vx = velocityRef.current.x;
      const vy = velocityRef.current.y;
      const speed = Math.hypot(vx, vy);
      if (hasPointer && speed > 0.6) {
        lastAngle = Math.atan2(vy, vx);
      } else if (!hasPointer) {
        // Slowly rotate dispersion orientation during gentle idle drift
        lastAngle = elapsedSeconds * 0.28;
      }

      const recentlyMoved = hasPointer && now - pointerLastMoveRef.current < 1100;
      const targetDispersion = recentlyMoved
        ? Math.min(1, 0.25 + speed / 26)
        : !hasPointer
          ? 0.22 + 0.12 * Math.sin(elapsedSeconds * 0.55)
          : 0;
      smoothedDispersion +=
        (targetDispersion - smoothedDispersion) * Math.min(1, dtSeconds * 4.5);

      // Fan the 3 color plumes outward perpendicular & trailing to cursor/idle direction
      const spreadRadius = hasPointer
        ? 56 + smoothedDispersion * 130
        : 105 + smoothedDispersion * 70;
      const perpX = -Math.sin(lastAngle);
      const perpY = Math.cos(lastAngle);
      const backX = -Math.cos(lastAngle);
      const backY = -Math.sin(lastAngle);

      const amberTarget: Point2D = {
        x:
          primaryTarget.x +
          perpX * spreadRadius * 0.9 +
          backX * spreadRadius * 0.55,
        y:
          primaryTarget.y +
          perpY * spreadRadius * 0.9 +
          backY * spreadRadius * 0.55,
      };
      const emeraldTarget: Point2D = {
        x:
          primaryTarget.x -
          perpX * spreadRadius * 0.9 +
          backX * spreadRadius * 0.55,
        y:
          primaryTarget.y -
          perpY * spreadRadius * 0.9 +
          backY * spreadRadius * 0.55,
      };
      const indigoTarget: Point2D = {
        x: primaryTarget.x + backX * spreadRadius * 1.15,
        y: primaryTarget.y + backY * spreadRadius * 1.15,
      };

      corePosRef.current = stepRingCenter(
        corePosRef.current,
        primaryTarget,
        dtSeconds,
        pointerTargetRef.current ? 7.2 : 3.0
      );
      wakeAmberPosRef.current = stepRingCenter(
        wakeAmberPosRef.current,
        amberTarget,
        dtSeconds,
        3.6
      );
      wakeEmeraldPosRef.current = stepRingCenter(
        wakeEmeraldPosRef.current,
        emeraldTarget,
        dtSeconds,
        3.1
      );
      wakeIndigoPosRef.current = stepRingCenter(
        wakeIndigoPosRef.current,
        indigoTarget,
        dtSeconds,
        2.5
      );

      applyVisuals(elapsedSeconds, smoothedDispersion, lastAngle);
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      section.removeEventListener("pointermove", handlePointerMove);
      section.removeEventListener("pointerleave", handlePointerLeave);
    };
  }, [inView, reducedMotion]);

  const isLight = theme === "light";
  const blendClass = isLight ? "mix-blend-multiply" : "mix-blend-screen";

  return (
    <section
      ref={sectionRef}
      className="relative overflow-hidden bg-background"
    >
      <motion.div
        aria-hidden="true"
        style={reducedMotion ? undefined : { opacity: mistOpacity }}
        className="pointer-events-none absolute inset-0 z-0 overflow-hidden blur-2xl"
      >
        {/* Fixed / drifting 3-color ambient zones that blend when cursor sweeps */}
        <div
          ref={ambientAmberRef}
          className={`absolute top-0 left-0 h-[520px] w-[560px] sm:h-[660px] sm:w-[740px] will-change-transform ${blendClass}`}
          style={{
            background: isLight
              ? "radial-gradient(circle at center, rgba(245, 158, 11, 0.22) 0%, rgba(217, 119, 6, 0.08) 44%, transparent 72%)"
              : "radial-gradient(circle at center, rgba(217, 119, 6, 0.24) 0%, rgba(234, 88, 12, 0.09) 44%, transparent 72%)",
          }}
        />
        <div
          ref={ambientEmeraldRef}
          className={`absolute top-0 left-0 h-[520px] w-[560px] sm:h-[660px] sm:w-[740px] will-change-transform ${blendClass}`}
          style={{
            background: isLight
              ? "radial-gradient(circle at center, rgba(16, 185, 129, 0.20) 0%, rgba(13, 148, 136, 0.08) 44%, transparent 72%)"
              : "radial-gradient(circle at center, rgba(16, 185, 129, 0.22) 0%, rgba(13, 148, 136, 0.08) 44%, transparent 72%)",
          }}
        />
        <div
          ref={ambientIndigoRef}
          className={`absolute top-0 left-0 h-[520px] w-[580px] sm:h-[680px] sm:w-[780px] will-change-transform ${blendClass}`}
          style={{
            background: isLight
              ? "radial-gradient(circle at center, rgba(99, 102, 241, 0.16) 0%, rgba(56, 189, 248, 0.06) 46%, transparent 72%)"
              : "radial-gradient(circle at center, rgba(99, 102, 241, 0.22) 0%, rgba(56, 189, 248, 0.07) 46%, transparent 72%)",
          }}
        />

        {/* Dispersing color wakes that fan out & blend as the cursor moves */}
        <div
          ref={wakeAmberRef}
          className={`absolute top-0 left-0 h-[360px] w-[420px] sm:h-[460px] sm:w-[540px] will-change-transform ${blendClass}`}
          style={{
            background: isLight
              ? "radial-gradient(circle at center, rgba(234, 88, 12, 0.22) 0%, rgba(217, 119, 6, 0.09) 42%, transparent 72%)"
              : "radial-gradient(circle at center, rgba(245, 158, 11, 0.28) 0%, rgba(234, 88, 12, 0.1) 42%, transparent 72%)",
          }}
        />
        <div
          ref={wakeEmeraldRef}
          className={`absolute top-0 left-0 h-[360px] w-[420px] sm:h-[460px] sm:w-[540px] will-change-transform ${blendClass}`}
          style={{
            background: isLight
              ? "radial-gradient(circle at center, rgba(5, 150, 105, 0.20) 0%, rgba(20, 184, 166, 0.08) 44%, transparent 72%)"
              : "radial-gradient(circle at center, rgba(16, 185, 129, 0.28) 0%, rgba(20, 184, 166, 0.1) 44%, transparent 72%)",
          }}
        />
        <div
          ref={wakeIndigoRef}
          className={`absolute top-0 left-0 h-[380px] w-[440px] sm:h-[480px] sm:w-[560px] will-change-transform ${blendClass}`}
          style={{
            background: isLight
              ? "radial-gradient(circle at center, rgba(79, 70, 229, 0.18) 0%, rgba(56, 189, 248, 0.07) 46%, transparent 72%)"
              : "radial-gradient(circle at center, rgba(99, 102, 241, 0.26) 0%, rgba(56, 189, 248, 0.09) 46%, transparent 72%)",
          }}
        />

        {/* Cursor core mist mixer that illuminates & merges neighboring colors */}
        <div
          ref={cursorCoreRef}
          className={`absolute top-0 left-0 h-[320px] w-[340px] sm:h-[400px] sm:w-[440px] will-change-transform ${blendClass}`}
          style={{
            background: isLight
              ? "radial-gradient(circle at center, rgba(251, 191, 36, 0.22) 0%, rgba(56, 189, 248, 0.10) 45%, transparent 72%)"
              : "radial-gradient(circle at center, rgba(253, 224, 71, 0.18) 0%, rgba(56, 189, 248, 0.11) 45%, transparent 72%)",
          }}
        />
      </motion.div>

      <motion.div
        style={
          reducedMotion
            ? undefined
            : { opacity: contentOpacity, y: contentY }
        }
        className="relative z-10"
      >
        {children}
      </motion.div>
    </section>
  );
}
