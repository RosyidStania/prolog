import { expect, it, vi } from "vitest";
import { fetchDriveActivities } from "../drive";
import { fetchJiraActivities } from "../jira";
import { fetchSupabaseActivities } from "../supabase";
import { fetchVercelActivities } from "../vercel";

const nowMs = Date.parse("2026-12-17T12:00:00Z");
const sinceIso = "2026-12-16T12:00:00Z";
const common = { nowMs, accessToken: "test", accountLabel: "test", sinceIso };

it("processes file 31 in the next Drive batch without moving the revision window", async () => {
  const fetchImpl = vi.fn<typeof fetch>(async input => {
    const url = new URL(String(input));
    if (url.pathname.endsWith("/revisions")) {
      return Response.json({ revisions: [
        { id: "rev", modifiedTime: sinceIso, lastModifyingUser: { me: true } },
      ] });
    }
    const second = url.searchParams.get("pageToken") === "page2";
    return Response.json({
      ...(second ? { newStartPageToken: "done" } : { nextPageToken: "page2" }),
      changes: Array.from({ length: second ? 1 : 30 }, (_, i) => ({
        file: { id: String(second ? 31 : i + 1), mimeType: "application/vnd.google-apps.document" },
      })),
    });
  });
  const first = await fetchDriveActivities({ ...common, fetchImpl, cursorToken: "page1" });
  expect(first.activities).toHaveLength(30);
  const second = await fetchDriveActivities({
    ...common, fetchImpl, sinceIso: new Date(nowMs).toISOString(), cursorToken: first.nextCursor,
  });
  expect(second.activities.map(a => a.externalId)).toEqual(["drive:31:rev:rev"]);
  expect(second.nextCursor).toBe("done");
});

it("resumes Vercel deployments independently of events with the same project filter", async () => {
  const fetchImpl = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ deployments: [], pagination: { next: nowMs - 200 } }))
    .mockResolvedValueOnce(Response.json({ events: [] }))
    .mockResolvedValueOnce(Response.json({ deployments: ["a", "b"].map(projectId => ({
      projectId, uid: projectId, createdAt: nowMs - 300, ready: nowMs,
    })) }));
  const opts = { ...common, fetchImpl, sourceConfig: { selected_vercel_project_ids: ["b"], include_setup_events: true } };
  const first = await fetchVercelActivities(opts);
  const second = await fetchVercelActivities({ ...opts, nowMs: nowMs + 1000, cursorToken: first.nextCursor });
  expect(fetchImpl).toHaveBeenCalledTimes(3);
  expect(String(fetchImpl.mock.calls[2][0])).toContain("until=" + (nowMs - 200));
  expect(second.activities.map(a => a.metadata.project_id)).toEqual(["b"]);
  expect(second.nextCursor).toBe(new Date(nowMs).toISOString());
});

it("limits Supabase projects per run and records each creation once", async () => {
  const projects = Array.from({ length: 6 }, (_, i) => ({ id: "ref" + i, created_at: sinceIso }));
  const fetchImpl = vi.fn<typeof fetch>(async url => Response.json(String(url).endsWith("/projects") ? projects : []));
  const opts = { ...common, fetchImpl };
  const first = await fetchSupabaseActivities(opts);
  expect(fetchImpl).toHaveBeenCalledTimes(16);
  expect(first.activities).toHaveLength(5);
  const second = await fetchSupabaseActivities({ ...opts, cursorToken: first.nextCursor, nowMs: nowMs + 1000 });
  expect(second.activities.map(a => a.metadata)).toEqual([expect.objectContaining({
    kind: "project_created", project_ref: "ref5",
  })]);
  expect(second.nextCursor).toBe(new Date(nowMs).toISOString());
});

const jira = { ...common, sourceConfig: {
  selected_jira_cloud_ids: ["site"], selected_jira_project_keys: [], include_worklogs: true,
} };

