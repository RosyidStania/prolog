import { describe, expect, it, vi } from "vitest";
import { fetchSupabaseActivities } from "@/lib/connectors/supabase";
import { ConnectorRateLimitError } from "@/lib/connectors/types";
import { TokenNeedsRelinkError } from "@/lib/oauth/token-manager";

describe("Supabase Metadata Connector (FR-18, AC-8.4)", () => {
  it("AC-8.4: fetches migrations, Edge Functions, and <24h DDL logs for active projects while gracefully skipping INACTIVE/PAUSED projects", async () => {
    const nowMs = Date.parse("2026-12-17T10:00:00.000Z");
    const sinceIso = "2026-12-10T10:00:00.000Z"; // 7 days ago -> logs must clamp to < 24h

    const fetchMock = vi
      .fn<typeof fetch>()
      // 1. GET /v1/projects
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify([
            {
              id: "proj-aktif",
              name: "Prolog Production",
              status: "ACTIVE_HEALTHY",
            },
            {
              id: "proj-idle",
              name: "Sandbox Idle",
              status: "INACTIVE",
            },
            {
              id: "proj-paused",
              name: "Legacy Staging",
              status: "PAUSED",
            },
            {
              id: "proj-unselected",
              name: "Other Project",
              status: "ACTIVE_HEALTHY",
            },
            {
              id: "../traversal",
              name: "Unsafe Project",
              status: "ACTIVE_HEALTHY",
            },
          ]),
          { status: 200, headers: { "content-type": "application/json" } }
        )
      )
      // 2. GET /v1/projects/proj-aktif/database/migrations
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify([
            {
              version: "20261201080000",
              name: "old_init_schema",
              statements: ["CREATE TABLE old_table (id uuid);"],
            },
            {
              version: "20261216143000",
              name: "add_activity_indexes",
              statements: [
                "CREATE INDEX idx_secret_payload ON public.activities (user_id);",
              ],
            },
          ]),
          { status: 200, headers: { "content-type": "application/json" } }
        )
      )
      // 3. GET /v1/projects/proj-aktif/functions
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify([
            {
              id: "fn-old",
              slug: "stale-fn",
              name: "stale-fn",
              version: 1,
              status: "ACTIVE",
              updated_at: Date.parse("2026-12-05T10:00:00.000Z"),
            },
            {
              id: "fn-new",
              slug: "webhook-worker",
              name: "webhook-worker",
              version: 4,
              status: "ACTIVE",
              created_at: Date.parse("2026-12-12T08:00:00.000Z"),
              updated_at: Date.parse("2026-12-16T15:00:00.000Z"),
            },
          ]),
          { status: 200, headers: { "content-type": "application/json" } }
        )
      )
      // 4. GET /v1/projects/proj-aktif/analytics/endpoints/logs.all
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            result: [
              {
                id: "log-ddl-1",
                timestamp: Date.parse("2026-12-17T08:30:00.000Z") * 1000, // microseconds
                event_message:
                  "statement: CREATE TABLE public.audit_items (id uuid primary key, note text default 'sbp_secretTokenLeak123')",
              },
              {
                id: "log-ddl-2",
                timestamp: "2026-12-17T09:00:00.000Z",
                event_message:
                  'CREATE POLICY "owner_select" ON public.audit_items FOR SELECT USING (auth.uid() = user_id)',
              },
              {
                id: "log-select-ignored",
                timestamp: "2026-12-17T09:15:00.000Z",
                event_message:
                  "statement: SELECT * FROM secret_rows WHERE api_key = 'ROW_SECRET_DATA'",
              },
              {
                id: "log-insert-ignored",
                timestamp: "2026-12-17T09:20:00.000Z",
                event_message:
                  "statement: INSERT INTO secret_rows (val) VALUES ('CREATE TABLE spoofed')",
              },
              {
                id: "log-insert-spoof-stmt",
                timestamp: "2026-12-17T09:22:00.000Z",
                event_message:
                  "INSERT INTO secret_rows (val) VALUES ('statement: CREATE TABLE spoofed_prefix')",
              },
              {
                id: "log-ddl-3-alter-long",
                timestamp: "2026-12-17T09:25:00.000Z",
                event_message:
                  "LOG: duration: 1.4 ms  statement: ALTER TABLE public.very_long_table_name_for_internship_audit_logs ADD COLUMN extra_metadata text DEFAULT 'secretDefaultVal'",
              },
              {
                id: "log-ddl-4-drop",
                timestamp: "2026-12-17T09:30:00.000Z",
                event_message: "DROP INDEX IF EXISTS public.idx_legacy_cache",
              },
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        )
      );

    const result = await fetchSupabaseActivities({
      accessToken: "sbp_testAccessToken123",
      sourceConfig: {
        selected_supabase_project_refs: [
          "proj-aktif",
          "proj-idle",
          "proj-paused",
          "../traversal",
        ],
        include_ddl_logs: true,
      },
      accountLabel: "budi-supabase",
      sinceIso,
      nowMs,
      fetchImpl: fetchMock,
    });

    // Should only call /projects + 3 endpoints for proj-aktif (paused/unselected/unsafe skipped)
    expect(fetchMock).toHaveBeenCalledTimes(4);
    for (const [url, init] of fetchMock.mock.calls) {
      expect(String(url)).not.toContain("proj-idle");
      expect(String(url)).not.toContain("proj-paused");
      expect(String(url)).not.toContain("proj-unselected");
      expect(String(url)).not.toContain("traversal");
      expect(init?.cache).toBe("no-store");
      expect(init?.redirect).toBe("error");
    }

    const logsUrl = new URL(String(fetchMock.mock.calls[3]?.[0]));
    expect(logsUrl.pathname).toBe(
      "/v1/projects/proj-aktif/analytics/endpoints/logs.all"
    );
    const startMs = Date.parse(
      logsUrl.searchParams.get("iso_timestamp_start") ?? ""
    );
    const endMs = Date.parse(logsUrl.searchParams.get("iso_timestamp_end") ?? "");
    expect(Number.isFinite(startMs)).toBe(true);
    expect(Number.isFinite(endMs)).toBe(true);
    expect(endMs).toBe(nowMs);
    expect(startMs).toBeGreaterThanOrEqual(nowMs - 24 * 60 * 60_000);
    expect(endMs - startMs).toBeLessThan(24 * 60 * 60_000);

    expect(result.skippedPausedProjects).toEqual([
      { projectRef: "proj-idle", name: "Sandbox Idle" },
      { projectRef: "proj-paused", name: "Legacy Staging" },
    ]);

    expect(result.activities).toHaveLength(6);
    for (const act of result.activities) {
      expect(act.source).toBe("supabase");
      expect(act.category).toBe("deployment");
      expect(act.metadata.unit_key).toBe("supabase:proj-aktif");
      expect(act.metadata.project_ref).toBe("proj-aktif");
      expect(act.metadata.project_name).toBe("Prolog Production");
      expect(act.metadata.account_label).toBe("budi-supabase");
      expect(act.metadata.is_duration_estimated).toBe(true);
    }

    const migration = result.activities.find(
      (a) => a.externalId === "supabase:proj-aktif:migration:20261216143000"
    );
    expect(migration?.metadata.kind).toBe("migration");
    expect(migration?.metadata.migration_version).toBe("20261216143000");

    const fn = result.activities.find(
      (a) => a.metadata.kind === "edge_function"
    );
    expect(fn?.metadata.function_slug).toBe("webhook-worker");

    const ddlActs = result.activities.filter(
      (a) => a.metadata.kind === "ddl_log"
    );
    expect(ddlActs).toHaveLength(4);
    for (const ddl of ddlActs) {
      expect(String(ddl.metadata.ddl_command).length).toBeLessThanOrEqual(80);
      expect((ddl.summary ?? "").length).toBeLessThanOrEqual(80);
    }

    const serialized = JSON.stringify(result);
    expect(serialized).not.toContain("ROW_SECRET_DATA");
    expect(serialized).not.toContain("SELECT * FROM secret_rows");
    expect(serialized).not.toContain("spoofed");
    expect(serialized).not.toContain("spoofed_prefix");
    expect(serialized).not.toContain("secretDefaultVal");
    expect(serialized).not.toContain("sbp_secretTokenLeak123");
    expect(serialized).not.toContain("idx_secret_payload");
  });

  it("tolerates 403/404/503 gracefully on optional analytics/endpoints/logs.all without failing migrations or functions", async () => {
    const nowMs = Date.parse("2026-12-17T10:00:00.000Z");

    for (const status of [403, 404, 503]) {
      const fetchMock = vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify([
              { id: "proj-free", name: "Free App", status: "ACTIVE_HEALTHY" },
            ]),
            { status: 200 }
          )
        )
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify([
              {
                version: "20261217090000",
                name: "create_logs_table",
              },
            ]),
            { status: 200 }
          )
        )
        .mockResolvedValueOnce(new Response(JSON.stringify([]), { status: 200 }))
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ message: "Analytics unavailable" }), {
            status,
          })
        );

      const res = await fetchSupabaseActivities({
        accessToken: "sbp_freeProjectToken",
        sourceConfig: {
          selected_supabase_project_refs: ["proj-free"],
          include_ddl_logs: true,
        },
        accountLabel: "budi-supabase",
        sinceIso: "2026-12-16T00:00:00.000Z",
        nowMs,
        fetchImpl: fetchMock,
      });

      expect(res.activities).toHaveLength(1);
      expect(res.activities[0]?.metadata.kind).toBe("migration");
      expect(res.skippedPausedProjects).toEqual([]);
    }
  });

  it("skips analytics logs when include_ddl_logs is false", async () => {
    const nowMs = Date.parse("2026-12-17T10:00:00.000Z");
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify([
            { id: "proj-1", name: "App 1", status: "ACTIVE_HEALTHY" },
          ]),
          { status: 200 }
        )
      )
      .mockResolvedValueOnce(new Response(JSON.stringify([]), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify([]), { status: 200 }));

    await fetchSupabaseActivities({
      accessToken: "sbp_token",
      sourceConfig: {
        selected_supabase_project_refs: ["proj-1"],
        include_ddl_logs: false,
      },
      accountLabel: "budi-supabase",
      nowMs,
      fetchImpl: fetchMock,
    });

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(
      fetchMock.mock.calls.some(([url]) => String(url).includes("logs.all"))
    ).toBe(false);
  });

  it("throws TokenNeedsRelinkError on 401 and ConnectorRateLimitError on 429", async () => {
    const fetch401 = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response(
        JSON.stringify({ message: "Invalid token sbp_secretLeak999" }),
        { status: 401 }
      )
    );

    let err401: unknown = null;
    try {
      await fetchSupabaseActivities({
        accessToken: "sbp_secretLeak999",
        sourceConfig: null,
        accountLabel: "budi-supabase",
        fetchImpl: fetch401,
      });
    } catch (err) {
      err401 = err;
    }
    expect(err401).toBeInstanceOf(TokenNeedsRelinkError);
    expect((err401 as TokenNeedsRelinkError).provider).toBe("supabase");
    expect((err401 as Error).message).not.toContain("sbp_secretLeak999");

    const fetch429 = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify([{ id: "proj-1", name: "App", status: "ACTIVE_HEALTHY" }]),
          { status: 200 }
        )
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ message: "Rate limited" }), {
          status: 429,
          headers: { "retry-after": "9" },
        })
      );

    let err429: unknown = null;
    try {
      await fetchSupabaseActivities({
        accessToken: "sbp_valid",
        sourceConfig: null,
        accountLabel: "budi-supabase",
        fetchImpl: fetch429,
      });
    } catch (err) {
      err429 = err;
    }
    expect(err429).toBeInstanceOf(ConnectorRateLimitError);
    expect((err429 as ConnectorRateLimitError).status).toBe(429);
    expect((err429 as ConnectorRateLimitError).retryAfterMs).toBe(9_000);

    // logs.all 401 and 429 must still throw (never swallowed by optional tolerance)
    const fetchLogs401 = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify([{ id: "proj-1", name: "App", status: "ACTIVE_HEALTHY" }]),
          { status: 200 }
        )
      )
      .mockResolvedValueOnce(new Response(JSON.stringify([]), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify([]), { status: 200 }))
      .mockResolvedValueOnce(new Response("Unauthorized", { status: 401 }));

    await expect(
      fetchSupabaseActivities({
        accessToken: "sbp_valid",
        sourceConfig: null,
        accountLabel: "budi-supabase",
        fetchImpl: fetchLogs401,
      })
    ).rejects.toBeInstanceOf(TokenNeedsRelinkError);

    const fetchLogs429 = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify([{ id: "proj-1", name: "App", status: "ACTIVE_HEALTHY" }]),
          { status: 200 }
        )
      )
      .mockResolvedValueOnce(new Response(JSON.stringify([]), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify([]), { status: 200 }))
      .mockResolvedValueOnce(
        new Response("Too many requests", {
          status: 429,
          headers: { "retry-after": "7" },
        })
      );

    await expect(
      fetchSupabaseActivities({
        accessToken: "sbp_valid",
        sourceConfig: null,
        accountLabel: "budi-supabase",
        fetchImpl: fetchLogs429,
      })
    ).rejects.toMatchObject({
      name: "ConnectorRateLimitError",
      status: 429,
      retryAfterMs: 7_000,
    });
  });
});
