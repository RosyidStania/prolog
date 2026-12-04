import { afterEach, describe, expect, it, vi } from "vitest";

const { executeMock } = vi.hoisted(() => ({
  executeMock: vi.fn(),
}));

vi.mock("@/db", () => ({
  getDb: () => ({
    execute: executeMock,
  }),
}));

import { GET } from "@/app/api/health/route";

describe("GET /api/health", () => {
  afterEach(() => {
    executeMock.mockReset();
  });

  it("executes SELECT 1 and returns 200 ok with no-store header when database is connected", async () => {
    executeMock.mockResolvedValueOnce({ rows: [{ "?column?": 1 }] });

    const response = await GET();
    const body = await response.json();

    expect(executeMock).toHaveBeenCalledTimes(1);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(body).toMatchObject({
      ok: true,
      status: "ok",
      service: "prolog-nextjs",
      database: "connected",
    });
    expect(typeof body.timestamp).toBe("string");
  });

  it("returns 503 disconnected without leaking secrets when database probe fails", async () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    executeMock.mockRejectedValueOnce(
      new Error("connection failed with token gho_leak123456789")
    );

    try {
      const response = await GET();
      const body = await response.json();

      expect(response.status).toBe(503);
      expect(response.headers.get("cache-control")).toContain("no-store");
      expect(body).toMatchObject({
        ok: false,
        status: "error",
        service: "prolog-nextjs",
        database: "disconnected",
      });
      expect(JSON.stringify(body)).not.toContain("gho_leak123456789");
      expect(consoleSpy).toHaveBeenCalled();
      const loggedText = consoleSpy.mock.calls.flat().join(" ");
      expect(loggedText).not.toContain("gho_leak123456789");
    } finally {
      consoleSpy.mockRestore();
    }
  });
});