it("continues Jira issue 21, search pages and both detail lists", async () => {
  const keys: string[] = [];
  const fetchImpl = vi.fn<typeof fetch>(async (input, init) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith("/myself")) return Response.json({ accountId: "self" });
    if (url.pathname.endsWith("/search/jql")) {
      if (JSON.parse(String(init?.body)).nextPageToken === "p2") {
        return Response.json({ issues: [{ key: "P-22" }] });
      }
      return Response.json({ nextPageToken: "p2", issues: Array.from({ length: 21 }, (_, i) => ({ key: "P-" + (i+1) })) });
    }
    const key = url.pathname.split("/").at(-2)!;
    const log = url.pathname.endsWith("/worklog");
    if (!log && !url.searchParams.has("startAt")) keys.push(key);
    const offset = Number(url.searchParams.get("startAt"));
    return Response.json({
      total: key === "P-21" ? 2 : 1,
      [log ? "worklogs" : "values"]: [{
        author: { accountId: "self" }, id: String(offset), started: sinceIso, created: sinceIso,
        timeSpentSeconds: 900, items: [{ field: "status" }],
      }],
    });
  });
  const first = await fetchJiraActivities({ ...jira, fetchImpl });
  expect(keys).toHaveLength(20);
  const second = await fetchJiraActivities({ ...jira, fetchImpl, cursorToken: first.nextCursor });
  expect(second.activities).toHaveLength(4);
  const third = await fetchJiraActivities({ ...jira, fetchImpl, cursorToken: second.nextCursor });
  expect(keys).toEqual(Array.from({ length: 22 }, (_, i) => "P-" + (i+1)));
  expect(third.nextCursor).toBe(new Date(nowMs).toISOString());
});

it("does not declare a complete Jira sync when the second site fails", async () => {
  const fetchImpl = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ accountId: "self" }))
    .mockResolvedValueOnce(Response.json({ issues: [] }))
    .mockResolvedValueOnce(new Response(null, { status: 503 }));
  await expect(fetchJiraActivities({
    ...jira, fetchImpl, sourceConfig: { ...jira.sourceConfig, selected_jira_cloud_ids: ["site", "second"] },
  })).rejects.toThrow(/503/);
});

it("resumes long Jira histories after 20 pages before fetching worklogs", async () => {
  const offsets: number[] = [];
  const fetchImpl = vi.fn<typeof fetch>(async input => {
    const url = new URL(String(input));
    if (url.pathname.endsWith("/myself")) return Response.json({ accountId: "self" });
    if (url.pathname.endsWith("/search/jql")) return Response.json({ issues: [{ key: "P-1" }] });
    if (url.pathname.endsWith("/worklog")) return Response.json({ worklogs: [] });
    const offset = Number(url.searchParams.get("startAt"));
    offsets.push(offset);
    return Response.json({ total: 21, values: [{ author: { accountId: "self" },
      id: String(offset), created: sinceIso, items: [{ field: "status" }] }] });
  });
  const first = await fetchJiraActivities({ ...jira, fetchImpl });
  expect(first.activities).toHaveLength(20);
  const second = await fetchJiraActivities({ ...jira, fetchImpl, cursorToken: first.nextCursor });
  expect(second.activities).toHaveLength(1);
  expect(offsets).toEqual(Array.from({ length: 21 }, (_, i) => i));
  expect(second.nextCursor).toBe(new Date(nowMs).toISOString());
});

it("continues a full Vercel event page with numeric string timestamps", async () => {
  const events = Array.from({ length: 100 }, (_, i) => ({
    id: "ev" + i, type: "project-created", createdAt: String(nowMs - i), projectId: "app",
  }));
  const fetchImpl = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ deployments: [] }))
    .mockResolvedValueOnce(Response.json({ events }))
    .mockResolvedValueOnce(Response.json({ events: [] }));
  const first = await fetchVercelActivities({ ...common, fetchImpl });
  expect(first.activities).toHaveLength(100);
  const final = await fetchVercelActivities({ ...common, fetchImpl, cursorToken: first.nextCursor });
  expect(String(fetchImpl.mock.calls[2][0])).toContain("until=" + (nowMs - 99));
  expect(final.nextCursor).toBe(new Date(nowMs).toISOString());
});

it.each([0, 1, 2, 3])("keeps the watermark when Supabase response %i signals truncation", async index => {
  const pages = [[{ id: "prod" }], [], [], []];
  let call = 0;
  const fetchImpl = async () => Response.json(call === index ? { truncated: true } : pages[call++]);
  await expect(fetchSupabaseActivities({ ...common, fetchImpl })).rejects.toThrow(/terpotong/);
});
