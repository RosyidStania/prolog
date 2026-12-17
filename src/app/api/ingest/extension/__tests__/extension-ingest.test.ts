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
} from "vitest";
import { activities, draftEntries, getDb, users } from "@/db";
import { decryptSensitiveText, isEncryptedPayload } from "@/lib/crypto";
import { createSessionToken, SESSION_COOKIE_NAME } from "@/lib/session-token";
import { POST as extensionIngestPost } from "../route";

const hasDbUrl = Boolean(process.env.DATABASE_URL?.trim());

const EXT_SECRET = "extension-ingest-secret-test-xyz";

describe("FR-20 (Task 11): POST /api/ingest/extension", () => {
  if (!hasDbUrl) {
    if (process.env.CI === "true") {
      throw new Error("DATABASE_URL must be set in CI");
    }
    it.skip("requires DATABASE_URL", () => {});
    return;
  }

  const db = getDb();
  const createdUserIds: string[] = [];
  const prevKey = process.env.TOKEN_ENCRYPTION_KEY;
  const prevAuthSecret = process.env.AUTH_SECRET;
  const prevExtSecret = process.env.EXTENSION_INGEST_SECRET;

  beforeAll(async () => {
    process.env.TOKEN_ENCRYPTION_KEY = "e".repeat(64);
    process.env.AUTH_SECRET = "f".repeat(64);
    await migrate(db, { migrationsFolder: path.resolve(process.cwd(), "drizzle") });
  });

  beforeEach(() => {
    process.env.TOKEN_ENCRYPTION_KEY = "e".repeat(64);
    process.env.AUTH_SECRET = "f".repeat(64);
    process.env.EXTENSION_INGEST_SECRET = EXT_SECRET;
  });

  afterEach(async () => {
    for (const id of createdUserIds.splice(0)) {
      await db.delete(users).where(eq(users.id, id));
    }
  });

  afterAll(() => {
    if (prevKey === undefined) delete process.env.TOKEN_ENCRYPTION_KEY;
    else process.env.TOKEN_ENCRYPTION_KEY = prevKey;
    if (prevAuthSecret === undefined) delete process.env.AUTH_SECRET;
    else process.env.AUTH_SECRET = prevAuthSecret;
    if (prevExtSecret === undefined) delete process.env.EXTENSION_INGEST_SECRET;
    else process.env.EXTENSION_INGEST_SECRET = prevExtSecret;
  });

  it("rejects unauthenticated requests and invalid X-Extension-Ingest-Secret with 401", async () => {
    const body = JSON.stringify({
      platform: "google_meet",
      hostDomain: "meet.google.com",
      startedAt: "2026-12-17T03:00:00Z",
      endedAt: "2026-12-17T03:30:00Z",
      titleLabel: "Standup Pagi",
    });

    const unauthRes = await extensionIngestPost(
      new NextRequest("http://localhost:3000/api/ingest/extension", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body,
      })
    );
    expect(unauthRes.status).toBe(401);

    const badSecretRes = await extensionIngestPost(
      new NextRequest("http://localhost:3000/api/ingest/extension", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-extension-ingest-secret": "wrong-secret",
        },
        body,
      })
    );
    expect(badSecretRes.status).toBe(401);
  });

  it("rejects forbidden DOM/content/transcript fields with 400", async () => {
    const [user] = await db
      .insert(users)
      .values({
        name: "Ext User",
        email: `ext-bad-${randomUUID().slice(0, 8)}@campus.ac.id`,
        timezone: "Asia/Jakarta",
      })
      .returning();
    createdUserIds.push(user.id);

    const cookie = `${SESSION_COOKIE_NAME}=${createSessionToken(user.id)}`;

    for (const forbiddenField of [
      { domHtml: "<div>secret</div>" },
      { bodyText: "isi dokumen rahasia" },
      { transcript: "Halo semua ini transkrip rapat" },
    ]) {
      const res = await extensionIngestPost(
        new NextRequest("http://localhost:3000/api/ingest/extension", {
          method: "POST",
          headers: {
            cookie,
            "content-type": "application/json",
          },
          body: JSON.stringify({
            platform: "google_meet",
            hostDomain: "meet.google.com",
            startedAt: "2026-12-17T03:00:00Z",
            endedAt: "2026-12-17T03:30:00Z",
            titleLabel: "Standup Pagi",
            ...forbiddenField,
          }),
        })
      );
      expect(res.status).toBe(400);
    }
  });

  it("stores metadata-only extension activity (201) via session cookie or X-Extension-Ingest-Secret", async () => {
    const [user] = await db
      .insert(users)
      .values({
        name: "Ext Valid User",
        email: `ext-ok-${randomUUID().slice(0, 8)}@campus.ac.id`,
        timezone: "Asia/Jakarta",
      })
      .returning();
    createdUserIds.push(user.id);

    const cookie = `${SESSION_COOKIE_NAME}=${createSessionToken(user.id)}`;

    const mismatch = await extensionIngestPost(new NextRequest("http://localhost/api/ingest/extension", {
      method: "POST", headers: { cookie, "content-type": "application/json" },
      body: JSON.stringify({ platform: "zoom", hostDomain: "example.com",
        startedAt: "2026-12-17T03:00:00Z", endedAt: "2026-12-17T03:35:00Z", titleLabel: "Zoom" }),
    }));
    expect(mismatch.status).toBe(400);

    const meetRes = await extensionIngestPost(
      new NextRequest("http://localhost:3000/api/ingest/extension", {
        method: "POST",
        headers: {
          cookie,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          platform: "google_meet",
          hostDomain: "meet.google.com",
          startedAt: "2026-12-17T03:00:00Z",
          endedAt: "2026-12-17T03:35:00Z",
          titleLabel: "Sinkronisasi Desain UI",
          externalRef: "meet-abc-123",
        }),
      })
    );
    expect(meetRes.status).toBe(201);

    const docsRes = await extensionIngestPost(
      new NextRequest("http://localhost:3000/api/ingest/extension", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-extension-ingest-secret": EXT_SECRET,
        },
        body: JSON.stringify({
          userId: user.id,
          platform: "google_docs",
          hostDomain: "docs.google.com",
          startedAt: "2026-12-17T04:00:00Z",
          endedAt: "2026-12-17T04:20:00Z",
          titleLabel: "Menyunting Spesifikasi v2",
        }),
      })
    );
    expect(docsRes.status).toBe(201);

    const actRows = await db
      .select()
      .from(activities)
      .where(eq(activities.userId, user.id));
    expect(actRows).toHaveLength(2);

    const meetAct = actRows.find((a) => a.category === "meeting");
    expect(meetAct?.source).toBe("extension");
    expect(meetAct?.durationMinutes).toBe(35);
    expect(meetAct?.rawMetadata).toMatchObject({
      created_via: "browser_extension",
      host_domain: "meet.google.com",
    });
    expect(isEncryptedPayload(meetAct!.title)).toBe(true);
    expect(decryptSensitiveText(meetAct!.title)).toBe("Sinkronisasi Desain UI");

    const docsAct = actRows.find((a) => a.category === "document");
    expect(docsAct?.source).toBe("extension");
    expect(docsAct?.durationMinutes).toBe(20);
    expect(docsAct?.rawMetadata).toMatchObject({
      created_via: "browser_extension",
      host_domain: "docs.google.com",
    });

    const drafts = await db
      .select()
      .from(draftEntries)
      .where(eq(draftEntries.userId, user.id));
    expect(drafts).toHaveLength(2);
  });
});
