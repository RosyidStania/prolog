import { randomUUID } from "node:crypto";
import path from "node:path";
import { eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { NextRequest } from "next/server";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { GET as pickerTokenGet } from "@/app/api/google/picker-token/route";
import { createDb, linkedAccounts, users } from "@/db";
import { resolveDbUrl } from "@/db/connection";
import { createSessionToken, SESSION_COOKIE_NAME } from "@/lib/auth";
import { encryptToken } from "@/lib/crypto";

const testDbUrl = resolveDbUrl(
  process.env.TEST_DATABASE_URL,
  process.env.DATABASE_URL
);

describe("GET /api/google/picker-token", () => {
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
    NEXT_PUBLIC_GOOGLE_CLIENT_ID: process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID,
    GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID,
    GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET,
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
      process.env.TOKEN_ENCRYPTION_KEY =
        "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
    }
    process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID =
      "227543452645-testclient.apps.googleusercontent.com";
    process.env.GOOGLE_CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
    process.env.GOOGLE_CLIENT_SECRET = "super-secret-google-client-value";

    await migrate(db, {
      migrationsFolder: path.resolve(process.cwd(), "drizzle"),
    });
  });

  afterEach(async () => {
    for (const id of createdUserIds.splice(0)) {
      await db.delete(users).where(eq(users.id, id));
    }
  });

  afterAll(async () => {
    Object.assign(process.env, prevEnv);
    await pool.end();
  });

  async function createAuthedUser() {
    const [user] = await db
      .insert(users)
      .values({
        name: "Picker Token Tester",
        email: `picker-${randomUUID()}@prolog.test`,
      })
      .returning();
    createdUserIds.push(user.id);
    return {
      user,
      cookie: `${SESSION_COOKIE_NAME}=${createSessionToken(user.id)}`,
    };
  }

  it("requires session, returns short-lived accessToken + appId without refreshToken/secrets, and maps needs_relink to 401", async () => {
    const unauthRes = await pickerTokenGet(
      new NextRequest("http://localhost:3000/api/google/picker-token")
    );
    expect(unauthRes.status).toBe(401);

    const { user, cookie } = await createAuthedUser();
    const unlinkedRes = await pickerTokenGet(
      new NextRequest("http://localhost:3000/api/google/picker-token", {
        headers: { cookie },
      })
    );
    expect(unlinkedRes.status).toBe(404);

    const [connectedAcc] = await db
      .insert(linkedAccounts)
      .values({
        userId: user.id,
        provider: "google",
        providerUserId: `g-${randomUUID()}`,
        accountLabel: "picker@prolog.id",
        accessToken: encryptToken("ya29.pickerAccessOnly123"),
        refreshToken: encryptToken("1//neverLeakThisRefreshToken"),
        expiresAt: new Date(Date.now() + 3600_000),
        status: "connected",
      })
      .returning();

    const okRes = await pickerTokenGet(
      new NextRequest(
        `http://localhost:3000/api/google/picker-token?accountId=${connectedAcc.id}`,
        { headers: { cookie } }
      )
    );
    expect(okRes.status).toBe(200);
    expect(okRes.headers.get("cache-control")).toBe("no-store");
    const okText = await okRes.text();
    expect(okText).not.toContain("neverLeakThisRefreshToken");
    expect(okText).not.toContain("super-secret-google-client-value");
    const okJson = JSON.parse(okText) as {
      accessToken: string;
      appId: string | null;
      refreshToken?: string;
    };
    expect(okJson.accessToken).toBe("ya29.pickerAccessOnly123");
    expect(okJson.appId).toBe("227543452645");
    expect(okJson.refreshToken).toBeUndefined();

    // Another user cannot request this accountId -> 404
    const other = await createAuthedUser();
    const crossUserRes = await pickerTokenGet(
      new NextRequest(
        `http://localhost:3000/api/google/picker-token?accountId=${connectedAcc.id}`,
        { headers: { cookie: other.cookie } }
      )
    );
    expect(crossUserRes.status).toBe(404);

    // needs_relink -> 401
    await db
      .update(linkedAccounts)
      .set({ status: "needs_relink" })
      .where(eq(linkedAccounts.id, connectedAcc.id));
    const relinkRes = await pickerTokenGet(
      new NextRequest(
        `http://localhost:3000/api/google/picker-token?accountId=${connectedAcc.id}`,
        { headers: { cookie } }
      )
    );
    expect(relinkRes.status).toBe(401);
  });
});
