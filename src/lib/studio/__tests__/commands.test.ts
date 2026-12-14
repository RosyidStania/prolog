import { describe, expect, it } from "vitest";
import { STUDIO_COMMANDS, filterStudioCommands } from "../commands";

const EXPECTED_ROUTES = [
  "/drafts/today",
  "/drafts/today?date=all",
  "/summary/weekly",
  "/reports",
  "/settings/internship",
  "/settings/internship?tab=integrations",
  "/onboarding",
  "/privacy",
] as const;

describe("STUDIO_COMMANDS registry and filterStudioCommands", () => {
  it("contains only real Prolog routes (no '#' or dead links) and both quick actions", () => {
    const routes = STUDIO_COMMANDS.flatMap((cmd) => (cmd.href ? [cmd.href] : []));
    const actions = STUDIO_COMMANDS.flatMap((cmd) => (cmd.action ? [cmd.action] : []));

    for (const route of routes) {
      expect(route.startsWith("/")).toBe(true);
      expect(route).not.toContain("#");
    }

    for (const expectedRoute of EXPECTED_ROUTES) {
      expect(routes).toContain(expectedRoute);
    }

    expect(actions).toContain("sync");
    expect(actions).toContain("toggle-theme");
  });

  it("matches /reports when filtering for 'excel'", () => {
    const results = filterStudioCommands("excel");
    expect(results.some((cmd) => cmd.href === "/reports")).toBe(true);
  });

  it("matches the sync action when filtering for 'sync'", () => {
    const results = filterStudioCommands("sync");
    expect(results.some((cmd) => cmd.action === "sync")).toBe(true);
  });

  it("returns all commands when query is empty or whitespace", () => {
    expect(filterStudioCommands("")).toHaveLength(STUDIO_COMMANDS.length);
    expect(filterStudioCommands("   ")).toHaveLength(STUDIO_COMMANDS.length);
  });

  it("matches case-insensitively and returns empty array for unmatched queries", () => {
    const themeResults = filterStudioCommands("DARK");
    expect(themeResults.some((cmd) => cmd.action === "toggle-theme")).toBe(true);

    expect(filterStudioCommands("zzzz-nonexistent-command")).toEqual([]);
  });
});
