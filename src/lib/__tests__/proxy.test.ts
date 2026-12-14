import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createSessionToken, SESSION_COOKIE_NAME } from "@/lib/auth";
import { proxy } from "@/proxy";

describe("Next.js 16 route protection proxy", () => {
  const prevSecret = process.env.AUTH_SECRET;
  const prevSupabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const prevSupabaseAnon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  beforeAll(() => {
    process.env.AUTH_SECRET =
      "abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789";
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  });

  afterAll(() => {
    process.env.AUTH_SECRET = prevSecret;
    if (prevSupabaseUrl !== undefined) {
      process.env.NEXT_PUBLIC_SUPABASE_URL = prevSupabaseUrl;
    }
    if (prevSupabaseAnon !== undefined) {
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = prevSupabaseAnon;
    }
  });

  it("redirects unauthenticated visitors on protected pages to /login?next=...", async () => {
    const resDrafts = await proxy(
      new NextRequest("http://localhost:3000/drafts/today")
    );
    expect(resDrafts.status).toBe(307);
    expect(resDrafts.headers.get("location")).toBe(
      "http://localhost:3000/login?next=%2Fdrafts%2Ftoday"
    );

    const resSummary = await proxy(
      new NextRequest("http://localhost:3000/summary?period=monthly")
    );
    expect(resSummary.status).toBe(307);
    expect(resSummary.headers.get("location")).toBe(
      "http://localhost:3000/login?next=%2Fsummary%3Fperiod%3Dmonthly"
    );

    const resWeekly = await proxy(
      new NextRequest("http://localhost:3000/summary/weekly?week=2026-W49")
    );
    expect(resWeekly.status).toBe(307);
    expect(resWeekly.headers.get("location")).toBe(
      "http://localhost:3000/login?next=%2Fsummary%2Fweekly%3Fweek%3D2026-W49"
    );
  });

  it("allows unauthenticated access to public routes (/, /privacy, /login, /register, /forgot-password, /auth/callback, /dev/tokens, /api/health, /api/auth/*)", async () => {
    for (const url of [
      "http://localhost:3000/",
      "http://localhost:3000/privacy",
      "http://localhost:3000/login",
      "http://localhost:3000/register",
      "http://localhost:3000/forgot-password",
      "http://localhost:3000/auth/callback",
      "http://localhost:3000/dev/tokens",
      "http://localhost:3000/api/health",
      "http://localhost:3000/api/auth/login",
    ]) {
      const res = await proxy(new NextRequest(url));
      expect(res.status).toBe(200);
      expect(res.headers.get("location")).toBeNull();
    }
  });

  it("allows authenticated users on protected pages and redirects them away from /login & /register", async () => {
    const token = createSessionToken("user-123");

    const resProtected = await proxy(
      new NextRequest("http://localhost:3000/drafts/today", {
        headers: { cookie: `${SESSION_COOKIE_NAME}=${token}` },
      })
    );
    expect(resProtected.status).toBe(200);

    const resLogin = await proxy(
      new NextRequest("http://localhost:3000/login", {
        headers: { cookie: `${SESSION_COOKIE_NAME}=${token}` },
      })
    );
    expect(resLogin.status).toBe(307);
    expect(resLogin.headers.get("location")).toBe(
      "http://localhost:3000/drafts/today"
    );

    const resRegister = await proxy(
      new NextRequest("http://localhost:3000/register", {
        headers: { cookie: `${SESSION_COOKIE_NAME}=${token}` },
      })
    );
    expect(resRegister.status).toBe(307);
    expect(resRegister.headers.get("location")).toBe(
      "http://localhost:3000/drafts/today"
    );
  });

  it("redirects tampered or expired session cookies on protected pages to /login and clears stale cookie", async () => {
    const resTampered = await proxy(
      new NextRequest("http://localhost:3000/settings/internship", {
        headers: { cookie: `${SESSION_COOKIE_NAME}=corrupt-token` },
      })
    );
    expect(resTampered.status).toBe(307);
    expect(resTampered.headers.get("location")).toBe(
      "http://localhost:3000/login?next=%2Fsettings%2Finternship"
    );
    expect(
      (resTampered.headers.get("set-cookie") ?? "").toLowerCase()
    ).toContain("max-age=0");
  });

  it("allows /login?reason=expired even with a signed cookie and clears it to prevent redirect loops", async () => {
    const token = createSessionToken("deleted-user-id");
    const res = await proxy(
      new NextRequest("http://localhost:3000/login?reason=expired", {
        headers: { cookie: `${SESSION_COOKIE_NAME}=${token}` },
      })
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("location")).toBeNull();
    expect((res.headers.get("set-cookie") ?? "").toLowerCase()).toContain(
      "max-age=0"
    );
  });
});
