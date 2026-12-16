import { randomUUID } from "node:crypto";
import path from "node:path";
import { eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { NextRequest } from "next/server";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { getDb, linkedAccounts, syncStates, users } from "@/db";
import { POST as demoPost } from "@/app/api/auth/demo/route";
import { SESSION_COOKIE_NAME } from "@/lib/auth";
import { classifyDemoInitError } from "@/lib/auth/demo";

const hasDbUrl = Boolean(process.env.DATABASE_URL?.trim());

describe("Demo account auth reliability, cookie clearing, auto-heal & concurrency", () => {
  if (!hasDbUrl) {
    if (process.env.CI === "true") {
      throw new Error("DATABASE_URL must be set in CI");
    }
    it.skip("requires DATABASE_URL", () => {});
    return;
  }

  const db = getDb();
  const createdEmails: string[] = [];
  const prevKey = process.env.TOKEN_ENCRYPTION_KEY;
  const prevSecret = process.env.AUTH_SECRET;
  const prevDemoEmail = process.env.SEED_DEMO_EMAIL;
  const prevEnableDemo = process.env.ENABLE_DEMO_LOGIN;

  beforeAll(async () => {
    process.env.TOKEN_ENCRYPTION_KEY = "b".repeat(64);
    process.env.AUTH_SECRET = "c".repeat(64);
    await migrate(db, { migrationsFolder: path.resolve(process.cwd(), "drizzle") });
  });

  beforeEach(() => {
    process.env.TOKEN_ENCRYPTION_KEY = "b".repeat(64);
    process.env.AUTH_SECRET = "c".repeat(64);
    delete process.env.ENABLE_DEMO_LOGIN;
  });

  afterEach(async () => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    for (const email of createdEmails.splice(0)) {
      await db.delete(users).where(eq(users.email, email));
    }
  });

  afterAll(() => {
    if (prevKey === undefined) delete process.env.TOKEN_ENCRYPTION_KEY;
    else process.env.TOKEN_ENCRYPTION_KEY = prevKey;
    if (prevSecret === undefined) delete process.env.AUTH_SECRET;
    else process.env.AUTH_SECRET = prevSecret;
    if (prevDemoEmail === undefined) delete process.env.SEED_DEMO_EMAIL;
    else process.env.SEED_DEMO_EMAIL = prevDemoEmail;
    if (prevEnableDemo === undefined) delete process.env.ENABLE_DEMO_LOGIN;
    else process.env.ENABLE_DEMO_LOGIN = prevEnableDemo;
  });

  function makeUniqueDemoEmail() {
    const email = `demo-test-${randomUUID().slice(0, 8)}@student.uns.ac.id`;
    createdEmails.push(email);
    process.env.SEED_DEMO_EMAIL = email;
    return email;
  }

  it("clears stale sb-* Supabase cookies and omits Secure over HTTP even when NODE_ENV=production", async () => {
    const demoEmail = makeUniqueDemoEmail();
    vi.stubEnv("NODE_ENV", "production");

    const req = new NextRequest("http://127.0.0.1:3000/api/auth/demo", {
      method: "POST",
      headers: {
        cookie:
          "sb-projectref-auth-token=stale-jwt; sb-projectref-auth-token.0=chunk0",
      },
    });

    const res = await demoPost(req);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; email: string };
    expect(body.ok).toBe(true);
    expect(body.email).toBe(demoEmail);

    const setCookies = res.headers.getSetCookie();
    const sessionHeader = setCookies.find((c) =>
      c.startsWith(`${SESSION_COOKIE_NAME}=`)
    );
    expect(sessionHeader).toBeDefined();
    expect(sessionHeader?.toLowerCase()).not.toContain("; secure");

    const sbTokenCleared = setCookies.find((c) =>
      c.startsWith("sb-projectref-auth-token=")
    );
    const sbChunkCleared = setCookies.find((c) =>
      c.startsWith("sb-projectref-auth-token.0=")
    );
    expect(sbTokenCleared?.toLowerCase()).toContain("max-age=0");
    expect(sbChunkCleared?.toLowerCase()).toContain("max-age=0");
  });

  it("auto-heals demo user if linked_accounts were marked needs_relink or deleted", async () => {
    const demoEmail = makeUniqueDemoEmail();

    const firstRes = await demoPost(
      new NextRequest("http://localhost:3000/api/auth/demo", { method: "POST" })
    );
    expect(firstRes.status).toBe(200);

    const [demoUser] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, demoEmail));
    expect(demoUser).toBeDefined();

    // Simulate broken linked accounts from failed sync / repos lookup
    await db
      .update(linkedAccounts)
      .set({ status: "needs_relink" })
      .where(eq(linkedAccounts.userId, demoUser.id));

    await db
      .update(syncStates)
      .set({ status: "failed", errorMessage: "Token expired" })
      .where(eq(syncStates.userId, demoUser.id));

    const healRes = await demoPost(
      new NextRequest("http://localhost:3000/api/auth/demo", { method: "POST" })
    );
    expect(healRes.status).toBe(200);

    const healedAccounts = await db
      .select({ status: linkedAccounts.status })
      .from(linkedAccounts)
      .where(eq(linkedAccounts.userId, demoUser.id));
    expect(healedAccounts).toHaveLength(2);
    expect(healedAccounts.every((acc) => acc.status === "connected")).toBe(true);

    // Also auto-heals if a demo linked account row was unlinked/deleted
    await db
      .delete(linkedAccounts)
      .where(eq(linkedAccounts.userId, demoUser.id));

    const relinkHealRes = await demoPost(
      new NextRequest("http://localhost:3000/api/auth/demo", { method: "POST" })
    );
    expect(relinkHealRes.status).toBe(200);

    const restoredAccounts = await db
      .select({ status: linkedAccounts.status })
      .from(linkedAccounts)
      .where(eq(linkedAccounts.userId, demoUser.id));
    expect(restoredAccounts).toHaveLength(2);
    expect(restoredAccounts.every((acc) => acc.status === "connected")).toBe(true);
  });

  it("handles concurrent POST /api/auth/demo clicks without 500 or duplicate-key failures", async () => {
    const demoEmail = makeUniqueDemoEmail();

    const req1 = new NextRequest("http://localhost:3000/api/auth/demo", {
      method: "POST",
    });
    const req2 = new NextRequest("http://localhost:3000/api/auth/demo", {
      method: "POST",
    });

    const [res1, res2] = await Promise.all([demoPost(req1), demoPost(req2)]);
    expect(res1.status).toBe(200);
    expect(res2.status).toBe(200);

    const [demoUser] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, demoEmail));
    expect(demoUser).toBeDefined();

    const accounts = await db
      .select({ status: linkedAccounts.status })
      .from(linkedAccounts)
      .where(eq(linkedAccounts.userId, demoUser.id));
    expect(accounts).toHaveLength(2);
    expect(accounts.every((acc) => acc.status === "connected")).toBe(true);
  });

  it("surfaces non-secret errorCode when POST /api/auth/demo fails (e.g. invalid TOKEN_ENCRYPTION_KEY)", async () => {
    makeUniqueDemoEmail();
    vi.stubEnv("TOKEN_ENCRYPTION_KEY", "not-a-valid-hex-key");
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);

    const res = await demoPost(
      new NextRequest("http://localhost:3000/api/auth/demo", { method: "POST" })
    );
    expect(res.status).toBe(500);
    const body = (await res.json()) as { error?: string; errorCode?: string };
    expect(body.errorCode).toBe("MISSING_ENCRYPTION_KEY");
    expect(body.error).toContain("MISSING_ENCRYPTION_KEY");
    expect(errSpy).toHaveBeenCalled();
  });

  it("classifies PostgreSQL FK, schema, connection, and secret-redacted errors safely", () => {
    expect(
      classifyDemoInitError(
        Object.assign(new Error("violates foreign key users_id_fkey"), {
          code: "23503",
          constraint: "users_id_fkey",
        })
      ).code
    ).toBe("DEMO_AUTH_USER_FK");

    expect(
      classifyDemoInitError(
        Object.assign(new Error('relation "draft_entries" does not exist'), {
          code: "42P01",
        })
      ).code
    ).toBe("DB_SCHEMA_MISMATCH");

    expect(
      classifyDemoInitError(
        Object.assign(new Error("connect ECONNREFUSED gho_secret123"), {
          code: "ECONNREFUSED",
        })
      )
    ).toMatchObject({
      code: "DB_CONNECTION_ERROR",
    });

    // Strips Drizzle "Failed query ... params: ..." and exposes safe PG cause message + expanded codes
    const drizzleRlsErr = Object.assign(
      new Error('Failed query: insert into "users" values ($1) params: secret@example.com'),
      {
        cause: Object.assign(
          new Error('new row violates row-level security policy for table "users"'),
          { code: "42501" }
        ),
      }
    );
    const classifiedRls = classifyDemoInitError(drizzleRlsErr);
    expect(classifiedRls.code).toBe("DB_RLS_OR_PERMISSION");
    expect(classifiedRls.safeDetail).toContain("row-level security policy");
    expect(classifiedRls.safeDetail).not.toContain("Failed query:");
    expect(classifiedRls.safeDetail).not.toContain("secret@example.com");

    expect(
      classifyDemoInitError(
        Object.assign(new Error('null value in column "password_hash" violates not-null constraint'), {
          code: "23502",
        })
      ).code
    ).toBe("DB_CONSTRAINT_ERROR");

    expect(
      classifyDemoInitError(
        Object.assign(new Error("Tenant or user not found"), {
          code: "XX000",
        })
      ).code
    ).toBe("DB_POOLER_ERROR");
  });
});
