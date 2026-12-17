import { createHmac, randomUUID } from "node:crypto";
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
import {
  activities,
  draftEntries,
  getDb,
  linkedAccounts,
  users,
} from "@/db";
import { decryptSensitiveText, encryptToken, isEncryptedPayload } from "@/lib/crypto";
import { POST as zoomWebhookPost } from "../route";

const hasDbUrl = Boolean(process.env.DATABASE_URL?.trim());

const ZOOM_SECRET = "zoom-webhook-secret-test-123";

function signZoomBody(rawBody: string, timestamp: string, secret = ZOOM_SECRET) {
  const message = `v0:${timestamp}:${rawBody}`;
  return `v0=${createHmac("sha256", secret).update(message).digest("hex")}`;
}

describe("FR-20 (Task 11): POST /api/webhooks/zoom", () => {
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
  const prevZoomSecret = process.env.ZOOM_WEBHOOK_SECRET_TOKEN;

  beforeAll(async () => {
    process.env.TOKEN_ENCRYPTION_KEY = "d".repeat(64);
    await migrate(db, { migrationsFolder: path.resolve(process.cwd(), "drizzle") });
  });

  beforeEach(() => {
    process.env.TOKEN_ENCRYPTION_KEY = "d".repeat(64);
    process.env.ZOOM_WEBHOOK_SECRET_TOKEN = ZOOM_SECRET;
  });

  afterEach(async () => {
    for (const id of createdUserIds.splice(0)) {
      await db.delete(users).where(eq(users.id, id));
    }
  });

  afterAll(() => {
    if (prevKey === undefined) delete process.env.TOKEN_ENCRYPTION_KEY;
    else process.env.TOKEN_ENCRYPTION_KEY = prevKey;
    if (prevZoomSecret === undefined) delete process.env.ZOOM_WEBHOOK_SECRET_TOKEN;
    else process.env.ZOOM_WEBHOOK_SECRET_TOKEN = prevZoomSecret;
  });

  it("responds to endpoint.url_validation with HMAC-SHA256 encryptedToken", async () => {
    const plainToken = "qgg8vlvZRS6UYooatFL8Aw";
    const expected = createHmac("sha256", ZOOM_SECRET)
      .update(plainToken)
      .digest("hex");

    const req = new NextRequest("http://localhost:3000/api/webhooks/zoom", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        event: "endpoint.url_validation",
        payload: { plainToken },
      }),
    });

    const res = await zoomWebhookPost(req);
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      plainToken: string;
      encryptedToken: string;
    };
    expect(json).toEqual({
      plainToken,
      encryptedToken: expected,
    });
  });

  it("rejects invalid or stale x-zm-signature with 401", async () => {
    const rawBody = JSON.stringify({
      event: "meeting.ended",
      payload: {
        object: {
          id: "123456789",
          host_id: "zoom-host-invalid",
          topic: "Sprint Sync",
          start_time: "2026-12-17T02:00:00Z",
          end_time: "2026-12-17T02:45:00Z",
        },
      },
    });
    const nowTs = String(Math.floor(Date.now() / 1000));

    const badSigRes = await zoomWebhookPost(
      new NextRequest("http://localhost:3000/api/webhooks/zoom", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-zm-request-timestamp": nowTs,
          "x-zm-signature": "v0=deadbeef",
        },
        body: rawBody,
      })
    );
    expect(badSigRes.status).toBe(401);

    const staleTs = String(Math.floor(Date.now() / 1000) - 600);
    const staleRes = await zoomWebhookPost(
      new NextRequest("http://localhost:3000/api/webhooks/zoom", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-zm-request-timestamp": staleTs,
          "x-zm-signature": signZoomBody(rawBody, staleTs),
        },
        body: rawBody,
      })
    );
    expect(staleRes.status).toBe(401);
  });

  it("upserts metadata-only meeting activity and materializes a draft for valid signed meeting.ended", async () => {
    const [user] = await db
      .insert(users)
      .values({
        name: "Zoom Host",
        email: `zoom-host-${randomUUID().slice(0, 8)}@campus.ac.id`,
        timezone: "Asia/Jakarta",
      })
      .returning();
    createdUserIds.push(user.id);

    const hostId = `zm-host-${randomUUID().slice(0, 8)}`;
    await db.insert(linkedAccounts).values({
      userId: user.id,
      provider: "zoom",
      providerUserId: hostId,
      accountLabel: user.email,
      accessToken: encryptToken("zm_token_placeholder"),
      status: "connected",
    });

    const rawBody = JSON.stringify({
      event: "meeting.ended",
      payload: {
        object: {
          id: "987654321",
          uuid: "zm-uuid-1",
          host_id: hostId,
          topic: "Weekly Architecture Sync",
          start_time: "2026-12-17T02:00:00Z",
          end_time: "2026-12-17T02:45:00Z",
          duration: 45,
        },
      },
    });
    const ts = String(Math.floor(Date.now() / 1000));

    const res = await zoomWebhookPost(
      new NextRequest("http://localhost:3000/api/webhooks/zoom", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-zm-request-timestamp": ts,
          "x-zm-signature": signZoomBody(rawBody, ts),
        },
        body: rawBody,
      })
    );
    expect(res.status).toBe(200);

    const actRows = await db
      .select()
      .from(activities)
      .where(eq(activities.userId, user.id));
    expect(actRows).toHaveLength(1);
    expect(actRows[0].source).toBe("zoom");
    expect(actRows[0].category).toBe("meeting");
    expect(actRows[0].durationMinutes).toBe(45);
    expect(actRows[0].isDurationEstimated).toBe(false);
    expect(isEncryptedPayload(actRows[0].title)).toBe(true);
    expect(decryptSensitiveText(actRows[0].title)).toBe(
      "Weekly Architecture Sync"
    );

    const drafts = await db
      .select()
      .from(draftEntries)
      .where(eq(draftEntries.userId, user.id));
    expect(drafts).toHaveLength(1);
    expect(drafts[0].source).toBe("zoom");
    expect(drafts[0].category).toBe("meeting");
  });

  it("consolidates host participant_joined and meeting.ended into one activity and one draft without duplicates", async () => {
    const [user] = await db
      .insert(users)
      .values({
        name: "Zoom Consolidated Host",
        email: `zoom-cons-${randomUUID().slice(0, 8)}@campus.ac.id`,
        timezone: "Asia/Jakarta",
      })
      .returning();
    createdUserIds.push(user.id);

    const hostId = `zm-cons-${randomUUID().slice(0, 8)}`;
    await db.insert(linkedAccounts).values({
      userId: user.id,
      provider: "zoom",
      providerUserId: hostId,
      accountLabel: user.email,
      accessToken: encryptToken("zm_cons_token"),
      status: "connected",
    });

    const ts = String(Math.floor(Date.now() / 1000));
    const joinedBody = JSON.stringify({
      event: "meeting.participant_joined",
      payload: {
        object: {
          id: "11223344",
          host_id: hostId,
          topic: "Sync Progres Mingguan",
          start_time: "2026-12-17T03:00:00Z",
          participant: {
            user_id: hostId,
            join_time: "2026-12-17T03:00:00Z",
          },
        },
      },
    });
    const joinRes = await zoomWebhookPost(
      new NextRequest("http://localhost:3000/api/webhooks/zoom", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-zm-request-timestamp": ts,
          "x-zm-signature": signZoomBody(joinedBody, ts),
        },
        body: joinedBody,
      })
    );
    expect(joinRes.status).toBe(200);

    const endedBody = JSON.stringify({
      event: "meeting.ended",
      payload: {
        object: {
          id: "11223344",
          host_id: hostId,
          topic: "Sync Progres Mingguan",
          start_time: "2026-12-17T03:00:00Z",
          end_time: "2026-12-17T03:45:00Z",
          duration: 45,
        },
      },
    });
    const endRes = await zoomWebhookPost(
      new NextRequest("http://localhost:3000/api/webhooks/zoom", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-zm-request-timestamp": ts,
          "x-zm-signature": signZoomBody(endedBody, ts),
        },
        body: endedBody,
      })
    );
    expect(endRes.status).toBe(200);

    const actRows = await db
      .select()
      .from(activities)
      .where(eq(activities.userId, user.id));
    expect(actRows).toHaveLength(1);
    expect(actRows[0]).toMatchObject({
      durationMinutes: 45,
      isDurationEstimated: false,
    });

    const drafts = await db
      .select()
      .from(draftEntries)
      .where(eq(draftEntries.userId, user.id));
    expect(drafts).toHaveLength(1);
    expect(drafts[0]).toMatchObject({
      durationMinutes: 45,
      isDurationEstimated: false,
    });
  });
});
