import { randomUUID } from "node:crypto";
import path from "node:path";
import { eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { NextRequest } from "next/server";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { createDb, internships, users } from "@/db";
import { resolveDbUrl } from "@/db/connection";
import {
  createSessionToken,
  getSessionUser,
  SESSION_COOKIE_NAME,
} from "@/lib/auth";
import { POST as demoPost } from "@/app/api/auth/demo/route";
import { POST as loginPost } from "@/app/api/auth/login/route";
import { POST as logoutPost } from "@/app/api/auth/logout/route";
import { GET as meGet } from "@/app/api/auth/me/route";
import { POST as registerPost } from "@/app/api/auth/register/route";

const testDbUrl = resolveDbUrl(
  process.env.TEST_DATABASE_URL,
  process.env.DATABASE_URL
);

describe("TC-S1-01: student auth route handlers & Supabase Auth guard", () => {
  if (!testDbUrl) {
    if (process.env.CI === "true") {
      throw new Error("TEST_DATABASE_URL or DATABASE_URL must be set in CI");
    }
    it.skip("requires TEST_DATABASE_URL or DATABASE_URL", () => {});
    return;
  }

  const prevEnv = {
    DATABASE_URL: process.env.DATABASE_URL,
    AUTH_SECRET: process.env.AUTH_SECRET,
    TOKEN_ENCRYPTION_KEY: process.env.TOKEN_ENCRYPTION_KEY,
    ENABLE_DEMO_LOGIN: process.env.ENABLE_DEMO_LOGIN,
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  };
  const { db, pool } = createDb(testDbUrl);
  const createdUserIds: string[] = [];

  beforeAll(async () => {
    process.env.DATABASE_URL = testDbUrl;
    if (!process.env.AUTH_SECRET || process.env.AUTH_SECRET.length < 32) {
      process.env.AUTH_SECRET =
        "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
    }
    if (
      !process.env.TOKEN_ENCRYPTION_KEY ||
      !/^[0-9a-fA-F]{64}$/.test(process.env.TOKEN_ENCRYPTION_KEY)
    ) {
      process.env.TOKEN_ENCRYPTION_KEY = "a".repeat(64);
    }
    await migrate(db, {
      migrationsFolder: path.resolve(process.cwd(), "drizzle"),
    });
  });

  afterEach(async () => {
    delete process.env.ENABLE_DEMO_LOGIN;
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    for (const id of createdUserIds.splice(0)) {
      await db.delete(users).where(eq(users.id, id));
    }
  });

  afterAll(async () => {
    Object.assign(process.env, prevEnv);
    await pool.end();
  });

  it("authenticates single-role student on /me, logs out cleanly, and rejects deleted or invalid sessions with 401", async () => {
    const email = `s1-auth-${randomUUID()}@campus.ac.id`;
    const [created] = await db
      .insert(users)
      .values({
        name: "Budi Santoso",
        email,
      })
      .returning();
    createdUserIds.push(created.id);

    const token = createSessionToken(created.id);

    const meRes = await meGet(
      new NextRequest("http://localhost:3000/api/auth/me", {
        headers: { cookie: `${SESSION_COOKIE_NAME}=${token}` },
      })
    );
    expect(meRes.status).toBe(200);
    const meBody = (await meRes.json()) as { user: Record<string, unknown> };
    expect(meBody.user.id).toBe(created.id);
    expect(meBody.user).not.toHaveProperty("passwordHash");
    expect(meBody.user).not.toHaveProperty("role");

    const logoutRes = await logoutPost(new NextRequest("http://localhost/api/auth/logout", { method: "POST" }));
    expect(logoutRes.status).toBe(200);
    expect((logoutRes.headers.get("set-cookie") ?? "").toLowerCase()).toContain(
      "max-age=0"
    );

    // Deleted user holding valid cookie returns null / 401
    await db.delete(users).where(eq(users.id, created.id));
    createdUserIds.pop();
    expect(await getSessionUser(token, db)).toBeNull();
    const deletedMeRes = await meGet(
      new NextRequest("http://localhost:3000/api/auth/me", {
        headers: { cookie: `${SESSION_COOKIE_NAME}=${token}` },
      })
    );
    expect(deletedMeRes.status).toBe(401);
    expect(
      (deletedMeRes.headers.get("set-cookie") ?? "").toLowerCase()
    ).toContain("max-age=0");
  });

  it("validates payloads and returns 503 when Supabase Auth env is absent on /api/auth/register and /api/auth/login", async () => {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

    const badRegRes = await registerPost(
      new NextRequest("http://localhost:3000/api/auth/register", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "A", email: "invalid", password: "123" }),
      })
    );
    expect(badRegRes.status).toBe(400);

    const noSupaReg = await registerPost(
      new NextRequest("http://localhost:3000/api/auth/register", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: "Budi Santoso",
          email: "budi@campus.ac.id",
          password: "Password2026!",
        }),
      })
    );
    expect(noSupaReg.status).toBe(503);

    const badLogin = await loginPost(
      new NextRequest("http://localhost:3000/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: "invalid", password: "" }),
      })
    );
    expect(badLogin.status).toBe(401);

    const noSupaLogin = await loginPost(
      new NextRequest("http://localhost:3000/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          email: "budi@campus.ac.id",
          password: "Password2026!",
        }),
      })
    );
    expect(noSupaLogin.status).toBe(503);

    // Ensure internships table reference stays valid
    const [student] = await db
      .insert(users)
      .values({ name: "S", email: `s-${randomUUID()}@campus.ac.id` })
      .returning();
    createdUserIds.push(student.id);
    const [intern] = await db
      .insert(internships)
      .values({
        userId: student.id,
        companyName: "PT Test",
        position: "Intern",
        startDate: "2026-12-01",
        endDate: "2027-02-01",
      })
      .returning();
    expect(intern.position).toBe("Intern");
  });

  it("F4-02: issues a demo session cookie on POST /api/auth/demo and respects ENABLE_DEMO_LOGIN=false", async () => {
    process.env.ENABLE_DEMO_LOGIN = "false";
    const disabledRes = await demoPost(new NextRequest("http://localhost/api/auth/demo", { method: "POST" }));
    expect(disabledRes.status).toBe(403);

    delete process.env.ENABLE_DEMO_LOGIN;
    const demoRes = await demoPost(new NextRequest("http://localhost/api/auth/demo", { method: "POST" }));
    expect(demoRes.status).toBe(200);
    const body = (await demoRes.json()) as {
      ok: boolean;
      redirectTo: string;
      email: string;
    };
    expect(body.ok).toBe(true);
    expect(body.redirectTo).toBe("/drafts/today");
    expect(body.email).toBe("demo.magang@student.uns.ac.id");

    const setCookie = (demoRes.headers.get("set-cookie") ?? "").toLowerCase();
    expect(setCookie).toContain(`${SESSION_COOKIE_NAME}=`);
    expect(setCookie).toContain("httponly");
  });
});
