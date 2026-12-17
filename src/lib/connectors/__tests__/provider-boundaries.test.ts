import { expect, it, vi } from "vitest";
import { parseRetryAfterMs } from "../http";
import { fetchSupabaseActivities } from "../supabase";
import { fetchVercelActivities, ALLOWED_VERCEL_SETUP_EVENT_TYPES } from "../vercel";
import { fetchJiraActivities } from "../jira";
import { estimateActivitySessions, resolveActivityUnitKey } from "@/lib/sync/duration-estimator";

const nowMs = Date.parse("2026-12-17T12:00:00Z");
const common = { accessToken: "mock", accountLabel: "", nowMs };

it("interprets HTTP dates, zero, invalid headers and absent backoffs", () => {
  const wait = (value?: string) => parseRetryAfterMs(
    new Response(null, { headers: value ? { "retry-after": value } : {} }), nowMs);
  expect(wait(new Date(nowMs + 120000).toUTCString())).toBe(120000);
  expect(wait(new Date(nowMs - 1000).toUTCString())).toBe(0);
  expect(wait("0")).toBe(0);
  expect(wait("not-a-date")).toBe(5000);
  expect(wait()).toBe(5000);
});

it("normalizes legacy unit keys and falls back to external IDs after pruning", () => {
  for (const source of ["github", "drive", "supabase", "vercel", "jira"] as const) {
    const resolve = (rawMetadata: Record<string, unknown> | null) =>
      resolveActivityUnitKey({ source, externalId: "fallback", rawMetadata });
    expect(resolve(null)).toBe(source + ":fallback");
    expect(resolve({ unit_key: "   " })).toBe(source + ":fallback");
    if (source === "drive") {
      expect(resolve({ fileId: "legacy" })).toBe("drive:legacy");
    } else {
      expect(resolve({ unit_key: "project" })).toBe(source + ":project");
      expect(resolve({ unit_key: source + ":project" })).toBe(source + ":project");
    }
    if (source === "jira") {
      expect(resolve({ issue_key: "P-1" })).toBe("jira:P-1");
      expect(resolve({ cloud_id: "site", issue_key: "P-1" })).toBe("jira:site:P-1");
    }
    if (source === "supabase") expect(resolve({ project_ref: "x" })).toBe("supabase:x");
    if (source === "vercel") expect(resolve({ project_id: "x" })).toBe("vercel:x");
  }
});

it("keeps meeting durations explicit when imported times or minute counts are missing", () => {
  const item = {
    id: "a", category: "meeting" as const, externalId: "test", startedAt: new Date(nowMs),
    endedAt: null, durationMinutes: 0, isDurationEstimated: false, rawMetadata: null,
  };
  expect(estimateActivitySessions([{ ...item, source: "calendar", durationMinutes: 25 }], "").sessions[0].durationMinutes).toBe(25);
  for (const source of ["extension", "zoom"] as const) {
    const endedAt = new Date(nowMs + 600000);
    const result = estimateActivitySessions([{ ...item, source, endedAt }], "UTC");
    expect(result.sessions[0]).toMatchObject({ durationMinutes: 10, isDurationEstimated: false });
    expect(estimateActivitySessions([{ ...item, source }], "UTC").sessions[0].durationMinutes).toBe(1);
  }
});

it("keeps valid Supabase timestamps and drops undated or malformed activity records", async () => {
  const fetchImpl = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ projects: [{ ref: "ref" }] }))
    .mockResolvedValueOnce(Response.json({ migrations: [
      null, {}, { name: "undated" }, { version: 20261217 }, { version: "20260230" },
      { version: "20261330235959" }, { version: "bad" }, { name: "mine", created_at: String(nowMs) },
    ] }))
    .mockResolvedValueOnce(Response.json({ functions: [
      null, {}, { slug: "broken", updated_at: -1 }, { slug: "empty", created_at: "" },
      { id: "id-only", created_at: nowMs / 1000 }, { name: "named", updated_at: nowMs, version: "2" },
    ] }))
    .mockResolvedValueOnce(Response.json({ logs: [
      null, {}, { event_message: "  " }, { event_message: "DROP TABLE logs", timestamp: nowMs },
    ] }));
  const { activities } = await fetchSupabaseActivities({ ...common, fetchImpl });
  expect(activities.map(a => a.metadata.kind)).toEqual([
    "migration", "migration", "edge_function", "edge_function", "ddl_log",
  ]);
  expect(activities.every(a => a.metadata.account_label === "Supabase")).toBe(true);
});

it("handles setup metadata with missing project, domain and key labels without leaking values", async () => {
  const events = [...ALLOWED_VERCEL_SETUP_EVENT_TYPES].flatMap(type =>
    [{}, { projectIds: ["a"], domain: "example.org", envName: "API_URL", target: ["preview"], url: "bad" }]
      .map((payload, i) => ({ id: type + i, created: new Date(nowMs).toISOString(), type,
        payload: { ...payload, value: "NEVER_STORE" } })));
  const fetchImpl = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ deployments: [
      null, {}, { id: "broken", created: "invalid" }, { id: "preview", created: nowMs },
    ] }))
    .mockResolvedValueOnce(Response.json({ events: [null, ...events] }));
  const result = await fetchVercelActivities({ ...common, fetchImpl });
  expect(result.activities).toHaveLength(events.length + 1);
  expect(JSON.stringify(result.activities)).not.toContain("NEVER_STORE");
  expect(result.activities.every(a => a.title.trim().length > 0)).toBe(true);
});

it("filters Jira histories without usable dates, transitions, authors or durations", async () => {
  const author = { accountId: "me" };
  const created = new Date(nowMs).toISOString();
  const fetchImpl = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ accountId: "me" }))
    .mockResolvedValueOnce(Response.json({ issues: [null, { key: "TEST" }, { key: "TEST" }] }))
    .mockResolvedValueOnce(Response.json({ histories: [
      null, { author }, { author, created: " " }, { author, created: "invalid" }, { author, created },
      { author, created, items: [{ field: "status", to: "Done" }, { field: "status" }] },
    ] }))
    .mockResolvedValueOnce(Response.json({ worklogs: [
      null, { author }, { author, started: created }, { author, started: created, timeSpentSeconds: 30 },
      { id: 2, author, started: created, timeSpentSeconds: 30 },
    ] }));
  const result = await fetchJiraActivities({ ...common, fetchImpl, sourceConfig: {
    selected_jira_cloud_ids: ["site", "site"], selected_jira_project_keys: [], include_worklogs: true,
  } });
  expect(result.activities.map(a => a.metadata.kind)).toEqual(["changelog", "changelog", "worklog"]);
  expect(result.activities[2].durationMinutes).toBe(1);
  expect(fetchImpl).toHaveBeenCalledTimes(4);
});
