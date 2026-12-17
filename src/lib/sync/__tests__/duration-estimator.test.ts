import { describe, expect, it } from "vitest";
import {
  estimateActivitySessions,
  formatLocalWorkDate,
  resolveActivityUnitKey,
  type DurationEstimableActivity,
} from "../duration-estimator";

function makeGitHubCommit(
  id: string,
  isoTime: string,
  repo = "acme/web"
): DurationEstimableActivity {
  return {
    id,
    source: "github",
    category: "coding",
    externalId: `commit:${repo}:${id}`,
    startedAt: new Date(isoTime),
    endedAt: null,
    durationMinutes: 0,
    isDurationEstimated: true,
    rawMetadata: { repo, unit_key: repo.toLowerCase(), kind: "commit" },
  };
}

describe("Opsi 3b: Duration Estimator (AC-3.1)", () => {
  it("AC-3.1: clusters <=30m GitHub commits into 1 session (span + 15m) and single commit to 15m", () => {
    const items: DurationEstimableActivity[] = [
      makeGitHubCommit("c1", "2026-12-04T09:00:00+07:00"),
      makeGitHubCommit("c2", "2026-12-04T09:18:00+07:00"),
      makeGitHubCommit("c3", "2026-12-04T09:40:00+07:00"),
      makeGitHubCommit("c4", "2026-12-04T14:00:00+07:00"),
    ];

    const { sessions, allocations } = estimateActivitySessions(
      items,
      "Asia/Jakarta"
    );

    expect(sessions).toHaveLength(2);
    expect(sessions[0].durationMinutes).toBe(55);
    expect(sessions[0].itemIds).toEqual(["c1", "c2", "c3"]);
    expect(sessions[0].isDurationEstimated).toBe(true);

    expect(sessions[1].durationMinutes).toBe(15);
    expect(sessions[1].itemIds).toEqual(["c4"]);
    expect(sessions[1].isDurationEstimated).toBe(true);

    const totalAllocated = allocations.reduce(
      (sum, a) => sum + a.durationMinutes,
      0
    );
    expect(totalAllocated).toBe(70);
  });

  it("merges exact 30m gap and splits >30m gap while capping session at 120m", () => {
    const boundaryItems: DurationEstimableActivity[] = [
      makeGitHubCommit("b1", "2026-12-04T10:00:00+07:00"),
      makeGitHubCommit("b2", "2026-12-04T10:30:00+07:00"), // exact 30m -> merge
      makeGitHubCommit("b3", "2026-12-04T11:01:00+07:00"), // 31m -> split
    ];

    const boundaryRes = estimateActivitySessions(boundaryItems, "Asia/Jakarta");
    expect(boundaryRes.sessions).toHaveLength(2);
    expect(boundaryRes.sessions[0].durationMinutes).toBe(45);
    expect(boundaryRes.sessions[1].durationMinutes).toBe(15);

    const longChain: DurationEstimableActivity[] = [
      makeGitHubCommit("l1", "2026-12-04T09:00:00+07:00"),
      makeGitHubCommit("l2", "2026-12-04T09:27:00+07:00"),
      makeGitHubCommit("l3", "2026-12-04T09:54:00+07:00"),
      makeGitHubCommit("l4", "2026-12-04T10:21:00+07:00"),
      makeGitHubCommit("l5", "2026-12-04T10:48:00+07:00"), // span 108m + 15m = 123m -> cap 120m
    ];

    const longRes = estimateActivitySessions(longChain, "Asia/Jakarta");
    expect(longRes.sessions).toHaveLength(1);
    expect(longRes.sessions[0].durationMinutes).toBe(120);
    expect(
      longRes.allocations.reduce((sum, a) => sum + a.durationMinutes, 0)
    ).toBe(120);
  });

  it("keeps different repos/files separate and respects student timezone day boundaries", () => {
    const items: DurationEstimableActivity[] = [
      // 2026-12-03 18:30Z = 2026-12-04 01:30 WIB
      makeGitHubCommit("late", "2026-12-03T18:30:00Z", "acme/web"),
      makeGitHubCommit("morning", "2026-12-04T01:45:00+07:00", "acme/web"),
      makeGitHubCommit("other-repo", "2026-12-04T01:40:00+07:00", "acme/api"),
      {
        id: "drive-1",
        source: "drive",
        category: "document",
        externalId: "drive:f1",
        startedAt: new Date("2026-12-04T08:00:00+07:00"),
        endedAt: null,
        durationMinutes: 0,
        isDurationEstimated: true,
        rawMetadata: { file_id: "file-abc" },
      },
      {
        id: "drive-2",
        source: "drive",
        category: "document",
        externalId: "drive:f2",
        startedAt: new Date("2026-12-04T08:20:00+07:00"),
        endedAt: null,
        durationMinutes: 0,
        isDurationEstimated: true,
        rawMetadata: { file_id: "file-abc" },
      },
    ];

    expect(formatLocalWorkDate(new Date("2026-12-03T18:30:00Z"), "Asia/Jakarta")).toBe(
      "2026-12-04"
    );
    expect(formatLocalWorkDate(new Date("2026-12-03T18:30:00Z"), "UTC")).toBe(
      "2026-12-03"
    );

    const { sessions } = estimateActivitySessions(items, "Asia/Jakarta");
    expect(sessions).toHaveLength(3);
    const webSession = sessions.find((s) => s.unitKey === "github:acme/web");
    const apiSession = sessions.find((s) => s.unitKey === "github:acme/api");
    const driveSession = sessions.find((s) => s.unitKey === "drive:file-abc");

    expect(webSession?.durationMinutes).toBe(30); // 01:30..01:45 + 15m
    expect(apiSession?.durationMinutes).toBe(15);
    expect(driveSession?.durationMinutes).toBe(35); // 08:00..08:20 + 15m
  });

  it("uses actual durations for calendar/manual and 0m for all-day calendar events", () => {
    const items: DurationEstimableActivity[] = [
      {
        id: "cal-1",
        source: "calendar",
        category: "meeting",
        externalId: "event:primary:1",
        startedAt: new Date("2026-12-04T10:00:00+07:00"),
        endedAt: new Date("2026-12-04T10:45:00+07:00"),
        durationMinutes: 45,
        isDurationEstimated: false,
        rawMetadata: { is_all_day: false },
      },
      {
        id: "cal-allday",
        source: "calendar",
        category: "meeting",
        externalId: "event:primary:2",
        startedAt: new Date("2026-12-04T00:00:00Z"),
        endedAt: new Date("2026-12-05T00:00:00Z"),
        durationMinutes: 0,
        isDurationEstimated: false,
        rawMetadata: { is_all_day: true },
      },
    ];

    const { sessions } = estimateActivitySessions(items, "Asia/Jakarta");
    expect(sessions).toHaveLength(2);
    expect(sessions[0]).toMatchObject({
      durationMinutes: 45,
      isDurationEstimated: false,
    });
    expect(sessions[1]).toMatchObject({
      durationMinutes: 0,
      isDurationEstimated: false,
    });
  });

  it("resolves stable unit keys for all 6 core sources and optional v2.1 sources", () => {
    expect(
      resolveActivityUnitKey({
        source: "github",
        externalId: "commit:1",
        rawMetadata: { repo: "Acme/Web" },
      })
    ).toBe("github:acme/web");

    expect(
      resolveActivityUnitKey({
        source: "drive",
        externalId: "drive:f1:rev:r1",
        rawMetadata: { file_id: "file-xyz" },
      })
    ).toBe("drive:file-xyz");

    expect(
      resolveActivityUnitKey({
        source: "vercel",
        externalId: "vercel:deploy:d1",
        rawMetadata: { project_id: "prj_123" },
      })
    ).toBe("vercel:prj_123");

    expect(
      resolveActivityUnitKey({
        source: "vercel",
        externalId: "vercel:event:e1",
        rawMetadata: { project_id: "prj_123", unit_key: "vercel:prj_123" },
      })
    ).toBe("vercel:prj_123");

    expect(
      resolveActivityUnitKey({
        source: "supabase",
        externalId: "supabase:ref1:migration:20261204",
        rawMetadata: { project_ref: "ref1" },
      })
    ).toBe("supabase:ref1");

    expect(
      resolveActivityUnitKey({
        source: "jira",
        externalId: "jira:c1:wl:PROJ-12:1",
        rawMetadata: { cloud_id: "c1", issue_key: "PROJ-12" },
      })
    ).toBe("jira:c1:PROJ-12");

    expect(
      resolveActivityUnitKey({
        source: "zoom",
        externalId: "zoom:mtg-1",
        rawMetadata: null,
      })
    ).toBe("zoom:zoom:mtg-1");
  });

  it("AC-8.1: clusters 2 Google Sheets revisions on the same file_id into 35m estimated session", () => {
    const items: DurationEstimableActivity[] = [
      {
        id: "rev-1",
        source: "drive",
        category: "document",
        externalId: "drive:sheet-1:rev:r1",
        startedAt: new Date("2026-12-04T13:00:00+07:00"),
        endedAt: null,
        durationMinutes: 0,
        isDurationEstimated: true,
        rawMetadata: { file_id: "sheet-1", doc_kind: "google_sheets" },
      },
      {
        id: "rev-2",
        source: "drive",
        category: "document",
        externalId: "drive:sheet-1:rev:r2",
        startedAt: new Date("2026-12-04T13:20:00+07:00"),
        endedAt: null,
        durationMinutes: 0,
        isDurationEstimated: true,
        rawMetadata: { file_id: "sheet-1", doc_kind: "google_sheets" },
      },
    ];

    const { sessions, allocations } = estimateActivitySessions(
      items,
      "Asia/Jakarta"
    );

    expect(sessions).toHaveLength(1);
    expect(sessions[0]).toMatchObject({
      workDate: "2026-12-04",
      source: "drive",
      unitKey: "drive:sheet-1",
      durationMinutes: 35,
      isDurationEstimated: true,
      itemIds: ["rev-1", "rev-2"],
    });
    expect(allocations.reduce((sum, a) => sum + a.durationMinutes, 0)).toBe(35);
  });

  it("AC-8.5: prioritizes Jira worklog explicit duration over sibling changelogs on same date while using Opsi 3b for changelog-only issues", () => {
    const items: DurationEstimableActivity[] = [
      // PROJ-12 same date: changelog + 45m worklog -> explicit 45m, non-estimated, no double-count
      {
        id: "j12-chg",
        source: "jira",
        category: "planning",
        externalId: "jira:cloud-1:chg:PROJ-12:1:0",
        startedAt: new Date("2026-12-04T09:00:00+07:00"),
        endedAt: null,
        durationMinutes: 0,
        isDurationEstimated: true,
        rawMetadata: {
          kind: "changelog",
          cloud_id: "cloud-1",
          issue_key: "PROJ-12",
          unit_key: "jira:cloud-1:PROJ-12",
        },
      },
      {
        id: "j12-wl",
        source: "jira",
        category: "planning",
        externalId: "jira:cloud-1:wl:PROJ-12:99",
        startedAt: new Date("2026-12-04T09:30:00+07:00"),
        endedAt: new Date("2026-12-04T10:15:00+07:00"),
        durationMinutes: 45,
        isDurationEstimated: false,
        rawMetadata: {
          kind: "worklog",
          cloud_id: "cloud-1",
          issue_key: "PROJ-12",
          unit_key: "jira:cloud-1:PROJ-12",
        },
      },
      // PROJ-13 same date: changelog-only (09:00, 09:20) -> Opsi 3b 35m estimated
      {
        id: "j13-chg1",
        source: "jira",
        category: "planning",
        externalId: "jira:cloud-1:chg:PROJ-13:1:0",
        startedAt: new Date("2026-12-04T09:00:00+07:00"),
        endedAt: null,
        durationMinutes: 0,
        isDurationEstimated: true,
        rawMetadata: {
          kind: "changelog",
          cloud_id: "cloud-1",
          issue_key: "PROJ-13",
          unit_key: "jira:cloud-1:PROJ-13",
        },
      },
      {
        id: "j13-chg2",
        source: "jira",
        category: "planning",
        externalId: "jira:cloud-1:chg:PROJ-13:2:0",
        startedAt: new Date("2026-12-04T09:20:00+07:00"),
        endedAt: null,
        durationMinutes: 0,
        isDurationEstimated: true,
        rawMetadata: {
          kind: "changelog",
          cloud_id: "cloud-1",
          issue_key: "PROJ-13",
          unit_key: "jira:cloud-1:PROJ-13",
        },
      },
    ];

    const { sessions, allocations } = estimateActivitySessions(
      items,
      "Asia/Jakarta"
    );

    const proj12Sessions = sessions.filter(
      (s) => s.unitKey === "jira:cloud-1:PROJ-12"
    );
    expect(proj12Sessions).toHaveLength(1);
    expect(proj12Sessions[0]).toMatchObject({
      durationMinutes: 45,
      isDurationEstimated: false,
    });

    const chgAlloc = allocations.find((a) => a.id === "j12-chg");
    const wlAlloc = allocations.find((a) => a.id === "j12-wl");
    expect(chgAlloc).toMatchObject({
      durationMinutes: 0,
      isDurationEstimated: false,
    });
    expect(wlAlloc).toMatchObject({
      durationMinutes: 45,
      isDurationEstimated: false,
    });

    const proj13Sessions = sessions.filter(
      (s) => s.unitKey === "jira:cloud-1:PROJ-13"
    );
    expect(proj13Sessions).toHaveLength(1);
    expect(proj13Sessions[0]).toMatchObject({
      durationMinutes: 35,
      isDurationEstimated: true,
    });
  });

  it("preserves explicit duration for Vercel ready deployments while clustering setup events and Supabase via Opsi 3b", () => {
    const items: DurationEstimableActivity[] = [
      {
        id: "v-deploy",
        source: "vercel",
        category: "deployment",
        externalId: "vercel:deploy:dpl_1",
        startedAt: new Date("2026-12-04T10:00:00+07:00"),
        endedAt: new Date("2026-12-04T10:02:00+07:00"),
        durationMinutes: 5,
        isDurationEstimated: false,
        rawMetadata: {
          kind: "deployment",
          project_id: "prj_web",
          unit_key: "vercel:prj_web",
          is_duration_estimated: false,
        },
      },
      {
        id: "v-setup-1",
        source: "vercel",
        category: "deployment",
        externalId: "vercel:event:ev_1",
        startedAt: new Date("2026-12-04T10:05:00+07:00"),
        endedAt: null,
        durationMinutes: 0,
        isDurationEstimated: true,
        rawMetadata: {
          kind: "setup_event",
          project_id: "prj_web",
          unit_key: "vercel:prj_web",
          is_duration_estimated: true,
        },
      },
      {
        id: "v-setup-2",
        source: "vercel",
        category: "deployment",
        externalId: "vercel:event:ev_2",
        startedAt: new Date("2026-12-04T10:20:00+07:00"),
        endedAt: null,
        durationMinutes: 0,
        isDurationEstimated: true,
        rawMetadata: {
          kind: "setup_event",
          project_id: "prj_web",
          unit_key: "vercel:prj_web",
          is_duration_estimated: true,
        },
      },
      {
        id: "s-mig",
        source: "supabase",
        category: "deployment",
        externalId: "supabase:ref_db:migration:20261204",
        startedAt: new Date("2026-12-04T11:00:00+07:00"),
        endedAt: null,
        durationMinutes: 0,
        isDurationEstimated: true,
        rawMetadata: {
          kind: "migration",
          project_ref: "ref_db",
          unit_key: "supabase:ref_db",
          is_duration_estimated: true,
        },
      },
      {
        id: "s-ddl",
        source: "supabase",
        category: "deployment",
        externalId: "supabase:ref_db:ddl:1",
        startedAt: new Date("2026-12-04T11:10:00+07:00"),
        endedAt: null,
        durationMinutes: 0,
        isDurationEstimated: true,
        rawMetadata: {
          kind: "ddl_log",
          project_ref: "ref_db",
          unit_key: "supabase:ref_db",
          is_duration_estimated: true,
        },
      },
    ];

    const { sessions, allocations } = estimateActivitySessions(
      items,
      "Asia/Jakarta"
    );

    const explicitVercel = sessions.find(
      (s) => s.source === "vercel" && !s.isDurationEstimated
    );
    const setupVercel = sessions.find(
      (s) => s.source === "vercel" && s.isDurationEstimated
    );
    const supaSession = sessions.find((s) => s.source === "supabase");

    expect(explicitVercel).toMatchObject({
      unitKey: "vercel:prj_web",
      durationMinutes: 5,
      isDurationEstimated: false,
      itemIds: ["v-deploy"],
    });
    expect(setupVercel).toMatchObject({
      unitKey: "vercel:prj_web",
      durationMinutes: 30,
      isDurationEstimated: true,
      itemIds: ["v-setup-1", "v-setup-2"],
    });
    expect(supaSession).toMatchObject({
      unitKey: "supabase:ref_db",
      durationMinutes: 25,
      isDurationEstimated: true,
      itemIds: ["s-mig", "s-ddl"],
    });
    expect(allocations.find((a) => a.id === "v-deploy")).toMatchObject({
      durationMinutes: 5,
      isDurationEstimated: false,
    });
  });
});
