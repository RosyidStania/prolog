import { randomUUID } from "node:crypto";
import path from "node:path";
import { and, eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { NextRequest } from "next/server";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createDb, linkedAccounts, users } from "@/db";
import { resolveDbUrl } from "@/db/connection";
import { createSessionToken, SESSION_COOKIE_NAME } from "@/lib/auth";
import { decryptToken } from "@/lib/crypto";
import { GOOGLE_STATE_COOKIE_NAME } from "@/lib/oauth/google";
import { GET as startGet } from "@/app/api/oauth/google/start/route";
import { GET as callbackGet } from "@/app/api/oauth/google/callback/route";

const testDbUrl = resolveDbUrl(
  process.env.TEST_DATABASE_URL,
  process.env.DATABASE_URL
);

function extractCookie(res: Response, name: string): string | undefined {
  const header = res.headers.get("set-cookie") ?? "";
  const match = header.match(new RegExp(`${name}=([^;]+)`));
  return match?.[1];
}

describe("Google OAuth Route Handlers (TC-S1-07)", () => {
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
    GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID,
    GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET,
    GOOGLE_REDIRECT_URI: process.env.GOOGLE_REDIRECT_URI,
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
    process.env.GOOGLE_CLIENT_ID = "test-google-client-id";
    process.env.GOOGLE_CLIENT_SECRET = "test-google-client-secret";
    process.env.GOOGLE_REDIRECT_URI =
      "http://localhost:3000/api/oauth/google/callback";

    await migrate(db, {
      migrationsFolder: path.resolve(process.cwd(), "drizzle"),
    });
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    process.env.GOOGLE_CLIENT_ID = "test-google-client-id";
    process.env.GOOGLE_CLIENT_SECRET = "test-google-client-secret";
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
        name: "Mahasiswa OAuth Google",
        email: `s1c-route-${randomUUID()}@prolog.test`,
        passwordHash: "hash",
      })
      .returning({ id: users.id });
    createdUserIds.push(user.id);
    const sessionToken = createSessionToken(user.id);
    return { user, sessionCookie: `${SESSION_COOKIE_NAME}=${sessionToken}` };
  }

  it("rejects unauthenticated /start with 401 and missing GOOGLE_CLIENT_ID/SECRET with 503", async () => {
    const anonRes = await startGet(
      new NextRequest("http://localhost:3000/api/oauth/google/start")
    );
    expect(anonRes.status).toBe(401);

    const { sessionCookie } = await createAuthedUser();
    process.env.GOOGLE_CLIENT_ID = "";
    const noIdRes = await startGet(
      new NextRequest("http://localhost:3000/api/oauth/google/start", {
        headers: { cookie: sessionCookie },
      })
    );
    expect(noIdRes.status).toBe(503);

    process.env.GOOGLE_CLIENT_ID = "test-google-client-id";
    process.env.GOOGLE_CLIENT_SECRET = "";
    const noSecretRes = await startGet(
      new NextRequest("http://localhost:3000/api/oauth/google/start", {
        headers: { cookie: sessionCookie },
      })
    );
    expect(noSecretRes.status).toBe(503);
  });

  it("TC-S1-07: starts Google OAuth without gmail/Docs/Sheets, rejects bad/cross-user CSRF state, and handles access_denied", async () => {
    const { user, sessionCookie } = await createAuthedUser();

    const startRes = await startGet(
      new NextRequest("http://localhost:3000/api/oauth/google/start", {
        headers: { cookie: sessionCookie },
      })
    );
    expect(startRes.status).toBe(302);

    const authUrl = new URL(startRes.headers.get("location")!);
    expect(authUrl.origin + authUrl.pathname).toBe(
      "https://accounts.google.com/o/oauth2/v2/auth"
    );
    expect(authUrl.searchParams.get("access_type")).toBe("offline");
    expect(authUrl.searchParams.get("prompt")).toBe("consent");
    expect(authUrl.searchParams.get("include_granted_scopes")).toBe("true");
    const scopes = (authUrl.searchParams.get("scope") ?? "").split(" ");
    expect(scopes).toEqual([
      "openid",
      "email",
      "profile",
      "https://www.googleapis.com/auth/calendar.readonly",
      "https://www.googleapis.com/auth/drive.metadata.readonly",
    ]);
    expect(scopes.some((s) => s.toLowerCase().includes("gmail"))).toBe(false);

    const state = authUrl.searchParams.get("state")!;
    const stateCookieVal = extractCookie(startRes, GOOGLE_STATE_COOKIE_NAME)!;
    expect(stateCookieVal).toBeTruthy();

    // Missing state -> 400
    const missingStateRes = await callbackGet(
      new NextRequest(
        "http://localhost:3000/api/oauth/google/callback?code=abc",
        {
          headers: {
            cookie: `${sessionCookie}; ${GOOGLE_STATE_COOKIE_NAME}=${stateCookieVal}`,
          },
        }
      )
    );
    expect(missingStateRes.status).toBe(400);

    // Mismatched state -> 403
    const mismatchRes = await callbackGet(
      new NextRequest(
        "http://localhost:3000/api/oauth/google/callback?code=abc&state=wrong",
        {
          headers: {
            cookie: `${sessionCookie}; ${GOOGLE_STATE_COOKIE_NAME}=${stateCookieVal}`,
          },
        }
      )
    );
    expect(mismatchRes.status).toBe(403);

    // Cross-user state cookie reuse -> 403
    const otherUser = await createAuthedUser();
    const crossUserRes = await callbackGet(
      new NextRequest(
        `http://localhost:3000/api/oauth/google/callback?code=abc&state=${state}`,
        {
          headers: {
            cookie: `${otherUser.sessionCookie}; ${GOOGLE_STATE_COOKIE_NAME}=${stateCookieVal}`,
          },
        }
      )
    );
    expect(crossUserRes.status).toBe(403);

    // Malformed state cookie with non-string fields -> 403 (never 500 TypeError)
    const malformedCookie = Buffer.from(
      JSON.stringify({ state: 12345, userId: user.id, next: ["bad"] }),
      "utf8"
    ).toString("base64url");
    const malformedRes = await callbackGet(
      new NextRequest(
        "http://localhost:3000/api/oauth/google/callback?code=abc&state=12345",
        {
          headers: {
            cookie: `${sessionCookie}; ${GOOGLE_STATE_COOKIE_NAME}=${malformedCookie}`,
          },
        }
      )
    );
    expect(malformedRes.status).toBe(403);

    // access_denied clears state cookie and does not touch DB
    const deniedRes = await callbackGet(
      new NextRequest(
        `http://localhost:3000/api/oauth/google/callback?error=access_denied&state=${state}`,
        {
          headers: {
            cookie: `${sessionCookie}; ${GOOGLE_STATE_COOKIE_NAME}=${stateCookieVal}`,
          },
        }
      )
    );
    expect(deniedRes.status).toBe(302);
    expect(deniedRes.headers.get("location")).toContain("google=denied");
    expect((deniedRes.headers.get("set-cookie") ?? "").toLowerCase()).toContain(
      "max-age=0"
    );

    const rows = await db
      .select()
      .from(linkedAccounts)
      .where(
        and(
          eq(linkedAccounts.userId, user.id),
          eq(linkedAccounts.provider, "google")
        )
      );
    expect(rows).toHaveLength(0);
  });

  it("completes full Google start -> callback flow, encrypts tokens in DB, and clears CSRF cookie", async () => {
    const { user, sessionCookie } = await createAuthedUser();

    const startRes = await startGet(
      new NextRequest(
        "http://localhost:3000/api/oauth/google/start?next=/onboarding",
        { headers: { cookie: sessionCookie } }
      )
    );
    const state = new URL(startRes.headers.get("location")!).searchParams.get(
      "state"
    )!;
    const stateCookieVal = extractCookie(startRes, GOOGLE_STATE_COOKIE_NAME)!;

    const rawAccess = "ya29.a0CallbackGoogleAccess777";
    const rawRefresh = "1//0gCallbackGoogleRefresh888";

    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            access_token: rawAccess,
            refresh_token: rawRefresh,
            expires_in: 3600,
            scope:
              "openid email profile https://www.googleapis.com/auth/calendar.readonly https://www.googleapis.com/auth/drive.metadata.readonly",
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ sub: "10987654321", email: "student@campus.ac.id" }),
          { status: 200, headers: { "content-type": "application/json" } }
        )
      );

    const cbRes = await callbackGet(
      new NextRequest(
        `http://localhost:3000/api/oauth/google/callback?code=valid-g-code&state=${state}`,
        {
          headers: {
            cookie: `${sessionCookie}; ${GOOGLE_STATE_COOKIE_NAME}=${stateCookieVal}`,
          },
        }
      )
    );
    expect(cbRes.status).toBe(302);
    expect(cbRes.headers.get("location")).toBe(
      "http://localhost:3000/onboarding?google=connected"
    );
    expect((cbRes.headers.get("set-cookie") ?? "").toLowerCase()).toContain(
      "max-age=0"
    );

    const [saved] = await db
      .select()
      .from(linkedAccounts)
      .where(
        and(
          eq(linkedAccounts.userId, user.id),
          eq(linkedAccounts.provider, "google")
        )
      );
    expect(saved).toBeDefined();
    expect(saved.providerAccountId).toBe("10987654321");
    expect(saved.providerUsername).toBe("student@campus.ac.id");
    expect(saved.status).toBe("connected");
    expect(saved.accessTokenEncrypted).not.toContain(rawAccess);
    expect(saved.refreshTokenEncrypted).not.toContain(rawRefresh);
    expect(decryptToken(saved.accessTokenEncrypted)).toBe(rawAccess);
    expect(decryptToken(saved.refreshTokenEncrypted!)).toBe(rawRefresh);
  });
});
