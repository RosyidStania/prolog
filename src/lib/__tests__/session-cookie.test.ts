import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildSessionCookieOptions,
  SESSION_TTL_SECONDS,
} from "@/lib/session-token";

describe("buildSessionCookieOptions HTTP vs HTTPS detection", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("sets secure: false for plain HTTP localhost/LAN origins even when NODE_ENV=production", () => {
    vi.stubEnv("NODE_ENV", "production");
    delete process.env.NEXT_PUBLIC_APP_URL;

    const localhostReq = new NextRequest("http://localhost:3000/api/auth/demo");
    const ipReq = new NextRequest("http://192.168.1.25:3000/api/auth/demo");
    const forwardedHttpReq = new NextRequest("http://internal:3000/api/auth/demo", {
      headers: { "x-forwarded-proto": "http" },
    });

    expect(buildSessionCookieOptions(SESSION_TTL_SECONDS, localhostReq).secure).toBe(
      false
    );
    expect(buildSessionCookieOptions(SESSION_TTL_SECONDS, ipReq).secure).toBe(false);
    expect(
      buildSessionCookieOptions(SESSION_TTL_SECONDS, forwardedHttpReq).secure
    ).toBe(false);
  });

  it("sets secure: true when request uses HTTPS directly or via x-forwarded-proto", () => {
    vi.stubEnv("NODE_ENV", "production");

    const httpsReq = new NextRequest("https://prolog.example.com/api/auth/demo");
    const forwardedHttpsReq = new NextRequest("http://127.0.0.1:3000/api/auth/demo", {
      headers: { "x-forwarded-proto": "https" },
    });

    expect(buildSessionCookieOptions(SESSION_TTL_SECONDS, httpsReq).secure).toBe(true);
    expect(
      buildSessionCookieOptions(SESSION_TTL_SECONDS, forwardedHttpsReq).secure
    ).toBe(true);
  });
});
