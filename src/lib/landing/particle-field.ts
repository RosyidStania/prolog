export type StudioVisualTheme = "dark" | "light";

export interface ParticleNode {
  homeX: number;
  homeY: number;
  phase: number;
  sizeJitter: number;
}

export interface Point2D {
  x: number;
  y: number;
}

export interface ViewportSize {
  width: number;
  height: number;
}

export interface ParticleVisualState {
  x: number;
  y: number;
  angle: number;
  length: number;
  thickness: number;
  alpha: number;
  bandFactor: number;
}

export interface ParticlePalette {
  dot: [number, number, number];
  dash: [number, number, number];
  accent: [number, number, number];
  dotAlpha: number;
  dashAlpha: number;
}

function pseudoRandom(seed: number): number {
  const raw = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return raw - Math.floor(raw);
}

/**
 * Generates a deterministic jittered grid of particles scaled to the hero viewport.
 * Mobile widths receive wider spacing to stay light on battery and GPU.
 */
export function createParticleGrid(
  width: number,
  height: number
): ParticleNode[] {
  if (width <= 0 || height <= 0) return [];

  const spacing = width < 640 ? 52 : width < 1024 ? 46 : 42;
  const cols = Math.ceil(width / spacing) + 1;
  const rows = Math.ceil(height / spacing) + 1;
  const offsetX = (width - (cols - 1) * spacing) * 0.5;
  const offsetY = (height - (rows - 1) * spacing) * 0.5;

  const nodes: ParticleNode[] = [];
  let index = 0;

  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      index += 1;
      const jitterX = (pseudoRandom(index * 1.31) - 0.5) * spacing * 0.62;
      const jitterY = (pseudoRandom(index * 2.17) - 0.5) * spacing * 0.62;
      const homeX = Math.max(0, Math.min(width, offsetX + col * spacing + jitterX));
      const homeY = Math.max(0, Math.min(height, offsetY + row * spacing + jitterY));

      nodes.push({
        homeX,
        homeY,
        phase: pseudoRandom(index * 3.73) * Math.PI * 2,
        sizeJitter: 0.85 + pseudoRandom(index * 5.09) * 0.35,
      });
    }
  }

  return nodes;
}

/**
 * Frame-rate-independent damped interpolation for smooth cursor ring tracking.
 */
export function stepRingCenter(
  current: Point2D,
  target: Point2D,
  dtSeconds: number,
  lambda = 5.5
): Point2D {
  const safeDt = Math.max(0, Math.min(dtSeconds, 0.1));
  const factor = 1 - Math.exp(-lambda * safeDt);
  const nextX = current.x + (target.x - current.x) * factor;
  const nextY = current.y + (target.y - current.y) * factor;

  return {
    x: Number.isFinite(nextX) ? nextX : target.x,
    y: Number.isFinite(nextY) ? nextY : target.y,
  };
}

/**
 * Computes a gentle idle orbital center when the pointer has not entered the hero.
 */
export function getIdleRingTarget(
  viewport: ViewportSize,
  timeSeconds: number
): Point2D {
  const baseX = viewport.width * 0.5;
  const baseY = viewport.height * 0.48;
  const driftX = Math.sin(timeSeconds * 0.38) * Math.min(28, viewport.width * 0.04);
  const driftY = Math.cos(timeSeconds * 0.27) * Math.min(18, viewport.height * 0.04);

  return {
    x: baseX + driftX,
    y: baseY + driftY,
  };
}

/**
 * Evaluates a particle's position, orientation, dash elongation, and alpha relative
 * to the active cursor ring halo (inner void, radial-dash crest, ambient outer dots).
 */
