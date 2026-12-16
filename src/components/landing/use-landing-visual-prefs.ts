"use client";

import { useEffect, useState, useSyncExternalStore, type RefObject } from "react";
import {
  readResolvedTheme,
  subscribeToTheme,
} from "@/lib/theme-transition";
import type { StudioVisualTheme } from "@/lib/landing/particle-field";

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

function subscribeReducedMotion(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const media = window.matchMedia(REDUCED_MOTION_QUERY);
  media.addEventListener("change", callback);
  return () => media.removeEventListener("change", callback);
}

function getReducedMotionSnapshot(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia(REDUCED_MOTION_QUERY).matches;
}

/**
 * Resolves the active `.studio-theme` ("dark" | "light") in lockstep with ThemeToggle.
 */
export function useStudioResolvedTheme(): StudioVisualTheme {
  return useSyncExternalStore(
    subscribeToTheme,
    () => readResolvedTheme(true),
    () => "dark"
  );
}

/**
 * Tracks OS-level reduced motion preference cleanly without hydration mismatches.
 */
export function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotionSnapshot,
    () => false
  );
}

/**
 * Tracks whether a section is near or inside the viewport so animation loops pause off-screen.
 */
export function useElementInView(
  ref: RefObject<Element | null>,
  rootMargin = "120px",
  initialInView = true
): boolean {
  const [inView, setInView] = useState(initialInView);

  useEffect(() => {
    const node = ref.current;
    if (!node || typeof IntersectionObserver === "undefined") return;

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) {
          setInView(entry.isIntersecting);
        }
      },
      { rootMargin }
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [ref, rootMargin]);

  return inView;
}

function detectWebGLSupport(): boolean {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return false;
  }
  try {
    const canvas = document.createElement("canvas");
    const gl =
      canvas.getContext("webgl2") ??
      canvas.getContext("webgl") ??
      canvas.getContext("experimental-webgl");
    if (!gl) return false;
    if ("getExtension" in gl && typeof gl.getExtension === "function") {
      (gl as WebGLRenderingContext)
        .getExtension("WEBGL_lose_context")
        ?.loseContext();
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Detects client WebGL capability once mounted (returns false during SSR to avoid mismatches).
 */
export function useWebGLSupport(): boolean {
  return useSyncExternalStore(
    () => () => {},
    detectWebGLSupport,
    () => false
  );
}
