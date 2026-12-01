import { describe, expect, it, vi } from "vitest";
import {
  enrichSupabaseIpv6Error,
  parsePgConnectionConfig,
  resolveDbUrl,
  warnIfSupabaseDirectIpv6Host,
} from "@/db/connection";

describe("parsePgConnectionConfig", () => {
  it("enables non-strict SSL and ignores sslmode=require clobbering for Supabase pooler URLs", () => {
    const cfg = parsePgConnectionConfig(
      "postgresql://postgres.rtsrxaomjxidlkaqiafp:secret123@aws-0-ap-northeast-1.pooler.supabase.com:5432/postgres?sslmode=require"
    );

    expect(cfg).toEqual({
      host: "aws-0-ap-northeast-1.pooler.supabase.com",
      port: 5432,
      user: "postgres.rtsrxaomjxidlkaqiafp",
      password: "secret123",
      database: "postgres",
      ssl: { rejectUnauthorized: false },
      isSupabaseDirectIpv6Host: false,
    });
  });

  it("decodes URL-encoded special characters in username and password", () => {
    const cfg = parsePgConnectionConfig(
      "postgresql://user%40org:p%40ss%23w%2Frd@localhost:5432/prolog_test"
    );

    expect(cfg.user).toBe("user@org");
    expect(cfg.password).toBe("p@ss#w/rd");
    expect(cfg.ssl).toBe(false);
    expect(cfg.database).toBe("prolog_test");
  });

  it("flags Supabase direct IPv6-only host db.<ref>.supabase.co and emits Session Pooler warning + connect error hint", () => {
    const cfg = parsePgConnectionConfig(
      "postgresql://postgres:secret@db.rtsrxaomjxidlkaqiafp.supabase.co:5432/postgres"
    );

    expect(cfg.isSupabaseDirectIpv6Host).toBe(true);
    expect(cfg.ssl).toEqual({ rejectUnauthorized: false });

    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    warnIfSupabaseDirectIpv6Host(cfg);
    expect(warnSpy).toHaveBeenCalledOnce();
    expect(warnSpy.mock.calls[0]?.[0]).toMatch(/Session Pooler/i);
    warnSpy.mockRestore();

    const netErr = Object.assign(new Error("connect ENETUNREACH"), {
      code: "ENETUNREACH",
    });
    const enriched = enrichSupabaseIpv6Error(netErr, true);
    expect(enriched.message).toMatch(/Session Pooler/i);
  });

  it("strips brackets from IPv6 literal hosts and throws secret-safe error on unencoded % in password", () => {
    const ipv6Cfg = parsePgConnectionConfig("postgresql://postgres:pw@[::1]:5432/prolog");
    expect(ipv6Cfg.host).toBe("::1");

    expect(() =>
      parsePgConnectionConfig("postgresql://postgres:my100%secret@localhost:5432/prolog")
    ).toThrow(/percent-encoding in DATABASE_URL/i);

    try {
      parsePgConnectionConfig("postgresql://postgres:my100%secret@localhost:5432/prolog");
    } catch (err) {
      expect((err as Error).message).not.toContain("my100%secret");
    }
  });

  it("resolves fallback DB URL when primary env var is empty or whitespace", () => {
    expect(resolveDbUrl("", "postgresql://localhost:5432/fallback")).toBe(
      "postgresql://localhost:5432/fallback"
    );
    expect(resolveDbUrl("   ", "postgresql://localhost:5432/fallback")).toBe(
      "postgresql://localhost:5432/fallback"
    );
    expect(resolveDbUrl("postgresql://localhost:5432/primary", "postgresql://localhost:5432/fallback")).toBe(
      "postgresql://localhost:5432/primary"
    );
  });

  it("throws a clear error when connection string is empty or invalid", () => {
    expect(() => parsePgConnectionConfig("")).toThrow(/DATABASE_URL/i);
    expect(() => parsePgConnectionConfig("not-a-url")).toThrow(/Invalid PostgreSQL URL/i);
  });
});
