import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.trim().replace(/^#/, "");
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  return [r, g, b];
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = parseHexRgb(hex).map((channel) => {
    const srgb = channel / 255;
    return srgb <= 0.03928
      ? srgb / 12.92
      : ((srgb + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(hexA: string, hexB: string): number {
  const lumA = relativeLuminance(hexA);
  const lumB = relativeLuminance(hexB);
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}

function extractCssTokens(block: string): Record<string, string> {
  const tokens: Record<string, string> = {};
  for (const match of block.matchAll(/--([a-z0-9-]+)\s*:\s*(#[0-9a-fA-F]{6})\s*;/g)) {
    tokens[match[1]] = match[2];
  }
  return tokens;
}

function walkTsxFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkTsxFiles(full));
    else if (entry.name.endsWith(".tsx")) out.push(full);
  }
  return out;
}

describe("Sprint 4B: WCAG 2.2 AA Light/Dark Contrast & UI Hygiene Audit", () => {
  it("verifies >= 4.5:1 contrast ratio for every color token pair in both Light and Dark themes", () => {
    const css = fs.readFileSync(
      path.resolve(process.cwd(), "src/app/globals.css"),
      "utf8"
    );

    const lightMatch = css.match(/:root\s*\{([\s\S]*?)\n\}/);
    const darkMatch = css.match(/:root\[data-theme="dark"\]\s*\{([\s\S]*?)\n\}/);
    expect(lightMatch).not.toBeNull();
    expect(darkMatch).not.toBeNull();

    const light = extractCssTokens(lightMatch![1]);
    const dark = extractCssTokens(darkMatch![1]);

    const pairs: Array<[string, string]> = [
      ["background", "foreground"],
      ["card", "card-foreground"],
      ["popover", "popover-foreground"],
      ["primary", "primary-foreground"],
      ["secondary", "secondary-foreground"],
      ["muted", "muted-foreground"],
      ["accent", "accent-foreground"],
      ["signal-bg", "signal-fg"],
      ["error-bg", "error-fg"],
      ["destructive", "destructive-foreground"],
      ["card", "destructive"],
      ["badge-violet-bg", "badge-violet-fg"],
      ["badge-amber-bg", "badge-amber-fg"],
    ];

    for (const [themeName, tokens] of [
      ["light", light],
      ["dark", dark],
    ] as const) {
      for (const [bgKey, fgKey] of pairs) {
        const bg = tokens[bgKey];
        const fg = tokens[fgKey];
        expect(bg, `${themeName} missing --${bgKey}`).toBeDefined();
        expect(fg, `${themeName} missing --${fgKey}`).toBeDefined();
        const ratio = contrastRatio(bg, fg);
        expect(
          ratio,
          `${themeName} contrast ${bgKey}(${bg})/${fgKey}(${fg}) = ${ratio.toFixed(2)}:1`
        ).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it("verifies >= 4.5:1 contrast ratio for .studio-theme dark and light token pairs", () => {
    const css = fs.readFileSync(
      path.resolve(process.cwd(), "src/app/globals.css"),
      "utf8"
    );

    const studioDarkMatch = css.match(/(?:^|\n)\.studio-theme\s*\{([\s\S]*?)\n\}/);
    const studioLightMatch = css.match(
      /:root\[data-theme="light"\]\s+\.studio-theme\s*\{([\s\S]*?)\n\}/
    );
    expect(studioDarkMatch).not.toBeNull();
    expect(studioLightMatch).not.toBeNull();

    const studioDark = extractCssTokens(studioDarkMatch![1]);
    const studioLight = extractCssTokens(studioLightMatch![1]);

    const studioPairs: Array<[string, string]> = [
      ["background", "foreground"],
      ["surface-subtle", "foreground"],
      ["card", "card-foreground"],
      ["card", "text-secondary"],
      ["surface-subtle", "text-secondary"],
      ["popover", "popover-foreground"],
      ["primary", "primary-foreground"],
      ["secondary", "secondary-foreground"],
      ["muted", "muted-foreground"],
      ["accent", "accent-foreground"],
      ["signal-bg", "signal-fg"],
      ["error-bg", "error-fg"],
      ["destructive", "destructive-foreground"],
      ["card", "destructive"],
      ["badge-violet-bg", "badge-violet-fg"],
      ["badge-amber-bg", "badge-amber-fg"],
    ];

    for (const [themeName, tokens] of [
      ["studio-dark", studioDark],
      ["studio-light", studioLight],
    ] as const) {
      for (const [bgKey, fgKey] of studioPairs) {
        const bg = tokens[bgKey];
        const fg = tokens[fgKey];
        expect(bg, `${themeName} missing --${bgKey}`).toBeDefined();
        expect(fg, `${themeName} missing --${fgKey}`).toBeDefined();
        const ratio = contrastRatio(bg, fg);
        expect(
          ratio,
          `${themeName} contrast ${bgKey}(${bg})/${fgKey}(${fg}) = ${ratio.toFixed(2)}:1`
        ).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it("ensures all TSX screens include button types, image alt attrs, and zero red-alert/AI-slop patterns", () => {
    const files = walkTsxFiles(path.resolve(process.cwd(), "src"));
    expect(files.length).toBeGreaterThan(5);

    for (const file of files) {
      const content = fs.readFileSync(file, "utf8");
      const imgsMissingAlt = [...content.matchAll(/<img\b[\s\S]*?>/g)].filter(
        (m) => !m[0].includes("alt=")
      );
      expect(imgsMissingAlt, `${file} has <img> without alt`).toHaveLength(0);

      const buttonsMissingType = [
        ...content.matchAll(/<button\b([\s\S]*?)>/g),
      ].filter((m) => !m[1].includes("type="));
      expect(
        buttonsMissingType,
        `${file} has <button> without explicit type`
      ).toHaveLength(0);

      expect(content).not.toMatch(/text-red-|bg-red-|lorem ipsum/i);
    }
  });
});
