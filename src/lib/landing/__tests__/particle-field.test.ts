import { describe, expect, it } from "vitest";
import {
  createParticleGrid,
  evaluateParticleState,
  getIdleRingTarget,
  getParticlePalette,
  resolveParticleColor,
  stepRingCenter,
} from "../particle-field";

describe("particle-field physics & math", () => {
  it("generates bounded deterministic coordinates with lighter density on mobile", () => {
    const mobile = createParticleGrid(390, 640);
    const desktop = createParticleGrid(1280, 720);

    expect(mobile.length).toBeGreaterThan(20);
    expect(desktop.length).toBeGreaterThan(mobile.length);
    expect(createParticleGrid(0, 500)).toEqual([]);

    for (const node of desktop) {
      expect(node.homeX).toBeGreaterThanOrEqual(0);
      expect(node.homeX).toBeLessThanOrEqual(1280);
      expect(node.homeY).toBeGreaterThanOrEqual(0);
      expect(node.homeY).toBeLessThanOrEqual(720);
      expect(node.sizeJitter).toBeGreaterThan(0);
    }

    expect(createParticleGrid(390, 640)).toEqual(mobile);
  });

  it("converges smoothly toward the cursor target without NaN or overshoot", () => {
    const current = { x: 100, y: 100 };
    const target = { x: 500, y: 300 };

    const next = stepRingCenter(current, target, 0.016);
    expect(next.x).toBeGreaterThan(current.x);
    expect(next.x).toBeLessThan(target.x);
    expect(next.y).toBeGreaterThan(current.y);
    expect(next.y).toBeLessThan(target.y);
    expect(Number.isFinite(next.x)).toBe(true);
    expect(Number.isFinite(next.y)).toBe(true);

    const unchanged = stepRingCenter(current, target, 0);
    expect(unchanged).toEqual(current);
  });

  it("creates an inner clear void, radial elongated dashes on the ring band, and ambient dots outside", () => {
    const viewport = { width: 1000, height: 800 };
    const center = { x: 500, y: 400 };
    const ringRadius = 800 * 0.36; // 288px

    const innerState = evaluateParticleState(
      { homeX: center.x + 12, homeY: center.y, phase: 0, sizeJitter: 1 },
      center,
      viewport,
      0,
      true
    );
    const ringState = evaluateParticleState(
      { homeX: center.x + ringRadius, homeY: center.y, phase: 0, sizeJitter: 1 },
      center,
      viewport,
      0,
      true
    );
    const outerState = evaluateParticleState(
      { homeX: center.x + 640, homeY: center.y, phase: 0, sizeJitter: 1 },
      center,
      viewport,
      0,
      true
    );

    expect(innerState.alpha).toBeLessThan(0.05);
    expect(ringState.bandFactor).toBeGreaterThan(0.75);
    expect(ringState.length).toBeGreaterThan(ringState.thickness * 3);
    expect(ringState.alpha).toBeGreaterThan(outerState.alpha);
    expect(outerState.length).toBeLessThan(ringState.length);
  });

  it("provides valid theme palettes and rgba color strings for dark and light modes", () => {
    for (const theme of ["dark", "light"] as const) {
      const palette = getParticlePalette(theme);
      const ambient = resolveParticleColor(palette, 0, palette.dotAlpha);
      const crest = resolveParticleColor(palette, 0.95, palette.dashAlpha);
      expect(ambient).toMatch(/^rgba\(\d+, \d+, \d+, \d+\.\d+\)$/);
      expect(crest).toMatch(/^rgba\(\d+, \d+, \d+, \d+\.\d+\)$/);
    }

    const idle = getIdleRingTarget({ width: 1280, height: 720 }, 0);
    expect(idle.x).toBe(640);
    expect(idle.y).toBeGreaterThan(0);
  });
});
