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
import { GITHUB_STATE_COOKIE_NAME } from "@/lib/oauth/github";
import { GET as startGet } from "@/app/api/oauth/github/start/route";
import { GET as callbackGet } from "@/app/api/oauth/github/callback/route";

const testDbUrl = resolveDbUrl(
  process.env.TEST_DATABASE_URL,
  process.env.DATABASE_URL
);

function extractCookie(res: Response, name: string): string | undefined {
  const header = res.headers.get("set-cookie") ?? "";
  const match = header.match(new RegExp(`${name}=([^;]+)`));
  return match?.[1];
}

describe("GitHub OAuth Route Handlers (TC-S1-03..TC-S1-05)", () => {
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
    GITHUB_CLIENT_ID: process.env.GITHUB_CLIENT_ID,
    GITHUB_CLIENT_SECRET: process.env.GITHUB_CLIENT_SECRET,
    GITHUB_REDIRECT_URI: process.env.GITHUB_REDIRECT_URI,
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
    process.env.GITHUB_CLIENT_ID = "test-gh-client-id";
    process.env.GITHUB_CLIENT_SECRET = "test-gh-client-secret";
    process.env.GITHUB_REDIRECT_URI =
      "http://localhost:3000/api/oauth/github/callback";

    await migrate(db, { migrationsFolder: path.resolve(process.cwd(), "drizzle") });
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    process.env.GITHUB_CLIENT_ID = "test-gh-client-id";
    process.env.GITHUB_CLIENT_SECRET = "test-gh-client-secret";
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
        name: "Mahasiswa OAuth GH",
        email: `s1b-route-${randomUUID()}@prolog.test`,
        passwordHash: "hash",
      })
      .returning({ id: users.id });
    createdUserIds.push(user.id);
    const sessionToken = createSessionToken(user.id);
    return { user, sessionCookie: `${SESSION_COOKIE_NAME}=${sessionToken}` };
  }

  it("rejects unauthenticated /start with 401 and missing GITHUB_CLIENT_ID with 503", async () => {
    const anonRes = await startGet(
      new NextRequest("http://localhost:3000/api/oauth/github/start")
    );
    expect(anonRes.status).toBe(401);

    const { sessionCookie } = await createAuthedUser();
    process.env.GITHUB_CLIENT_ID = "";
    const missingCfgRes = await startGet(
      new NextRequest("http://localhost:3000/api/oauth/github/start", {
        headers: { cookie: sessionCookie },
      })
    );
    expect(missingCfgRes.status).toBe(503);

    process.env.GITHUB_CLIENT_ID = "test-gh-client-id";
    process.env.GITHUB_CLIENT_SECRET = "";
    const missingSecretRes = await startGet(
      new NextRequest("http://localhost:3000/api/oauth/github/start", {
        headers: { cookie: sessionCookie },
      })
    );
    expect(missingSecretRes.status).toBe(503);
  });

  it("TC-S1-03 & TC-S1-04: starts OAuth with read:user public_repo, rejects bad/empty CSRF state, and handles access_denied without DB write", async () => {
    const { user, sessionCookie } = await createAuthedUser();

    const startRes = await startGet(
      new NextRequest("http://localhost:3000/api/oauth/github/start", {
        headers: { cookie: sessionCookie },
      })
    );
    expect(startRes.status).toBe(302);

    const location = startRes.headers.get("location");
    expect(location).toBeTruthy();
    const authUrl = new URL(location!);
    expect(authUrl.origin + authUrl.pathname).toBe(
      "https://github.com/login/oauth/authorize"
    );
    expect(authUrl.searchParams.get("scope")).toBe("read:user public_repo");
    const state = authUrl.searchParams.get("state")!;
    expect(state).toMatch(/^[0-9a-f]{64}$/);

    const stateCookieVal = extractCookie(startRes, GITHUB_STATE_COOKIE_NAME);
    expect(stateCookieVal).toBeTruthy();
    expect((startRes.headers.get("set-cookie") ?? "").toLowerCase()).toContain(
      "httponly"
    );

    // TC-S1-03: missing state -> 400
    const missingStateRes = await callbackGet(
      new NextRequest(
        "http://localhost:3000/api/oauth/github/callback?code=abc",
        {
          headers: {
            cookie: `${sessionCookie}; ${GITHUB_STATE_COOKIE_NAME}=${stateCookieVal}`,
          },
        }
      )
    );
    expect(missingStateRes.status).toBe(400);

    // TC-S1-03: mismatched state -> 403
    const mismatchRes = await callbackGet(
      new NextRequest(
        "http://localhost:3000/api/oauth/github/callback?code=abc&state=wrong-state",
        {
          headers: {
            cookie: `${sessionCookie}; ${GITHUB_STATE_COOKIE_NAME}=${stateCookieVal}`,
          },
        }
      )
    );
    expect(mismatchRes.status).toBe(403);

    // Cross-user state cookie reuse -> 403
    const otherUser = await createAuthedUser();
    const crossUserRes = await callbackGet(
      new NextRequest(
        `http://localhost:3000/api/oauth/github/callback?code=abc&state=${state}`,
        {
          headers: {
            cookie: `${otherUser.sessionCookie}; ${GITHUB_STATE_COOKIE_NAME}=${stateCookieVal}`,
          },
        }
      )
    );
    expect(crossUserRes.status).toBe(403);

    // Review Focus #2: access_denied clears state cookie and does not touch DB
    const deniedRes = await callbackGet(
      new NextRequest(
        `http://localhost:3000/api/oauth/github/callback?error=access_denied&state=${state}`,
        {
          headers: {
            cookie: `${sessionCookie}; ${GITHUB_STATE_COOKIE_NAME}=${stateCookieVal}`,
          },
        }
      )
    );
    expect(deniedRes.status).toBe(302);
    expect(deniedRes.headers.get("location")).toContain("github=denied");
    expect((deniedRes.headers.get("set-cookie") ?? "").toLowerCase()).toContain(
      "max-age=0"
    );

    const rows = await db
      .select()
      .from(linkedAccounts)
      .where(
        and(
          eq(linkedAccounts.userId, user.id),
          eq(linkedAccounts.provider, "github")
        )
      );
    expect(rows).toHaveLength(0);
  });

  it("TC-S1-05: completes full start -> callback flow, encrypts tokens in DB, and clears CSRF cookie", async () => {
    const { user, sessionCookie } = await createAuthedUser();

    const startRes = await startGet(
      new NextRequest(
        "http://localhost:3000/api/oauth/github/start?next=/pengaturan",
        { headers: { cookie: sessionCookie } }
      )
    );
    const state = new URL(startRes.headers.get("location")!).searchParams.get(
      "state"
    )!;
    const stateCookieVal = extractCookie(startRes, GITHUB_STATE_COOKIE_NAME)!;

    const rawAccess = "gho_callbackAccessToken777";
    const rawRefresh = "ghr_callbackRefreshToken888";

    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            access_token: rawAccess,
            refresh_token: rawRefresh,
            expires_in: 28800,
            scope: "read:user,public_repo",
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ id: 55123, login: "student-dev" }),
          { status: 200, headers: { "content-type": "application/json" } }
        )
      );

    const cbRes = await callbackGet(
      new NextRequest(
        `http://localhost:3000/api/oauth/github/callback?code=valid-code&state=${state}`,
        {
          headers: {
            cookie: `${sessionCookie}; ${GITHUB_STATE_COOKIE_NAME}=${stateCookieVal}`,
          },
        }
      )
    );
    expect(cbRes.status).toBe(302);
    expect(cbRes.headers.get("location")).toBe(
      "http://localhost:3000/pengaturan?github=connected"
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
          eq(linkedAccounts.provider, "github")
        )
      );
    expect(saved).toBeDefined();
    expect(saved.providerAccountId).toBe("55123");
    expect(saved.providerUsername).toBe("student-dev");
    expect(saved.status).toBe("connected");
    expect(saved.accessTokenEncrypted).not.toContain(rawAccess);
    expect(saved.refreshTokenEncrypted).not.toContain(rawRefresh);
    expect(decryptToken(saved.accessTokenEncrypted)).toBe(rawAccess);
    expect(decryptToken(saved.refreshTokenEncrypted!)).toBe(rawRefresh);
  });
});
