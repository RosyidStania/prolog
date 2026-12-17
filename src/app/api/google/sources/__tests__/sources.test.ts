import { NextRequest, NextResponse } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GET } from "../route";
import { DRIVE_METADATA_SCOPE } from "@/lib/oauth/google";

const context = vi.hoisted(() => vi.fn());
vi.mock("@/lib/oauth/route-helpers", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/oauth/route-helpers")>(),
  resolveProviderResourceContext: context,
}));

const request = new NextRequest("http://localhost/api/google/sources");
afterEach(() => {
  context.mockReset();
  vi.unstubAllGlobals();
});

describe("Google source discovery", () => {
  it("returns the account guard response without requesting resources", async () => {
    context.mockResolvedValue({ errorResponse: NextResponse.json({}, { status: 401 }) });
    const upstream = vi.fn();
    vi.stubGlobal("fetch", upstream);
    expect((await GET(request)).status).toBe(401);
    expect(upstream).not.toHaveBeenCalled();
  });

  it("pages calendars without listing folders for drive.file", async () => {
    context.mockResolvedValue({ account: { scopes: ["https://www.googleapis.com/auth/drive.file"] }, accessToken: "mock-token" });
    const upstream = vi.fn()
      .mockResolvedValueOnce(Response.json({
        items: [{ id: "me", summary: "Utama", primary: true, description: "private" }],
        nextPageToken: "second",
      }))
      .mockResolvedValueOnce(Response.json({ items: [{ id: "team" }] }));
    vi.stubGlobal("fetch", upstream);
    const response = await GET(request);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(upstream).toHaveBeenCalledTimes(2);
    expect(upstream.mock.calls[1][0]).toContain("pageToken=second");
    const body = await response.json();
    expect(body.calendars).toEqual([
      { id: "me", summary: "Utama", primary: true },
      { id: "team", summary: "team", primary: false },
    ]);
    expect(body.folderAccess).toBe(false);
    expect(JSON.stringify(body)).not.toContain("mock-token");
  });

  it("keeps folder choices when Calendar fails", async () => {
    context.mockResolvedValue({ account: { scopes: [DRIVE_METADATA_SCOPE] }, accessToken: "mock-token" });
    vi.stubGlobal("fetch", async (url: string) => url.includes("/drive/v3/files")
      ? Response.json({ files: [{ id: "folder", name: "Magang" }] })
      : new Response(null, { status: 403 }));
    const body = await (await GET(request)).json();
    expect(body.folders).toEqual([{ id: "folder", name: "Magang" }]);
    expect(body.calendarError).toBeTruthy();
    expect(body.folderError).toBeNull();
  });

  it("returns synthetic calendars without calling Google APIs for Demo accounts", async () => {
    context.mockResolvedValue({
      account: {
        id: "demo-google-acc",
        providerUserId: "demo-google-12345678",
        scopes: ["https://www.googleapis.com/auth/calendar.readonly"],
      },
      accessToken: "ya29.demoSeedToken",
    });
    const upstream = vi.fn();
    vi.stubGlobal("fetch", upstream);

    const response = await GET(request);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(upstream).not.toHaveBeenCalled();
    const body = await response.json();
    expect(body.folderAccess).toBe(false);
    expect(body.folders).toEqual([]);
    expect(body.calendarError).toBeNull();
    expect(body.calendars.some((c: { id: string }) => c.id === "primary")).toBe(true);
    expect(JSON.stringify(body)).not.toContain("demoSeedToken");
  });
});
