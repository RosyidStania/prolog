import { randomUUID } from "node:crypto";
import path from "node:path";
import { eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { NextRequest } from "next/server";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { createDb, users } from "@/db";
import { resolveDbUrl } from "@/db/connection";
import { getSessionUser, SESSION_COOKIE_NAME } from "@/lib/auth";
import { POST as registerPost } from "@/app/api/auth/register/route";
import { POST as loginPost } from "@/app/api/auth/login/route";
import { POST as logoutPost } from "@/app/api/auth/logout/route";
import { GET as meGet } from "@/app/api/auth/me/route";

const testDbUrl = resolveDbUrl(
  process.env.TEST_DATABASE_URL,
  process.env.DATABASE_URL
);

function extractSessionCookie(res: Response): string | undefined {
  const setCookie = res.headers.get("set-cookie") ?? "";
  const match = setCookie.match(new RegExp(`${SESSION_COOKIE_NAME}=([^;]+)`));
  return match?.[1];
}

describe("TC-S1-01: student auth route handlers", () => {
  if (!testDbUrl) {
    if (process.env.CI === "true") {
      throw new Error("TEST_DATABASE_URL or DATABASE_URL must be set in CI");
    }
    it.skip("requires TEST_DATABASE_URL or DATABASE_URL", () => {});
    return;
  }

  const prevDatabaseUrl = process.env.DATABASE_URL;
  const prevAuthSecret = process.env.AUTH_SECRET;
  const { db, pool } = createDb(testDbUrl);
  const createdUserIds: string[] = [];

  beforeAll(async () => {
    process.env.DATABASE_URL = testDbUrl;
    if (!process.env.AUTH_SECRET || process.env.AUTH_SECRET.length < 32) {
      process.env.AUTH_SECRET =
        "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
    }
    await migrate(db, { migrationsFolder: path.resolve(process.cwd(), "drizzle") });
  });

  afterEach(async () => {
    for (const id of createdUserIds.splice(0)) {
      await db.delete(users).where(eq(users.id, id));
    }
  });

  afterAll(async () => {
    process.env.DATABASE_URL = prevDatabaseUrl;
    process.env.AUTH_SECRET = prevAuthSecret;
    await pool.end();
  });

  it("registers single-role student, authenticates /me, logs out, rejects invalid credentials with generic 401, and logs back in", async () => {
    const emailRaw = `  S1-Auth-${randomUUID()}@Campus.AC.ID `;
    const password = "PasswordMagang2026!";

    // 1. Register
    const regReq = new NextRequest("http://localhost:3000/api/auth/register", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        name: "Budi Santoso",
        email: emailRaw,
        password,
        role: "mentor", // must be ignored (single-role student app)
      }),
    });
    const regRes = await registerPost(regReq);
    expect(regRes.status).toBe(201);

    const regBody = (await regRes.json()) as {
      user: Record<string, unknown>;
    };
    expect(regBody.user.id).toBeTypeOf("string");
    expect(regBody.user.email).toBe(emailRaw.trim().toLowerCase());
    expect(regBody.user).not.toHaveProperty("passwordHash");
    expect(regBody.user).not.toHaveProperty("password_hash");
    expect(regBody.user).not.toHaveProperty("role");
    createdUserIds.push(regBody.user.id as string);

    const setCookieHeader = regRes.headers.get("set-cookie") ?? "";
    expect(setCookieHeader).toContain(`${SESSION_COOKIE_NAME}=`);
    expect(setCookieHeader.toLowerCase()).toContain("httponly");
    expect(setCookieHeader.toLowerCase()).toContain("samesite=lax");
    const regToken = extractSessionCookie(regRes);
    expect(regToken).toBeTruthy();

    // 2. Duplicate register with different casing -> 409
    const dupReq = new NextRequest("http://localhost:3000/api/auth/register", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        name: "Budi Lain",
        email: emailRaw.trim().toLowerCase(),
        password,
      }),
    });
    const dupRes = await registerPost(dupReq);
    expect(dupRes.status).toBe(409);

    // 3. GET /api/auth/me with valid cookie -> 200
    const meReq = new NextRequest("http://localhost:3000/api/auth/me", {
      headers: { cookie: `${SESSION_COOKIE_NAME}=${regToken}` },
    });
    const meRes = await meGet(meReq);
    expect(meRes.status).toBe(200);
    const meBody = (await meRes.json()) as { user: Record<string, unknown> };
    expect(meBody.user.id).toBe(regBody.user.id);
    expect(meBody.user).not.toHaveProperty("passwordHash");

    // 4. Logout clears cookie
    const logoutRes = await logoutPost();
    expect(logoutRes.status).toBe(200);
    expect((logoutRes.headers.get("set-cookie") ?? "").toLowerCase()).toContain(
      "max-age=0"
    );

    // 5. Wrong password & unknown email both return identical generic 401
    const wrongPassRes = await loginPost(
      new NextRequest("http://localhost:3000/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: emailRaw, password: "SalahPassword!" }),
      })
    );
    const unknownEmailRes = await loginPost(
      new NextRequest("http://localhost:3000/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          email: `tidak-ada-${randomUUID()}@campus.ac.id`,
          password,
        }),
      })
    );
    expect(wrongPassRes.status).toBe(401);
    expect(unknownEmailRes.status).toBe(401);
    expect(await wrongPassRes.json()).toEqual(await unknownEmailRes.json());

    // 6. Valid login with uppercase email -> 200 + fresh session cookie
    const loginRes = await loginPost(
      new NextRequest("http://localhost:3000/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: emailRaw.toUpperCase(), password }),
      })
    );
    expect(loginRes.status).toBe(200);
    const loginToken = extractSessionCookie(loginRes);
    expect(loginToken).toBeTruthy();

    // 7. Review Focus #5: Deleted user holding valid cookie returns null / 401
    await db.delete(users).where(eq(users.id, regBody.user.id as string));
    createdUserIds.pop();
    expect(await getSessionUser(loginToken, db)).toBeNull();
    const deletedMeRes = await meGet(
      new NextRequest("http://localhost:3000/api/auth/me", {
        headers: { cookie: `${SESSION_COOKIE_NAME}=${loginToken}` },
      })
    );
    expect(deletedMeRes.status).toBe(401);
    expect((deletedMeRes.headers.get("set-cookie") ?? "").toLowerCase()).toContain(
      "max-age=0"
    );
  });
});