export function evaluateParticleState(
  node: ParticleNode,
  center: Point2D,
  viewport: ViewportSize,
  timeSeconds: number,
  isPointerActive = false
): ParticleVisualState {
  const driftX = Math.sin(timeSeconds * 0.55 + node.phase) * 2.4;
  const driftY = Math.cos(timeSeconds * 0.48 + node.phase * 1.13) * 2.4;
  const x = node.homeX + driftX;
  const y = node.homeY + driftY;

  const dx = x - center.x;
  const dy = y - center.y;
  const dist = Math.hypot(dx, dy);
  const angle = Math.atan2(dy, dx);

  const minDim = Math.max(240, Math.min(viewport.width, viewport.height));
  const ringRadius = minDim * 0.36;
  const bandHalfWidth = Math.max(64, minDim * 0.17);
  const innerVoidEdge = ringRadius - bandHalfWidth * 0.85;

  // Subtle organic wave wobble along the halo perimeter
  const angularWave =
    Math.sin(angle * 3 + timeSeconds * 0.45) * 14 +
    Math.cos(angle * 5 - timeSeconds * 0.3) * 7;
  const radialDelta = dist - (ringRadius + angularWave);

  // Bell curve peak along the active ring band
  const normalizedBand = radialDelta / bandHalfWidth;
  const bandFactor = Math.exp(-normalizedBand * normalizedBand * 2.25);

  const motionBoost = isPointerActive ? 1.15 : 0.92;
  const effectiveBand = Math.min(1, bandFactor * motionBoost);

  // Smooth fade-out inside the circular void behind cursor / headline
  const voidFade =
    dist <= innerVoidEdge
      ? Math.max(0.03, (dist / Math.max(1, innerVoidEdge)) ** 2.6 * 0.28)
      : 1;

  // Outer ambient fade keeps edges airy without abrupt clipping
  const outerFade = dist > ringRadius + bandHalfWidth * 2.4 ? 0.5 : 0.78;
  const length = (1.9 + effectiveBand * 8.6) * node.sizeJitter;
  const thickness = (1.45 + effectiveBand * 0.65) * node.sizeJitter;

  const baseAlpha = dist <= innerVoidEdge ? 0.12 * voidFade : 0.2 * outerFade;
  const alpha = Math.min(
    0.76,
    Math.max(0, baseAlpha + effectiveBand * (isPointerActive ? 0.54 : 0.4))
  );

  // Gently push particles outward along the ring crest for tactile weightlessness
  const pushOffset = effectiveBand * (isPointerActive ? 9 : 4.5);
  const pushedX = x + Math.cos(angle) * pushOffset;
  const pushedY = y + Math.sin(angle) * pushOffset;

  return {
    x: pushedX,
    y: pushedY,
    angle,
    length,
    thickness,
    alpha,
    bandFactor,
  };
}

/**
 * Geiger Studio monochrome + warm SDG 3 amber crest palette for Light and Dark modes.
 */
export function getParticlePalette(theme: StudioVisualTheme): ParticlePalette {
  if (theme === "light") {
    return {
      dot: [113, 113, 122], // zinc-500 subtle dots on #ffffff
      dash: [39, 39, 42], // zinc-800 crisp radial dashes
      accent: [217, 119, 6], // warm amber (#d97706)
      dotAlpha: 0.36,
      dashAlpha: 0.72,
    };
  }

  return {
    dot: [148, 148, 148], // text-secondary on #161616
    dash: [231, 231, 231], // foreground crisp radial dashes
    accent: [251, 191, 36], // soft amber (#fbbf24)
    dotAlpha: 0.32,
    dashAlpha: 0.76,
  };
}

/**
 * Interpolates RGB ink color from ambient dot -> crisp dash -> warm amber crest.
 */
export function resolveParticleColor(
  palette: ParticlePalette,
  bandFactor: number,
  alpha: number
): string {
  const dashMix = Math.min(1, bandFactor * 1.25);
  const baseR = palette.dot[0] + (palette.dash[0] - palette.dot[0]) * dashMix;
  const baseG = palette.dot[1] + (palette.dash[1] - palette.dot[1]) * dashMix;
  const baseB = palette.dot[2] + (palette.dash[2] - palette.dot[2]) * dashMix;

  // Keep amber subtle and restrained right along the halo crest
  const accentMix = bandFactor > 0.55 ? (bandFactor - 0.55) / 0.45 * 0.42 : 0;
  const r = Math.round(baseR + (palette.accent[0] - baseR) * accentMix);
  const g = Math.round(baseG + (palette.accent[1] - baseG) * accentMix);
  const b = Math.round(baseB + (palette.accent[2] - baseB) * accentMix);
  const clampedAlpha = Math.max(0, Math.min(1, alpha));

  return `rgba(${r}, ${g}, ${b}, ${clampedAlpha.toFixed(3)})`;
}
