import { describe, expect, it } from "vitest";
import { parsePgConnectionConfig } from "@/db/connection";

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

  it("flags Supabase direct IPv6-only host db.<ref>.supabase.co", () => {
    const cfg = parsePgConnectionConfig(
      "postgresql://postgres:secret@db.rtsrxaomjxidlkaqiafp.supabase.co:5432/postgres"
    );

    expect(cfg.isSupabaseDirectIpv6Host).toBe(true);
    expect(cfg.ssl).toEqual({ rejectUnauthorized: false });
  });

  it("throws a clear error when connection string is empty or invalid", () => {
    expect(() => parsePgConnectionConfig("")).toThrow(/DATABASE_URL/i);
    expect(() => parsePgConnectionConfig("not-a-url")).toThrow(/Invalid PostgreSQL URL/i);
  });
});
